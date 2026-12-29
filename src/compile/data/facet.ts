import type {AggregateOp, SignalRef} from 'vega';
import {isArray, stringValue} from 'vega-util';
import {isBinning} from '../../bin.js';
import {COLUMN, FacetChannel, FACET_CHANNELS, POSITION_SCALE_CHANNELS, ROW} from '../../channel.js';
import {vgField} from '../../channeldef.js';
import * as log from '../../log/index.js';
import {hasDiscreteDomain} from '../../scale.js';
import {DEFAULT_SORT_OP, EncodingSortField, isSortField} from '../../sort.js';
import type {EncodingFacetMapping, FacetFieldDef} from '../../spec/facet.js';
import {hash} from '../../util.js';
import {isVgRangeStep, VgData} from '../../vega.schema.js';
import type {FacetModel} from '../facet.js';
import {HEADER_CHANNELS, HEADER_TYPES} from '../header/component.js';
import {Model} from '../model.js';
import {assembleDomain, getFieldFromDomain} from '../scale/domain.js';
import {sortArrayIndexField} from './calculate.js';
import {DataFlowNode} from './dataflow.js';

interface ChildIndependentFieldsWithStep {
  x?: string;
  y?: string;
}

export function isCrossedFacetWithCustomSort(facet: Pick<EncodingFacetMapping<string, SignalRef>, 'row' | 'column'>) {
  const {row, column} = facet;
  return !!(row && column && (isCustomSortField(row) || isCustomSortField(column)));
}

function isCustomSortField(fieldDef?: FacetFieldDef<string, SignalRef>) {
  return !!fieldDef && (isSortField(fieldDef.sort) || isArray(fieldDef.sort));
}

export function facetLookupKeyFieldName(model: Model, channel: FacetChannel) {
  return model.getName(`${channel}_facet_key`);
}

export function facetLookupKeyExpr(fieldDef: FacetFieldDef<string, SignalRef>, datum: 'datum' | 'datum.datum') {
  const fields = [vgField(fieldDef, {expr: datum})];

  if (isBinning(fieldDef.bin)) {
    fields.push(vgField(fieldDef, {expr: datum, binSuffix: 'end'}));
  }

  return `join([${fields
    .map((field) => `isValid(${field}) ? length(toString(${field})) + ':' + toString(${field}) : '-1:'`)
    .join(', ')}], '|')`;
}

interface FacetChannelInfo {
  name: string;
  fields: string[];
  sortField?: EncodingSortField<string>;

  sortIndexField?: string;
}

/**
 * A node that helps us track what fields we are faceting by.
 */
export class FacetNode extends DataFlowNode {
  private readonly column: FacetChannelInfo;

  private readonly row: FacetChannelInfo;

  private readonly facet: FacetChannelInfo;

  private readonly childModel: Model;

  /**
   * @param model The facet model.
   * @param name The name that this facet source will have.
   * @param data The source data for this facet data.
   */
  public constructor(
    parent: DataFlowNode,
    public readonly model: FacetModel,
    public readonly name: string,
    public data: string,
  ) {
    super(parent);

    for (const channel of FACET_CHANNELS) {
      const fieldDef = model.facet[channel];
      if (fieldDef) {
        const {bin, sort} = fieldDef;
        this[channel] = {
          name: model.getName(`${channel}_domain`),
          fields: [vgField(fieldDef), ...(isBinning(bin) ? [vgField(fieldDef, {binSuffix: 'end'})] : [])],
          ...(isSortField(sort)
            ? {sortField: sort as EncodingSortField<string>}
            : isArray(sort)
              ? {sortIndexField: sortArrayIndexField(fieldDef, channel)}
              : {}),
        };
      }
    }
    this.childModel = model.child;
  }

  public hash() {
    let out = `Facet`;

    for (const channel of FACET_CHANNELS) {
      if (this[channel]) {
        out += ` ${channel.charAt(0)}:${hash(this[channel])}`;
      }
    }

    return out;
  }

  get fields() {
    const f: string[] = [];

    for (const channel of FACET_CHANNELS) {
      if (this[channel]?.fields) {
        f.push(...this[channel].fields);
      }
    }
    return f;
  }

