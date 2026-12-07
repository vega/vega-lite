import {compile} from '../../../src/compile/compile.js';
import {rebaseExpression, rebaseOntoItemDatum} from '../../../src/compile/mark/label.js';
import * as log from '../../../src/log/index.js';
import {TopLevelSpec} from '../../../src/spec/index.js';

const DATA = {
  values: [
    {a: 1, b: 2, c: 'x', s: 'u'},
    {a: 2, b: 3, c: 'y', s: 'v'},
  ],
};

function compileMarks(spec: TopLevelSpec): any[] {
  return compile(spec).spec.marks;
}

function findMark(marks: any[], name: string) {
  return marks.find((m) => m.name === name);
}

const labelMarkNames = (marks: any[]) => marks.filter((m) => m.name?.includes('marks_label')).map((m) => m.name);

const pointLabelLayer = (label: any = {field: 'b'}, mark: any = {type: 'point', opacity: 0}) => ({
  mark,
  encoding: {label: {type: 'quantitative', ...label}},
});

describe('encoding.label', () => {
  describe('label mark', () => {
    const marks = compileMarks({
      data: DATA,
      mark: 'point',
      encoding: {
        x: {field: 'a', type: 'quantitative'},
        y: {field: 'b', type: 'quantitative'},
        label: {field: 'c', type: 'nominal'},
      },
    });
    const label = findMark(marks, 'marks_label');

    it('is a text mark that reads the items of the base mark and comes after it', () => {
      expect(marks.map((m) => m.name)).toEqual(['marks', 'marks_label']);
      expect(label.type).toBe('text');
      expect(label.from).toEqual({data: 'marks'});
      expect(label.interactive).toBe(false);
      expect(label.style).toEqual(['text']);
    });

    it('does not add a hidden mark or change the base mark', () => {
      expect(marks).toHaveLength(2);
      expect(marks[0].type).toBe('symbol');
    });

    it('runs the label transform with the default positions', () => {
      expect(label.transform).toEqual([
        {
          type: 'label',
          size: {signal: '[width, height]'},
          anchor: ['top-right', 'top', 'top-left', 'left', 'bottom-left', 'bottom', 'bottom-right', 'right'],
          offset: [2, 2, 2, 2, 2, 2, 2, 2],
        },
      ]);
    });

    it('does not set avoidMarks when there is nothing else to avoid', () => {
      expect(label.transform[0].avoidMarks).toBeUndefined();
    });

    it('does not set the position of the label, which the transform does', () => {
      const {update} = label.encode.update ? label.encode : {update: {}};
      for (const channel of ['x', 'y', 'align', 'baseline', 'dx', 'dy', 'angle']) {
        expect(update[channel]).toBeUndefined();
      }
    });
  });

  it('uses the position and the padding of the label', () => {
    const marks = compileMarks({
      data: DATA,
      mark: 'circle',
      encoding: {
        x: {field: 'a', type: 'quantitative'},
        label: {
          field: 'c',
          type: 'nominal',
          position: [{anchor: 'top', offset: 3}, {anchor: 'bottom'}],
          padding: null,
        },
      },
    });
    expect(findMark(marks, 'marks_label').transform[0]).toEqual({
      type: 'label',
      size: {signal: '[width, height]'},
      anchor: ['top', 'bottom'],
      offset: [3, 2],
      padding: null,
    });
  });

  it('supports point, circle, and square marks', () => {
    for (const mark of ['point', 'circle', 'square'] as const) {
      const marks = compileMarks({data: DATA, mark, encoding: {label: {field: 'c', type: 'nominal'}}});
      expect(labelMarkNames(marks)).toEqual(['marks_label']);
    }
  });

  it(
    'warns and drops the label on other marks',
    log.wrap((localLogger) => {
      for (const mark of ['text', 'rule', 'tick', 'arc'] as const) {
        const marks = compileMarks({data: DATA, mark, encoding: {label: {field: 'c', type: 'nominal'}}});
        expect(labelMarkNames(marks)).toEqual([]);
      }
      expect(localLogger.warns).toEqual(
        ['text', 'rule', 'tick', 'arc'].map((mark) => log.message.incompatibleChannel('label', mark as any)),
      );
    }),
  );

  describe('bar and rect', () => {
    const barSpec = (mark: any, encoding: any, label: any = {field: 'b', type: 'quantitative', aggregate: 'sum'}) => ({
      data: DATA,
      mark,
      encoding: {
        x: {field: 'c', type: 'nominal'},
        y: {field: 'b', type: 'quantitative', aggregate: 'sum'},
        ...encoding,
        label,
      },
    });
    const transformsOf = (marks: any[]) =>
      marks.filter((m) => m.name?.includes('marks_label')).map((m) => m.transform[0]);

    it('places a vertical bar label above the bar, then inside its top', () => {
      const marks = compileMarks(barSpec('bar', {}, {field: 'b', type: 'quantitative', aggregate: 'sum'}));
      expect(findMark(marks, 'marks_label').from).toEqual({data: 'marks'});
      expect(findMark(marks, 'marks_label').transform[0]).toMatchObject({anchor: ['top', 'top'], offset: [2, -2]});
    });

    it('places a horizontal bar label right of the bar, then inside its end', () => {
      const marks = compileMarks(
        barSpec('bar', {
          x: {field: 'b', type: 'quantitative', aggregate: 'sum', scale: {domainMin: 0}},
          y: {field: 'c', type: 'nominal'},
        }),
      );
      expect(transformsOf(marks)).toMatchObject([{anchor: ['right', 'right'], offset: [2, -2]}]);
    });

    it('centers the label in a stacked bar segment with one label mark', () => {
      const marks = compileMarks(barSpec('bar', {color: {field: 's', type: 'nominal'}}));
      expect(transformsOf(marks)).toMatchObject([{anchor: ['middle'], offset: [0]}]);
    });

    it('centers the label in a rect', () => {
      const marks = compileMarks({
        data: DATA,
        mark: 'rect',
        encoding: {
          x: {field: 'c', type: 'nominal'},
          y: {field: 's', type: 'nominal'},
          label: {field: 'b', type: 'quantitative'},
        },
      });
      expect(transformsOf(marks)).toMatchObject([{anchor: ['middle'], offset: [0]}]);
    });

    it('uses the position of the spec with one label mark', () => {
      const marks = compileMarks(
        barSpec('bar', {}, {field: 'b', type: 'quantitative', position: [{anchor: 'middle', offset: 0}]}),
      );
      expect(transformsOf(marks)).toMatchObject([{anchor: ['middle'], offset: [0]}]);
    });

    describe('positive and negative bars', () => {
      const marks = compileMarks(barSpec('bar', {}));
      const [positive, negative] = ['marks_label', 'marks_label_negative'].map((name) => findMark(marks, name));

      it('emits one label mark per edge, reading the same bars', () => {
        expect(marks.map((m) => m.name)).toEqual(['marks', 'marks_label', 'marks_label_negative']);
        expect(positive.from).toEqual({data: 'marks'});
        expect(negative.from).toEqual({data: 'marks'});
        expect(positive.transform[0]).toMatchObject({anchor: ['top', 'top'], offset: [2, -2]});
        expect(negative.transform[0]).toMatchObject({anchor: ['bottom', 'bottom'], offset: [2, -2]});
      });

      it('blanks the label of the other sign', () => {
        expect(positive.encode.update.text[0]).toEqual({test: 'datum.datum["sum_b"] < 0', value: ''});
        expect(negative.encode.update.text[0]).toEqual({test: 'datum.datum["sum_b"] >= 0', value: ''});
        expect(positive.encode.update.text[1]).toEqual({signal: 'format(datum.datum["sum_b"], "")'});
      });

      it('lets the second mark avoid the first', () => {
        expect(positive.transform[0].avoidMarks).toBeUndefined();
        expect(negative.transform[0].avoidMarks).toEqual(['marks_label']);
      });

      it('uses the opposite edge of a horizontal bar', () => {
        const horizontal = compileMarks(
          barSpec('bar', {x: {field: 'b', type: 'quantitative', aggregate: 'sum'}, y: {field: 'c', type: 'nominal'}}),
        );
        expect(findMark(horizontal, 'marks_label_negative').transform[0]).toMatchObject({anchor: ['left', 'left']});
      });

      it('makes later labels avoid both label marks', () => {
        const layered = compileMarks({
          data: DATA,
          encoding: {x: {field: 'c', type: 'nominal'}, y: {field: 'b', type: 'quantitative', aggregate: 'sum'}},
          layer: [
            {mark: 'bar', encoding: {label: {field: 'b', type: 'quantitative', aggregate: 'sum'}}},
            {mark: 'point', encoding: {label: {field: 'c', type: 'nominal'}}},
          ],
        });
        expect(findMark(layered, 'layer_1_marks_label').transform[0].avoidMarks).toEqual([
          'layer_0_marks',
          'layer_0_marks_label',
          'layer_0_marks_label_negative',
        ]);
      });
    });

    it('treats a single bar of each category as unstacked', () => {
      const marks = compileMarks(
        barSpec('bar', {y: {field: 'b', type: 'quantitative'}}, {field: 'b', type: 'quantitative'}),
      );
      expect(labelMarkNames(marks)).toEqual(['marks_label', 'marks_label_negative']);
    });

    it('uses one label mark when the measure cannot be negative', () => {
      const cannotBeNegative = [
        {y: {field: 'b', type: 'quantitative', aggregate: 'count'}},
        {y: {field: 'b', type: 'quantitative', aggregate: 'variance'}},
        {y: {field: 'b', type: 'quantitative', aggregate: 'sum', scale: {domain: [0, 10]}}},
        {y: {field: 'b', type: 'quantitative', aggregate: 'sum', scale: {domainMin: 0}}},
        {y: {datum: 3}},
        {y: {field: 'b', type: 'quantitative'}, y2: {field: 'a'}},
      ];
      for (const encoding of cannotBeNegative) {
        expect(labelMarkNames(compileMarks(barSpec('bar', encoding)))).toEqual(['marks_label']);
      }
    });

    it('uses one label mark for scales that never have negative values', () => {
      const scales = [{type: 'log'}, {domain: [10, 0]}, {domainMin: 5}];
      for (const scale of scales) {
        const marks = compileMarks(barSpec('bar', {y: {field: 'b', type: 'quantitative', aggregate: 'sum', scale}}));
        expect(labelMarkNames(marks)).toEqual(['marks_label']);
      }
    });

    it('uses two label marks for a domain with negative values or without numbers', () => {
      const scales = [
        {domain: [-1, 5]},
        {domain: [{expr: '-5'}, 10]},
        {domain: [{signal: 'lo'}, 10]},
        {domainMin: {expr: '-5'}},
        {domain: {unionWith: [0, 1]}},
        {type: 'sqrt'},
        {type: 'linear'},
        {zero: false},
      ];
      for (const scale of scales) {
        const marks = compileMarks(barSpec('bar', {y: {field: 'b', type: 'quantitative', aggregate: 'sum', scale}}));
        expect(labelMarkNames(marks)).toEqual(['marks_label', 'marks_label_negative']);
      }
    });

    it('uses two label marks for the default sqrt scale, which accepts negative values', () => {
      const marks = compileMarks(
        barSpec('bar', {y: {field: 'b', type: 'quantitative', aggregate: 'sum', scale: {type: 'sqrt'}}}),
      );
      expect(labelMarkNames(marks)).toEqual(['marks_label', 'marks_label_negative']);
    });

    it('uses two label marks when the domain can include negative values', () => {
      const marks = compileMarks(
        barSpec('bar', {y: {field: 'b', type: 'quantitative', aggregate: 'sum', scale: {domain: [-5, 10]}}}),
      );
      expect(labelMarkNames(marks)).toEqual(['marks_label', 'marks_label_negative']);
    });

    it(
      'warns and drops the label of a stacked bar with a corner radius, which compiles to an unnamed group',
      log.wrap((localLogger) => {
        const marks = compileMarks(
          barSpec('bar', {color: {field: 's', type: 'nominal'}}, {field: 'b', type: 'quantitative'}),
        );
        expect(labelMarkNames(marks)).toEqual(['marks_label']);
        const rounded = compileMarks(
          barSpec(
            {type: 'bar', cornerRadiusEnd: 4},
            {color: {field: 's', type: 'nominal'}},
            {field: 'b', type: 'quantitative'},
          ),
        );
        expect(labelMarkNames(rounded)).toEqual([]);
        expect(localLogger.warns).toEqual([log.message.labelOnUnnamedMark('bar')]);
      }),
    );
  });

  describe('line, trail, and area', () => {
    const encoding: any = {
      x: {field: 'a', type: 'quantitative'},
      y: {field: 'b', type: 'quantitative'},
    };
    const compileLabeled = (mark: any, extra: any = {}, label: any = {field: 'b', type: 'quantitative'}) =>
      compileMarks({data: DATA, mark, encoding: {...encoding, ...extra, label}});

    it('labels the points of a line through an invisible point overlay', () => {
      const marks = compileLabeled('line');
      expect(marks.map((m) => m.name)).toEqual(['layer_0_marks', 'layer_1_marks', 'layer_1_marks_label']);
      expect(marks[1].encode.update.opacity).toEqual({value: 0});
      expect(marks[0].type).toBe('line');
      expect(findMark(marks, 'layer_1_marks_label').from).toEqual({data: 'layer_1_marks'});
      expect(findMark(marks, 'layer_1_marks_label').transform[0]).toMatchObject({
        anchor: ['top', 'bottom'],
        offset: [3, 3],
        avoidMarks: ['layer_0_marks'],
      });
    });

    describe('opacity of the area', () => {
      const areaOpacity = (mark: any, label: any = {field: 'b', type: 'quantitative'}) =>
        compileMarks({data: DATA, mark, encoding: {...encoding, label}})[0].encode.update.opacity;

      it('keeps the opacity of a labeled area without overlays', () => {
        expect(areaOpacity('area')).toBeUndefined();
        expect(areaOpacity({type: 'area', point: false})).toBeUndefined();
        expect(areaOpacity({type: 'area', opacity: 0.2})).toEqual({value: 0.2});
      });

      it('reduces the opacity of an area with a point or a line overlay, as without a label', () => {
        const reduced = {value: 0.7};
        expect(areaOpacity({type: 'area', point: true})).toEqual(reduced);
        expect(areaOpacity({type: 'area', point: 'transparent'})).toEqual(reduced);
        expect(areaOpacity({type: 'area', line: true})).toEqual(reduced);
      });

      it('does not change the base mark of a line or a trail', () => {
        const base = (mark: any, label?: any) =>
          compileMarks({data: DATA, mark, encoding: label ? {...encoding, label} : encoding})[0].encode.update;
        const label = {field: 'b', type: 'quantitative'};
        for (const mark of ['line', 'trail']) {
          expect(base(mark, label).opacity).toEqual(base(mark).opacity);
        }
      });
    });

    it('labels trails and areas the same way', () => {
      for (const mark of ['trail', 'area'] as const) {
        const marks = compileLabeled(mark, mark === 'trail' ? {size: {field: 'a', type: 'quantitative'}} : {});
        expect(marks.map((m) => m.name)).toEqual(['layer_0_marks', 'layer_1_marks', 'layer_1_marks_label']);
      }
    });

    it('uses right and left for a horizontal line', () => {
      const marks = compileLabeled({type: 'line', orient: 'horizontal'});
      expect(findMark(marks, 'layer_1_marks_label').transform[0]).toMatchObject({
        anchor: ['right', 'left'],
        offset: [3, 3],
      });
    });

    it('keeps the position of the spec', () => {
      const marks = compileLabeled('line', {}, {field: 'b', type: 'quantitative', position: [{anchor: 'left'}]});
      expect(findMark(marks, 'layer_1_marks_label').transform[0]).toMatchObject({anchor: ['left'], offset: [2]});
    });

    it('reuses the points of the mark', () => {
      const marks = compileLabeled({type: 'line', point: {color: 'red', opacity: 1}});
      expect(marks[1].encode.update.opacity).toEqual({value: 1});
      expect(marks[1].encode.update.fill).toEqual({value: 'red'});
    });

    it('adds invisible points even when the mark turns points off', () => {
      const marks = compileLabeled({type: 'line', point: false});
      expect(marks[1].encode.update.opacity).toEqual({value: 0});
    });

    it('avoids the line and the edge of an area but not its fill', () => {
      const marks = compileLabeled({type: 'area', line: true});
      expect(marks.map((m) => m.name)).toEqual([
        'layer_0_marks',
        'layer_1_marks',
        'layer_2_marks',
        'layer_2_marks_label',
      ]);
      expect(marks[0].type).toBe('area');
      expect(marks[1].type).toBe('line');
      expect(marks[3].transform[0].avoidMarks).toEqual(['layer_1_marks']);
    });

    it('does not label the line overlay of an area', () => {
      expect(labelMarkNames(compileLabeled({type: 'area', line: true}))).toEqual(['layer_2_marks_label']);
    });

    it('labels the points of a multi-series line with one set of labels', () => {
      const marks = compileLabeled('line', {color: {field: 's', type: 'nominal'}});
      expect(marks.map((m) => m.name)).toEqual(['layer_0_pathgroup', 'layer_1_marks', 'layer_1_marks_label']);
      expect(findMark(marks, 'layer_1_marks_label').transform[0].avoidMarks).toEqual(['layer_0_pathgroup']);
    });

    it('passes labelObstacle to the points of a line but not to the line of an area', () => {
      const labeled = compileMarks({
        data: DATA,
        layer: [
          {mark: {type: 'line', point: true, labelObstacle: false}, encoding},
          {mark: 'point', encoding: {...encoding, label: {field: 'c', type: 'nominal'}}},
        ],
      });
      expect(findMark(labeled, 'layer_1_marks_label').transform[0].avoidMarks).toBeUndefined();
      const area = compileLabeled({type: 'area', line: true, labelObstacle: false});
      expect(findMark(area, 'layer_2_marks_label').transform[0].avoidMarks).toEqual(['layer_1_marks']);
    });

    it(
      'does not move the label of a rule, which cannot be labeled',
      log.wrap((localLogger) => {
        const marks = compileLabeled({type: 'rule', point: true});
        expect(labelMarkNames(marks)).toEqual([]);
        expect(localLogger.warns).toEqual([log.message.incompatibleChannel('label', 'rule')]);
      }),
    );
  });

  describe('inherit', () => {
    const encoding: any = {x: {field: 'a', type: 'quantitative'}, y: {field: 'b', type: 'quantitative'}};
    const labelUpdate = (mark: any, extra: any, label: any) =>
      findMark(
        compileMarks({
          data: DATA,
          mark,
          encoding: {...encoding, ...extra, label: {field: 'c', type: 'nominal', ...label}},
        }),
        mark === 'line' || mark?.type === 'line' ? 'layer_1_marks_label' : 'marks_label',
      ).encode.update;

    it('copies the color channel with its scale', () => {
      const update = labelUpdate('point', {color: {field: 's', type: 'nominal'}}, {inherit: 'color'});
      expect(update.fill).toEqual({scale: 'color', field: 'datum.s'});
    });

    it('does not inherit without the property', () => {
      expect(labelUpdate('point', {color: {field: 's', type: 'nominal'}}, {}).fill).toEqual({value: 'black'});
    });

    it('copies fill and stroke as the fill of the label', () => {
      expect(labelUpdate('point', {fill: {field: 's', type: 'nominal'}}, {inherit: ['fill']}).fill).toEqual({
        scale: 'fill',
        field: 'datum.s',
      });
      expect(labelUpdate('point', {stroke: {field: 's', type: 'nominal'}}, {inherit: 'stroke'}).fill).toEqual({
        scale: 'stroke',
        field: 'datum.s',
      });
    });

    it('copies opacity channels as fill opacity', () => {
      for (const channel of ['opacity', 'fillOpacity', 'strokeOpacity']) {
        const update = labelUpdate('point', {[channel]: {field: 'a', type: 'quantitative'}}, {inherit: channel});
        expect(update.fillOpacity).toEqual({scale: channel, field: 'datum.a'});
        expect(update.opacity).toBeUndefined();
      }
    });

    it('copies conditions of the channel', () => {
      const update = labelUpdate(
        'point',
        {color: {condition: {test: 'datum.a > 1', value: 'red'}, value: 'gray'}},
        {inherit: 'color'},
      );
      expect(update.fill[0].test).toBe('datum.datum.a > 1');
      expect(update.fill[0].value).toBe('red');
    });

    it('uses the mark definition value without a channel definition', () => {
      const update = labelUpdate(
        {type: 'point', color: 'red', fillOpacity: 0.5},
        {},
        {inherit: ['color', 'fillOpacity']},
      );
      expect(update.fill).toEqual({value: 'red'});
      expect(update.fillOpacity).toEqual({value: 0.5});
    });

    it('does not inherit an opacity of 0, so an invisible base keeps visible labels', () => {
      const update = labelUpdate({type: 'point', opacity: 0}, {}, {inherit: 'opacity'});
      expect(update.fillOpacity).toBeUndefined();
    });

    it('lets the mark of the label win', () => {
      const update = labelUpdate(
        'point',
        {color: {field: 's', type: 'nominal'}, opacity: {field: 'a', type: 'quantitative'}},
        {inherit: ['color', 'opacity'], mark: {color: 'blue', opacity: 0.2}},
      );
      expect(update.fill).toEqual({value: 'blue'});
      expect(update.fillOpacity).toEqual({value: 0.2});
    });

    it('uses the default mark color for a color the mark does not set', () => {
      expect(labelUpdate('point', {}, {inherit: ['color', 'stroke', 'strokeOpacity']}).fill).toEqual({
        value: '#4c78a8',
      });
      expect(labelUpdate('point', {}, {inherit: ['stroke', 'strokeOpacity']}).fill).toEqual({value: 'black'});
    });

    it('uses the color of a bar without a color channel', () => {
      const update = labelUpdate('bar', {y: {field: 'b', type: 'quantitative', aggregate: 'sum'}}, {inherit: 'color'});
      expect(update.fill).toEqual({value: '#4c78a8'});
    });

    it('uses the color of the mark config', () => {
      const compileWithConfig = (config: any, mark: any, label: any) =>
        findMark(
          compileMarks({
            data: DATA,
            config,
            mark,
            encoding: {...encoding, label: {field: 'c', type: 'nominal', ...label}},
          }),
          mark === 'line' ? 'layer_1_marks_label' : 'marks_label',
        ).encode.update;
      expect(compileWithConfig({point: {color: 'green'}}, 'point', {inherit: 'color'}).fill).toEqual({
        value: 'green',
      });
      expect(compileWithConfig({mark: {color: 'purple'}}, 'point', {inherit: 'color'}).fill).toEqual({
        value: 'purple',
      });
      expect(
        compileWithConfig({line: {color: 'red', opacity: 0.4}}, 'line', {inherit: ['color', 'opacity']}),
      ).toMatchObject({fill: {value: 'red'}, fillOpacity: {value: 0.4}});
    });

    it('does not inherit the opacity 0 of a line, so its labels stay visible', () => {
      const update = labelUpdate({type: 'line', opacity: 0}, {}, {inherit: 'opacity'});
      expect(update.fillOpacity).toBeUndefined();
    });

    it('inherits the color of a line through its point overlay', () => {
      const update = labelUpdate('line', {color: {field: 's', type: 'nominal'}}, {inherit: 'color'});
      expect(update.fill).toEqual({scale: 'color', field: 'datum.s'});
    });

    it('moves values of the line definition into the mark of the label', () => {
      const update = labelUpdate({type: 'line', color: 'red', opacity: 0.5}, {}, {inherit: ['color', 'opacity']});
      expect(update.fill).toEqual({value: 'red'});
      expect(update.fillOpacity).toEqual({value: 0.5});
    });

    it('keeps the mark of the label over values of the line definition', () => {
      const update = labelUpdate(
        {type: 'line', color: 'red', opacity: 0.5},
        {},
        {inherit: ['color', 'opacity'], mark: {fill: 'blue', fillOpacity: 0.1}},
      );
      expect(update.fill).toEqual({value: 'blue'});
      expect(update.fillOpacity).toEqual({value: 0.1});
    });
  });

  describe('labelObstacle', () => {
    const encoding: any = {x: {field: 'a', type: 'quantitative'}, y: {field: 'b', type: 'quantitative'}};
    const avoided = (obstacle: any) =>
      findMark(
        compileMarks({
          data: DATA,
          encoding,
          layer: [
            {mark: {type: 'area', ...obstacle}},
            {mark: 'point', encoding: {label: {field: 'c', type: 'nominal'}}},
          ],
        }),
        'layer_1_marks_label',
      ).transform[0].avoidMarks;

    it('defaults to false for area marks', () => {
      expect(avoided({})).toBeUndefined();
    });

    it('lets an area opt in', () => {
      expect(avoided({labelObstacle: true})).toEqual(['layer_0_marks']);
    });
  });

  describe('text', () => {
    const compileLabel = (label: any, extra: any = {}) =>
      findMark(
        compileMarks({
          data: DATA,
          mark: {type: 'point', ...extra},
          encoding: {x: {field: 'a', type: 'quantitative'}, label},
        }),
        'marks_label',
      ).encode.update;

    it('formats the field of the data row', () => {
      expect(compileLabel({field: 'b', type: 'quantitative', format: '.1f'}).text).toEqual({
        signal: 'format(datum.datum["b"], ".1f")',
      });
    });

    it('supports a constant value', () => {
      expect(compileLabel({value: 'hi'}).text).toEqual({value: 'hi'});
    });

    it('supports a datum', () => {
      expect(compileLabel({datum: 'hi'}).text).toEqual({signal: 'isValid("hi") ? "hi" : ""+"hi"'});
    });

    it('refers to the data row in conditions', () => {
      const {text} = compileLabel({
        condition: {test: 'datum.a > 1', value: 'big'},
        field: 'c',
        type: 'nominal',
      });
      expect(text[0].test).toBe('datum.datum.a > 1');
      expect(text[0].value).toBe('big');
      expect(JSON.stringify(text[1])).toContain('datum.datum[');
      expect(JSON.stringify(text)).not.toMatch(/datum\.datum\.datum/);
    });

    it('refers to the data row in expressions of the mark properties', () => {
      const update = compileLabel({field: 'c', type: 'nominal', mark: {fontSize: {expr: 'datum.a * 2'}}});
      expect(update.fontSize).toEqual({signal: 'datum.datum.a * 2'});
    });

    it('applies the mark properties of the label', () => {
      const update = compileLabel({field: 'c', type: 'nominal', mark: {color: 'red', fontSize: 9}});
      expect(update.fill).toEqual({value: 'red'});
      expect(update.fontSize).toEqual({value: 9});
    });

    it('resolves a selection of the labeled unit in conditions of the label', () => {
      const marks = compileMarks({
        data: DATA,
        params: [{name: 'pick', select: 'point'}],
        mark: 'point',
        encoding: {
          x: {field: 'a', type: 'quantitative'},
          label: {condition: {param: 'pick', value: 'picked'}, field: 'c', type: 'nominal'},
        },
      });
      const {text} = findMark(marks, 'marks_label').encode.update;
      expect(text[0].test).toContain('pick_store');
      expect(text[0].test).toContain('datum.datum');
      expect(text[0].value).toBe('picked');
    });

    it('clips the labels when scales are bound to an interval selection', () => {
      const marks = compileMarks({
        data: DATA,
        params: [{name: 'grid', select: 'interval', bind: 'scales'}],
        mark: 'point',
        encoding: {
          x: {field: 'a', type: 'quantitative'},
          y: {field: 'b', type: 'quantitative'},
          label: {field: 'c', type: 'nominal'},
        },
      });
      expect(findMark(marks, 'marks_label').clip).toBe(true);
    });

    it('does not clip the labels otherwise', () => {
      const marks = compileMarks({
        data: DATA,
        mark: 'point',
        encoding: {x: {field: 'a', type: 'quantitative'}, label: {field: 'c', type: 'nominal'}},
      });
      expect(findMark(marks, 'marks_label').clip).toBeUndefined();
    });

    it('lets the label clip itself', () => {
      const marks = compileMarks({
        data: DATA,
        mark: 'point',
        encoding: {
          x: {field: 'a', type: 'quantitative'},
          label: {field: 'c', type: 'nominal', mark: {clip: true}},
        },
      });
      expect(findMark(marks, 'marks_label').clip).toBe(true);
    });
  });

  describe('opacity', () => {
    it('compiles the opacity of the label to fillOpacity, which the transform does not use', () => {
      const marks = compileMarks({
        data: DATA,
        mark: 'point',
        encoding: {
          x: {field: 'a', type: 'quantitative'},
          label: {field: 'c', type: 'nominal', mark: {opacity: 0.4}},
        },
      });
      const {update} = findMark(marks, 'marks_label').encode;
      expect(update.fillOpacity).toEqual({value: 0.4});
      expect(update.opacity).toBeUndefined();
    });

    it(
      'keeps fillOpacity and warns when the label has both',
      log.wrap((localLogger) => {
        const marks = compileMarks({
          data: DATA,
          mark: 'point',
          encoding: {
            x: {field: 'a', type: 'quantitative'},
            label: {field: 'c', type: 'nominal', mark: {opacity: 0.4, fillOpacity: 0.2}},
          },
        });
        const {update} = findMark(marks, 'marks_label').encode;
        expect(update.fillOpacity).toEqual({value: 0.2});
        expect(update.opacity).toBeUndefined();
        expect(localLogger.warns).toEqual([log.message.labelDropsOpacity()]);
      }),
    );

    it('does not change the opacity of the base mark', () => {
      const marks = compileMarks({
        data: DATA,
        mark: {type: 'point', opacity: 0},
        encoding: {x: {field: 'a', type: 'quantitative'}, label: {field: 'c', type: 'nominal'}},
      });
      expect(findMark(marks, 'marks').encode.update.opacity).toEqual({value: 0});
    });
  });

  it(
    'warns and ignores mark properties that the transform sets',
    log.wrap((localLogger) => {
      const marks = compileMarks({
        data: DATA,
        mark: 'point',
        encoding: {
          x: {field: 'a', type: 'quantitative'},
          label: {field: 'c', type: 'nominal', mark: {align: 'left', dy: 4, angle: 30}},
        },
      });
      const {update} = findMark(marks, 'marks_label').encode;
      expect(update.align).toBeUndefined();
      expect(update.dy).toBeUndefined();
      expect(update.angle).toBeUndefined();
      expect(localLogger.warns).toEqual(['align', 'dy', 'angle'].map(log.message.labelIgnoresProperty));
    }),
  );

  describe('references to datum', () => {
    const labelText = (label: any, data: any = DATA) =>
      JSON.stringify(
        findMark(
          compileMarks({data, mark: 'point', encoding: {x: {field: 'a', type: 'quantitative'}, label}}),
          'marks_label',
        ).encode.update.text,
      );

    it('keeps a field named datum', () => {
      const text = labelText({field: 'datum', type: 'nominal'});
      expect(text).toContain('datum.datum[\\"datum\\"]');
      expect(text).not.toContain('datum.datum.datum');
      expect(text).not.toContain('\\"datum.datum\\"');
    });

    it('keeps a field that contains the word datum', () => {
      const text = labelText({field: 'start datum', type: 'nominal'});
      expect(text).toContain('datum.datum[\\"start datum\\"]');
    });

    it('keeps string literals in expressions and rewrites only the references', () => {
      const text = labelText({
        condition: {test: "datum.c == 'datum' && datum['datum'] == \"datum\"", value: 'x'},
        field: 'c',
        type: 'nominal',
      });
      const {test} = JSON.parse(`[${text.slice(1, -1)}]`)[0];
      expect(test).toBe("datum.datum.c == 'datum' && datum.datum['datum'] == \"datum\"");
    });

    it('rewrites a field that is already nested', () => {
      const {test} = JSON.parse(
        labelText({condition: {test: 'datum.datum.x > 0', value: 'x'}, field: 'c', type: 'nominal'}),
      )[0];
      expect(test).toBe('datum.datum.datum.x > 0');
    });

    it('does not rewrite the property of a member expression', () => {
      const {test} = JSON.parse(
        labelText({condition: {test: 'row.datum > datum', value: 'x'}, field: 'c', type: 'nominal'}),
      )[0];
      expect(test).toBe('row.datum > datum.datum');
    });
  });

  describe('avoidMarks', () => {
    const encoding: any = {
      x: {field: 'a', type: 'quantitative'},
      y: {field: 'b', type: 'quantitative'},
    };
    const avoidMarksOf = (marks: any[], name = 'layer_1_marks_label') => findMark(marks, name).transform[0].avoidMarks;

    it('avoids the marks of other layers and puts the labels last', () => {
      const marks = compileMarks({
        data: DATA,
        encoding,
        layer: [{mark: 'point'}, pointLabelLayer(), {mark: 'rule'}],
      });
      expect(marks.map((m) => m.name)).toEqual([
        'layer_0_marks',
        'layer_1_marks',
        'layer_2_marks',
        'layer_1_marks_label',
      ]);
      expect(avoidMarksOf(marks)).toEqual(['layer_0_marks', 'layer_2_marks']);
    });

    it('does not avoid its own base mark by name, which avoidBaseMark covers', () => {
      const marks = compileMarks({data: DATA, encoding, layer: [{mark: 'point'}, pointLabelLayer()]});
      expect(avoidMarksOf(marks)).not.toContain('layer_1_marks');
      expect(findMark(marks, 'layer_1_marks_label').transform[0].avoidBaseMark).toBeUndefined();
    });

    it('avoids the marks of nested layers', () => {
      const marks = compileMarks({
        data: DATA,
        encoding,
        layer: [{layer: [{mark: 'point'}, {layer: [{mark: 'tick'}]}]}, pointLabelLayer()],
      });
      expect(avoidMarksOf(marks, 'layer_1_marks_label')).toEqual([
        'layer_0_layer_0_marks',
        'layer_0_layer_1_layer_0_marks',
      ]);
    });

    it('labels in nested layers avoid the marks of the other layers', () => {
      const marks = compileMarks({
        data: DATA,
        encoding,
        layer: [{mark: 'bar'}, {layer: [pointLabelLayer()]}],
      });
      expect(marks.map((m) => m.name)).toEqual([
        'layer_0_marks',
        'layer_1_layer_0_marks',
        'layer_1_layer_0_marks_label',
      ]);
      expect(avoidMarksOf(marks, 'layer_1_layer_0_marks_label')).toEqual(['layer_0_marks']);
    });

    it('avoids the group of a series line, which is the outermost named mark', () => {
      const marks = compileMarks({
        data: DATA,
        encoding: {...encoding, color: {field: 's', type: 'nominal'}},
        layer: [{mark: 'line'}, pointLabelLayer()],
      });
      expect(marks.map((m) => m.name)).toEqual(['layer_0_pathgroup', 'layer_1_marks', 'layer_1_marks_label']);
      expect(avoidMarksOf(marks)).toEqual(['layer_0_pathgroup']);
    });

    it('does not avoid an area fill but avoids its line', () => {
      const marks = compileMarks({
        data: DATA,
        encoding,
        layer: [{mark: {type: 'area', line: true}}, pointLabelLayer()],
      });
      const label = marks.find((m) => m.name?.includes('marks_label'));
      const avoid = label.transform[0].avoidMarks;
      const area = marks.find((m) => m.type === 'area');
      const line = marks.find((m) => m.type === 'line');
      expect(area).toBeDefined();
      expect(line).toBeDefined();
      expect(avoid).toEqual([line.name]);
    });

    it('does not avoid an area without a line', () => {
      const marks = compileMarks({data: DATA, encoding, layer: [{mark: 'area'}, pointLabelLayer()]});
      expect(findMark(marks, 'layer_1_marks_label').transform[0].avoidMarks).toBeUndefined();
    });

    it('does not avoid a mark with labelObstacle false', () => {
      const marks = compileMarks({
        data: DATA,
        encoding,
        layer: [
          {mark: {type: 'rect', labelObstacle: false}},
          pointLabelLayer(),
          {mark: {type: 'rule', labelObstacle: true}},
          {mark: 'tick'},
        ],
      });
      expect(avoidMarksOf(marks)).toEqual(['layer_2_marks', 'layer_3_marks']);
    });

    it('avoids the labels of earlier label channels but not of later ones', () => {
      const marks = compileMarks({
        data: DATA,
        encoding,
        layer: [
          pointLabelLayer({field: 'a'}),
          pointLabelLayer({field: 'b'}),
          pointLabelLayer({field: 'c', type: 'nominal'}),
        ],
      });
      expect(marks.map((m) => m.name)).toEqual([
        'layer_0_marks',
        'layer_1_marks',
        'layer_2_marks',
        'layer_0_marks_label',
        'layer_1_marks_label',
        'layer_2_marks_label',
      ]);
      expect(avoidMarksOf(marks, 'layer_0_marks_label')).toEqual(['layer_1_marks', 'layer_2_marks']);
      expect(avoidMarksOf(marks, 'layer_1_marks_label')).toEqual([
        'layer_0_marks',
        'layer_2_marks',
        'layer_0_marks_label',
      ]);
      expect(avoidMarksOf(marks, 'layer_2_marks_label')).toEqual([
        'layer_0_marks',
        'layer_1_marks',
        'layer_0_marks_label',
        'layer_1_marks_label',
      ]);
    });

    it('avoids the marks of every layer that appears after the labeled layer', () => {
      const marks = compileMarks({data: DATA, encoding, layer: [pointLabelLayer(), {mark: 'line'}]});
      expect(marks.map((m) => m.name)).toEqual(['layer_0_marks', 'layer_1_marks', 'layer_0_marks_label']);
      expect(avoidMarksOf(marks, 'layer_0_marks_label')).toEqual(['layer_1_marks']);
    });

    it('does not mix the marks of different facet cells', () => {
      const spec: any = compile({
        data: DATA,
        facet: {column: {field: 'c', type: 'nominal'}},
        spec: {encoding, layer: [{mark: 'point'}, pointLabelLayer()]},
      }).spec;
      const cellMarks = spec.marks.find((m: any) => m.name === 'cell').marks;
      expect(cellMarks.map((m: any) => m.name)).toEqual([
        'child_layer_0_marks',
        'child_layer_1_marks',
        'child_layer_1_marks_label',
      ]);
      expect(cellMarks[2].transform[0].avoidMarks).toEqual(['child_layer_0_marks']);
    });

    it('labels a unit view in a facet', () => {
      const spec: any = compile({
        data: DATA,
        facet: {column: {field: 'c', type: 'nominal'}},
        spec: {mark: 'point', encoding: {...encoding, label: {field: 'b', type: 'quantitative'}}},
      }).spec;
      expect(spec.marks.find((m: any) => m.name === 'cell').marks.map((m: any) => m.name)).toEqual([
        'child_marks',
        'child_marks_label',
      ]);
    });

    it('labels both views of a concat view independently', () => {
      const spec: any = compile({
        data: DATA,
        hconcat: [
          {mark: 'point', encoding: {...encoding, label: {field: 'b', type: 'quantitative'}}},
          {mark: 'point', encoding: {...encoding, label: {field: 'b', type: 'quantitative'}}},
        ],
      }).spec;
      expect(spec.marks.map((m: any) => m.name)).toEqual(['concat_0_group', 'concat_1_group']);
      for (const group of spec.marks) {
        expect(group.marks).toHaveLength(2);
        expect(group.marks[1].transform[0].avoidMarks).toBeUndefined();
      }
    });
  });
});

