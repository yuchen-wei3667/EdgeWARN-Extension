import type { NWSAlertFeature } from '@edgewarn/web-utils/alerts';
import { describe, expect, it } from 'vitest';
import { activeAt, planNotifications, readAlerts, type Notified } from '../shared/alerts';

const NOW = Date.parse('2026-05-20T20:00:00Z');
const inMinutes = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

function feature(id: string, properties: Record<string, unknown> = {}): NWSAlertFeature {
  return {
    id: `https://api.weather.gov/alerts/${id}`,
    type: 'Feature',
    geometry: null,
    properties: {
      id,
      event: 'Severe Thunderstorm Warning',
      severity: 'Severe',
      status: 'Actual',
      messageType: 'Alert',
      expires: inMinutes(45),
      ends: null,
      headline: '',
      description: '',
      instruction: '',
      ...properties,
    },
  } as unknown as NWSAlertFeature;
}

const plan = (features: NWSAlertFeature[], notified: Notified = {}, min: 'Minor' | 'Severe' = 'Minor', now = NOW) =>
  planNotifications(readAlerts(features), notified, min, now);

const update = (id: string, of: string, properties = {}) =>
  feature(id, { messageType: 'Update', references: [{ identifier: of }], ...properties });

describe('readAlerts', () => {
  it('drops tests and cancellations', () => {
    const alerts = readAlerts([feature('a'), feature('b', { status: 'Test' }), feature('c', { messageType: 'Cancel' })]);
    expect(alerts.map(({ id }) => id)).toEqual(['a']);
  });

  it('names an emergency', () => {
    const [alert] = readAlerts([feature('a', { event: 'Tornado Warning', headline: 'TORNADO EMERGENCY for Moore' })]);
    expect(alert?.title).toBe('Tornado emergency');
  });
});

describe('activeAt', () => {
  it('never keeps an expired alert, and keeps one with an unreadable time', () => {
    const alerts = readAlerts([feature('past', { expires: inMinutes(-1) }), feature('now', { expires: inMinutes(0) }), feature('odd', { expires: '' })]);
    expect(activeAt(alerts, NOW).map(({ id }) => id)).toEqual(['odd']);
  });
});

describe('planNotifications', () => {
  it('notifies once', () => {
    const first = plan([feature('a')]);
    expect(first.notify).toHaveLength(1);
    expect(plan([feature('a')], first.notified).notify).toEqual([]);
  });

  it('skips alerts below the chosen severity until the user lowers it', () => {
    const minor = feature('a', { severity: 'Minor' });
    const first = plan([minor], {}, 'Severe');
    expect(first.notify).toEqual([]);
    expect(plan([minor], first.notified, 'Minor').notify).toHaveLength(1);
  });

  it('stays silent for an update that is no worse, along a chain of updates', () => {
    const first = plan([feature('a')]);
    const second = plan([update('b', 'a')], first.notified);
    expect(second.notify).toEqual([]);
    expect(plan([update('c', 'b')], second.notified).notify).toEqual([]);
  });

  it('notifies again when a tornado warning becomes an emergency, once', () => {
    const tornado = { event: 'Tornado Warning', severity: 'Extreme' };
    const emergency = { ...tornado, description: 'This is a TORNADO EMERGENCY for Norman.' };
    const first = plan([feature('a', tornado)]);
    const second = plan([update('b', 'a', emergency)], first.notified);
    expect(second.notify).toHaveLength(1);
    expect(plan([update('c', 'b', emergency)], second.notified).notify).toEqual([]);
    // Dropping back and rising again is not news either.
    const eased = plan([update('d', 'b', tornado)], second.notified);
    expect(plan([update('e', 'd', emergency)], eased.notified).notify).toEqual([]);
  });

  it('notifies when an update changes the event', () => {
    const first = plan([feature('a', { event: 'Winter Storm Watch' })]);
    expect(plan([update('b', 'a', { event: 'Winter Storm Warning' })], first.notified).notify).toHaveLength(1);
  });

  it('forgets alerts it has not seen for a week', () => {
    const first = plan([feature('a')]);
    const later = plan([], first.notified, 'Minor', NOW + 8 * 24 * 60 * 60_000);
    expect(later.notified).toEqual({});
  });
});
