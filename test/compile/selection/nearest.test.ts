import {parse, View} from 'vega';
import {compile} from '../../../src/compile/compile.js';
import {tooltip} from '../../../src/compile/mark/encode/index.js';
import {parseUnitSelection} from '../../../src/compile/selection/parse.js';
import nearest from '../../../src/compile/selection/nearest.js';
import * as log from '../../../src/log/index.js';
import {duplicate} from '../../../src/util.js';
import {VgEncodeEntry} from '../../../src/vega.schema.js';
import {parseUnitModel} from '../../util.js';
import {SelectionComponent} from '../../../src/compile/selection/index.js';

function getModel(markType: any) {
  const model = parseUnitModel({
    mark: markType,
    encoding: {
      x: {field: 'Horsepower', type: 'quantitative'},
      y: {field: 'Miles_per_Gallon', type: 'quantitative'},
      color: {field: 'Origin', type: 'nominal'},
    },
  });
  model.parseScale();
  model.component.selection = parseUnitSelection(model, [
    {
      name: 'one',
      select: {type: 'point', nearest: true},
    },
    {
      name: 'two',
      select: {type: 'point', nearest: true},
    },
    {
      name: 'three',
      select: {type: 'interval'},
    },
    {
      name: 'four',
      select: {type: 'point', nearest: false},
    },
    {
      name: 'five',
      select: {type: 'point'},
    },
    {
      name: 'six',
      select: {type: 'point', nearest: null},
    },
    {
      name: 'seven',
      select: {type: 'point', nearest: true, encodings: ['x']},
    },
    {
      name: 'eight',
      select: {type: 'point', nearest: true, encodings: ['y']},
    },
    {
      name: 'nine',
      select: {type: 'point', nearest: true, encodings: ['color']},
    },
    {
      name: 'ten',
      select: {type: 'point', nearest: true, on: 'pointerover'},
    },
    {
      name: 'eleven',
      select: {type: 'point', nearest: true, on: 'pointerover, dblclick'},
    },
  ]);
  model.parseMarkGroup();

  return model;
}

function voronoiMark(x?: string | {expr: string}, y?: string | {expr: string}, tooltipEncode: VgEncodeEntry = {}) {
  return [
    {hello: 'world'},
    {
      name: 'voronoi',
      type: 'path',
      interactive: true,
      from: {data: 'marks'},
      aria: false,
      encode: {
        update: {
          fill: {value: 'transparent'},
          strokeWidth: {value: 0.35},
          stroke: {value: 'transparent'},
          isVoronoi: {value: true},
          ...tooltipEncode,
        },
      },
      transform: [
        {
          type: 'voronoi',
          x: x ?? {expr: 'datum.datum.x || 0'},
          y: y ?? {expr: 'datum.datum.y || 0'},
          size: [{signal: 'width'}, {signal: 'height'}],
        },
      ],
    },
  ];
}

describe('Nearest Selection Transform', () => {
  it('identifies transform invocation', () => {
    const selCmpts = getModel('circle').component.selection;
    expect(nearest.defined(selCmpts['one'])).not.toBe(false);
    expect(nearest.defined(selCmpts['two'])).not.toBe(false);
    expect(nearest.defined(selCmpts['three'])).not.toBe(true);
    expect(nearest.defined(selCmpts['four'])).not.toBe(true);
    expect(nearest.defined(selCmpts['five'])).not.toBe(true);
    expect(nearest.defined(selCmpts['six'])).not.toBe(true);
  });

  it('scopes events to the voronoi mark', () => {
    const selCmpts = getModel('circle').component.selection;
    expect(selCmpts['one'].events).toEqual([{source: 'scope', type: 'click', markname: 'voronoi'}]);
    expect(selCmpts['ten'].events).toEqual([{source: 'scope', type: 'pointerover', markname: 'voronoi'}]);
    expect(selCmpts['eleven'].events).toEqual([
      {source: 'scope', type: 'pointerover', markname: 'voronoi'},
      {source: 'scope', type: 'dblclick', markname: 'voronoi'},
    ]);
  });

  it('adds voronoi with tooltip for non-path marks', () => {
    const model = getModel('circle');
    const selCmpts = model.component.selection;
    const marks: any[] = [{hello: 'world'}];
    const nearestMarks = nearest.marks(model, selCmpts['one'] as SelectionComponent<'point'>, marks);
    expect(nearestMarks).toEqual(voronoiMark(null, null, tooltip(model, {reactiveGeom: true})));
  });

  it(
    'should warn for path marks',
    log.wrap((localLogger) => {
      const model = getModel('line');
      const selCmpts = model.component.selection;
      const marks: any[] = [];
      expect(nearest.marks(model, selCmpts['one'] as SelectionComponent<'point'>, marks)).toEqual(marks);
      expect(localLogger.warns[0]).toEqual(log.message.nearestNotSupportForContinuous('line'));
    }),
  );

  it('limits to a single voronoi per unit', () => {
    const model = getModel('circle');
    const selCmpts = model.component.selection;
    const marks: any[] = [{hello: 'world'}];

    const marks2 = nearest.marks(model, selCmpts['one'] as SelectionComponent<'point'>, marks);
    expect(nearest.marks(model, selCmpts['two'] as SelectionComponent<'point'>, marks2)).toEqual(voronoiMark());
  });

  it('reads from invisible copies of stacked bars with a corner radius', async () => {
    const {spec} = compile({
      data: {values: [{a: 'A', b: 'x', v: 1}]},
      layer: [
        {
          params: [{name: 'pts', select: {type: 'point', nearest: true}}],
          mark: {type: 'bar', cornerRadiusEnd: 5},
          encoding: {
            x: {field: 'a', type: 'nominal'},
            y: {field: 'v', type: 'quantitative'},
            color: {field: 'b', type: 'nominal'},
          },
        },
        {mark: 'rule', encoding: {y: {datum: 1}}},
      ],
    });

    expect(spec.marks.map((mark) => mark.name)).toEqual([
      undefined,
      'layer_0_stack_sites',
      'layer_0_voronoi',
      'layer_1_marks',
    ]);
    expect(spec.marks[2].from).toEqual({data: 'layer_0_stack_sites'});
    await expect(new View(parse(spec), {renderer: 'none'}).runAsync()).resolves.toBeDefined();
  });

  it('supports 1D voronoi', () => {
    const model = getModel('circle');
    const selCmpts = model.component.selection;
    const marks: any[] = [{hello: 'world'}];

    expect(nearest.marks(model, selCmpts['seven'] as SelectionComponent<'point'>, duplicate(marks))).toEqual(
      voronoiMark(null, {expr: '0'}),
    );

    expect(nearest.marks(model, selCmpts['eight'] as SelectionComponent<'point'>, duplicate(marks))).toEqual(
      voronoiMark({expr: '0'}),
    );

    expect(nearest.marks(model, selCmpts['nine'] as SelectionComponent<'point'>, duplicate(marks))).toEqual(
      voronoiMark(),
    );
  });
});
