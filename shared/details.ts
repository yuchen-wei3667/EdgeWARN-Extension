import { pointInGeometry } from '@edgewarn/web-utils/geo';
import { getMrmsProduct, LIGHTNING_PRODUCTS, lightningIsFresh, sampleLightning, type LightningReading } from '@edgewarn/web-utils/mrms';
import { fetchSPCOutlook } from '@edgewarn/web-utils/net';
import { hasRadar, newestFile, openFile } from './mrms/files';
import { readWindow } from './mrms/window';

/** What only the Detailed level shows. The worker fetches it when a page at that level asks. */
export interface Details {
  lat: number;
  lon: number;
  fetchedAt: number;
  /** Null when no recent lightning data could be read. */
  lightning: Lightning | null;
  /** Null when the outlook could not be read. */
  outlook: Outlook | null;
}

export interface Lightning {
  /** Distance to the nearest lightning in the last 15 minutes, or null when there was none within `LIGHTNING_MILES`. */
  miles: number | null;
  time: number;
}

export interface Outlook {
  /** The SPC category, such as "Slight risk". */
  risk: string;
}

export const LIGHTNING_MILES = 25;
const LIGHTNING_KM = 45;

type Point = { lat: number; lon: number };

async function fetchLightning(location: Point, now: number): Promise<Lightning> {
  const { id, stage, maxAgeMs } = LIGHTNING_PRODUCTS.find((product) => product.stage === 'activity15')!;
  const file = await newestFile(id, now, maxAgeMs);
  if (!file) throw new Error('No recent lightning file');
  const { grid, rows, cols, data } = await readWindow(await openFile(file.url), location, LIGHTNING_KM, getMrmsProduct(id)?.sentinels ?? [-999]);
  const reading: LightningReading = sampleLightning(stage, location, { grid, rows, cols, data: data.buffer as ArrayBuffer });
  if (!lightningIsFresh(reading, now)) throw new Error('Lightning data is old');
  return { miles: reading.distanceMiles, time: reading.issuedAtMs };
}

/** SPC's labels, lowest first. The areas overlap, so the last match is the highest risk. */
const RISKS: [label: string, risk: string][] = [
  ['TSTM', 'Thunder only'],
  ['MRGL', 'Marginal risk'],
  ['SLGT', 'Slight risk'],
  ['ENH', 'Enhanced risk'],
  ['MDT', 'Moderate risk'],
  ['HIGH', 'High risk'],
];

export function outlookAt({ lat, lon }: Point, areas: GeoJSON.FeatureCollection, now: number): Outlook {
  if (areas.features.some(({ properties }) => Date.parse(properties?.EXPIRE_ISO) <= now)) throw new Error('The outlook has expired');
  const labels = areas.features
    .filter(({ geometry }) => geometry && pointInGeometry(lat, lon, geometry as Parameters<typeof pointInGeometry>[2]))
    .map(({ properties }) => String(properties?.LABEL));
  return { risk: RISKS.findLast(([label]) => labels.includes(label))?.[1] ?? 'None' };
}

export async function fetchDetails(location: Point): Promise<Details> {
  const now = Date.now();
  const orNull = <T>(work: Promise<T>) => work.catch((error: unknown) => {
    console.warn('[EdgeWARN] detail request failed', error);
    return null;
  });
  // Outside the lower 48 neither source has data, and an empty answer would read as "none".
  const [lightning, outlook] = hasRadar(location)
    ? await Promise.all([
        orNull(fetchLightning(location, now)),
        orNull(fetchSPCOutlook(1).then((areas) => outlookAt(location, areas, now))),
      ])
    : [null, null];
  return { lat: location.lat, lon: location.lon, fetchedAt: now, lightning, outlook };
}
