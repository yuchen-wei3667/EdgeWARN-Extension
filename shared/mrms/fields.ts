import type { Colormap } from '@edgewarn/web-utils/colormap';
import { getMrmsProduct, type MrmsProduct } from '@edgewarn/web-utils/mrms';

export type RadarField = 'reflectivity' | 'rain' | 'rotation' | 'hail';

export interface RadarFieldInfo {
  value: RadarField;
  label: string;
  product: MrmsProduct;
  colors: Colormap;
}

/** The website's colour tables for these four products, unchanged. Each stop is `[value, r, g, b, alpha?]`. */
type Stop = [value: number, r: number, g: number, b: number, alpha?: number];

function colors(units: string, interpolate: boolean, range: [number, number], stops: Stop[]): Colormap {
  return {
    name: units,
    description: '',
    type: units,
    units,
    interpolate,
    range,
    thresholds: stops.map(([value, r, g, b, alpha]) => ({ value, rgb: [r, g, b], ...(alpha !== undefined && { alpha }) })),
  };
}

const field = (value: RadarField, label: string, productId: string, table: Colormap): RadarFieldInfo =>
  ({ value, label, product: getMrmsProduct(productId)!, colors: table });

/** The product ID is what the full map's `mrms` link parameter takes. */
export const RADAR_FIELDS: RadarFieldInfo[] = [
  field('reflectivity', 'Reflectivity', 'MergedReflectivityQCComposite_00.50', colors('dBZ', true, [0, 85], [
    [0, 35, 150, 190], [5, 26, 26, 117], [10, 48, 48, 156], [15, 101, 101, 211], [20, 93, 251, 93], [25, 63, 198, 63],
    [30, 54, 155, 54], [35, 16, 99, 16], [40, 255, 255, 138], [45, 255, 176, 48], [50, 250, 0, 0], [55, 189, 0, 0],
    [60, 125, 0, 0], [65, 250, 187, 252], [70, 163, 86, 163], [75, 255, 255, 255], [80, 124, 124, 124], [85, 49, 49, 49],
  ])),
  field('rain', 'Rain rate', 'PrecipRate_00.00', colors('mm/h', true, [0, 177.8], [
    [0.25, 0, 236, 236], [1.27, 0, 200, 240], [2.54, 0, 160, 255], [3.81, 0, 120, 255], [5.08, 0, 60, 255],
    [10.16, 0, 255, 0], [15.24, 0, 220, 0], [20.32, 0, 190, 0], [25.4, 0, 160, 0], [31.75, 0, 144, 0],
    [38.1, 255, 255, 0], [44.45, 240, 210, 0], [50.8, 231, 180, 0], [63.5, 230, 120, 60], [76.2, 255, 140, 140],
    [88.9, 255, 74, 74], [101.6, 255, 20, 20], [114.5, 220, 0, 0], [127, 180, 0, 0], [139.7, 255, 0, 255],
    [152.4, 217, 0, 217], [165.1, 174, 0, 174], [177.8, 120, 0, 120],
  ])),
  field('rotation', 'Rotation', 'RotationTrack60min_00.50', colors('10⁻³ s⁻¹', false, [0, 20], [
    [0, 0, 0, 0, 0], [1, 160, 160, 160], [3, 120, 120, 120], [4, 80, 80, 80], [5, 119, 119, 0], [6, 153, 153, 0],
    [7, 187, 187, 0], [8, 221, 221, 0], [9, 255, 255, 0], [10, 119, 0, 0], [11, 153, 0, 0], [12, 187, 0, 0],
    [13, 221, 0, 0], [14, 255, 0, 0], [15, 255, 255, 255], [20, 0, 255, 255],
  ])),
  field('hail', 'Hail size', 'MESH_Max_60min_00.50', colors('mm', true, [0, 100], [
    [0, 0, 236, 236, 0], [1, 1, 160, 246], [2, 0, 0, 246], [4, 0, 255, 0], [6, 0, 200, 0], [8, 0, 144, 0],
    [10, 255, 255, 0], [15, 231, 192, 0], [20, 255, 144, 0], [30, 255, 0, 0], [40, 192, 0, 0], [50, 255, 0, 255],
    [75, 190, 85, 220], [100, 126, 50, 167],
  ])),
];

export const radarField = (value: RadarField) => RADAR_FIELDS.find((info) => info.value === value) ?? RADAR_FIELDS[0]!;
