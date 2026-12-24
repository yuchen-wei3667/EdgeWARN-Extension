import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';
import type { RadarFieldInfo } from '../../../shared/mrms/fields';
import { corners, levelFor, nominalGrid, planDraws, tilesInView, type Draw } from './geometry';
import type { RadarReply, RadarRequest } from './radar.worker';
import { linkRadarProgram, type RadarProgram } from './shader';
import { TILE_SIZE, TILE_WIDTH, tileId, type Grid, type Tile, type TileKey } from './tiles';

const OPACITY = 0.85;
const FADE_MS = 250;
/** How often a moving map asks for the tiles it now shows. */
const MOVE_MS = 150;
/** About 40 MB of textures. Tiles out of view go first. */
const MAX_TILES = 80;

export interface RadarFile {
  url: string;
  time: number;
}

/** One radar time. A texture is null when its tile has nothing to draw. */
interface Frame {
  file: RadarFile;
  grid: Grid | null;
  textures: Map<string, WebGLTexture | null>;
  arrived: Tile[];
}

/**
 * Draws one radar frame on the map. A newer frame loads behind the one on screen and replaces it once it covers the
 * view. The website's layer also plays loops; this one does not.
 */
export class RadarLayer implements CustomLayerInterface {
  readonly id = 'radar';
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;