  /**
   * The sort index fields of the facet channels that are sorted by an array.
   */
  public get sortIndexFields(): string[] {
    const fields: string[] = [];

    for (const channel of FACET_CHANNELS) {
      const sortIndexField = this[channel]?.sortIndexField;
      if (sortIndexField) {
        fields.push(sortIndexField);
      }
    }
    return fields;
  }

  public get canMoveBelowAggregate(): boolean {
    for (const channel of FACET_CHANNELS) {
      const info = this[channel];
      if (!info) {
        continue;
      }
      if (info.sortField || (info.sortIndexField && isBinning(this.model.facet[channel].bin))) {
        return false;
      }
    }
    return true;
  }

  public dependentFields() {
    const depFields = new Set<string>(this.fields);

    for (const channel of FACET_CHANNELS) {
      if (this[channel]) {
        if (this[channel].sortField) {
          depFields.add(this[channel].sortField.field);
        }
        if (this[channel].sortIndexField) {
          depFields.add(this[channel].sortIndexField);
        }
      }
    }

    return depFields;
  }

  public producedFields() {
    return new Set<string>(); // facet does not produce any new fields
  }

  /**
   * The name to reference this source is its name.
   */
  public getSource() {
    return this.name;
  }

  private getChildIndependentFieldsWithStep() {
    const childIndependentFieldsWithStep: ChildIndependentFieldsWithStep = {};

    for (const channel of POSITION_SCALE_CHANNELS) {
      const childScaleComponent = this.childModel.component.scales[channel];
      if (childScaleComponent && !childScaleComponent.merged) {
        const type = childScaleComponent.get('type');
        const range = childScaleComponent.get('range');

        if (hasDiscreteDomain(type) && isVgRangeStep(range)) {
          const domain = assembleDomain(this.childModel, channel);
          const field = getFieldFromDomain(domain);
          if (field) {
            childIndependentFieldsWithStep[channel] = field;
          } else {
            log.warn(log.message.unknownField(channel));
          }
        }
      }
    }

    return childIndependentFieldsWithStep;
  }

  private assembleRowColumnHeaderData(
    channel: 'row' | 'column' | 'facet',
    crossedDataName: string,
    childIndependentFieldsWithStep: ChildIndependentFieldsWithStep,
  ): VgData[] {
    const childChannel = ({row: 'y', column: 'x', facet: undefined} as const)[channel];
    const distinctField = childChannel && childIndependentFieldsWithStep?.[childChannel];

    const fields: string[] = [];
    const ops: AggregateOp[] = [];
    const as: string[] = [];

    if (distinctField) {
      if (crossedDataName) {
        // If there is a crossed data, calculate max
        fields.push(`distinct_${distinctField}`);

        ops.push('max');
      } else {
        // If there is no crossed data, just calculate distinct
        fields.push(distinctField);
        ops.push('distinct');
      }
      // Although it is technically a max, just name it distinct so it's easier to refer to it
      as.push(`distinct_${distinctField}`);
    }

    const {name, fields: groupby, sortField, sortIndexField} = this[channel];
    const sort: {field: string; op: AggregateOp; as: string} = sortField
      ? {field: sortField.field, op: sortField.op ?? DEFAULT_SORT_OP, as: vgField(sortField, {forAs: true})}
      : sortIndexField
        ? {field: sortIndexField, op: 'max', as: sortIndexField}
        : null;

    // The crossed data has the cardinality but not the sort field. Aggregating the sort field per cell and then
    // again per row / column would be wrong for ops like median, so look it up in an aggregate of the original data.
    const lookupSort = sort && distinctField && crossedDataName;

    if (sort && !lookupSort) {
      fields.push(sort.field);
      ops.push(sort.op);
      as.push(sort.as);
    }

    const headerData = {
      name,
      // Use data from the crossed one if it exist, unless only the original data has what we need
      source: crossedDataName && (distinctField || !sort) ? crossedDataName : this.data,
      transform: [
        {
          type: 'aggregate' as const,
          groupby,
          ...(fields.length
            ? {
                fields,
                ops,
                as,
              }
            : {}),
        },
      ],
    };

    if (!lookupSort) {
      return [headerData];
    }

    const sortDataName = this.model.getName(`${channel}_domain_sort`);
    const sortData = `data(${stringValue(sortDataName)})`;
    const keyField = facetLookupKeyFieldName(this.model, channel);
    const keyExpr = facetLookupKeyExpr(this.model.facet[channel], 'datum');

    return [
      {
        name: sortDataName,
        source: this.data,
        transform: [
          {type: 'aggregate', groupby, fields: [sort.field], ops: [sort.op], as: [sort.as]},
          {type: 'formula', expr: keyExpr, as: keyField},
        ],
      },
      {
        ...headerData,
        transform: [
          ...headerData.transform,
          {
            type: 'formula',
            expr: `${sortData}[indexof(pluck(${sortData}, ${stringValue(keyField)}), ${keyExpr})][${stringValue(sort.as)}]`,
            as: sort.as,
          },
        ],
      },
    ];
  }

