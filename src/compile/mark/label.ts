import type {LabelAnchor, LabelTransform} from 'vega';
import {array, isArray, isNumber, isObject, isString} from 'vega-util';
import {isCountingAggregateOp} from '../../aggregate.js';
import {isFieldDef, type LabelInheritChannel, type LabelPosition} from '../../channeldef.js';
import * as log from '../../log/index.js';
import {getStyles, signalOrValueRef} from '../common.js';
import {isLayerModel, isUnitModel, type Model} from '../model.js';
import {UnitModel} from '../unit.js';
import {nonPosition} from './encode/nonposition.js';
import {text} from './text.js';
import {scaleClip} from './mark.js';

const DEFAULT_OFFSET = 2;

const POINT_POSITION: readonly LabelPosition[] = (
  ['top-right', 'top', 'top-left', 'left', 'bottom-left', 'bottom', 'bottom-right', 'right'] as LabelAnchor[]
).map((anchor) => ({anchor, offset: DEFAULT_OFFSET}));

const MIDDLE_POSITION: readonly LabelPosition[] = [{anchor: 'middle', offset: 0}];

// Aggregates that never produce a negative value.
const NON_NEGATIVE_AGGREGATES = new Set(['variance', 'variancep', 'stdev', 'stdevp']);

const COLOR_INHERIT_CHANNELS = new Set<LabelInheritChannel>(['color', 'fill', 'stroke']);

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

/**
 * Bars have stack properties even when one bar stands alone, so check that there is something to stack by.
 */
function isStacked(unit: UnitModel) {
  return !!unit.stack?.stackBy.length;
}

function isHorizontal(unit: UnitModel) {
  return unit.markDef.orient === 'horizontal';
}

function getDefaultPosition(unit: UnitModel, opposite = false): readonly LabelPosition[] {
  if (unit.mark === 'bar' && !isStacked(unit)) {
    const anchor: LabelAnchor = isHorizontal(unit) ? (opposite ? 'left' : 'right') : opposite ? 'bottom' : 'top';
    return [
      {anchor, offset: DEFAULT_OFFSET},
      {anchor, offset: -DEFAULT_OFFSET},
    ];
  }
  if (unit.mark === 'bar' || unit.mark === 'rect') {
    return MIDDLE_POSITION;
  }
  return POINT_POSITION;
}

/**
 * Bars that can grow down or left need a second label mark at the opposite edge, because Vega anchors are absolute.
 * The compiler cannot see the data, so it assumes that the measure can be negative unless the spec says otherwise.
 * Returns the measure field of the bars, or undefined when one label mark is enough.
 */
function getSignedMeasureField(unit: UnitModel): string | undefined {
  if (unit.mark !== 'bar' || isStacked(unit) || unit.encoding.label.position) {
    return undefined;
  }
  const channel = isHorizontal(unit) ? 'x' : 'y';
  const channelDef = unit.encoding[channel];
  if (!isFieldDef(channelDef) || unit.encoding[channel === 'x' ? 'x2' : 'y2']) {
    return undefined;
  }
  const {aggregate, scale} = channelDef;
  if (isCountingAggregateOp(aggregate) || NON_NEGATIVE_AGGREGATES.has(aggregate as string)) {
    return undefined;
  }
  const domain = scale?.domain;
  const domainMin = isArray(domain) ? domain[0] : scale?.domainMin;
  if (isNumber(domainMin) && domainMin >= 0) {
    return undefined;
  }
  return unit.vgField(channel, {expr: 'datum'}).replace(/\bdatum\b/, 'datum.datum');
}

/**
 * The fill and fill opacity of the labels that come from channels of the labeled mark.
 * A channel definition is copied with its scale and conditions. A mark definition value is only used without a channel definition.
 */
function getInheritedEncode(unit: UnitModel, markProps: Record<string, any>): Record<string, any> {
  const update: Record<string, any> = {};
  const labelSetsFill = markProps.color !== undefined || markProps.fill !== undefined;
  const labelSetsFillOpacity = markProps.opacity !== undefined || markProps.fillOpacity !== undefined;
  for (const channel of array(unit.encoding.label.inherit ?? [])) {
    const isColor = COLOR_INHERIT_CHANNELS.has(channel);
    const vgChannel = isColor ? 'fill' : 'fillOpacity';
    if ((isColor ? labelSetsFill : labelSetsFillOpacity) || update[vgChannel]) {
      continue;
    }
    if (unit.encoding[channel]) {
      Object.assign(update, nonPosition(channel, unit, {vgChannel}));
    } else {
      const value = (unit.markDef as any)[channel];
      // A fully transparent base mark, such as an invisible point layer, must not hide its labels.
      if (value !== undefined && !(vgChannel === 'fillOpacity' && value === 0)) {
        update[vgChannel] = signalOrValueRef(value);
      }
    }
  }
  return update;
}

