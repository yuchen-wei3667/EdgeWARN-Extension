import { browser } from '#imports';
import { Activity, CircleCheck, CircleX, Globe, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { normalizeServer, PUBLIC_SERVER } from '../../shared/links';
import { checkServer, type ServerCheck } from '../../shared/server';
import { setSettings, type Settings } from '../../shared/settings';
import { Section, Tile } from './Section';

/** Host access for that one address, port included. */
const access = (server: string) => ({ origins: [`${server}/*`] });

export function ServerSetting({ settings }: { settings: Settings }) {
  const { server } = settings;
  const [address, setAddress] = useState(server);
  const [error, setError] = useState('');
  const [check, setCheck] = useState<ServerCheck | 'running' | null>(null);

  async function save(input: string) {
    setError('');
    setCheck(null);
    const next = normalizeServer(input);
    if (!next) return setError('Enter a web address, like http://localhost:3000.');
    // The public site's access came with the install. Chrome only shows this prompt straight after a click.
    if (next !== PUBLIC_SERVER && !(await browser.permissions.request(access(next)))) {
      return setError(`EdgeWARN needs access to ${next} to use it.`);
    }
    await setSettings({ server: next });
    setAddress(next);
    // Give back access to the old address, which nothing uses now.
    if (server !== PUBLIC_SERVER && server !== next) void browser.permissions.remove(access(server));
    await test(next);
  }

  async function test(target: string) {
    setCheck('running');
    setCheck(await checkServer(target));
  }

  return (
    <Section title="EdgeWARN site" onSubmit={() => void save(address)} note="Links and notifications open this address.">
      <div className="row">
        <Tile icon={Globe} color="#5856d6" />
        <input
          type="text"
          inputMode="url"
          className="address"
          aria-label="Address that links and notifications open"
          value={address}
          spellCheck={false}
          onChange={({ target }) => setAddress(target.value)}
        />
        {address !== server && <button type="submit" className="button button-main">Save</button>}
      </div>
      <p className="row problem" role="alert">{error}</p>
      {server !== PUBLIC_SERVER && (
        <button type="button" className="row row-action" onClick={() => void save(PUBLIC_SERVER)}>
          <RotateCcw size={18} aria-hidden="true" />
          Use the public site
        </button>
      )}
      <button type="button" className="row row-action" disabled={check === 'running'} onClick={() => void test(server)}>
        <Activity size={18} aria-hidden="true" />
        {check === 'running' ? `Testing ${new URL(server).host}` : 'Test connection'}
      </button>
      <div role="status">
        {check && check !== 'running' && [check.website, check.core].map(({ ok, text }) => (
          <p key={text} className="row result" data-ok={ok}>
            {ok ? <CircleCheck size={20} aria-hidden="true" /> : <CircleX size={20} aria-hidden="true" />}
            {text}
          </p>
        ))}
      </div>
    </Section>
  );
}