  private assembleFacetHeaderData(childIndependentFieldsWithStep: ChildIndependentFieldsWithStep) {
    const {columns} = this.model.layout;
    const {layoutHeaders} = this.model.component;
    const data: VgData[] = [];

    const hasSharedAxis: {row?: true; column?: true} = {};
    for (const headerChannel of HEADER_CHANNELS) {
      for (const headerType of HEADER_TYPES) {
        const headers = layoutHeaders[headerChannel]?.[headerType] ?? [];
        for (const header of headers) {
          if (header.axes?.length > 0) {
            hasSharedAxis[headerChannel] = true;
            break;
          }
        }
      }

      if (hasSharedAxis[headerChannel]) {
        const cardinality = `length(data("${this.facet.name}"))`;

        const stop =
          headerChannel === 'row'
            ? columns
              ? {signal: `ceil(${cardinality} / ${columns})`}
              : 1
            : columns
              ? {signal: `min(${cardinality}, ${columns})`}
              : {signal: cardinality};

        data.push({
          name: `${this.facet.name}_${headerChannel}`,
          transform: [
            {
              type: 'sequence',
              start: 0,
              stop,
            },
          ],
        });
      }
    }

    const {row, column} = hasSharedAxis;

    if (row || column) {
      data.unshift(...this.assembleRowColumnHeaderData('facet', null, childIndependentFieldsWithStep));
    }

    return data;
  }

  private assembleFacetLookupDomainData(channel: 'row' | 'column'): VgData | null {
    const facetChannel = this[channel];

    if (!facetChannel || (!facetChannel.sortField && !facetChannel.sortIndexField)) {
      return null;
    }

    return {
      name: this.model.getName(`${channel}_lookup_domain`),
      source: facetChannel.name,
      transform: [
        {
          type: 'formula',
          expr: facetLookupKeyExpr(this.model.facet[channel], 'datum'),
          as: facetLookupKeyFieldName(this.model, channel),
        },
      ],
    };
  }

  private assembleFacetSortLookupData(): VgData[] {
    return ([ROW, COLUMN] as const)
      .map((channel) => this.assembleFacetLookupDomainData(channel))
      .filter((lookupData): lookupData is VgData => lookupData !== null);
  }

  public assemble() {
    const data: VgData[] = [];
    let crossedDataName = null;
    const childIndependentFieldsWithStep = this.getChildIndependentFieldsWithStep();

    const {column, row, facet} = this;

    if (column && row && (childIndependentFieldsWithStep.x || childIndependentFieldsWithStep.y)) {
      // Need to create a cross dataset to correctly calculate cardinality
      crossedDataName = `cross_${this.column.name}_${this.row.name}`;

      const fields: string[] = [].concat(
        childIndependentFieldsWithStep.x ?? [],
        childIndependentFieldsWithStep.y ?? [],
      );
      const ops = fields.map((): AggregateOp => 'distinct');

      data.push({
        name: crossedDataName,
        source: this.data,
        transform: [
          {
            type: 'aggregate',
            groupby: this.fields,
            fields,
            ops,
          },
        ],
      });
    }

    for (const channel of [COLUMN, ROW]) {
      if (this[channel]) {
        data.push(...this.assembleRowColumnHeaderData(channel, crossedDataName, childIndependentFieldsWithStep));
      }
    }

    if (isCrossedFacetWithCustomSort(this.model.facet)) {
      data.push(...this.assembleFacetSortLookupData());
    }

    if (facet) {
      const facetData = this.assembleFacetHeaderData(childIndependentFieldsWithStep);
      if (facetData) {
        data.push(...facetData);
      }
    }

    return data;
  }
}