describe('rebaseExpression', () => {
  it('does not rewrite regular expression literals, even with a quote or a class', () => {
    expect(rebaseExpression("test(/'/, datum.a) || test(/'/, datum.b)")).toBe(
      "test(/'/, datum.datum.a) || test(/'/, datum.datum.b)",
    );
    expect(rebaseExpression('test(/datum/i, datum.a)')).toBe('test(/datum/i, datum.datum.a)');
    expect(rebaseExpression('test(/[/]datum\\/x/g, datum.a)')).toBe('test(/[/]datum\\/x/g, datum.datum.a)');
    expect(rebaseExpression('!/datum/.test(datum.a)')).toBe('!/datum/.test(datum.datum.a)');
  });

  it('does not take a division for a regular expression', () => {
    expect(rebaseExpression('datum.a / datum.b / 2')).toBe('datum.datum.a / datum.datum.b / 2');
    expect(rebaseExpression('(datum.a) / datum.b / (datum.c)')).toBe(
      '(datum.datum.a) / datum.datum.b / (datum.datum.c)',
    );
    expect(rebaseExpression('datum["a"] / datum.b / 1.5e3 / datum')).toBe(
      'datum.datum["a"] / datum.datum.b / 1.5e3 / datum.datum',
    );
  });

  it('does not rewrite object keys or properties', () => {
    expect(rebaseExpression("{datum: datum.a, 'datum': 1, b: {datum: 2}}")).toBe(
      "{datum: datum.datum.a, 'datum': 1, b: {datum: 2}}",
    );
    expect(rebaseExpression('a ? datum : b')).toBe('a ? datum.datum : b');
    expect(rebaseExpression('x?.datum + datum')).toBe('x?.datum + datum.datum');
  });

  it('keeps escaped quotes inside strings', () => {
    expect(rebaseExpression(`'a\\'datum' + datum`)).toBe(`'a\\'datum' + datum.datum`);
  });
});