function getLabelEncode(unit: UnitModel) {
  const {label} = unit.encoding;
  const {position: _position, mark: markProps = {}, padding: _padding, inherit: _inherit, ...textChannelDef} = label;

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
  const entry = {...text.encodeEntry(textModel), ...getInheritedEncode(unit, markProps)} as Record<string, any>;
  for (const [channel, ref] of Object.entries(entry)) {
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

function getLabelTransform(
  position: readonly LabelPosition[],
  padding: number | null | undefined,
  avoidMarks: string[],
): LabelTransform {
  return {
    type: 'label',
    size: {signal: '[width, height]'},
    anchor: position.map((p) => p.anchor),
    offset: position.map((p) => p.offset ?? DEFAULT_OFFSET),
    ...(padding !== undefined ? {padding} : {}),
    ...(avoidMarks.length > 0 ? {avoidMarks} : {}),
  };
}

export function getLabelMarkName(unit: UnitModel, negative = false) {
  return unit.getName(negative ? 'marks_label_negative' : 'marks_label');
}

/**
 * The text marks that label the items of a unit's base mark: one, or two for bars that can be negative.
 * The second mark avoids the first.
 */
export function getLabelMarks(unit: UnitModel, avoidMarks: string[]) {
  const {update, markDef} = getLabelEncode(unit);
  const style = getStyles(markDef);
  const clip = markDef.clip ?? scaleClip(unit);
  const {position, padding} = unit.encoding.label;
  const signedField = getSignedMeasureField(unit);

  const makeMark = (negative: boolean | undefined, avoid: string[]) => {
    const emptyWhen = negative === undefined ? undefined : `${signedField} ${negative ? '>=' : '<'} 0`;
    return {
      name: getLabelMarkName(unit, negative),
      type: 'text',
      ...(clip ? {clip: true} : {}),
      ...(style ? {style} : {}),
      interactive: false,
      from: {data: unit.getName('marks')},
      encode: {
        update: emptyWhen ? {...update, text: [{test: emptyWhen, value: ''}, ...array(update.text)]} : update,
      },
      transform: [getLabelTransform(position ?? getDefaultPosition(unit, negative), padding, avoid)],
    };
  };

  if (!signedField) {
    return [makeMark(undefined, avoidMarks)];
  }
  const positive = makeMark(false, avoidMarks);
  return [positive, makeMark(true, [...avoidMarks, positive.name])];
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
 */
function obstacleMarkNames(unit: UnitModel): string[] {
  if (!(unit.markDef.labelObstacle ?? unit.mark !== 'area')) {
    return [];
  }
  return array(unit.component.mark ?? [])
    .map((m: any) => m.name)
    .filter((name: string | undefined) => name);
}

/**
 * A label reads the base mark by name, which only works when the unit compiles to a named mark in the scope of the view.
 */
function canBeLabeled(unit: UnitModel): boolean {
  const labelable = array(unit.component.mark ?? []).some((m: any) => m.name === unit.getName('marks'));
  if (!labelable) {
    log.warn(log.message.labelOnUnnamedMark(unit.mark));
  }
  return labelable;
}

/**
 * For the root view of a layered (or single) view, adds the label marks of every unit with an `encoding.label` after all
 * other marks, because Vega resolves `avoidMarks` at parse time. A label avoids every other visible mark of the view and
 * the labels of earlier label channels.
 */
export function assembleLabelMarks(root: Model, marks: any[]): any[] {
  const units = collectUnits(root);
  const labeledUnits = units.filter((unit) => unit.encoding.label && canBeLabeled(unit));
  if (labeledUnits.length === 0) {
    return marks;
  }

  const labelMarks: any[] = [];
  for (const unit of labeledUnits) {
    const obstacles = units.filter((other) => other !== unit).flatMap(obstacleMarkNames);
    const earlierLabelNames = labelMarks.map((m) => m.name);
    labelMarks.push(...getLabelMarks(unit, [...obstacles, ...earlierLabelNames]));
  }
  return [...marks, ...labelMarks];
}
