import { browser } from '#imports';
import { useState } from 'react';
import { normalizeServer, PUBLIC_SERVER } from '../../shared/links';
import { checkServer, type ServerCheck } from '../../shared/server';
import { setSettings, type Settings } from '../../shared/settings';
import { Section } from './Section';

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
    <Section title="EdgeWARN site" onSubmit={() => void save(address)}>
      <div className="with-button">
        <label className="field">
          Address that links and notifications open
          <input type="text" inputMode="url" value={address} spellCheck={false} onChange={({ target }) => setAddress(target.value)} />
        </label>
        <button type="submit" className="button button-main" disabled={address === server}>Save</button>
      </div>
      <p className="problem" role="alert">{error}</p>
      <div className="row">
        <button type="button" className="button" disabled={check === 'running'} onClick={() => void test(server)}>Test connection</button>
        {server !== PUBLIC_SERVER && (
          <button type="button" className="button" onClick={() => void save(PUBLIC_SERVER)}>Use the public site</button>
        )}
      </div>
      <div role="status">
        {check === 'running' && <p>Testing {new URL(server).host}</p>}
        {check && check !== 'running' && [check.website, check.core].map(({ ok, text }) => (
          <p key={text} className={ok ? 'good' : 'problem'}>{text}</p>
        ))}
      </div>
    </Section>
  );
}
