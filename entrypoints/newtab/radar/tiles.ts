import { packedOf, type GridInfo, type PackedRow, type RowSink, type SinkSignal } from '@edgewarn/web-utils/grib2';

/** Texels along a tile's side, before the halo. */
export const TILE_SIZE = 512;
/** Texels copied from each neighbour, so smoothing never needs a second texture. */
const HALO = 1;
export const TILE_WIDTH = TILE_SIZE + 2 * HALO;

/** One square of the picture. At level L a texel covers 2^L by 2^L grid cells and holds the highest of them. */
export interface TileKey {
  level: number;
  tx: number;
  ty: number;
}

export const tileId = ({ level, tx, ty }: TileKey) => `${level}/${tx}/${ty}`;

/** The file's own grid and number packing: value = (R + X * 2^E) / 10^D. */
export type Grid = Pick<GridInfo, 'ni' | 'nj' | 'lat1' | 'lon1' | 'di' | 'dj' | 'R' | 'E' | 'D'>;

/** Codes: 0 is no data, and c above 0 is the packed number c - 1. Null `data` is a tile with nothing to draw. */
export interface Tile {
  key: TileKey;
  data: Uint16Array | null;
}

interface Pending {
  key: TileKey;
  /** Grid cells along a texel's side. */
  span: number;
  firstRow: number;
  lastRow: number;
  data: Uint16Array;
  /** Highest code so far in each texel of the current row. */
  highest: Uint16Array;
  empty: boolean;
}

/**
 * Collects the wanted tiles as the file's rows stream past, holding only those tiles in memory. A simpler version of the
 * website's TileSink: these four fields all take the highest value, and their packed numbers fit in 16 bits.
 */
export class TileSink implements RowSink {
  private grid!: GridInfo;
  private pending: Pending[] = [];
  private missing = new Set<number>();
  /** Packed numbers up to this one may mean "no data"; most values are above it, which saves the lookup. */
  private highestMissing = -1;

  constructor(
    private readonly wanted: TileKey[],
    private readonly sentinels: number[],
    private readonly onTile: (tile: Tile, grid: Grid) => void,
  ) {}

  begin(grid: GridInfo): SinkSignal {
    if (grid.nbits > 16 || grid.scanMode !== 0) throw new Error('Unsupported radar file');
    this.grid = grid;
    this.missing = new Set(this.sentinels.flatMap((value) => packedOf(value, grid) ?? []));
    this.highestMissing = Math.max(-1, ...this.missing);
    for (const key of this.wanted) {
      const span = 2 ** key.level;
      const firstRow = Math.max(0, (key.ty * TILE_SIZE - HALO) * span);
      const lastRow = Math.min(grid.nj, ((key.ty + 1) * TILE_SIZE + HALO) * span) - 1;
      if (firstRow > lastRow || key.tx * TILE_SIZE * span >= grid.ni) this.onTile({ key, data: null }, grid);
      else this.pending.push({ key, span, firstRow, lastRow, data: new Uint16Array(TILE_WIDTH ** 2), highest: new Uint16Array(TILE_WIDTH), empty: true });
    }
    return this.pending.length === 0 ? 'stop' : undefined;
  }

  row(y: number, packed: PackedRow): SinkSignal {
    for (const tile of this.pending) if (y >= tile.firstRow && y <= tile.lastRow) this.collect(tile, y, packed);
    this.pending = this.pending.filter((tile) => {
      if (tile.lastRow !== y) return true;
      this.onTile({ key: tile.key, data: tile.empty ? null : tile.data }, this.grid);
      return false;
    });
    return this.pending.length === 0 ? 'stop' : undefined;
  }

  finish() {
    if (this.pending.length > 0) throw new Error('Radar file ended early');
  }

  private collect(tile: Pending, y: number, packed: PackedRow) {
    const { key, span, data, highest } = tile;
    const { missing, highestMissing, grid } = this;
    for (let i = 0; i < TILE_WIDTH; i += 1) {
      const start = (key.tx * TILE_SIZE + i - HALO) * span;
      let best = highest[i]!;
      for (let x = Math.max(0, start), end = Math.min(grid.ni, start + span); x < end; x += 1) {
        const value = packed[x]!;
        if (value >= best && (value > highestMissing || !missing.has(value))) best = value + 1;
      }
      highest[i] = best;
    }
    if (y % span !== span - 1 && y !== grid.nj - 1) return;
    const row = Math.floor(y / span) - key.ty * TILE_SIZE + HALO;
    data.set(highest, row * TILE_WIDTH);
    tile.empty &&= highest.every((code) => code === 0);
    highest.fill(0);
  }
}
