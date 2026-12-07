import {describe, expect, it} from 'vitest';
import * as vega from 'vega';
import {compile} from 'vega-lite';
import {mergeDelta} from '../src/data.js';
import {chartSpec, detectMode, injectData, prepareSpec, resolveSources, shorthandSpec} from '../src/spec.js';
import type {HomeAssistant} from '../src/types.js';

const hass = {
  states: {
    'sensor.a': {attributes: {unit_of_measurement: '°C'}},
    'sensor.b': {attributes: {unit_of_measurement: '°C'}},
    'sensor.c': {attributes: {unit_of_measurement: '%'}},
  },
} as unknown as HomeAssistant;

describe('detectMode', () => {
  it('reads the schema and defaults to Vega-Lite', () => {
    expect(detectMode({$schema: 'https://vega.github.io/schema/vega/v6.json'})).toBe('vega');
    expect(detectMode({$schema: 'https://vega.github.io/schema/vega-lite/v6.json'})).toBe('vega-lite');
    expect(detectMode({})).toBe('vega-lite');
    expect(detectMode({}, 'vega')).toBe('vega');
  });
});

describe('resolveSources', () => {
  it('uses `data` when there is a spec', () => {
    const data = {stats: {type: 'statistics' as const, entities: ['sensor.a']}};
    expect(resolveSources({type: 'custom:vega-card', spec: {}, data})).toBe(data);
    expect(resolveSources({type: 'custom:vega-card', spec: {}})).toEqual({});
  });

  it('creates a history dataset for the shorthand', () => {
    expect(resolveSources({type: 'custom:vega-card', entities: ['sensor.a'], hours: 6})).toEqual({
      history: {type: 'history', entities: ['sensor.a'], hours: 6, extend_to_now: true},
    });
  });

  it('requires a spec or entities', () => {
    expect(() => resolveSources({type: 'custom:vega-card'})).toThrow();
  });
});

describe('prepareSpec', () => {
  it('makes single Vega-Lite views responsive', () => {
    expect(prepareSpec({mark: 'line'}, 'vega-lite')).toEqual({
      spec: {mark: 'line', width: 'container'},
      responsive: true,
    });
  });

  it('respects an explicit width', () => {
    expect(prepareSpec({mark: 'line', width: 300}, 'vega-lite').responsive).toBe(false);
    expect(prepareSpec({mark: 'line', width: 'container'}, 'vega-lite').responsive).toBe(true);
  });

  it('leaves composed and faceted Vega-Lite charts alone', () => {
    const concat = {hconcat: []};
    expect(prepareSpec(concat, 'vega-lite')).toEqual({spec: concat, responsive: false});
    const facet = {mark: 'line', encoding: {row: {field: 'name'}}};
    expect(prepareSpec(facet, 'vega-lite')).toEqual({spec: facet, responsive: false});
  });

  it('fits Vega specs without size settings to the card', () => {
    expect(prepareSpec({marks: []}, 'vega')).toEqual({
      spec: {marks: [], autosize: {type: 'fit-x', contains: 'padding'}},
      responsive: true,
    });
    expect(prepareSpec({marks: [], autosize: 'pad'}, 'vega').responsive).toBe(false);
  });
});

