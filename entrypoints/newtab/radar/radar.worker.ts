import { decodeGrib2 } from '@edgewarn/web-utils/grib2';
import { openFile } from '../../../shared/mrms/files';
import { TileSink, type Grid, type Tile, type TileKey } from './tiles';

export type RadarRequest =
  | { type: 'read'; job: number; url: string; sentinels: number[]; tiles: TileKey[] }
  | { type: 'cancel'; job: number };

export type RadarReply =
  | ({ type: 'tile'; job: number; grid: Grid } & Tile)
  | { type: 'done'; job: number }
  | { type: 'failed'; job: number; message: string };

const CACHE = 'radar-1';
const scope = self as unknown as { postMessage(message: RadarReply, transfer?: Transferable[]): void };
const jobs = new Map<number, AbortController>();

/**
 * The file from the copy all tabs share, or from NOAA. The lock makes a second tab wait for the first one's download
 * instead of starting its own. Decoding starts while the file still arrives.
 */
function openShared(url: string): Promise<ReadableStream<Uint8Array>> {
  return new Promise((resolve, reject) => {
    void navigator.locks.request(url, async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(url);
      if (saved?.body) return resolve(saved.body);
      const [decoding, saving] = (await openFile(url)).tee();
      resolve(decoding);
      await cache.put(url, new Response(saving));
      // One frame a field is enough: the newest.
      const folder = url.slice(0, url.lastIndexOf('/', url.lastIndexOf('/') - 1) + 1);
      for (const { url: other } of await cache.keys()) if (other.startsWith(folder) && other < url) await cache.delete(other);
    }).catch(reject);
  });
}

self.onmessage = async ({ data: request }: MessageEvent<RadarRequest>) => {
  const { job } = request;
  if (request.type === 'cancel') return jobs.get(job)?.abort();
  const abort = new AbortController();
  jobs.set(job, abort);
  try {
    const body = await openShared(request.url);
    const sink = new TileSink(request.tiles, request.sentinels, ({ key, data }, { ni, nj, lat1, lon1, di, dj, R, E, D }) => {
      if (abort.signal.aborted) return;
      const grid = { ni, nj, lat1, lon1: lon1 > 180 ? lon1 - 360 : lon1, di, dj, R, E, D };
      scope.postMessage({ type: 'tile', job, grid, key, data }, data ? [data.buffer] : []);
    });
    await decodeGrib2(body, { mode: 'mrms', sink, signal: abort.signal });
    scope.postMessage({ type: 'done', job });
  } catch (error) {
    if (!abort.signal.aborted) scope.postMessage({ type: 'failed', job, message: String(error) });
  } finally {
    jobs.delete(job);
  }
};
