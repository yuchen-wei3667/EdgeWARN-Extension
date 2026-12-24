import type { NWSAlertFeature } from '@edgewarn/web-utils/alerts';
import { fetchProbSevere, getMrmsProduct, MRMS_BUCKET_URL, parseProbSevereKey, probSevereDayPrefix, type ProbSevereSnapshot } from '@edgewarn/web-utils/mrms';
import { fetchWithTimeout, listS3Pages } from '@edgewarn/web-utils/net';
import { fetchFile, fileStamp, newestFile, openFile } from '../mrms/files';
import { readWindow, type Window } from '../mrms/window';
import { NEAR_KM, type Point, type StormInputs } from './evaluate';
import { DATA_MAX_AGE_MS } from './limits';

/** Room for storms that start inside `NEAR_KM` and reach past it. */
const WINDOW_KM = NEAR_KM + 50;
const HAIL = getMrmsProduct('MESH_00.50')!;
const WARNINGS_URL = `https://api.weather.gov/alerts/active?status=actual&event=${encodeURIComponent('Tornado Warning,Severe Thunderstorm Warning')}`;

/** The newest storm file young enough to use. Listing starts just before then, because a whole day is 700 files. */
async function fetchStorms(now: number): Promise<ProbSevereSnapshot> {
  const since = new Date(now - DATA_MAX_AGE_MS);
  const keys: string[] = [];
  for (const prefix of new Set([probSevereDayPrefix(since), probSevereDayPrefix(new Date(now))])) {
    const params = { prefix, 'start-after': `${prefix}MRMS_PROBSEVERE_${fileStamp(since.getTime()).replace('-', '_')}` };
    await listS3Pages(MRMS_BUCKET_URL, params, { fetcher: fetchFile, label: 'ProbSevere' }, ({ objects }) =>
      keys.push(...objects.map(({ key }) => key).filter((key) => parseProbSevereKey(key))));
  }
  const newest = keys.sort().at(-1);
  if (!newest) throw new Error('No recent ProbSevere file');
  return fetchProbSevere(newest, { fetcher: fetchFile });
}

async function fetchHail(location: Point, now: number): Promise<Window> {
  const file = await newestFile(HAIL.id, now, DATA_MAX_AGE_MS);
  if (!file) throw new Error('No recent hail file');
  return readWindow(await openFile(file.url), location, WINDOW_KM, HAIL.sentinels);
}

async function fetchWarnings(): Promise<NWSAlertFeature[]> {
  const response = await fetchWithTimeout(WARNINGS_URL, { headers: { Accept: 'application/geo+json' } });
  if (!response.ok) throw new Error(`NWS warnings request failed (${response.status})`);
  const { features } = (await response.json()) as { features: NWSAlertFeature[] };
  return features.filter(({ properties }) => properties.messageType !== 'Cancel');
}

/** Reads all three inputs. One that fails is null, and the forecast decides what it can still say. */
export async function fetchStormInputs(location: Point, now: number): Promise<StormInputs> {
  const orNull = <T>(work: Promise<T>) => work.catch((error: unknown) => {
    console.warn('[EdgeWARN] storm forecast input failed', error);
    return null;
  });
  const [storms, mesh, warnings] = await Promise.all([
    orNull(fetchStorms(now)),
    orNull(fetchHail(location, now)),
    orNull(fetchWarnings()),
  ]);
  return { storms, mesh, warnings };
}
