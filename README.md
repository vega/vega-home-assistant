# Vega Card for Home Assistant

> [!WARNING] **Experimental.** The configuration format and the shape of the data may change without notice. Expect rough edges.

A [Home Assistant](https://www.home-assistant.io/) dashboard card that renders [Vega](https://vega.github.io/vega/) and [Vega-Lite](https://vega.github.io/vega-lite/) charts with [Vega-Embed](https://github.com/vega/vega-embed). The card loads history, long-term statistics, and current states from Home Assistant into named datasets and keeps them up to date, so a spec only has to describe the chart.

![Three example cards: a line chart, a heatmap, and the position of the sun](docs/demo.png)

## Installation

This card requires [HACS](https://hacs.xyz/).

[![Open your Home Assistant instance and open the Vega Card repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=vega&repository=vega-home-assistant&category=plugin)

Then:

1. Select **Download** to install the card.
2. Reload the browser.

<details>
<summary>Add the repository manually</summary>

1. In HACS, open ⋮ → _Custom repositories_.
2. Add `https://github.com/vega/vega-home-assistant` with type _Dashboard_.
3. Search for _Vega Card_, download it, and reload the browser.

</details>

<details>
<summary>Install without HACS</summary>

1. Download all `.js` files from the [latest release](https://github.com/vega/vega-home-assistant/releases/latest).
2. Copy them to the same directory in Home Assistant, for example `config/www/`. Keep the file names.
3. Add `/local/vega-card.js` as a dashboard resource of type _JavaScript module_ (Settings → Dashboards → ⋮ → Resources).

</details>

## Usage

### Shorthand

List entities to get a line chart of their history.

```yaml
type: custom:vega-card
title: Temperature
entities:
  - sensor.living_room_temperature
  - entity: sensor.outdoor_temperature
    name: Outside
hours: 24
```

Hovering anywhere over the chart shows the value of every entity at the nearest point in time.

### Vega-Lite

Define datasets under `data` and reference them by name in the spec.

```yaml
type: custom:vega-card
title: Outdoor temperature by hour
data:
  stats:
    type: statistics
    entities:
      - sensor.outdoor_temperature
    period: hour
    days: 14
spec:
  $schema: https://vega.github.io/schema/vega-lite/v6.json
  data:
    name: stats
  mark:
    type: rect
    tooltip: true
  encoding:
    x:
      field: time
      timeUnit: yearmonthdate
      type: ordinal
      title: null
    y:
      field: time
      timeUnit: hours
      type: ordinal
      title: null
    color:
      field: mean
      type: quantitative
      title: °C
```

### Vega

Full Vega specs work the same way. Declare the dataset by name and leave it empty. This example plots where the sun is in the sky from the attributes of `sun.sun`, which every installation has.

```yaml
type: custom:vega-card
title: Sun position
data:
  now:
    type: states
    entities:
      - sun.sun
spec:
  $schema: https://vega.github.io/schema/vega/v6.json
  height: 240
  padding: 5
  signals:
    - {name: cx, update: width / 2}
    - {name: cy, update: height / 2}
    # Radius of the horizon. The zenith is at the centre.
    - {name: horizon, update: 'min(width, height) / 2 - 20'}
  title:
    text:
      signal: >-
        length(data('now')) ? 'Elevation ' + format(data('now')[0].attributes.elevation, '.1f') + '°, azimuth ' + format(data('now')[0].attributes.azimuth, '.0f') + '°' : ''
    orient: bottom
    fontWeight: normal
    fontSize: 12
  data:
    - name: now
      transform:
        # Below the horizon, the sun stays on the horizon ring.
        - {type: formula, as: r, expr: '(90 - max(datum.attributes.elevation, 0)) / 90 * horizon'}
        - {type: formula, as: angle, expr: datum.attributes.azimuth * PI / 180}
    - name: rings
      values: [0, 30, 60]
    - name: compass
      values:
        - {label: N, angle: 0}
        - {label: E, angle: 90}
        - {label: S, angle: 180}
        - {label: W, angle: 270}
  marks:
    - type: arc
      encode:
        update:
          x: {signal: cx}
          y: {signal: cy}
          startAngle: {value: 0}
          endAngle: {signal: 2 * PI}
          outerRadius: {signal: horizon}
          fill: {value: '#4c9be8'}
          fillOpacity: {value: 0.12}
    - type: symbol
      from: {data: rings}
      encode:
        update:
          x: {signal: cx}
          y: {signal: cy}
          # The size of a symbol is the area of its bounding box.
          size: {signal: 'pow(2 * (90 - datum.data) / 90 * horizon, 2)'}
          fill: {value: transparent}
          stroke: {value: '#888'}
          strokeOpacity: {value: 0.5}
    - type: text
      from: {data: rings}
      encode:
        update:
          x: {signal: cx + 4}
          y: {signal: cy - (90 - datum.data) / 90 * horizon + 12}
          text: {signal: "datum.data + '°'"}
          fontSize: {value: 10}
          opacity: {value: 0.6}
    - type: text
      from: {data: compass}
      encode:
        update:
          x: {signal: 'cx + (horizon + 12) * sin(datum.angle * PI / 180)'}
          y: {signal: 'cy - (horizon + 12) * cos(datum.angle * PI / 180)'}
          text: {field: label}
          align: {value: center}
          baseline: {value: middle}
    - type: symbol
      from: {data: now}
      encode:
        update:
          x: {signal: cx + datum.r * sin(datum.angle)}
          y: {signal: cy - datum.r * cos(datum.angle)}
          size: {value: 300}
          fill: {signal: "datum.attributes.elevation > 0 ? '#f5a623' : '#888'"}
```

## Configuration

| Option | Description |
| --- | --- |
| `title` | Card header. |
| `spec` | A Vega or Vega-Lite specification. The language is detected from `$schema`. |
| `mode` | `vega` or `vega-lite`, to override the detection. Specs without `$schema` are Vega-Lite. |
| `data` | Named datasets that the card maintains. See below. |
| `entities` | Shorthand for a line chart of these entities. Creates a `history` dataset. Ignored if `spec` is set. |
| `minutes`, `hours`, `days` | Time window of the shorthand. Defaults to 24 hours. |
| `renderer` | `canvas` (default) or `svg`. |
| `actions` | Show the Vega-Embed menu for exporting the chart and opening it in the Vega Editor. Defaults to `false`. |

Entities are either an entity id or an object with `entity` and an optional `name`.

### Datasets

Every dataset has a `type` and a list of `entities`. All timestamps are milliseconds since the epoch, which Vega and Vega-Lite read as temporal values.

#### `history`

State changes from the recorder. New states are streamed into the chart and states that leave the time window are dropped.

| Option | Description |
| --- | --- |
| `minutes`, `hours`, `days` | Time window. Defaults to 24 hours. |
| `extend_to_now` | Repeat the latest state of each entity at the current time, marked with `extended: true`. Useful for step charts. Defaults to `false`. |

Fields: `entity_id`, `name`, `time`, `state` (string), `value` (the state as a number, or `null`), `unit`.

#### `statistics`

[Long-term statistics](https://www.home-assistant.io/docs/backend/database/#long-term-statistics), refetched periodically.

| Option | Description |
| --- | --- |
| `minutes`, `hours`, `days` | Time window. Defaults to 24 hours. |
| `period` | `5minute`, `hour` (default), `day`, `week`, or `month`. |
| `stat_types` | Any of `mean`, `min`, `max`, `sum`, `state`, `change`. Defaults to `mean`, `min`, `max`. |
| `refresh_interval` | Seconds between refetches. Defaults to 300. |

Fields: `entity_id`, `name`, `time` and `start` (start of the period), `end`, one field per statistic type, `unit`.

#### `states`

The current state of each entity, one row per entity, updated on every state change.

Fields: `entity_id`, `name`, `time` (last updated), `last_changed`, `state`, `value`, `unit`, `attributes`.

### Tooltips for line charts

A tooltip on a line mark only appears when the pointer is exactly on the line. For a tooltip that follows the pointer, add a layer with a rule mark and a point selection with `nearest: true`, as in the Vega-Lite example [Multi Series Line Chart with Tooltip](https://vega.github.io/vega-lite/examples/interactive_multi_line_pivot_tooltip.html). The shorthand does this for you.

With thousands of states, a conditional encoding on the rule, as in that example, makes the tooltip lag because every pointer move updates every mark. Give the rule a constant opacity of 0 and draw the highlight with a separate mark that reads the selection in an expression. See `shorthandSpec` in [`src/spec.ts`](src/spec.ts).

### Sizing and theming

- Vega-Lite charts with a single view and Vega specs without `autosize` follow the width of the card unless the spec sets `width`. Set the height in the spec.
- Text, axis, and grid colors and the font come from the active Home Assistant theme and can be overridden with `config` in the spec.

## Limitations

- Specs are trusted in the same way as the rest of the dashboard configuration. Vega expressions are compiled to JavaScript.
- There is no visual editor; the card is configured in YAML.
- Vega and Vega-Lite are about 1.1 MB (330 kB compressed). They are in a separate file that is only downloaded when a dashboard shows a Vega card.
- Faceted and concatenated Vega-Lite charts do not adapt to the width of the card.
- The card has so far only been run against the mock connection in `demo/`, not against many real installations.

## Development

```sh
npm install
npm run dev       # demo with a mock Home Assistant connection at http://localhost:5173/demo/
npm test
npm run build     # writes dist/vega-card.js and the Vega chunk it loads on demand
```
