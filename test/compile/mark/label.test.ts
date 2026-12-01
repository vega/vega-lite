import {compile} from '../../../src/compile/compile.js';
import {rebaseOntoItemDatum} from '../../../src/compile/mark/label.js';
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

const labelMarkNames = (marks: any[]) => marks.filter((m) => m.name?.endsWith('marks_label')).map((m) => m.name);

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
      for (const mark of ['bar', 'line', 'area', 'text', 'rect'] as const) {
        const marks = compileMarks({data: DATA, mark, encoding: {label: {field: 'c', type: 'nominal'}}});
        expect(labelMarkNames(marks)).toEqual([]);
      }
      expect(localLogger.warns).toEqual(
        ['bar', 'line', 'area', 'text', 'rect'].map((mark) => log.message.incompatibleChannel('label', mark as any)),
      );
    }),
  );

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
      const label = marks.find((m) => m.name?.endsWith('marks_label'));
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

describe('rebaseOntoItemDatum', () => {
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
