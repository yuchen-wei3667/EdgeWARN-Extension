import { fetchWithTimeout } from '@edgewarn/web-utils/net';
import { timestampToMs } from '@edgewarn/web-utils/time';

/** Core writes a storm snapshot about every 2 minutes. */
const SNAPSHOT_OLD_MS = 15 * 60 * 1000;
const TIMEOUT_MS = 10_000;

export interface ServerCheck {
  website: { ok: boolean; text: string };
  core: { ok: boolean; text: string };
}

const get = (url: string) => fetchWithTimeout(url, { cache: 'no-store', timeoutMs: TIMEOUT_MS });

async function checkWebsite(server: string): Promise<ServerCheck['website']> {
  try {
    const response = await get(`${server}/api/health`);
    if (response.ok) return { ok: true, text: 'The website is responding.' };
    return { ok: false, text: `The website answered with error ${response.status}.` };
  } catch {
    return { ok: false, text: 'The website isn’t responding.' };
  }
}

async function checkCore(server: string, now: number): Promise<ServerCheck['core']> {
  try {
    const response = await get(`${server}/edgewarn-api/api/v3/storm-snapshots?limit=1`);
    if (response.headers.get('x-edgewarn-core') === 'not-configured') {
      return { ok: false, text: 'This site isn’t set up to use EdgeWARN-Core.' };
    }
    if (!response.ok) return { ok: false, text: 'EdgeWARN-Core isn’t responding.' };
    const { data } = (await response.json()) as { data: string[] };
    const latest = data[0] ? timestampToMs(data[0]) : null;
    if (latest === null) return { ok: false, text: 'EdgeWARN-Core has no storm snapshots yet.' };
    const minutes = Math.max(0, Math.round((now - latest) / 60_000));
    const age = minutes < 120 ? `${minutes} min` : `${Math.round(minutes / 60)} hours`;
    return { ok: minutes * 60_000 <= SNAPSHOT_OLD_MS, text: `EdgeWARN-Core’s latest storm snapshot is ${age} old.` };
  } catch {
    return { ok: false, text: 'EdgeWARN-Core isn’t responding.' };
  }
}

/** Checks the site and its storm data separately: links work without Core, but the map then has no storm cells. */
export async function checkServer(server: string): Promise<ServerCheck> {
  const [website, core] = await Promise.all([checkWebsite(server), checkCore(server, Date.now())]);
  return { website, core };
}