describe('rebaseOntoItemDatum', () => {
  it('only rewrites identifiers in expressions', () => {
    expect(rebaseOntoItemDatum({signal: `datum["datum"] + 'datum' + a.datum + datum.datum + "a\\"datum"`})).toEqual({
      signal: `datum.datum["datum"] + 'datum' + a.datum + datum.datum.datum + "a\\"datum"`,
    });
  });

  it('moves field references down one level', () => {
    expect(rebaseOntoItemDatum({field: 'a'})).toEqual({field: 'datum.a'});
  });

  it('rewrites signals and tests', () => {
    expect(rebaseOntoItemDatum({test: 'datum.a > 1', signal: 'datum["b"] + width'})).toEqual({
      test: 'datum.datum.a > 1',
      signal: 'datum.datum["b"] + width',
    });
  });

  it('keeps values and scale names', () => {
    expect(rebaseOntoItemDatum({value: 'datum', scale: 'datum'})).toEqual({value: 'datum', scale: 'datum'});
  });

  it('rewrites arrays and nested objects', () => {
    expect(rebaseOntoItemDatum([{test: 'datum.a', value: 1}, {signal: 'datum.b'}, 3, null])).toEqual([
      {test: 'datum.datum.a', value: 1},
      {signal: 'datum.datum.b'},
      3,
      null,
    ]);
    expect(rebaseOntoItemDatum({offset: {field: 'a'}})).toEqual({offset: {field: 'datum.a'}});
  });
});