  private map: MapLibreMap | null = null;
  private program: RadarProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private shown: Frame | null = null;
  private next: Frame | null = null;
  private wanted: TileKey[] = [];
  private level: number | null = null;
  private draws: Draw[] = [];
  private planned = false;
  private job = 0;
  private loading = '';
  private shownSince = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly worker: Worker,
    readonly field: RadarFieldInfo,
    private readonly events: { onShown: (file: RadarFile) => void; onFailed: () => void },
  ) {}

  onAdd(map: MapLibreMap): void {
    this.map = map;
    this.worker.addEventListener('message', this.handleReply);
    map.on('move', this.handleMove);
    map.on('webglcontextrestored', this.handleRestored);
    this.request();
  }

  onRemove(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    clearTimeout(this.timer);
    this.cancel();
    this.worker.removeEventListener('message', this.handleReply);
    map.off('move', this.handleMove);
    map.off('webglcontextrestored', this.handleRestored);
    for (const frame of [this.shown, this.next]) if (frame) this.free(gl, frame);
    if (this.program) gl.deleteProgram(this.program.program);
    gl.deleteBuffer(this.buffer);
    this.map = null;
  }

  /** Shows this file once it is ready. False when it is already on the map. */
  setFile(file: RadarFile): boolean {
    if ((this.next ?? this.shown)?.file.url === file.url) return this.next !== null;
    this.cancel();
    this.next = { file, grid: null, textures: new Map(), arrived: [] };
    this.request();
    return true;
  }

  render(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput): void {
    this.upload(gl);
    const { shown } = this;
    if (!shown?.grid) return;
    const { grid } = shown;
    if (!this.planned) {
      this.draws = planDraws(this.wanted, (key) => shown.textures.has(tileId(key)), grid).filter(({ tile }) => shown.textures.get(tileId(tile)));
      this.buffer ??= gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.draws.flatMap(({ rect }) => corners(rect, grid))), gl.DYNAMIC_DRAW);
      this.planned = true;
    }
    if (this.draws.length === 0) return;

    this.program ??= linkRadarProgram(gl, this.field.colors);
    const { program, position, uniforms } = this.program;
    const fade = Math.min(1, (performance.now() - this.shownSince) / FADE_MS);
    const { hideBelow = 0 } = this.field.product;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(uniforms.u_matrix, false, defaultProjectionData.mainMatrix as Float32List);
    gl.uniform1i(uniforms.u_tile, 0);
    gl.uniform1f(uniforms.u_opacity, OPACITY * fade);
    gl.uniform4f(uniforms.u_grid, grid.lon1, grid.di, grid.lat1, grid.dj);
    gl.uniform2f(uniforms.u_packing, grid.R * 10 ** -grid.D, 2 ** grid.E * 10 ** -grid.D);
    // Zero is hidden in every field. A value on the limit itself is shown.
    gl.uniform1f(uniforms.u_lowest, hideBelow > 0 ? hideBelow - 1e-4 : 0);
    gl.activeTexture(gl.TEXTURE0);
    this.draws.forEach(({ tile }, index) => {
      const span = 2 ** tile.level;
      gl.bindTexture(gl.TEXTURE_2D, shown.textures.get(tileId(tile))!);
      gl.uniform3f(uniforms.u_origin, tile.tx * TILE_SIZE * span, tile.ty * TILE_SIZE * span, span);
      gl.drawArrays(gl.TRIANGLE_STRIP, index * 4, 4);
    });
    gl.disableVertexAttribArray(position);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (fade < 1) this.map?.triggerRepaint();
  }

  /** Finds the tiles in view, and asks the worker for the ones the newest frame lacks. */
  private request(): void {
    const { map, field } = this;
    const frame = this.next ?? this.shown;
    if (!map || !frame) return;
    const grid = frame.grid ?? nominalGrid(field.product.grid!);
    const bounds = map.getBounds();
    this.level = levelFor(map.getZoom(), grid, this.level);
    this.wanted = tilesInView({ west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() }, this.level, grid);
    this.planned = false;
    map.triggerRepaint();

    const have = new Set([...frame.textures.keys(), ...frame.arrived.map(({ key }) => tileId(key))]);
    const tiles = this.wanted.filter((key) => !have.has(tileId(key)));
    const loading = tiles.map(tileId).join();
    if (tiles.length === 0 || loading === this.loading) return;
    this.cancel();
    this.loading = loading;
    this.send({ type: 'read', job: this.job, url: frame.file.url, sentinels: field.product.sentinels, tiles });
  }

  private readonly handleMove = () => {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      this.request();
    }, MOVE_MS);
  };

  private readonly handleReply = ({ data: reply }: MessageEvent<RadarReply>) => {
    const frame = this.next ?? this.shown;
    if (reply.job !== this.job || !frame) return;
    if (reply.type === 'tile') {
      frame.grid = reply.grid;
      frame.arrived.push({ key: reply.key, data: reply.data });
      this.map?.triggerRepaint();
      return;
    }
    this.loading = '';
    if (reply.type === 'done') {
      this.map?.triggerRepaint();
      return;
    }
    console.warn('[EdgeWARN] radar frame failed', reply.message);
    this.next = null;
    this.events.onFailed();
  };

  /** Everything on the graphics card is gone. The shared copy of the file is not, so this is quick. */
  private readonly handleRestored = () => {
    const file = (this.next ?? this.shown)?.file;
    this.program = null;
    this.buffer = null;
    this.shown = null;
    this.next = null;
    if (file) this.setFile(file);
  };

  private upload(gl: WebGL2RenderingContext): void {
    const frame = this.next ?? this.shown;
    if (!frame) return;
    for (const { key, data } of frame.arrived.splice(0)) {
      let texture: WebGLTexture | null = null;
      if (data) {
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
        // Whole-number textures cannot be smoothed by the card; the shader does it.
        for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, TILE_WIDTH, TILE_WIDTH, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, data);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      frame.textures.set(tileId(key), texture);
      this.planned = false;
    }
    if (frame === this.next && frame.grid && this.wanted.every((key) => frame.textures.has(tileId(key)))) {
      if (this.shown) this.free(gl, this.shown);
      else this.shownSince = performance.now();
      this.shown = frame;
      this.next = null;
      this.planned = false;
      this.events.onShown(frame.file);
    }
    this.trim(gl, frame);
  }

  private trim(gl: WebGL2RenderingContext, { textures }: Frame): void {
    if (textures.size <= MAX_TILES) return;
    const keep = new Set([...this.wanted, ...this.draws.map(({ tile }) => tile)].map(tileId));
    for (const [id, texture] of textures) {
      if (textures.size <= MAX_TILES) return;
      if (keep.has(id)) continue;
      gl.deleteTexture(texture);
      textures.delete(id);
    }
  }

  private free(gl: WebGL2RenderingContext, { textures }: Frame): void {
    for (const texture of textures.values()) gl.deleteTexture(texture);
  }

  /** Stops the running read, and moves to a new job number so its late replies are ignored. */
  private cancel(): void {
    if (this.loading) this.send({ type: 'cancel', job: this.job });
    this.loading = '';
    this.job = nextJob();
  }

  private send(request: RadarRequest): void {
    this.worker.postMessage(request);
  }
}

/** Shared by every layer, because one worker serves them all. */
let lastJob = 0;
const nextJob = () => (lastJob += 1);
