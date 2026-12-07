import type {LabelAnchor} from 'vega';
import type {LabelPosition} from './channeldef.js';
import type {Mark} from './mark.js';

const DEFAULT_OFFSET = 2;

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
 * The default `position` of a label, by mark.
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
    default:
      return POINT_ANCHORS.map((anchor) => ({anchor, offset: DEFAULT_OFFSET}));
  }
}
