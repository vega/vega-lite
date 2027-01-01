import {
  GEOPOSITION_CHANNELS,
  GeoPositionChannel,
  getPositionChannelFromLatLong,
  LATITUDE,
  LATITUDE2,
} from '../../channel.js';
import {getFieldOrDatumDef, isDatumDef, isFieldDef} from '../../channeldef.js';
import {isPathMark} from '../../mark.js';
import {accessPathWithDatum, internalField} from '../../util.js';
import {VgExprRef} from '../../vega.schema.js';
import {getMarkPropOrConfig} from '../common.js';
import {normalizeInvalidDataMode} from '../invalid/normalizeInvalidDataMode.js';
import {UnitModel} from '../unit.js';
import {CalculateNode} from './calculate.js';
import {DataFlowNode} from './dataflow.js';
import {FilterNode} from './filter.js';

type GeoFields = Partial<Record<GeoPositionChannel, string | VgExprRef>>;

export function geoFields(model: UnitModel): GeoFields {
  const fields: GeoFields = {};
  for (const channel of GEOPOSITION_CHANNELS) {
    const def = getFieldOrDatumDef(model.encoding[channel]);
    if (isFieldDef(def)) {
      fields[channel] = def.field;
    } else if (isDatumDef(def)) {
      fields[channel] = {expr: `${def.datum}`};
    }
  }
  return fields;
}

// Check the original coordinates before projection can coerce null to zero or
// an out-of-range point can affect the bounds used to fit the map.
export function parseGeoPositions(head: DataFlowNode, model: UnitModel) {
  const fields = geoFields(model);
  if (!GEOPOSITION_CHANNELS.some((channel) => typeof fields[channel] === 'string')) {
    return {head, fields};
  }
  const isPath = isPathMark(model.mark);
  const mode = normalizeInvalidDataMode(getMarkPropOrConfig('invalid', model.markDef, model.config), {isPath});
  if (mode === 'show') {
    return {head, fields};
  }
  const filters: string[] = [];

  for (const channel of GEOPOSITION_CHANNELS) {
    const field = fields[channel];
    if (typeof field !== 'string' || model.encoding[getPositionChannelFromLatLong(channel)]) {
      continue;
    }

    const ref = accessPathWithDatum(field);
    const limit = channel === LATITUDE || channel === LATITUDE2 ? 90 : 180;
    const valid = `(isNumber(${ref}) || (isString(${ref}) && trim(${ref}) !== '')) && abs(${ref}) <= ${limit}`;
    if (mode === 'break-paths-show-domains' || (isPath && mode === 'break-paths-filter-domains')) {
      // Keep the original row for path breaks or unfiltered scale domains.
      // Only the projection and its bounds use the sanitized coordinate.
      const as = internalField(model.getName(channel));
      head = new CalculateNode(head, {calculate: `${valid} ? ${ref} : NaN`, as});
      fields[channel] = as;
    } else {
      filters.push(valid);
    }
  }
  if (filters.length) {
    head = new FilterNode(head, model, filters.join(' && '));
  }
  return {head, fields};
}
