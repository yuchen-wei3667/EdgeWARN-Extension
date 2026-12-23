import { useState } from 'react';
import { describePoint, isOutsideNws, parseCoordinates, searchPlaces } from '../../shared/places';
import { setSettings, type SavedLocation, type Settings } from '../../shared/settings';
import { Section } from './Section';

const currentPosition = () =>
  new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 15_000 }));

export function LocationSetting({ settings }: { settings: Settings }) {
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<SavedLocation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /** Runs one lookup, showing the message `explain` gives if it fails. */
  async function attempt(work: () => Promise<void>, explain: (error: unknown) => string) {
    setBusy(true);
    setError('');
    setPlaces([]);
    try {
      await work();
    } catch (reason) {
      setError(explain(reason));
    } finally {
      setBusy(false);
    }
  }

  /** Saves a point once NWS confirms it covers it. A searched place keeps the name the user picked. */
  async function save(point: { lat: number; lon: number; name?: string }) {
    const described = await describePoint(point);
    await setSettings({ location: { ...described, name: point.name ?? described.name } });
    setQuery('');
  }

  const saveError = (reason: unknown) => isOutsideNws(reason)
    ? 'The National Weather Service doesn’t cover that point. EdgeWARN works in the United States and its territories.'
    : 'Can’t reach the National Weather Service to check that point. Try again in a minute.';

  function search() {
    const text = query.trim();
    if (!text) return;
    const point = parseCoordinates(text);
    if (point) return void attempt(() => save(point), saveError);
    void attempt(async () => {
      const found = await searchPlaces(settings.server, text);
      if (found.length === 0) setError(`No US places match “${text}”.`);
      setPlaces(found);
    }, () => 'Place search isn’t responding. You can enter coordinates instead, like 40.99, -73.82.');
  }

  function locate() {
    void attempt(async () => {
      const { coords } = await currentPosition();
      await save({ lat: Number(coords.latitude.toFixed(4)), lon: Number(coords.longitude.toFixed(4)) });
    }, (reason) => reason instanceof GeolocationPositionError
      ? 'The browser didn’t share your location. Search for a place instead.'
      : saveError(reason));
  }

  const { location } = settings;
  return (
    <Section title="Location" onSubmit={search}>
      {location && (
        <p className="current">
          {location.name} <span className="coordinates">{location.lat.toFixed(4)}, {location.lon.toFixed(4)}</span>
        </p>
      )}
      <div className="with-button">
        <label className="field">
          {location ? 'Change to a city, ZIP code or coordinates' : 'City, ZIP code or coordinates'}
          <input type="text" value={query} autoFocus={!location} spellCheck={false} onChange={({ target }) => setQuery(target.value)} />
        </label>
        <button type="submit" className="button button-main" disabled={busy}>Find</button>
      </div>
      {places.length > 0 && (
        <ul className="places" aria-label="Matching places">
          {places.map((place) => (
            <li key={`${place.lat},${place.lon}`}>
              <button type="button" onClick={() => void attempt(() => save(place), saveError)}>{place.name}</button>
            </li>
          ))}
        </ul>
      )}
      <p className="problem" role="alert">{error}</p>
      <button type="button" className="button" disabled={busy} onClick={locate}>Use my current location</button>
      <p className="help">
        Your location is saved in this browser. The National Weather Service receives it with each check, and the
        EdgeWARN site receives it when you open a link.
      </p>
    </Section>
  );
}
