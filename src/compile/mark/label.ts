import type {LabelTransform} from 'vega';
import {array, isArray, isNumber, isObject, isString} from 'vega-util';
import {isCountingAggregateOp} from '../../aggregate.js';
import {isFieldDef, type LabelPosition} from '../../channeldef.js';
import {getDefaultLabelPosition, getInheritedLabelProps} from '../../label.js';
import * as log from '../../log/index.js';
import {NormalizedUnitSpec} from '../../spec/index.js';
import {VgEncodeEntry} from '../../vega.schema.js';
import {getMarkPropOrConfig, getStyles, signalOrValueRef} from '../common.js';
import {isLayerModel, isUnitModel, type Model} from '../model.js';
import {UnitModel} from '../unit.js';
import {nonPosition} from './encode/nonposition.js';
import {text} from './text.js';
import {scaleClip} from './mark.js';

const DEFAULT_OFFSET = 2;

const NON_NEGATIVE_AGGREGATES = new Set(['variance', 'variancep', 'stdev', 'stdevp']);

const NON_NEGATIVE_SCALE_TYPES = new Set(['log']);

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

const IDENTIFIER_START = /[A-Za-z_$]/;
const WORD_CHARACTER = /[\w$]/;

/**
 * Index after the string literal or the regular expression literal that starts at `start`.
 * A regular expression ends at the first `/` outside of a character class, and then takes its flags.
 */
function skipLiteral(expression: string, start: number): number {
  const open = expression[start];
  const isRegex = open === '/';
  let inClass = false;
  let i = start + 1;
  for (; i < expression.length; i++) {
    const c = expression[i];
    if (c === '\\') {
      i++;
    } else if (isRegex && c === '[') {
      inClass = true;
    } else if (isRegex && c === ']') {
      inClass = false;
    } else if (c === open && !inClass) {
      break;
    }
  }
  i++;
  if (isRegex) {
    while (i < expression.length && /[a-z]/i.test(expression[i])) {
      i++;
    }
  }
  return i;
}

/**
 * Moves the references to `datum` in an expression one level down: `datum.a` becomes `datum.datum.a`.
 * Strings, regular expression literals, properties (`a.datum`), and object keys (`{datum: 1}`) are left alone.
 *
 * This is a scanner and not a parser. A `/` starts a regular expression unless it follows an operand (an identifier,
 * a number, a string, or a closing bracket or parenthesis), so a `/` right after a closing `}` is read as a regular
 * expression.
 */
export function rebaseExpression(expression: string): string {
  let out = '';
  let afterOperand = false;
  let lastSignificant = '';
  let i = 0;
  while (i < expression.length) {
    const c = expression[i];
    let end = i + 1;
    if (/\s/.test(c)) {
      out += c;
      i = end;
      continue;
    }
    if (c === "'" || c === '"' || (c === '/' && !afterOperand)) {
      end = skipLiteral(expression, i);
      out += expression.slice(i, end);
      afterOperand = true;
    } else if (IDENTIFIER_START.test(c) || /\d/.test(c)) {
      while (
        end < expression.length &&
        (WORD_CHARACTER.test(expression[end]) || (expression[end] === '.' && /\d/.test(c)))
      ) {
        end++;
      }
      const word = expression.slice(i, end);
      const isObjectKey = /^\s*:/.test(expression.slice(end)) && (lastSignificant === '{' || lastSignificant === ',');
      out += word === 'datum' && lastSignificant !== '.' && !isObjectKey ? 'datum.datum' : word;
      afterOperand = true;
    } else {
      out += c;
      afterOperand = c === ')' || c === ']';
    }
    lastSignificant = expression[end - 1];
    i = end;
  }
  return out;
}

/**
 * The label items wrap the items of the base mark, which keep the data row under `datum`, so references move one level down.
 */
export function rebaseOntoItemDatum<T>(ref: T): T {
  if (isArray(ref)) {
    return ref.map(rebaseOntoItemDatum) as T;
  }
  if (!isObject(ref)) {
    return ref;
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ref)) {
    if (key === 'field' && isString(value)) {
      result[key] = `datum.${value}`;
    } else if ((key === 'signal' || key === 'test') && isString(value)) {
      result[key] = rebaseExpression(value);
    } else if (key === 'value' || key === 'scale') {
      result[key] = value;
    } else {
      result[key] = rebaseOntoItemDatum(value);
    }
  }
  return result as T;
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

function getDefaultPosition(unit: UnitModel, opposite = false): LabelPosition[] {
  return getDefaultLabelPosition(unit.mark, {horizontal: isHorizontal(unit), stacked: isStacked(unit), opposite});
}

function isNonNegativeScale(scale: {type?: string; domain?: unknown; domainMin?: unknown} | undefined) {
  if (!scale) {
    return false;
  }
  if (scale.type && NON_NEGATIVE_SCALE_TYPES.has(scale.type)) {
    return true;
  }
  // An expression or signal bound could be negative, so every bound has to be a number.
  const bounds = isArray(scale.domain) ? scale.domain : [scale.domainMin];
  return bounds.length > 0 && bounds.every(isNumber) && Math.min(...bounds) >= 0;
}

