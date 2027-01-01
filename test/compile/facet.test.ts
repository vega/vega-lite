import {parse, type SignalRef, View} from 'vega';
import {ROW} from '../../src/channel.js';
import {compile} from '../../src/compile/compile.js';
import {FacetModel} from '../../src/compile/facet.js';
import {assembleLabelTitle} from '../../src/compile/header/assemble.js';
import * as log from '../../src/log/index.js';
import {DEFAULT_SPACING} from '../../src/spec/base.js';
import {FacetFieldDef, FacetMapping} from '../../src/spec/facet.js';
import {NormalizedFacetSpec, NormalizedUnitSpec} from '../../src/spec/index.js';
import {ORDINAL} from '../../src/type.js';
import {parseFacetModel, parseFacetModelWithScale} from '../util.js';

function getFacetLayoutItems(view: View) {
  const cells: {x: number; y: number; datum: Record<string, unknown>}[] = [];
  const rowHeaders: {y: number; datum: Record<string, unknown>}[] = [];
  const columnHeaders: {x: number; datum: Record<string, unknown>}[] = [];
  const scenegraph = view.scenegraph() as unknown as {root: unknown};

  function walk(item: any) {
    if (!item) {
      return;
    }

    if (item.datum) {
      if (item.mark?.name === 'cell') {
        cells.push(item);
      } else if (item.mark?.name === 'row_header') {
        rowHeaders.push(item);
      } else if (item.mark?.name === 'column_header') {
        columnHeaders.push(item);
      }
    }

    if (Array.isArray(item.items)) {
      for (const child of item.items) {
        walk(child);
      }
    }
  }

  walk(scenegraph.root);

  return {
    cells: cells.sort((a, b) => a.y - b.y || a.x - b.x),
    rowHeaders: rowHeaders.sort((a, b) => a.y - b.y),
    columnHeaders: columnHeaders.sort((a, b) => a.x - b.x),
  };
}

