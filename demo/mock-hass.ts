import type {HassEntity, HomeAssistant} from '../src/types.js';

/** A fake Home Assistant connection with a few random sensors, for developing the card without a server. */

const SENSORS: Record<string, {name: string; unit: string; base: number; swing: number}> = {
  'sensor.living_room_temperature': {name: 'Living room', unit: '°C', base: 21, swing: 2},
  'sensor.bedroom_temperature': {name: 'Bedroom', unit: '°C', base: 18.5, swing: 1.5},
  'sensor.outdoor_temperature': {name: 'Outdoor', unit: '°C', base: 9, swing: 6},
  'sensor.power': {name: 'Power', unit: 'W', base: 400, swing: 350},
};

/** Milliseconds between history states. Use `?step=<seconds>` to test with denser data. */
const HISTORY_STEP = (Number(new URLSearchParams(location.search).get('step')) || 300) * 1000;

function valueAt(id: string, time: number): number {
  const {base, swing} = SENSORS[id];
  const day = (time / 86_400_000) * 2 * Math.PI;
  const noise = Math.sin(time / 600_000 + id.length) * 0.15 + Math.sin(time / 97_000 + id.length * 3) * 0.05;
  return Math.round((base + swing * (Math.sin(day - 2) + noise)) * 10) / 10;
}

/** A sun that crosses the sky every ten minutes so that the demo always has something to show. */
function sun(time: number): HassEntity {
  const iso = new Date(time).toISOString();
  const progress = (time % 600_000) / 600_000;
  return {
    entity_id: 'sun.sun',
    state: 'above_horizon',
    attributes: {
      friendly_name: 'Sun',
      elevation: Math.round(55 * Math.sin(Math.PI * progress) * 10) / 10,
      azimuth: Math.round((90 + 180 * progress) * 10) / 10,
    },
    last_changed: iso,
    last_updated: iso,
  };
}

function entity(id: string, time: number): HassEntity {
  const iso = new Date(time).toISOString();
  return {
    entity_id: id,
    state: String(valueAt(id, time)),
    attributes: {friendly_name: SENSORS[id].name, unit_of_measurement: SENSORS[id].unit},
    last_changed: iso,
    last_updated: iso,
  };
}

/** Milliseconds between new states. Use `?interval=<ms>` to test with busy sensors. */
const UPDATE_INTERVAL = Number(new URLSearchParams(location.search).get('interval')) || 2000;

export function createMockHass(onUpdate: (hass: HomeAssistant) => void, interval = UPDATE_INTERVAL): HomeAssistant {
  type Listener = {ids: string[]; callback: (message: unknown) => void};
  const listeners = new Set<Listener>();
  const states: Record<string, HassEntity> = {};
  for (const id of Object.keys(SENSORS)) {
    states[id] = entity(id, Date.now());
  }
  states['sun.sun'] = sun(Date.now());

  const hass: HomeAssistant = {
    states,
    themes: {darkMode: matchMedia('(prefers-color-scheme: dark)').matches},
    connection: {
      async subscribeMessage(callback, message) {
        if (message.type !== 'history/stream') {
          throw new Error(`Unsupported subscription: ${message.type}`);
        }
        const ids = message.entity_ids as string[];
        const start = Date.parse(message.start_time as string);
        const now = Date.now();
        const history: Record<string, {s: string; lu: number}[]> = {};
        for (const id of ids) {
          if (!SENSORS[id]) continue;
          history[id] = [];
          // Real sensors do not report at the same instant, so shift every entity a little.
          const offset = (ids.indexOf(id) * HISTORY_STEP) / (ids.length + 1);
          for (let t = start + offset; t < now; t += HISTORY_STEP) {
            history[id].push({s: String(valueAt(id, t)), lu: t / 1000});
          }
        }
        const listener: Listener = {ids, callback: callback as Listener['callback']};
        queueMicrotask(() => {
          listener.callback({states: history});
          listeners.add(listener);
        });
        return () => void listeners.delete(listener);
      },
    },
    async callWS<T>(message: Record<string, unknown>): Promise<T> {
      if (message.type !== 'recorder/statistics_during_period') {
        throw new Error(`Unsupported command: ${message.type}`);
      }
      const step = {'5minute': 5 * 60_000, hour: 3_600_000, day: 86_400_000}[message.period as string] ?? 3_600_000;
      const start = Math.floor(Date.parse(message.start_time as string) / step) * step;
      const result: Record<string, unknown[]> = {};
      for (const id of message.statistic_ids as string[]) {
        if (!SENSORS[id]) continue;
        result[id] = [];
        for (let t = start; t + step <= Date.now(); t += step) {
          const mean = valueAt(id, t + step / 2);
          result[id].push({start: t, end: t + step, mean, min: mean - 0.5, max: mean + 0.5});
        }
      }
      return result as T;
    },
  };

  setInterval(() => {
    const now = Date.now();
    hass.states = {...hass.states};
    for (const id of Object.keys(SENSORS)) {
      hass.states[id] = entity(id, now);
    }
    hass.states['sun.sun'] = sun(now);
    for (const listener of listeners) {
      const update: Record<string, {s: string; lu: number}[]> = {};
      for (const id of listener.ids) {
        if (SENSORS[id]) update[id] = [{s: hass.states[id].state, lu: now / 1000}];
      }
      listener.callback({states: update});
    }
    onUpdate(hass);
  }, interval);

  return hass;
}
