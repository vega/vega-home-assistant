import {normalizeEntities} from './data.js';
import type {HomeAssistant, Row, SourceConfig, VegaCardConfig} from './types.js';

export type Mode = 'vega' | 'vega-lite';
export type Spec = Record<string, unknown>;

export const SHORTHAND_DATASET = 'history';
const VEGA_LITE_SCHEMA = 'https://vega.github.io/schema/vega-lite/v6.json';

export function detectMode(spec: Spec, mode?: Mode): Mode {
  if (mode) {
    return mode;
  }
  const schema = typeof spec.$schema === 'string' ? spec.$schema : '';
  return /\/schema\/vega\//.test(schema) ? 'vega' : 'vega-lite';
}

/** The datasets that the card has to maintain, including the one implied by the `entities` shorthand. */
export function resolveSources(config: VegaCardConfig): Record<string, SourceConfig> {
  if (config.spec) {
    return config.data ?? {};
  }
  if (!config.entities) {
    throw new Error('Define either `spec` or `entities`');
  }
  const {minutes, hours, days} = config;
  return {
    ...config.data,
    [SHORTHAND_DATASET]: {type: 'history', entities: config.entities, minutes, hours, days, extend_to_now: true},
  };
}

/** Line chart for the `entities` shorthand. */
export function shorthandSpec(config: VegaCardConfig, hass: HomeAssistant): Spec {
  const entities = normalizeEntities(config.entities ?? []);
  const units = new Set(entities.map((e) => hass.states[e.entity]?.attributes.unit_of_measurement));
  const unit = units.size === 1 ? ([...units][0] as string | undefined) : undefined;
  return {
    $schema: VEGA_LITE_SCHEMA,
    data: {name: SHORTHAND_DATASET},
    height: 200,
    mark: {type: 'line', interpolate: 'step-after', tooltip: true},
    encoding: {
      x: {field: 'time', type: 'temporal', title: null},
      y: {field: 'value', type: 'quantitative', title: unit ?? null, scale: {zero: false}},
      color: {
        field: 'name',
        type: 'nominal',
        title: null,
        legend: entities.length > 1 ? {orient: 'bottom'} : null,
      },
    },
  };
}

const COMPOSITION_KEYS = ['facet', 'repeat', 'concat', 'hconcat', 'vconcat'];
const FACET_CHANNELS = ['facet', 'row', 'column'];

/** Whether the chart is a single view whose width can follow the card. */
function isSingleView(spec: Spec): boolean {
  if (COMPOSITION_KEYS.some((key) => key in spec)) {
    return false;
  }
  const encoding = (spec.encoding ?? {}) as Record<string, unknown>;
  return !FACET_CHANNELS.some((channel) => channel in encoding);
}

/**
 * Makes the chart as wide as the card unless the spec sets its own width. Returns whether the card should keep the
 * width in sync when it is resized.
 */
export function prepareSpec(spec: Spec, mode: Mode): {spec: Spec; responsive: boolean} {
  if ('width' in spec) {
    return {spec, responsive: spec.width === 'container'};
  }
  if (mode === 'vega-lite') {
    return isSingleView(spec) ? {spec: {...spec, width: 'container'}, responsive: true} : {spec, responsive: false};
  }
  if ('autosize' in spec) {
    return {spec, responsive: false};
  }
  return {spec: {...spec, autosize: {type: 'fit-x', contains: 'padding'}}, responsive: true};
}

/** Vega config that follows the active Home Assistant theme. The config of a spec takes precedence. */
export function themeConfig(element: Element, mode: Mode): Record<string, unknown> {
  const style = getComputedStyle(element);
  const value = (...names: string[]) => {
    for (const name of names) {
      const v = style.getPropertyValue(name).trim();
      if (v) {
        return v;
      }
    }
    return undefined;
  };

  // Themes may define colors with functions that a canvas cannot parse, so let the browser resolve them.
  const probe = document.createElement('span');
  probe.style.display = 'none';
  (element.shadowRoot ?? element).append(probe);
  const color = (...names: string[]) => {
    const raw = value(...names);
    if (!raw) {
      return undefined;
    }
    probe.style.color = '';
    probe.style.color = raw;
    return probe.style.color ? getComputedStyle(probe).color : undefined;
  };

  const primary = color('--primary-text-color');
  const secondary = color('--secondary-text-color');
  const divider = color('--divider-color');
  const font = value('--ha-font-family-body', '--mdc-typography-font-family') ?? style.fontFamily;
  const category: string[] = [];
  for (let i = 1; ; i++) {
    const c = color(`--graph-color-${i}`, `--color-${i}`);
    if (!c) {
      break;
    }
    category.push(c);
  }
  probe.remove();

  // Vega-Lite has a single font setting, Vega needs it per guide.
  const vegaLite = mode === 'vega-lite';
  const guideFont = vegaLite ? {} : {labelFont: font, titleFont: font};
  return {
    background: 'transparent',
    ...(vegaLite ? {font, view: {stroke: 'transparent'}} : {}),
    axis: {
      labelColor: secondary,
      titleColor: secondary,
      titleFontWeight: 'normal',
      gridColor: divider,
      domainColor: divider,
      tickColor: divider,
      ...guideFont,
    },
    legend: {labelColor: secondary, titleColor: secondary, titleFontWeight: 'normal', ...guideFont},
    ...(vegaLite ? {header: {labelColor: secondary, titleColor: secondary}} : {}),
    title: {color: primary, subtitleColor: secondary, ...(vegaLite ? {} : {font, subtitleFont: font})},
    // Vega-Lite resolves `color` to fill or stroke, Vega needs the property itself.
    text: vegaLite ? {color: primary} : {fill: primary, font},
    ...(category.length >= 2 ? {range: {category}} : {}),
  };
}

/** Puts the rows that are available before the chart exists into the spec so that the first render has data. */
export function injectData(spec: Spec, mode: Mode, rows: Map<string, Row[]>): Spec {
  if (rows.size === 0) {
    return spec;
  }
  if (mode === 'vega-lite') {
    return {...spec, datasets: {...(spec.datasets as object | undefined), ...Object.fromEntries(rows)}};
  }
  if (!Array.isArray(spec.data)) {
    return spec;
  }
  return {
    ...spec,
    data: spec.data.map((entry: Record<string, unknown>) => {
      const values = rows.get(entry.name as string);
      const hasSource = 'values' in entry || 'url' in entry || 'source' in entry;
      return values && !hasSource ? {...entry, values} : entry;
    }),
  };
}
