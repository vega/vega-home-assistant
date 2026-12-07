# Vega Card for Home Assistant

> [!WARNING] **Experimental.** The configuration format and the shape of the data may change without notice. Expect rough edges.

A [Home Assistant](https://www.home-assistant.io/) dashboard card that renders [Vega](https://vega.github.io/vega/) and [Vega-Lite](https://vega.github.io/vega-lite/) charts with [Vega-Embed](https://github.com/vega/vega-embed). The card loads history, long-term statistics, and current states from Home Assistant into named datasets and keeps them up to date, so a spec only has to describe the chart.

![Three example cards: a line chart, a heatmap, and a dot plot](docs/demo.png)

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

Full Vega specs work the same way. Declare the dataset by name and leave it empty.

```yaml
type: custom:vega-card
data:
  now:
    type: states
    entities:
      - sensor.living_room_temperature
      - sensor.bedroom_temperature
spec:
  $schema: https://vega.github.io/schema/vega/v6.json
  height: 100
  data:
    - name: now
  scales:
    - name: y
      type: point
      domain: {data: now, field: name}
      range: height
      padding: 0.5
    - name: x
      type: linear
      domain: {data: now, field: value}
      range: width
      nice: true
      zero: false
  axes:
    - {orient: left, scale: y, grid: true, domain: false, ticks: false}
    - {orient: bottom, scale: x}
  marks:
    - type: symbol
      from: {data: now}
      encode:
        update:
          y: {scale: y, field: name}
          x: {scale: x, field: value}
          size: {value: 120}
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
