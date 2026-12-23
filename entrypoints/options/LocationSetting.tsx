import { LoaderCircle, MapPin, Navigation, Search } from 'lucide-react';
import { useState } from 'react';
import { describePoint, isOutsideNws, parseCoordinates, searchPlaces } from '../../shared/places';
import { setSettings, type SavedLocation, type Settings } from '../../shared/settings';
import { Section, Tile } from './Section';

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
    <Section
      title="Location"
      onSubmit={search}
      note="Your location is saved in this browser. The National Weather Service receives it with each check, and the EdgeWARN site receives it when you open a link."
    >
      {location && (
        <div className="row">
          <Tile icon={MapPin} color="#0071e3" />
          <p className="row-text">
            {location.name}
            <small>{location.lat.toFixed(4)}, {location.lon.toFixed(4)}</small>
          </p>
        </div>
      )}
      <div className="row row-search">
        <label className="search">
          {busy ? <LoaderCircle className="spinner" size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
          <input
            type="text"
            aria-label={location ? 'Change to a city, ZIP code or coordinates' : 'City, ZIP code or coordinates'}
            placeholder="City, ZIP code or coordinates"
            value={query}
            autoFocus={!location}
            spellCheck={false}
            onChange={({ target }) => setQuery(target.value)}
          />
        </label>
        <button type="submit" className="button button-main" disabled={busy || !query.trim()}>Find</button>
      </div>
      <p className="row problem" role="alert">{error}</p>
      {places.length > 0 && (
        <ul className="places" aria-label="Matching places">
          {places.map((place) => (
            <li key={`${place.lat},${place.lon}`}>
              <button type="button" className="row" onClick={() => void attempt(() => save(place), saveError)}>
                <MapPin size={18} aria-hidden="true" />
                <span className="row-text">{place.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="row row-action" disabled={busy} onClick={locate}>
        <Navigation size={18} aria-hidden="true" />
        Use my current location
      </button>
    </Section>
  );
}
