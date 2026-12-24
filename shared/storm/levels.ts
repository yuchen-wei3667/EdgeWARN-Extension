/** PointPerimeter's levels above Clear. */
export type NoticeLevel = 1 | 2 | 3 | 4;

export const NOTICE_LEVELS: { value: NoticeLevel; label: string }[] = [
  { value: 1, label: 'Monitor: 10% chance or higher' },
  { value: 2, label: 'Caution: 30% chance or higher' },
  { value: 3, label: 'Warning: confirmed severe storm within 30 minutes' },
  { value: 4, label: 'Emergency: confirmed tornado within 20 minutes' },
];

/** The hazards the forecast scores. Its lightning, flood, rain and storm-initiation results lack their inputs. */
export type StormHazard = 'hail' | 'wind' | 'tornado';
