import { compassName, distanceText, type Units } from '../units';
import type { ApproachingStorm, StormForecast } from './evaluate';

export const EXPERIMENTAL = 'Experimental, not an NWS warning';
export const UNAVAILABLE = 'Storm forecast unavailable';

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** Never "0%": the forecast is not that sure. */
const percent = (chance: number) => (chance < 0.01 ? 'Under 1%' : `${Math.round(chance * 100)}%`);

const HAZARD_NAMES = { hail: 'Severe hail', wind: 'Severe wind', tornado: 'Tornado' } as const;

/** A level above Clear, in words. `label` is null when an NWS warning alone set the level. */
export function noticeText(forecast: StormForecast): { title: string; detail: string; label: string | null } {
  const { hazard, warning, confirmed, chance, arrivesAt, checkedAt, dataTime } = forecast;
  if (warning) return { title: warning, detail: 'The National Weather Service has a warning in effect here.', label: null };

  const name = hazard ? HAZARD_NAMES[hazard] : 'Severe storm';
  const when = arrivesAt === null ? '' : arrivesAt <= checkedAt ? ' now' : ` around ${clock(arrivesAt)}`;
  const facts = [
    confirmed && 'Confirmed in a storm heading this way.',
    chance !== null && `${percent(chance)} chance here within an hour.`,
    dataTime !== null && `Storm data from ${clock(dataTime)}.`,
  ];
  // PointPerimeter holds a level for 10 minutes after the storm passes; by then nothing is arriving.
  const title = arrivesAt === null ? `${name} threat easing` : `${name} possible${when}`;
  return { title, detail: facts.filter(Boolean).join(' '), label: EXPERIMENTAL };
}

export function approachingText({ miles, bearingDeg, severe }: ApproachingStorm, units: Units): { title: string; detail: string } {
  return {
    title: `${distanceText(miles, units)} ${compassName(bearingDeg)}`,
    detail: severe === null ? 'Moving toward you.' : `Moving toward you. ${percent(severe)} chance it turns severe within an hour.`,
  };
}
