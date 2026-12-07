import type {LabelAnchor, SignalRef} from 'vega';
import {array, isNumber, isString} from 'vega-util';
import {ExprRef, isExprRef} from './expr.js';
import {isSignalRef} from './vega.schema.js';
import type {LabelInheritChannel, LabelPosition} from './channeldef.js';
import type {Mark} from './mark.js';

const DEFAULT_OFFSET = 2;
const PATH_OFFSET = 3;

const POINT_ANCHORS: readonly LabelAnchor[] = [
  'top-right',
  'top',
  'top-left',
  'left',
  'bottom-left',
  'bottom',
  'bottom-right',
  'right',
];

/**
 * The default `position` of a label, by mark. Path marks (`line`, `trail`, and `area`) are labeled through their
 * point overlay, but get the positions of the path mark, which the normalizer writes into the label.
 *
 * @param opposite The opposite edge of a bar, for the second label mark of bars that can be negative.
 */
export function getDefaultLabelPosition(
  mark: Mark,
  {horizontal = false, stacked = false, opposite = false} = {},
): LabelPosition[] {
  switch (mark) {
    case 'bar':
      if (!stacked) {
        const anchor: LabelAnchor = horizontal ? (opposite ? 'left' : 'right') : opposite ? 'bottom' : 'top';
        return [
          {anchor, offset: DEFAULT_OFFSET},
          {anchor, offset: -DEFAULT_OFFSET},
        ];
      }
    // falls through
    case 'rect':
      return [{anchor: 'middle', offset: 0}];
    case 'line':
    case 'trail':
    case 'area': {
      const [first, second]: LabelAnchor[] = horizontal ? ['right', 'left'] : ['top', 'bottom'];
      return [
        {anchor: first, offset: PATH_OFFSET},
        {anchor: second, offset: PATH_OFFSET},
      ];
    }
    default:
      return POINT_ANCHORS.map((anchor) => ({anchor, offset: DEFAULT_OFFSET}));
  }
}

const COLOR_INHERIT_CHANNELS = new Set<LabelInheritChannel>(['color', 'fill', 'stroke']);

export interface InheritedLabelProp {
  target: 'fill' | 'fillOpacity';
  channel: LabelInheritChannel;
  /** The mark definition value, set when the mark has no channel definition to copy. */
  value?: InheritableValue;
}

export type InheritableValue = string | number | SignalRef | ExprRef;

/** Gradients and other object values cannot fill text, so they are not inherited. */
function isInheritableValue(value: unknown): value is InheritableValue {
  return isString(value) || isNumber(value) || isSignalRef(value) || isExprRef(value);
}

/**
 * Decides which label properties come from the channels in `inherit`. The first channel for each property wins, and
 * the `mark` of the label wins over all of them. A mark has a channel definition or a mark definition value:
 * - A channel definition is copied by the compiler, with its scale and conditions.
 * - A mark definition value is returned in `value`. An opacity of `0` is not inherited, so the labels of an invisible
 *   mark, such as the transparent point overlay of a line, stay visible.
 */
export function getInheritedLabelProps(
  inherit: LabelInheritChannel | LabelInheritChannel[] | undefined,
  labelMark: {color?: unknown; fill?: unknown; opacity?: unknown; fillOpacity?: unknown},
  hasChannelDef: (channel: LabelInheritChannel) => boolean,
  getMarkValue: (channel: LabelInheritChannel) => unknown,
): InheritedLabelProp[] {
  const props: InheritedLabelProp[] = [];
  const labelSets = {
    fill: labelMark.color !== undefined || labelMark.fill !== undefined,
    fillOpacity: labelMark.opacity !== undefined || labelMark.fillOpacity !== undefined,
  };
  for (const channel of array(inherit ?? [])) {
    const target = COLOR_INHERIT_CHANNELS.has(channel) ? 'fill' : 'fillOpacity';
    if (labelSets[target] || props.some((p) => p.target === target)) {
      continue;
    }
    if (hasChannelDef(channel)) {
      props.push({target, channel});
    } else {
      const value = getMarkValue(channel);
      if (isInheritableValue(value) && !(target === 'fillOpacity' && value === 0)) {
        props.push({target, channel, value});
      }
    }
  }
  return props;
}
