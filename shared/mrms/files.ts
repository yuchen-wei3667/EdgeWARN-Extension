import { listNew, mrmsUrl, timestampToDate } from '@edgewarn/web-utils/mrms';
import { fetchWithTimeout } from '@edgewarn/web-utils/net';

/** NOAA files never change, and the copies worth keeping are kept by hand, so Chrome's own cache is skipped. */
export const fetchFile: typeof fetch = (input, init) =>
  fetchWithTimeout(input as string, { ...init, signal: init?.signal ?? undefined, cache: 'no-store', timeoutMs: 20_000 });

/** Whether a point is on the grid of NOAA's radar mosaic, which covers the contiguous United States only. */
export const hasRadar = ({ lat, lon }: { lat: number; lon: number }) => lat > 20 && lat < 55 && lon > -130 && lon < -60;

/** `YYYYMMDD-HHMMSS`, as NOAA names its files. */
export const fileStamp = (time: number) => new Date(time).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/** The newest file of a product from the last `withinMs`, or null. */
export async function newestFile(productId: string, now: number, withinMs: number): Promise<{ stamp: string; time: number; url: string } | null> {
  const stamp = (await listNew(productId, fileStamp(now - withinMs), new Date(now), { fetcher: fetchFile })).at(-1);
  return stamp ? { stamp, time: timestampToDate(stamp).getTime(), url: mrmsUrl(productId, stamp) } : null;
}

export async function openFile(url: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const response = await fetchFile(url, { signal });
  if (!response.ok || !response.body) throw new Error(`MRMS request failed (${response.status})`);
  return response.body;
}