describe('FacetModel', () => {
  describe('initFacet', () => {
    it(
      'should drop channel without field and value and throws warning',
      log.wrap((localLogger) => {
        const model = parseFacetModel({
          facet: {
            row: {type: 'ordinal'},
          },
          spec: {
            mark: 'point',
            encoding: {},
          },
        });
        expect(model.facet).not.toHaveProperty('row');
        expect(localLogger.warns[0]).toEqual(log.message.emptyFieldDef({type: ORDINAL}, ROW));
      }),
    );

    it(
      'should throw warning about quantitative field used for faceting',
      log.wrap((localLogger) => {
        const model = parseFacetModel({
          facet: {
            row: {field: 'a', type: 'quantitative'},
          },
          spec: {
            mark: 'point',
            encoding: {},
          },
        });
        expect(model.facet).toEqual({row: {field: 'a', type: 'quantitative'}});
        expect(localLogger.warns[0]).toEqual(log.message.channelShouldBeDiscrete(ROW));
      }),
    );

    it('converts orient to titleOrient and labelOrient', () => {
      const model = parseFacetModel({
        facet: {
          row: {field: 'a', type: 'nominal', header: {orient: 'right'}},
        },
        spec: {
          mark: 'point',
          encoding: {},
        },
      });
      expect(model.facet).toEqual({
        row: {field: 'a', type: 'nominal', header: {titleOrient: 'right', labelOrient: 'right'}},
      });
    });

    it('keeps header: null', () => {
      const model = parseFacetModel({
        facet: {
          row: {field: 'a', type: 'nominal', header: null},
        },
        spec: {
          mark: 'point',
          encoding: {},
        },
      });
      expect(model.facet).toEqual({
        row: {field: 'a', type: 'nominal', header: null},
      });
    });
  });

  describe('parseAxisAndHeader', () => {
    // TODO: add more tests
    // - correctly join title for nested facet
    // - correctly generate headers with right labels and axes

    it('applies text format to the fieldref of a temporal field', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {timeUnit: 'year', field: 'date', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
            y: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parseAxesAndHeaders();
      const headerMarks = model.assembleHeaderMarks();
      const columnHeader = headerMarks.filter((d) => {
        return d.name === 'column_header';
      })[0];

      expect(columnHeader.title.text.signal).toBeTruthy();
    });

    it('applies number format for fieldref of a quantitative field', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'nominal', header: {format: 'd'}},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
            y: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parseAxesAndHeaders();
      const headerMarks = model.assembleHeaderMarks();
      const columnHeader = headerMarks.filter((d) => {
        return d.name === 'column_header';
      })[0];

      expect(columnHeader.title.text.signal).toBeTruthy();
    });

    it('ignores number format for fieldref of a binned field', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {bin: true, field: 'a', type: 'quantitative'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
            y: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parseAxesAndHeaders();
      const headerMarks = model.assembleHeaderMarks();
      const columnHeader = headerMarks.filter((d) => {
        return d.name === 'column_header';
      })[0];

      expect(columnHeader.title.text.signal).toBeTruthy();
    });

    describe('with independent scales in a layer', () => {
      const x = {field: 'a', type: 'quantitative'} as const;
      const b = {field: 'b', type: 'quantitative'} as const;
      const c = {field: 'c', type: 'quantitative'} as const;
      const facet = {field: 'd', type: 'nominal'} as const;
      const resolve = {scale: {y: 'independent'}} as const;
      const line = (y: typeof b | typeof c | {field: string; type: 'temporal'}): NormalizedUnitSpec => ({
        mark: 'line',
        encoding: {x, y},
      });
      const layer = [line(b), line(c)];

      function assembleAxes(spec: NormalizedFacetSpec) {
        const vgSpec = compile({data: {values: [{a: 1, b: 2, c: 3, d: 4}]}, ...spec}).spec;
        // Vega throws if an axis refers to a scale that is not in scope.
        expect(() => parse(vgSpec)).not.toThrow();

        const mainAxes = (marks: any[]) =>
          marks
            .flatMap((mark) => mark.axes ?? [])
            .filter((axis) => axis.labels !== false)
            .map(({scale, orient}) => `${scale} ${orient}`);
        return {
          cell: mainAxes(vgSpec.marks.filter(({name}) => name === 'cell')),
          header: mainAxes(vgSpec.marks.filter(({name}) => name !== 'cell')),
        };
      }

      it.each([
        ['facet', facet],
        ['column', {column: facet}],
        ['row', {row: facet}],
      ])('keeps their axes in the cells for %s', (_, facetMapping) => {
        const {cell, header} = assembleAxes({facet: facetMapping, spec: {layer, resolve}});
        expect(cell).toEqual(['child_layer_0_y left', 'child_layer_1_y right']);
        expect(header).toEqual(['x bottom']);
      });

      it('keeps their axes in the cells for x', () => {
        const {cell, header} = assembleAxes({
          facet: {row: facet},
          spec: {
            layer: [
              {mark: 'point', encoding: {x, y: b}},
              {mark: 'point', encoding: {x: c, y: b}},
            ],
            resolve: {scale: {x: 'independent'}},
          },
        });
        expect(cell).toEqual(['child_layer_0_x bottom', 'child_layer_1_x top']);
        expect(header).toEqual(['y left']);
      });

      it('keeps their axes in the cells if the layer is nested in another layer', () => {
        const {cell, header} = assembleAxes({
          facet: {column: facet},
          spec: {layer: [{layer, resolve}, line(b)]},
        });
        expect(cell).toEqual(['child_layer_0_layer_0_y left', 'child_layer_0_layer_1_y right']);
        expect(header).toEqual(['y left', 'x bottom']);
      });

      it('keeps their axes in the cells if the scale types cannot be merged', () => {
        const {cell, header} = assembleAxes({
          facet: {column: facet},
          spec: {layer: [line(b), line({field: 'c', type: 'temporal'})]},
        });
        expect(cell).toEqual(['child_layer_0_y left', 'child_layer_1_y right']);
        expect(header).toEqual(['x bottom']);
      });

      it('still shares the axes of the other layers', () => {
        const {cell, header} = assembleAxes({
          facet: {column: facet},
          spec: {layer: [line(b), {layer: [{mark: 'rule', encoding: {x}}], resolve}]},
        });
        expect(cell).toEqual([]);
        expect(header).toEqual(['y left', 'x bottom']);
      });
    });
  });

  describe('parseScale', () => {
    it('should correctly set scale component for a model', () => {
      const model = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
          },
        },
      });

      expect(model.component.scales['x']).toBeTruthy();
    });

    it('should create independent scales if resolve is set to independent', () => {
      const model = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
          },
        },
        resolve: {
          scale: {
            x: 'independent',
          },
        },
      });

      expect(!model.component.scales['x']).toBeTruthy();
    });
  });

  describe('assembleHeaderMarks', () => {
    it('should sort headers in ascending order', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
            y: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parseAxesAndHeaders();

      const headerMarks = model.assembleHeaderMarks();
      const columnHeader = headerMarks.filter((d) => {
        return d.name === 'column_header';
      })[0];

      expect(columnHeader.sort).toEqual({field: 'datum["a"]', order: 'ascending'});
    });
  });

  describe('assembleGroup', () => {
    it('includes a columns fields in the encode block for facet with column that parent is also a facet.', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'ordinal'},
        },
        spec: {
          facet: {
            column: {field: 'c', type: 'ordinal'},
          },
          spec: {
            mark: 'point',
            encoding: {
              x: {field: 'b', type: 'quantitative'},
            },
          },
        },
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);
      model.parseData();
      const group = model.child.assembleGroup([]);
      expect(group.encode.update.columns).toEqual({field: 'distinct_c'});
    });
  });

  describe('assembleLayout', () => {
    it('returns a layout with a column signal for facet with column', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
          },
        },
      });
      const layout = model.assembleLayout();
      expect(layout).toEqual({
        padding: DEFAULT_SPACING,
        columns: {
          signal: "length(data('column_domain'))",
        },
        bounds: 'full',
        align: 'all',
      });
    });

    it('should not align independent scales for column', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'ordinal'},
          },
        },
        resolve: {
          scale: {
            x: 'independent',
          },
        },
      });
      const layout = model.assembleLayout();
      expect(layout).toEqual({
        padding: DEFAULT_SPACING,
        columns: {
          signal: "length(data('column_domain'))",
        },
        bounds: 'full',
        align: 'none',
      });
    });

    it('should not align independent scales for row', () => {
      const model = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            y: {field: 'b', type: 'ordinal'},
          },
        },
        resolve: {
          scale: {
            y: 'independent',
          },
        },
      });
      const layout = model.assembleLayout();
      expect(layout).toEqual({
        padding: DEFAULT_SPACING,
        columns: 1,
        bounds: 'full',
        align: 'none',
      });
    });

    it('returns a layout without a column signal for facet with column that parent is also a facet.', () => {
      const model = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'ordinal'},
        },
        spec: {
          facet: {
            column: {field: 'c', type: 'ordinal'},
          },
          spec: {
            mark: 'point',
            encoding: {
              x: {field: 'b', type: 'quantitative'},
            },
          },
        },
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);
      const layout = model.child.assembleLayout();
      expect(layout).not.toHaveProperty('columns');
    });

    it('correctly applies columns config.', () => {
      const model = parseFacetModelWithScale({
        facet: {field: 'a', type: 'ordinal'},
        spec: {
          facet: {
            column: {field: 'c', type: 'ordinal'},
          },
          spec: {
            mark: 'point',
            encoding: {
              x: {field: 'b', type: 'quantitative'},
            },
          },
        },
        config: {facet: {columns: 3}},
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);

      expect(model.layout).toMatchObject({columns: 3});
    });

    it('returns a layout with header band if child spec is also a facet', () => {
      const model = parseFacetModelWithScale({
        data: {url: 'data/cars.json'},
        facet: {row: {field: 'Origin', type: 'ordinal'}},
        spec: {
          facet: {row: {field: 'Cylinders', type: 'ordinal'}},
          spec: {
            mark: 'point',
            encoding: {
              x: {field: 'Horsepower', type: 'quantitative'},
              y: {field: 'Acceleration', type: 'quantitative'},
            },
          },
        },
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);
      model.parseLayoutSize();
      model.parseAxesAndHeaders();
      const layout = model.assembleLayout();
      expect(layout.headerBand).toEqual({row: 0.5});
    });

    it('returns a layout with titleAnchor ="end" when titleOrient is right', () => {
      const model = parseFacetModelWithScale({
        data: {url: 'data/cars.json'},
        facet: {row: {field: 'Origin', type: 'ordinal', header: {titleOrient: 'right'}}},
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'Horsepower', type: 'quantitative'},
            y: {field: 'Acceleration', type: 'quantitative'},
          },
        },
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);
      model.parseLayoutSize();
      model.parseAxesAndHeaders();
      const layout = model.assembleLayout();
      expect(layout.titleAnchor).toEqual({row: 'end'});
    });

    it('returns a layout with titleAnchor ="end" when titleOrient is bottom', () => {
      const model = parseFacetModelWithScale({
        data: {url: 'data/cars.json'},
        facet: {column: {field: 'Origin', type: 'ordinal', header: {titleOrient: 'bottom'}}},
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'Horsepower', type: 'quantitative'},
            y: {field: 'Acceleration', type: 'quantitative'},
          },
        },
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);
      model.parseLayoutSize();
      model.parseAxesAndHeaders();
      const layout = model.assembleLayout();
      expect(layout.titleAnchor).toEqual({column: 'end'});
    });
  });

  describe('assembleMarks', () => {
    it('add label title for orthogonal orient label', () => {
      const facet: FacetMapping<string, FacetFieldDef<string, SignalRef>> = {
        row: {field: 'a', type: 'ordinal', header: {labelOrient: 'top'}},
      };
      const model: FacetModel = parseFacetModelWithScale({
        facet,
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].title).toEqual(assembleLabelTitle(facet.row, 'row', model.config));
    });

    it('should add cross and sort if we facet by multiple dimensions', () => {
      const model: FacetModel = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal'},
          column: {field: 'b', type: 'ordinal'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].from.facet.aggregate.cross).toBeTruthy();
      expect(marks[0].sort).toEqual({
        field: ['datum["a"]', 'datum["b"]'],
        order: ['ascending', 'ascending'],
      });
    });

    it('should add cross and sort if we facet by multiple dimensions with sort array', () => {
      const model: FacetModel = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal', sort: ['a1', 'a2']},
          column: {field: 'b', type: 'ordinal', sort: ['b1', 'b2']},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].from).toEqual({
        facet: expect.objectContaining({
          name: 'facet',
          groupby: ['a', 'b'],
          aggregate: {cross: true},
        }),
      });
      expect(marks[0].sort).toEqual({
        field: [
          expect.objectContaining({expr: expect.stringContaining('["row_a_sort_index"]')}),
          expect.objectContaining({expr: expect.stringContaining('["column_b_sort_index"]')}),
        ],
        order: ['ascending', 'ascending'],
      });
    });

    it('should add cross and sort if we facet by multiple dimensions with sort fields', () => {
      const model: FacetModel = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal', sort: {field: 'd', op: 'median'}},
          column: {field: 'b', type: 'ordinal', sort: {field: 'e', op: 'median'}},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'c', type: 'quantitative'},
          },
        },
      });
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].from).toEqual({
        facet: expect.objectContaining({
          name: 'facet',
          groupby: ['a', 'b'],
          aggregate: {cross: true},
        }),
      });

      expect(marks[0].sort).toEqual({
        field: [
          expect.objectContaining({expr: expect.stringContaining('["median_d"]')}),
          expect.objectContaining({expr: expect.stringContaining('["median_e"]')}),
        ],
        order: ['ascending', 'ascending'],
      });
    });

    it('should create one crossed facet tuple per row-column pair at runtime', async () => {
      const {spec} = compile({
        data: {
          values: [
            {first: 'A', second: 'a', value: 'A/a'},
            {first: 'B', second: 'a', value: 'B/a'},
            {first: 'C', second: 'a', value: 'C/a'},
            {first: 'A', second: 'b', value: 'A/b'},
            {first: 'B', second: 'b', value: 'B/b'},
          ],
        },
        facet: {
          row: {field: 'second', type: 'ordinal', sort: ['b', 'a']},
          column: {field: 'first', type: 'ordinal', sort: ['C', 'A', 'B']},
        },
        spec: {
          mark: 'text',
          encoding: {
            text: {field: 'value'},
          },
        },
      });

      const view = new View(parse(spec), {renderer: 'none'});
      await view.runAsync();

      const {cells, rowHeaders, columnHeaders} = getFacetLayoutItems(view);

      expect(rowHeaders.map((item) => item.datum.second)).toEqual(['b', 'a']);
      expect(columnHeaders.map((item) => item.datum.first)).toEqual(['C', 'A', 'B']);

      expect(cells).toHaveLength(6);
      expect(cells.map((item) => item.datum)).toEqual([
        expect.objectContaining({first: 'C', second: 'b'}),
        expect.objectContaining({first: 'A', second: 'b'}),
        expect.objectContaining({first: 'B', second: 'b'}),
        expect.objectContaining({first: 'C', second: 'a'}),
        expect.objectContaining({first: 'A', second: 'a'}),
        expect.objectContaining({first: 'B', second: 'a'}),
      ]);
    });

    it('should populate sort field metadata for missing crossed facet tuples at runtime', async () => {
      const {spec} = compile({
        data: {
          values: [
            {first: 'A', second: 'a', row_order: 1, column_order: 2, value: 'A/a'},
            {first: 'B', second: 'a', row_order: 1, column_order: 0, value: 'B/a'},
            {first: 'C', second: 'a', row_order: 1, column_order: 1, value: 'C/a'},
            {first: 'A', second: 'b', row_order: 0, column_order: 2, value: 'A/b'},
            {first: 'B', second: 'b', row_order: 0, column_order: 0, value: 'B/b'},
          ],
        },
        facet: {
          row: {field: 'second', type: 'ordinal', sort: {field: 'row_order', op: 'max'}},
          column: {field: 'first', type: 'ordinal', sort: {field: 'column_order', op: 'max'}},
        },
        spec: {
          mark: 'text',
          encoding: {
            text: {field: 'value'},
          },
        },
      });

      const view = new View(parse(spec), {renderer: 'none'});
      await view.runAsync();

      const {cells, rowHeaders, columnHeaders} = getFacetLayoutItems(view);

      expect(rowHeaders.map((item) => item.datum.second)).toEqual(['b', 'a']);
      expect(columnHeaders.map((item) => item.datum.first)).toEqual(['B', 'C', 'A']);

      expect(cells).toHaveLength(6);
      expect(cells.map((item) => item.datum)).toEqual([
        expect.objectContaining({first: 'B', second: 'b'}),
        expect.objectContaining({first: 'C', second: 'b'}),
        expect.objectContaining({first: 'A', second: 'b'}),
        expect.objectContaining({first: 'B', second: 'a'}),
        expect.objectContaining({first: 'C', second: 'a'}),
        expect.objectContaining({first: 'A', second: 'a'}),
      ]);
    });

    it('should add calculate cardinality for independent scales', () => {
      const model: FacetModel = parseFacetModelWithScale({
        facet: {
          row: {field: 'a', type: 'ordinal'},
        },
        spec: {
          mark: 'rect',
          encoding: {
            x: {field: 'b', type: 'nominal'},
            y: {field: 'c', type: 'nominal'},
          },
        },
        resolve: {
          scale: {
            x: 'independent',
            y: 'independent',
          },
        },
      });
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].from.facet.aggregate).toEqual({
        fields: ['b', 'c'],
        ops: ['distinct', 'distinct'],
        as: ['distinct_b', 'distinct_c'],
      });
    });

    it('should add calculate cardinality for child column facet', () => {
      const model: FacetModel = parseFacetModelWithScale({
        facet: {
          column: {field: 'a', type: 'nominal'},
        },
        spec: {
          facet: {
            column: {field: 'c', type: 'nominal'},
          },
          spec: {
            mark: 'point',
            encoding: {
              x: {field: 'b', type: 'quantitative'},
            },
          },
        },
        // TODO: remove "any" once we support all facet listed in https://github.com/vega/vega-lite/issues/2760
      } as any);
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].from.facet.aggregate).toEqual({
        fields: ['c'],
        ops: ['distinct'],
        as: ['distinct_c'],
      });
    });

    it('includes both bin start and end in the facet groupby', () => {
      const model: FacetModel = parseFacetModelWithScale({
        facet: {
          column: {bin: true, field: 'a', type: 'quantitative'},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
          },
        },
      });
      model.parse();

      const marks = model.assembleMarks();

      expect(marks[0].from.facet.groupby).toEqual(['bin_maxbins_6_a', 'bin_maxbins_6_a_end']);
    });
  });
});