/**
 * Vega anchors are absolute, so bars that can be negative need a second label mark at the opposite edge. The compiler
 * cannot see the data, so it assumes that the measure can be negative unless the spec says otherwise.
 * Returns the measure field of those bars, or undefined when one label mark is enough.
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
  if (
    isCountingAggregateOp(aggregate) ||
    NON_NEGATIVE_AGGREGATES.has(aggregate as string) ||
    isNonNegativeScale(scale)
  ) {
    return undefined;
  }
  return rebaseExpression(unit.vgField(channel, {expr: 'datum'}));
}

/**
 * The fill and fill opacity of the labels that come from channels of the labeled mark.
 * A channel definition is copied with its scale and conditions. A mark definition value or config value is only used
 * without a channel definition. See `getInheritedLabelProps` for the rules that the normalizer shares.
 */
function getInheritedEncode(unit: UnitModel, markProps: LabelMarkProps): VgEncodeEntry {
  const update: VgEncodeEntry = {};
  const inherited = getInheritedLabelProps(
    unit.encoding.label.inherit,
    markProps,
    (channel) => !!unit.encoding[channel],
    (channel) => getMarkPropOrConfig(channel, unit.markDef, unit.config),
  );
  for (const {target, channel, value} of inherited) {
    if (value === undefined) {
      Object.assign(update, nonPosition(channel, unit, {vgChannel: target}));
    } else {
      update[target] = signalOrValueRef(value);
    }
  }
  return update;
}

interface LabelMarkProps {
  color?: unknown;
  fill?: unknown;
  opacity?: unknown;
  fillOpacity?: unknown;
}

function getLabelEncode(unit: UnitModel): {update: VgEncodeEntry; markDef: UnitModel['markDef']} {
  const {label} = unit.encoding;
  const {position: _position, mark: markProps = {}, padding: _padding, inherit: _inherit, ...textChannelDef} = label;

  for (const prop of IGNORED_MARK_PROPERTIES) {
    if (markProps[prop] !== undefined) {
      log.warn(log.message.labelIgnoresProperty(prop));
    }
  }

  // A throwaway text unit, whose parent is the labeled unit so that its selections are found, reuses the text encoders.
  const textSpec: NormalizedUnitSpec = {
    data: null,
    mark: {...markProps, type: 'text'},
    encoding: {text: textChannelDef},
  };
  const textModel = new UnitModel(textSpec, unit, '', undefined, unit.config);
  textModel.parseScale();
  textModel.parseSelections();

  const update: VgEncodeEntry = {};
  const entry: VgEncodeEntry = {...text.encodeEntry(textModel), ...getInheritedEncode(unit, markProps)};
  for (const [channel, ref] of Object.entries(entry)) {
    if (!IGNORED_ENCODE_CHANNELS.includes(channel)) {
      update[channel as keyof VgEncodeEntry] = rebaseOntoItemDatum(ref);
    }
  }

  // The transform hides labels with `opacity` and does not re-run on selections, so an `opacity` rule would show them again.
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

export interface LabelMark {
  name: string;
  type: 'text';
  clip?: boolean;
  style?: string | string[];
  interactive: false;
  from: {data: string};
  encode: {update: VgEncodeEntry};
  transform: [LabelTransform];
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
export function getLabelMarks(unit: UnitModel, avoidMarks: string[]): LabelMark[] {
  const {update, markDef} = getLabelEncode(unit);
  const style = getStyles(markDef);
  const clip = markDef.clip ?? scaleClip(unit);
  const {position, padding} = unit.encoding.label;
  const signedField = getSignedMeasureField(unit);

  const makeMark = (negative: boolean | undefined, avoid: string[]): LabelMark => {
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

function getNamedMarks(unit: UnitModel): readonly {name?: string}[] {
  return array(unit.component.mark ?? []);
}

function obstacleMarkNames(unit: UnitModel): string[] {
  if (!(unit.markDef.labelObstacle ?? unit.mark !== 'area')) {
    return [];
  }
  return getNamedMarks(unit)
    .map((m) => m.name)
    .filter((name) => name);
}

/**
 * A label reads the base mark by name, which only works when the unit compiles to a named mark in the scope of the view.
 */
function canBeLabeled(unit: UnitModel): boolean {
  const labelable = getNamedMarks(unit).some((m) => m.name === unit.getName('marks'));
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
export function assembleLabelMarks<M extends {name?: string}>(root: Model, marks: M[]): (M | LabelMark)[] {
  const units = collectUnits(root);
  const labeledUnits = units.filter((unit) => unit.encoding.label && canBeLabeled(unit));
  if (labeledUnits.length === 0) {
    return marks;
  }

  const labelMarks: LabelMark[] = [];
  for (const unit of labeledUnits) {
    const obstacles = units.filter((other) => other !== unit).flatMap(obstacleMarkNames);
    const earlierLabelNames = labelMarks.map((m) => m.name);
    labelMarks.push(...getLabelMarks(unit, [...obstacles, ...earlierLabelNames]));
  }
  return [...marks, ...labelMarks];
}
