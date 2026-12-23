import { CloudLightning, ThermometerSnowflake, Tornado, TriangleAlert, Waves, Wind } from 'lucide-react';
import { expect, it } from 'vitest';
import { eventColors, eventIcon } from '../shared/eventLook';
import { contrast } from '../shared/horizon/color';

it.each([
  'Tornado Warning', 'Severe Thunderstorm Warning', 'Flash Flood Warning', 'Flood Watch', 'Coastal Flood Watch',
  'Wind Advisory', 'Winter Storm Warning', 'Red Flag Warning', 'Hurricane Warning', 'Heat Advisory', 'An event NWS adds later',
])('keeps text on the colour of a %s at 4.5:1', (event) => {
  const { fill, ink } = eventColors({ event, severity: 'Severe' });
  expect(contrast(fill, ink)).toBeGreaterThanOrEqual(4.5);
});

it.each([
  ['Tornado Watch', Tornado],
  ['Severe Thunderstorm Warning', CloudLightning],
  ['Coastal Flood Watch', Waves],
  ['Extreme Cold Warning', ThermometerSnowflake],
  ['High Wind Watch', Wind],
  ['Special Weather Statement', TriangleAlert],
])('gives a %s its own icon', (event, icon) => {
  expect(eventIcon(event)).toBe(icon);
});
