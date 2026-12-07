import type {Delta, EntityConfig, HassEntity, HomeAssistant, Row, StatisticType, TimeWindowConfig} from './types.js';

export interface EntityRef {
  entity: string;
  name?: string;
}

/** State as sent by `history/stream` with `minimal_response`. */
export interface CompressedState {
  /** State. */
  s: string;
  /** Last updated, in seconds. */
  lu: number;
}

export type StatisticValue = {start: number; end: number} & Partial<Record<StatisticType, number | null>>;

const MINUTE = 60_000;
const DEFAULT_WINDOW = 24 * 60 * MINUTE;

export function normalizeEntities(entities: EntityConfig[]): EntityRef[] {
  if (!Array.isArray(entities) || entities.length === 0) {
    throw new Error('`entities` must be a non-empty list');
  }
  return entities.map((e) => {
    const ref = typeof e === 'string' ? {entity: e} : e;
    if (!ref || typeof ref.entity !== 'string' || !ref.entity.includes('.')) {
      throw new Error(`Invalid entity: ${JSON.stringify(e)}`);
    }
    return ref;
  });
}

/** Length of the configured time window in milliseconds. Defaults to 24 hours. */
export function windowMs(config: TimeWindowConfig): number {
  const {minutes, hours, days} = config;
  if (minutes === undefined && hours === undefined && days === undefined) {
    return DEFAULT_WINDOW;
  }
  const ms = ((days ?? 0) * 24 * 60 + (hours ?? 0) * 60 + (minutes ?? 0)) * MINUTE;
  if (!(ms > 0)) {
    throw new Error('The time window (`minutes`, `hours`, `days`) must be positive');
  }
  return ms;
}

/** Parses a state as a number. Returns null for non-numeric states such as `unavailable`. */
export function numericValue(state: string): number | null {
  if (state === '' || state === null || state === undefined) {
    return null;
  }
  const value = Number(state);
  return Number.isFinite(value) ? value : null;
}

/** The name that rows of this entity carry. */
export function entityName(ref: EntityRef, hass: HomeAssistant): string {
  return friendlyName(ref, hass.states[ref.entity]);
}

function friendlyName(ref: EntityRef, entity: HassEntity | undefined): string {
  return ref.name ?? (entity?.attributes.friendly_name as string | undefined) ?? ref.entity;
}

function unit(entity: HassEntity | undefined): string | null {
  return (entity?.attributes.unit_of_measurement as string | undefined) ?? null;
}

export function historyRow(ref: EntityRef, state: CompressedState, hass: HomeAssistant): Row {
  const entity = hass.states[ref.entity];
  return {
    entity_id: ref.entity,
    name: friendlyName(ref, entity),
    time: Math.round(state.lu * 1000),
    state: state.s,
    value: numericValue(state.s),
    unit: unit(entity),
  };
}

export function statisticsRow(ref: EntityRef, value: StatisticValue, hass: HomeAssistant): Row {
  const entity = hass.states[ref.entity];
  const {start, end, ...stats} = value;
  return {
    entity_id: ref.entity,
    name: friendlyName(ref, entity),
    time: start,
    start,
    end,
    ...stats,
    unit: unit(entity),
  };
}

export function stateRow(ref: EntityRef, hass: HomeAssistant): Row {
  const entity = hass.states[ref.entity];
  return {
    entity_id: ref.entity,
    name: friendlyName(ref, entity),
    time: entity ? Date.parse(entity.last_updated) : null,
    last_changed: entity ? Date.parse(entity.last_changed) : null,
    state: entity?.state ?? null,
    value: entity ? numericValue(entity.state) : null,
    unit: unit(entity),
    attributes: entity?.attributes ?? {},
  };
}

/**
 * Combines a pending delta with a later one so that both can be applied as a single changeset. A changeset removes
 * from the rows that are already in the dataset and then inserts, so later removals also have to be applied to rows
 * that are still waiting to be inserted.
 */
export function mergeDelta(pending: Delta | undefined, next: Delta): Delta {
  if (!pending || next.reset) {
    return {...next, insert: [...(next.insert ?? [])]};
  }
  const nextRemove = next.remove;
  const pendingRemove = pending.remove;
  const kept = nextRemove ? (pending.insert ?? []).filter((row) => !nextRemove(row)) : (pending.insert ?? []);
  return {
    reset: pending.reset,
    remove:
      pendingRemove && nextRemove ? (row) => pendingRemove(row) || nextRemove(row) : (pendingRemove ?? nextRemove),
    insert: [...kept, ...(next.insert ?? [])],
  };
}
