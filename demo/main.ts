import '../src/vega-card.js';
import type {VegaCard} from '../src/vega-card.js';
import type {VegaCardConfig} from '../src/types.js';
import {createMockHass} from './mock-hass.js';

// Stand-in for Home Assistant's card container.
class HaCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: 'open'}).innerHTML = `
      <style>
        :host {
          display: block;
          background: var(--card-background-color);
          border: 1px solid var(--divider-color);
          border-radius: 12px;
          color: var(--primary-text-color);
        }
        h1 { font-size: 20px; font-weight: 400; margin: 0; padding: 16px; }
        h1:empty { display: none; }
      </style>
      <h1></h1><slot></slot>`;
  }
  static observedAttributes = ['header'];
  attributeChangedCallback(_name: string, _old: string, value: string | null) {
    this.shadowRoot!.querySelector('h1')!.textContent = value ?? '';
  }
}
customElements.define('ha-card', HaCard);

const temperatures = ['sensor.living_room_temperature', 'sensor.bedroom_temperature', 'sensor.outdoor_temperature'];

const configs: VegaCardConfig[] = [
  {type: 'custom:vega-card', title: 'Shorthand', entities: temperatures, hours: 12},
  {
    type: 'custom:vega-card',
    title: 'Vega-Lite: hourly statistics heatmap',
    data: {stats: {type: 'statistics', entities: ['sensor.outdoor_temperature'], period: 'hour', days: 14}},
    spec: {
      $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
      data: {name: 'stats'},
      height: 180,
      mark: {type: 'rect', tooltip: true},
      encoding: {
        x: {field: 'time', timeUnit: 'yearmonthdate', type: 'ordinal', title: null, axis: {format: '%b %d'}},
        y: {field: 'time', timeUnit: 'hours', type: 'ordinal', title: null},
        color: {field: 'mean', type: 'quantitative', title: '°C', scale: {scheme: 'viridis'}},
      },
    },
  },
  {
    type: 'custom:vega-card',
    title: 'Vega: current states',
    data: {now: {type: 'states', entities: temperatures}},
    spec: {
      $schema: 'https://vega.github.io/schema/vega/v6.json',
      height: 120,
      padding: 5,
      data: [{name: 'now'}],
      scales: [
        {name: 'y', type: 'point', domain: {data: 'now', field: 'name'}, range: 'height', padding: 0.5},
        {name: 'x', type: 'linear', domain: {data: 'now', field: 'value'}, range: 'width', nice: true, zero: false},
        {name: 'color', type: 'ordinal', domain: {data: 'now', field: 'name'}, range: 'category'},
      ],
      axes: [
        {orient: 'left', scale: 'y', grid: true, domain: false, ticks: false, labelPadding: 8},
        {orient: 'bottom', scale: 'x', title: '°C', tickCount: 5},
      ],
      marks: [
        {
          type: 'symbol',
          from: {data: 'now'},
          encode: {
            enter: {tooltip: {signal: "datum.name + ': ' + datum.state + ' ' + datum.unit"}},
            update: {
              y: {scale: 'y', field: 'name'},
              x: {scale: 'x', field: 'value'},
              size: {value: 120},
              fill: {scale: 'color', field: 'name'},
            },
          },
        },
      ],
    },
  },
];

const cards = configs.map((config) => {
  const card = document.createElement('vega-card') as VegaCard;
  card.setConfig(config);
  document.querySelector('main')!.append(card);
  return card;
});

const hass = createMockHass((updated) => {
  // Home Assistant passes a new object on every state change.
  for (const card of cards) card.hass = {...updated};
});
for (const card of cards) card.hass = hass;
