import { colormapStops } from '@edgewarn/web-utils/colormap';
import { Map as MapLibreMap, Marker, setWorkerUrl, type LayerSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useVisible } from '../../../shared/hooks';
import { radarUrl } from '../../../shared/links';
import { RADAR_FIELDS, radarField, type RadarFieldInfo } from '../../../shared/mrms/fields';
import { newestFile } from '../../../shared/mrms/files';
import { timeText } from '../../../shared/saved';
import { Segmented } from '../../../shared/Segmented';
import { setSettings, type Settings } from '../../../shared/settings';
import type { Units } from '../../../shared/units';
import './radar.css';
import { RadarLayer, type RadarFile } from './RadarLayer';

// The worker ships with the extension: Chrome blocks code from other sites.
setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const LOWER_48 = { lat: 38.5, lon: -96 };
const HOME_ZOOM = 7;
const COUNTRY_ZOOM = 3.6;
const START_TIMEOUT_MS = 20_000;
const LOOK_BACK_MS = 2 * 60 * 60_000;
const CHECK_MS = 60_000;
const OLD_MS = 10 * 60_000;

interface Camera {
  lat: number;
  lon: number;
  zoom: number;
}

const cameraOf = (map: MapLibreMap): Camera => ({ lat: map.getCenter().lat, lon: map.getCenter().lng, zoom: map.getZoom() });

export default function RadarView({ settings, now, onProblem }: { settings: Settings; now: number; onProblem: (problem: string) => void }) {
  const { location, server, units } = settings;
  const field = radarField(settings.radarField);
  const home: Camera = location ? { ...location, zoom: HOME_ZOOM } : { ...LOWER_48, zoom: COUNTRY_ZOOM };
  const { container, map, camera } = useMap(home, location !== null, onProblem);
  const { file, failed } = useRadar(map, field);

  return (
    <>
      <div ref={container} className="radar-map" data-ready={map ? true : undefined} />
      <div className="radar">
        <div className="radar-panel glass">
          <Segmented label="Radar field" options={RADAR_FIELDS} value={field.value} onChange={(value) => void setSettings({ radarField: value })} />
          <Legend field={field} units={units} />
          <FrameAge file={file} failed={failed} now={now} />
        </div>
        <a className="full-map glass" href={radarUrl(server, field.product.id, camera ?? home)}>Open full map</a>
        <div className="map-buttons glass">
          <button type="button" aria-label="Zoom in" onClick={() => map?.zoomIn()}><Glyph path="M12 5v14M5 12h14" /></button>
          <button type="button" aria-label="Zoom out" onClick={() => map?.zoomOut()}><Glyph path="M5 12h14" /></button>
          <button type="button" aria-label={location ? `Center on ${location.name}` : 'Show the whole country'} onClick={() => map?.easeTo({ center: [home.lon, home.lat], zoom: home.zoom, duration: 500 })}>
            <Glyph path="M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z" />
          </button>
        </div>
        <p className="credit">
          Radar: NOAA MRMS. Map: <a href="https://openfreemap.org">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/">© OpenMapTiles</a>,{' '}
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
        </p>
      </div>
    </>
  );
}

function Glyph({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d={path} /></svg>;
}

/** The basemap's layers that stay on top of the radar. */
const ABOVE_RADAR = ['coast', 'transportation_name', 'boundary', 'place'];
const sourceLayer = (layer: LayerSpecification) => ('source-layer' in layer && layer['source-layer']) || layer.id;

/** The basemap is drawn for a dark, empty map. Radar is bright, so names turn white and borders and coasts light. */
function readOverRadar(map: MapLibreMap) {
  const { layers } = map.getStyle();
  const water = layers.find((layer) => layer.type === 'fill' && layer['source-layer'] === 'water');
  if (water?.type === 'fill') {
    map.addLayer({
      id: 'coast', type: 'line', source: water.source, 'source-layer': 'water', filter: water.filter,
      paint: { 'line-color': '#94a3b8', 'line-opacity': 0.65, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.5, 8, 1.25] },
    }, layers.find((layer) => ABOVE_RADAR.includes(sourceLayer(layer)))?.id);
  }
  for (const layer of layers) {
    if (layer.type === 'line' && layer['source-layer'] === 'boundary') {
      map.setPaintProperty(layer.id, 'line-color', '#e2e8f0');
      map.setPaintProperty(layer.id, 'line-opacity', 0.75);
    } else if (layer.type === 'symbol' && ABOVE_RADAR.includes(sourceLayer(layer))) {
      map.setPaintProperty(layer.id, 'text-color', '#fff');
      map.setPaintProperty(layer.id, 'text-halo-color', 'rgba(10, 22, 40, 0.9)');
      map.setPaintProperty(layer.id, 'text-halo-width', 1.5);
      map.setPaintProperty(layer.id, 'text-halo-blur', 0.5);
    }
  }
}

