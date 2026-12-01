import type {LabelAnchor, LabelTransform} from 'vega';
import {array, isArray, isObject, isString} from 'vega-util';
import type {LabelPosition} from '../../channeldef.js';
import * as log from '../../log/index.js';
import {getStyles} from '../common.js';
import {isLayerModel, isUnitModel, type Model} from '../model.js';
import {UnitModel} from '../unit.js';
import {text} from './text.js';
import {scaleClip} from './mark.js';

const DEFAULT_OFFSET = 2;

const DEFAULT_POSITION: readonly LabelPosition[] = (
  ['top-right', 'top', 'top-left', 'left', 'bottom-left', 'bottom', 'bottom-right', 'right'] as LabelAnchor[]
).map((anchor) => ({anchor, offset: DEFAULT_OFFSET}));

// The label transform sets the position and alignment of each label, and text with an angle is not supported.
const IGNORED_MARK_PROPERTIES = ['align', 'baseline', 'dx', 'dy', 'angle', 'radius', 'theta'] as const;
const IGNORED_ENCODE_CHANNELS = [
  'x',
  'y',
  'xc',
  'yc',
  'x2',
  'y2',
  'width',
  'height',
  'align',
  'baseline',
  'dx',
  'dy',
  'angle',
  'radius',
  'theta',
];

/**
 * The label mark reads the items of the base mark, which keep the data row under `datum`.
 * So data field references move one level down: `datum.a` becomes `datum.datum.a`.
 */
export function rebaseOntoItemDatum(ref: any): any {
  if (isArray(ref)) {
    return ref.map(rebaseOntoItemDatum);
  }
  if (!isObject(ref)) {
    return ref;
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(ref)) {
    if (key === 'field' && isString(value)) {
      result[key] = `datum.${value}`;
    } else if ((key === 'signal' || key === 'test') && isString(value)) {
      result[key] = value.replace(/\bdatum\b/g, 'datum.datum');
    } else if (key === 'value' || key === 'scale') {
      result[key] = value;
    } else {
      result[key] = rebaseOntoItemDatum(value);
    }
  }
  return result;
}

function getLabelEncode(unit: UnitModel): Record<string, any> {
  const {label} = unit.encoding;
  const {position: _position, mark: markProps = {}, padding: _padding, ...textChannelDef} = label;

  for (const prop of IGNORED_MARK_PROPERTIES) {
    if ((markProps as any)[prop] !== undefined) {
      log.warn(log.message.labelIgnoresProperty(prop));
    }
  }

  // A throwaway text unit whose parent is the labeled unit, so selections and config resolve as they do for the base mark.
  const textModel = new UnitModel(
    {data: null, mark: {...markProps, type: 'text'}, encoding: {text: textChannelDef}} as any,
    unit,
    '',
    undefined,
    unit.config,
  );
  textModel.parseScale();
  textModel.parseSelections();

  const update: Record<string, any> = {};
  for (const [channel, ref] of Object.entries(text.encodeEntry(textModel) as Record<string, any>)) {
    if (!IGNORED_ENCODE_CHANNELS.includes(channel)) {
      update[channel] = rebaseOntoItemDatum(ref);
    }
  }

  // The transform hides labels that fit nowhere by setting `opacity`, and it does not re-run when only the encoding
  // changes (for example, on a selection). So an `opacity` rule would bring hidden labels back.
  if (update.opacity) {
    if (update.fillOpacity) {
      log.warn(log.message.labelDropsOpacity());
    } else {
      update.fillOpacity = update.opacity;
    }
    delete update.opacity;
  }
  return {update, markDef: textModel.markDef};
}

function getLabelTransform(unit: UnitModel, avoidMarks: string[]): LabelTransform {
  const {position = DEFAULT_POSITION, padding} = unit.encoding.label;
  return {
    type: 'label',
    size: {signal: '[width, height]'},
    anchor: position.map((p) => p.anchor),
    offset: position.map((p) => p.offset ?? DEFAULT_OFFSET),
    ...(padding !== undefined ? {padding} : {}),
    ...(avoidMarks.length > 0 ? {avoidMarks} : {}),
  };
}

export function getLabelMarkName(unit: UnitModel) {
  return unit.getName('marks_label');
}

/**
 * The text mark that labels the items of a unit's base mark.
 */
export function getLabelMark(unit: UnitModel, avoidMarks: string[]) {
  const {update, markDef} = getLabelEncode(unit);
  const style = getStyles(markDef);
  const clip = markDef.clip ?? scaleClip(unit);
  return {
    name: getLabelMarkName(unit),
    type: 'text',
    ...(clip ? {clip: true} : {}),
    ...(style ? {style} : {}),
    interactive: false,
    from: {data: unit.getName('marks')},
    encode: {update},
    transform: [getLabelTransform(unit, avoidMarks)],
  };
}

function collectUnits(model: Model, out: UnitModel[] = []): UnitModel[] {
  if (isUnitModel(model)) {
    out.push(model);
  } else if (isLayerModel(model)) {
    for (const child of model.children) {
      collectUnits(child, out);
    }
  }
  return out;
}

/**
 * Names of the outermost Vega marks of a unit that labels must avoid.
 * Area fills are excluded because they cover most of the plot. An area's `line` overlay is a separate line unit.
 */
function obstacleMarkNames(unit: UnitModel): string[] {
  if (unit.mark === 'area' || unit.markDef.labelObstacle === false) {
    return [];
  }
  return array(unit.component.mark ?? [])
    .map((m: any) => m.name)
    .filter((name: string | undefined) => name);
}

/**
 * For the root view of a layered (or single) view, adds the label marks of every unit with an `encoding.label` after all
 * other marks, because Vega resolves `avoidMarks` at parse time. A label avoids every other visible mark of the view and
 * the labels of earlier label channels.
 */
export function assembleLabelMarks(root: Model, marks: any[]): any[] {
  const units = collectUnits(root);
  const labeledUnits = units.filter((unit) => unit.encoding.label);
  if (labeledUnits.length === 0) {
    return marks;
  }

  const labelMarks: any[] = [];
  const earlierLabelNames: string[] = [];
  for (const unit of labeledUnits) {
    const obstacles = units.filter((other) => other !== unit).flatMap(obstacleMarkNames);
    labelMarks.push(getLabelMark(unit, [...obstacles, ...earlierLabelNames]));
    earlierLabelNames.push(getLabelMarkName(unit));
  }
  return [...marks, ...labelMarks];
}
