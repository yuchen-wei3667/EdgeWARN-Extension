import { TILE_SIZE, type Grid, type TileKey } from './tiles';

/** From the website's MRMS layer (`mrmsGeometry.ts`): which tiles a view needs, and where each one is drawn. */

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A rectangle of grid cells, edges at half steps. */
interface CellRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Draw {
  tile: TileKey;
  rect: CellRect;
}

const mercatorX = (lon: number) => (lon + 180) / 360;
const mercatorY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

/** The four products share one area at 0.01 or 0.005 degrees. Used to pick tiles before the file's own grid is known. */
export function nominalGrid({ ni, nj, di }: { ni: number; nj: number; di: number }): Pick<Grid, 'ni' | 'nj' | 'lat1' | 'lon1' | 'di' | 'dj'> {
  return { ni, nj, lat1: 55 - di / 2, lon1: -130 + di / 2, di, dj: di };
}
type Area = ReturnType<typeof nominalGrid>;

/** The coarsest level: about 900 texels across the whole country. */
export const topLevel = ({ di }: { di: number }) => (di < 0.0075 ? 4 : 3);

/** The finest level whose texels are at least one pixel on screen. `previous` stops small zooms from flipping between two. */
export function levelFor(zoom: number, grid: Area, previous: number | null): number {
  const ideal = -Math.log2((grid.di * 512 * 2 ** zoom) / 360);
  const level = previous !== null && ideal > previous - 1.25 && ideal <= previous + 0.25 ? previous : Math.ceil(ideal);
  return Math.max(0, Math.min(topLevel(grid), level));
}

/** The tiles in view and one more all round, for panning. */
export function tilesInView({ west, south, east, north }: Bounds, level: number, { ni, nj, lat1, lon1, di, dj }: Area): TileKey[] {
  const span = TILE_SIZE * 2 ** level;
  const first = (cell: number) => Math.max(0, Math.floor((cell + 0.5) / span) - 1);
  const last = (cell: number, count: number) => Math.min(Math.ceil(count / span) - 1, Math.floor((cell + 0.5) / span) + 1);
  const tiles: TileKey[] = [];
  for (let ty = first((lat1 - north) / dj); ty <= last((lat1 - south) / dj, nj); ty += 1) {
    for (let tx = first((west - lon1) / di); tx <= last((east - lon1) / di, ni); tx += 1) tiles.push({ level, tx, ty });
  }
  return tiles;
}

function cellRect({ level, tx, ty }: TileKey, { ni, nj }: Area): CellRect | null {
  const span = TILE_SIZE * 2 ** level;
  const rect = { x0: tx * span - 0.5, y0: ty * span - 0.5, x1: Math.min((tx + 1) * span, ni) - 0.5, y1: Math.min((ty + 1) * span, nj) - 0.5 };
  return rect.x1 > rect.x0 && rect.y1 > rect.y0 ? rect : null;
}

/** The rectangle's corners as a triangle strip, in MapLibre's 0-to-1 map coordinates. */
export function corners({ x0, y0, x1, y1 }: CellRect, { lat1, lon1, di, dj }: Area): number[] {
  const west = mercatorX(lon1 + x0 * di);
  const east = mercatorX(lon1 + x1 * di);
  const north = mercatorY(lat1 - y0 * dj);
  const south = mercatorY(lat1 - y1 * dj);
  return [west, south, east, south, west, north, east, north];
}

/**
 * What to draw for each wanted tile, with no overlaps: the tile if it is ready, else the part of a coarser one that covers
 * it, else the finer ones inside it. So zooming never opens a hole.
 */
export function planDraws(wanted: TileKey[], isReady: (key: TileKey) => boolean, grid: Area): Draw[] {
  const draws: Draw[] = [];
  const drawFiner = ({ level, tx, ty }: TileKey) => {
    if (level === 0) return;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const tile = { level: level - 1, tx: tx * 2 + dx, ty: ty * 2 + dy };
      const rect = cellRect(tile, grid);
      if (!rect) continue;
      if (isReady(tile)) draws.push({ tile, rect });
      else drawFiner(tile);
    }
  };
  for (const slot of wanted) {
    const rect = cellRect(slot, grid);
    if (!rect) continue;
    let tile: TileKey | undefined = slot;
    while (tile && !isReady(tile)) {
      tile = tile.level < topLevel(grid) ? { level: tile.level + 1, tx: tile.tx >> 1, ty: tile.ty >> 1 } : undefined;
    }
    if (tile) draws.push({ tile, rect });
    else drawFiner(slot);
  }
  return draws;
}