describe('shorthandSpec', () => {
  it('titles the y axis with a shared unit', () => {
    const spec = shorthandSpec({type: 'custom:vega-card', entities: ['sensor.a', 'sensor.b']}, hass) as any;
    expect(spec.layer[0].encoding.y.title).toBe('°C');
    expect(spec.layer[0].encoding.color.legend).toEqual({orient: 'bottom'});
    expect(spec.layer[1].encoding.tooltip.map((t: {title: string}) => t.title)).toEqual([
      'Time',
      'sensor.a',
      'sensor.b',
    ]);
  });

  it('omits the title for mixed units and the legend for one entity', () => {
    const mixed = shorthandSpec({type: 'custom:vega-card', entities: ['sensor.a', 'sensor.c']}, hass) as any;
    expect(mixed.layer[0].encoding.y.title).toBeNull();
    expect(mixed.layer[1].encoding.tooltip.map((t: {title: string}) => t.title)).toEqual([
      'Time',
      'sensor.a (°C)',
      'sensor.c (%)',
    ]);
    const single = shorthandSpec({type: 'custom:vega-card', entities: ['sensor.a']}, hass) as any;
    expect(single.layer[0].encoding.color.legend).toBeNull();
  });

  it('gives every point in time the latest value of all entities for the tooltip', async () => {
    const config = {type: 'custom:vega-card', entities: ['sensor.a', {entity: 'sensor.b', name: 'B'}]};
    const rows = new Map([
      [
        'history',
        [
          {entity_id: 'sensor.a', name: 'sensor.a', time: 1, value: 10},
          {entity_id: 'sensor.b', name: 'B', time: 2, value: 5},
          {entity_id: 'sensor.a', name: 'sensor.a', time: 3, value: 11},
          {entity_id: 'sensor.a', name: 'sensor.a', time: 4, value: null},
          {entity_id: 'sensor.b', name: 'B', time: 5, value: 6},
        ],
      ],
    ]);
    const spec = injectData(shorthandSpec(config, hass), 'vega-lite', rows);
    const view = new vega.View(vega.parse(compile(spec as never).spec), {renderer: 'none'});
    await view.runAsync();

    const names = Object.keys(view.getState({data: () => true, signals: () => false}).data);
    const datasets: Record<string, any[]> = Object.fromEntries(names.map((name) => [name, view.data(name) ?? []]));
    const wide = Object.values(datasets).find((d) => d.length === 5 && d.every((r) => 'v0' in r && !('key' in r)))!;
    expect(wide.map((r) => [r.time, r.v0, r.v1])).toEqual([
      [1, 10, null],
      [2, 10, 5],
      [3, 11, 5],
      [4, 11, 5],
      [5, 11, 6],
    ]);

    // The pointer selects a row, and the selection carries its values to the marks that highlight it.
    expect(view.signal('hoverTime')).toBeNull();
    const fields = ['time', 'v0', 'v1'].map((field) => ({type: 'E', field}));
    view.data('hover_store', [{unit: 'layer_1', fields, values: [2, 10, 5]}]);
    await view.runAsync();
    expect(view.signal('hoverTime')).toBe(2);
    expect(view.signal('hover')).toMatchObject({time: [2], v0: [10], v1: [5]});
    view.finalize();
  });

  it('compiles and accepts streamed rows through its named dataset', async () => {
    const config = {type: 'custom:vega-card', entities: ['sensor.a']};
    const {spec} = prepareSpec(shorthandSpec(config, hass), 'vega-lite');
    const view = new vega.View(vega.parse(compile(spec as never).spec), {renderer: 'none'});
    await view.runAsync();

    const apply = async (delta: ReturnType<typeof mergeDelta>) => {
      const changes = vega.changeset();
      if (delta.remove) changes.remove(delta.remove);
      await view.change('history', changes.insert(delta.insert ?? [])).runAsync();
    };
    const extended = (r: Record<string, unknown>) => r.extended === true;

    await apply({
      insert: [
        {time: 1, value: 1, name: 'A'},
        {time: 2, value: 2, name: 'A', extended: true},
      ],
    });
    expect(view.data('history')).toHaveLength(2);

    // Two deltas in one frame: the extended row of the first must not survive the second.
    const merged = mergeDelta(
      {remove: extended, insert: [{time: 3, value: 3, name: 'A', extended: true}]},
      {remove: extended, insert: [{time: 4, value: 4, name: 'A', extended: true}]},
    );
    await apply(merged);
    expect(view.data('history').map((r: {time: number}) => r.time)).toEqual([1, 4]);
    view.finalize();
  });
});

describe('injectData', () => {
  const rows = new Map([['history', [{time: 1, value: 1, name: 'A'}]]]);

  it('keeps the dataset name in Vega-Lite so that it can be updated later', async () => {
    const spec = injectData(shorthandSpec({type: 'custom:vega-card', entities: ['sensor.a']}, hass), 'vega-lite', rows);
    const view = new vega.View(vega.parse(compile(spec as never).spec), {renderer: 'none'});
    await view.runAsync();
    expect(view.data('history')).toHaveLength(1);
    await view.change('history', vega.changeset().insert([{time: 2, value: 2, name: 'A'}])).runAsync();
    expect(view.data('history')).toHaveLength(2);
    view.finalize();
  });

  it('fills empty named datasets in Vega and leaves others alone', () => {
    const spec = {data: [{name: 'history'}, {name: 'other'}, {name: 'derived', source: 'history'}]};
    expect(injectData(spec, 'vega', rows)).toEqual({
      data: [{name: 'history', values: rows.get('history')}, {name: 'other'}, {name: 'derived', source: 'history'}],
    });
  });

  it('returns the spec when there is nothing to inject', () => {
    const spec = {mark: 'line'};
    expect(injectData(spec, 'vega-lite', new Map())).toBe(spec);
  });
});

describe('chartSpec', () => {
  it('copies a frozen spec so that Vega can tag inline rows', async () => {
    const row = Object.freeze({a: 1});
    const config = Object.freeze({
      type: 'custom:vega-card',
      spec: Object.freeze({data: Object.freeze({values: Object.freeze([row])}), mark: 'point'}),
    });
    const {spec, mode, responsive} = chartSpec(config, hass);
    expect(mode).toBe('vega-lite');
    expect(responsive).toBe(true);
    const view = new vega.View(vega.parse(compile(spec as never).spec), {renderer: 'none'});
    await view.runAsync();
    view.finalize();
    expect(Object.getOwnPropertySymbols(row)).toEqual([]);
  });

  it('builds the shorthand when there is no spec', () => {
    const {spec, mode} = chartSpec({type: 'custom:vega-card', entities: ['sensor.a']}, hass);
    expect(mode).toBe('vega-lite');
    expect(spec.data).toEqual({name: 'history'});
  });
});