/** The map, once its style has loaded. `onProblem` runs if it never does. */
function useMap(home: Camera, marked: boolean, onProblem: (problem: string) => void) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [camera, setCamera] = useState<Camera | null>(null);
  const { lat, lon, zoom } = home;

  useEffect(() => {
    let made: MapLibreMap;
    try {
      made = new MapLibreMap({
        container: container.current!,
        style: STYLE_URL,
        center: [lon, lat],
        zoom,
        minZoom: 3,
        maxZoom: 12,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch (error) {
      console.error('[EdgeWARN] map failed to start', error);
      onProblem('Radar needs WebGL 2, which this browser has turned off or doesn’t support.');
      return;
    }
    made.touchZoomRotate.disableRotation();
    made.keyboard.disableRotation();
    if (marked) new Marker({ element: Object.assign(document.createElement('div'), { className: 'home-marker' }) }).setLngLat([lon, lat]).addTo(made);

    const timer = setTimeout(() => onProblem('The radar map took too long to load.'), START_TIMEOUT_MS);
    let started = false;
    made.once('style.load', () => {
      started = true;
      clearTimeout(timer);
      readOverRadar(made);
      setMap(made);
    });
    made.on('error', ({ error }) => {
      console.warn('[EdgeWARN] map error', error);
      // Without its style there is no map. After that, an error is one missing tile.
      if (!started) onProblem('The radar map couldn’t load.');
    });
    made.on('moveend', () => setCamera(cameraOf(made)));
    return () => {
      clearTimeout(timer);
      setMap(null);
      made.remove();
    };
    // A new location starts a new map. `onProblem` is a state setter and never changes.
  }, [lat, lon, zoom, marked, onProblem]);

  return { container, map, camera };
}

/** Keeps the newest frame of a field on the map while the tab is in front. */
function useRadar(map: MapLibreMap | null, field: RadarFieldInfo) {
  const [worker, setWorker] = useState<Worker | null>(null);
  const [layer, setLayer] = useState<RadarLayer | null>(null);
  const [shown, setShown] = useState<{ field: RadarFieldInfo; file: RadarFile } | null>(null);
  const [failed, setFailed] = useState(false);
  const visible = useVisible();

  useEffect(() => {
    const made = new Worker(new URL('./radar.worker.ts', import.meta.url), { type: 'module' });
    setWorker(made);
    return () => {
      setWorker(null);
      made.terminate();
    };
  }, []);

  useEffect(() => {
    if (!map || !worker) return;
    setFailed(false);
    const made = new RadarLayer(worker, field, {
      onShown: (file) => {
        setShown({ field, file });
        setFailed(false);
      },
      onFailed: () => setFailed(true),
    });
    // Over the land and roads, under borders and names, so people can see where a storm is.
    map.addLayer(made, map.getStyle().layers.find((layer) => ABOVE_RADAR.includes(sourceLayer(layer)))?.id);
    setLayer(made);
    return () => {
      setLayer(null);
      if (map.style) map.removeLayer(made.id);
    };
  }, [map, worker, field]);

  useEffect(() => {
    if (!layer || !visible) return;
    let live = true;
    const check = async () => {
      try {
        const file = await newestFile(layer.field.product.id, Date.now(), LOOK_BACK_MS);
        if (!live) return;
        // A file still loading reports for itself, through the layer's events.
        if (!file) setFailed(true);
        else if (!layer.setFile(file)) setFailed(false);
      } catch (error) {
        console.warn('[EdgeWARN] radar list failed', error);
        if (live) setFailed(true);
      }
    };
    void check();
    const timer = setInterval(() => void check(), CHECK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [layer, visible]);

  return { file: shown?.field === field ? shown.file : null, failed };
}

/** The radar's time, always. Amber when it is over 10 minutes old or the newest one failed. */
function FrameAge({ file, failed, now }: { file: RadarFile | null; failed: boolean; now: number }) {
  if (!file) {
    return <p className={failed ? 'frame-age notice' : 'frame-age'} role="status">{failed ? 'Radar from NOAA isn’t loading. Trying again each minute.' : 'Loading radar'}</p>;
  }
  // The page's clock ticks once a minute, so it can be a little behind a new frame.
  const minutes = Math.max(0, Math.round((now - file.time) / 60_000));
  const old = now - file.time > OLD_MS;
  return (
    <p className={old || failed ? 'frame-age notice' : 'frame-age'} role="status">
      {old && 'Old radar: '}{timeText(file.time)}, {minutes < 1 ? 'less than a minute' : `${minutes} min`} ago
      {failed && '. Newer radar isn’t loading.'}
    </p>
  );
}

const MM_PER_INCH = 25.4;

/** Where the scale is labelled. Rain and hail follow the temperature unit: inches with Fahrenheit. */
function legendTicks({ value }: RadarFieldInfo, { temperature }: Units): { unit: string; ticks: { at: number; text: string }[] } {
  const same = (values: number[]) => values.map((at) => ({ at, text: String(at) }));
  const inches = (values: number[]) => values.map((at) => ({ at: at * MM_PER_INCH, text: String(at) }));
  switch (value) {
    case 'reflectivity': return { unit: 'dBZ', ticks: same([10, 20, 30, 40, 50, 60, 70]) };
    case 'rotation': return { unit: 'in the last hour, 0.001/s', ticks: same([3, 5, 10, 15]) };
    case 'rain': return temperature === 'F' ? { unit: 'inches an hour', ticks: inches([1, 2, 3, 4, 5, 6]) } : { unit: 'mm an hour', ticks: same([25, 50, 75, 100, 125, 150]) };
    case 'hail': return temperature === 'F' ? { unit: 'inches, last hour', ticks: inches([0.5, 1, 2, 3]) } : { unit: 'mm, last hour', ticks: same([10, 25, 50, 75]) };
  }
}

function Legend({ field, units }: { field: RadarFieldInfo; units: Units }) {
  const { colors } = field;
  const { unit, ticks } = legendTicks(field, units);
  const [low, high] = colors.range;
  const gradient = colormapStops(colors).map(({ rgb, percent }) => `rgb(${rgb.join(' ')}) ${percent}%`).join(', ');
  return (
    <div className="legend" role="img" aria-label={`Color scale from ${ticks[0]!.text} to ${ticks.at(-1)!.text} ${unit}`}>
      <div className="legend-bar" style={{ background: `linear-gradient(to right, ${gradient})` }} />
      <div className="legend-ticks">
        {ticks.map(({ at, text }) => <span key={text} style={{ left: `${((at - low) / (high - low)) * 100}%` }}>{text}</span>)}
      </div>
      <p className="legend-unit">{unit}</p>
    </div>
  );
}
