import { decodeGrib2, packedOf, physicalOf, type GridInfo, type PackedRow, type RowSink, type SinkSignal } from '@edgewarn/web-utils/grib2';

/** A rectangle of one MRMS file, in physical values. NaN is no data. */
export interface Window {
  grid: GridInfo;
  rows: [number, number];
  cols: [number, number];
  data: Float32Array;
}

export const westLongitude = (lon: number) => (lon > 180 ? lon - 360 : lon);

class WindowSink implements RowSink {
  window: Window | null = null;
  private missing: number[] = [];

  constructor(private readonly center: { lat: number; lon: number }, private readonly km: number, private readonly sentinels: number[]) {}

  begin(grid: GridInfo): SinkSignal {
    if (grid.scanMode !== 0) throw new Error(`Unsupported scan mode ${grid.scanMode}`);
    const { lat, lon } = this.center;
    const dLat = this.km / 111.2;
    const dLon = dLat / Math.cos((lat * Math.PI) / 180);
    const row = (value: number) => Math.min(grid.nj - 1, Math.max(0, Math.round((grid.lat1 - value) / grid.dj)));
    const col = (value: number) => Math.min(grid.ni - 1, Math.max(0, Math.round((value - westLongitude(grid.lon1)) / grid.di)));
    const rows: [number, number] = [row(lat + dLat), row(lat - dLat)];
    const cols: [number, number] = [col(lon - dLon), col(lon + dLon)];
    this.missing = this.sentinels.flatMap((value) => packedOf(value, grid) ?? []);
    this.window = { grid, rows, cols, data: new Float32Array((rows[1] - rows[0] + 1) * (cols[1] - cols[0] + 1)).fill(NaN) };
  }

  row(y: number, packed: PackedRow): SinkSignal {
    const { rows, cols, data, grid } = this.window!;
    if (y < rows[0]) return;
    const base = (y - rows[0]) * (cols[1] - cols[0] + 1) - cols[0];
    for (let x = cols[0]; x <= cols[1]; x += 1) {
      const value = packed[x]!;
      if (!this.missing.includes(value)) data[base + x] = physicalOf(value, grid);
    }
    return y === rows[1] ? 'stop' : undefined;
  }

  finish({ rowsRead }: { rowsRead: number }) {
    if (!this.window || rowsRead <= this.window.rows[1]) throw new Error('MRMS file ended early');
  }
}

/** Reads the part of a file within `km` of a point, and stops downloading after its last row. */
export async function readWindow(
  body: ReadableStream<Uint8Array>,
  center: { lat: number; lon: number },
  km: number,
  sentinels: number[],
  signal?: AbortSignal,
): Promise<Window> {
  const sink = new WindowSink(center, km, sentinels);
  await decodeGrib2(body, { mode: 'mrms', sink, signal });
  return sink.window!;
}
