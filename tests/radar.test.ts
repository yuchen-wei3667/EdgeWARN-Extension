import type { GridInfo } from '@edgewarn/web-utils/grib2';
import { describe, expect, it } from 'vitest';
import { levelFor, nominalGrid, planDraws, tilesInView } from '../entrypoints/newtab/radar/geometry';
import { TILE_SIZE, TILE_WIDTH, TileSink, tileId, type Tile } from '../entrypoints/newtab/radar/tiles';
import { radarUrl, stormUrl } from '../shared/links';
import { RADAR_FIELDS } from '../shared/mrms/fields';
import { fileStamp } from '../shared/mrms/files';

/** Values are packed as themselves plus 10, so -10 packs to 0. */
const grid = { ni: 1200, nj: 700, lat1: 50, lon1: 250, di: 0.01, dj: 0.01, R: -10, E: 0, D: 0, nbits: 16, scanMode: 0 } as GridInfo;
const NO_DATA = -10;

function decode(keys: { level: number; tx: number; ty: number }[], value: (x: number, y: number) => number) {
  const tiles = new Map<string, Tile>();
  const sink = new TileSink(keys, [NO_DATA, -999], (tile) => tiles.set(tileId(tile.key), tile));
  let signal = sink.begin(grid);
  const row = new Uint16Array(grid.ni);
  let read = 0;
  for (; read < grid.nj && signal !== 'stop'; read += 1) {
    for (let x = 0; x < grid.ni; x += 1) row[x] = value(x, read) + 10;
    signal = sink.row(read, row);
  }
  sink.finish();
  /** The value at a texel, null for no data. The halo makes texel 0 the second one. */
  const at = (id: string, x: number, y: number) => {
    const code = tiles.get(id)!.data![(y + 1) * TILE_WIDTH + x + 1]!;
    return code === 0 ? null : code - 1 - 10;
  };
  return { tiles, at, read };
}

describe('TileSink', () => {
  it('copies cells at full detail, with a halo from the next tile', () => {
    const { at } = decode([{ level: 0, tx: 0, ty: 0 }, { level: 0, tx: 1, ty: 0 }], (x, y) => (x + y) % 50);
    expect(at('0/0/0', 5, 7)).toBe(12);
    expect(at('0/0/0', TILE_SIZE, 0)).toBe(TILE_SIZE % 50);
    expect(at('0/1/0', -1, 3)).toBe((TILE_SIZE - 1 + 3) % 50);
    expect(at('0/0/0', -1, 0)).toBeNull();
  });

  it('keeps the highest value in a coarse cell, and ignores no data', () => {
    const { at } = decode([{ level: 2, tx: 0, ty: 0 }], (x, y) => (x === 6 && y === 5 ? 62 : x < 4 ? NO_DATA : 20));
    expect(at('2/0/0', 1, 1)).toBe(62);
    expect(at('2/0/0', 2, 1)).toBe(20);
    expect(at('2/0/0', 0, 0)).toBeNull();
    // The last row of cells is a partial block: 700 / 4 = 175.
    expect(at('2/0/0', 10, 174)).toBe(20);
  });

  it('sends nothing for empty tiles, and stops after the last wanted row', () => {
    const { tiles, read } = decode([{ level: 0, tx: 0, ty: 0 }, { level: 0, tx: 9, ty: 0 }], () => NO_DATA);
    expect(tiles.get('0/0/0')!.data).toBeNull();
    expect(tiles.get('0/9/0')!.data).toBeNull();
    expect(read).toBe(TILE_SIZE + 1);
  });
});

describe('radar geometry', () => {
  const area = nominalGrid({ ni: 7000, nj: 3500, di: 0.01 });

  it('uses coarser tiles as the map zooms out, without flipping at a boundary', () => {
    expect([3, 5, 7, 9, 12].map((zoom) => levelFor(zoom, area, null))).toEqual([3, 2, 0, 0, 0]);
    const level = levelFor(5.6, area, null);
    expect(levelFor(5.6 + 0.2, area, level)).toBe(level);
  });

  it('stays inside the grid', () => {
    expect(tilesInView({ west: -170, east: -140, south: 60, north: 70 }, 0, area)).toEqual([]);
    const all = tilesInView({ west: -180, east: 0, south: 0, north: 80 }, 3, area);
    expect(all.map(tileId)).toEqual(['3/0/0', '3/1/0']);
  });

  it('covers a missing tile with a coarser one, or finer ones', () => {
    const wanted = [{ level: 1, tx: 1, ty: 1 }];
    const plan = (...ready: string[]) => planDraws(wanted, (key) => ready.includes(tileId(key)), area).map(({ tile }) => tileId(tile));
    expect(plan('1/1/1', '2/0/0')).toEqual(['1/1/1']);
    expect(plan('2/0/0')).toEqual(['2/0/0']);
    expect(plan('0/2/2', '0/3/3')).toEqual(['0/2/2', '0/3/3']);
    expect(plan()).toEqual([]);
  });
});

it('has the four products, and links to the full map with the same one', () => {
  expect(RADAR_FIELDS.map(({ product }) => product?.id)).toEqual([
    'MergedReflectivityQCComposite_00.50', 'PrecipRate_00.00', 'RotationTrack60min_00.50', 'MESH_Max_60min_00.50',
  ]);
  expect(radarUrl('https://e.com', 'PrecipRate_00.00', { lat: 40, lon: -74.12345, zoom: 7.25 })).toBe('https://e.com/interactive-map?lat=40.0000&lon=-74.1235&zoom=7.3&mrms=PrecipRate_00.00');
  expect(stormUrl('https://e.com', { lat: 40, lon: -74 })).toBe('https://e.com/interactive-map?lat=40.0000&lon=-74.0000&zoom=9&layers=cells');
  expect(fileStamp(Date.parse('2026-05-20T01:02:03Z'))).toBe('20260520-010203');
});
