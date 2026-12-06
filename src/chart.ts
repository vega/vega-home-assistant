/**
 * Everything that needs Vega at runtime. The card imports this module dynamically so that Vega is only downloaded by
 * dashboards that show a chart.
 */
import embed, {type EmbedOptions, type Result} from 'vega-embed';
import {changeset, type View} from 'vega';
import type {Spec} from './spec.js';
import type {Delta} from './types.js';

export type {EmbedOptions, Result};

export function embedChart(element: HTMLElement, spec: Spec, options: EmbedOptions): Promise<Result> {
  return embed(element, spec as never, options);
}

/** Queues one changeset per dataset. The caller runs the view. */
export function applyDeltas(view: View, deltas: Iterable<[string, Delta]>) {
  for (const [name, delta] of deltas) {
    const changes = changeset();
    if (delta.reset) {
      changes.remove(() => true);
    } else if (delta.remove) {
      changes.remove(delta.remove);
    }
    view.change(name, changes.insert(delta.insert ?? []));
  }
}
