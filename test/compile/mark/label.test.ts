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
