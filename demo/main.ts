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
    title: 'Vega: sun position',
    data: {now: {type: 'states', entities: ['sun.sun']}},
    spec: {
      $schema: 'https://vega.github.io/schema/vega/v6.json',
      height: 240,
      padding: 5,
      signals: [
        {name: 'cx', update: 'width / 2'},
        {name: 'cy', update: 'height / 2'},
        // Radius of the horizon. The zenith is at the centre.
        {name: 'horizon', update: 'min(width, height) / 2 - 20'},
      ],
      title: {
        text: {
          signal:
            "length(data('now')) ? 'Elevation ' + format(data('now')[0].attributes.elevation, '.1f') + '°, azimuth ' + format(data('now')[0].attributes.azimuth, '.0f') + '°' : ''",
        },
        orient: 'bottom',
        fontWeight: 'normal',
        fontSize: 12,
      },
      data: [
        {
          name: 'now',
          transform: [
            // Below the horizon, the sun stays on the horizon ring.
            {type: 'formula', as: 'r', expr: '(90 - max(datum.attributes.elevation, 0)) / 90 * horizon'},
            {type: 'formula', as: 'angle', expr: 'datum.attributes.azimuth * PI / 180'},
          ],
        },
        {name: 'rings', values: [0, 30, 60]},
        {
          name: 'compass',
          values: [
            {label: 'N', angle: 0},
            {label: 'E', angle: 90},
            {label: 'S', angle: 180},
            {label: 'W', angle: 270},
          ],
        },
      ],
      marks: [
        {
          type: 'arc',
          encode: {
            update: {
              x: {signal: 'cx'},
              y: {signal: 'cy'},
              startAngle: {value: 0},
              endAngle: {signal: '2 * PI'},
              outerRadius: {signal: 'horizon'},
              fill: {value: '#4c9be8'},
              fillOpacity: {value: 0.12},
            },
          },
        },
        {
          type: 'symbol',
          from: {data: 'rings'},
          encode: {
            update: {
              x: {signal: 'cx'},
              y: {signal: 'cy'},
              // The size of a symbol is the area of its bounding box.
              size: {signal: 'pow(2 * (90 - datum.data) / 90 * horizon, 2)'},
              fill: {value: 'transparent'},
              stroke: {value: '#888'},
              strokeOpacity: {value: 0.5},
            },
          },
        },
        {
          type: 'text',
          from: {data: 'rings'},
          encode: {
            update: {
              x: {signal: 'cx + 4'},
              y: {signal: 'cy - (90 - datum.data) / 90 * horizon + 12'},
              text: {signal: "datum.data + '°'"},
              fontSize: {value: 10},
              opacity: {value: 0.6},
            },
          },
        },
        {
          type: 'text',
          from: {data: 'compass'},
          encode: {
            update: {
              x: {signal: 'cx + (horizon + 12) * sin(datum.angle * PI / 180)'},
              y: {signal: 'cy - (horizon + 12) * cos(datum.angle * PI / 180)'},
              text: {field: 'label'},
              align: {value: 'center'},
              baseline: {value: 'middle'},
            },
          },
        },
        {
          type: 'symbol',
          from: {data: 'now'},
          encode: {
            update: {
              x: {signal: 'cx + datum.r * sin(datum.angle)'},
              y: {signal: 'cy - datum.r * cos(datum.angle)'},
              size: {value: 300},
              fill: {signal: "datum.attributes.elevation > 0 ? '#f5a623' : '#888'"},
              tooltip: {
                signal: "{Elevation: datum.attributes.elevation + '°', Azimuth: datum.attributes.azimuth + '°'}",
              },
            },
          },
        },
      ],
    },
  },
];

/** Home Assistant freezes the configuration of a card. Do the same so that the demo behaves like the real thing. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const cards = configs.map((config) => {
  const card = document.createElement('vega-card') as VegaCard;
  card.setConfig(deepFreeze(config));
  document.querySelector('main')!.append(card);
  return card;
});

const hass = createMockHass((updated) => {
  // Home Assistant passes a new object on every state change.
  for (const card of cards) card.hass = {...updated};
});
for (const card of cards) card.hass = hass;
