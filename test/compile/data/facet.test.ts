import {FacetNode} from '../../../src/compile/data/facet.js';
import {parseFacetModelWithScale} from '../../util.js';

describe('compile/data/facet', () => {
  describe('assemble', () => {
    it('should calculate column distinct if child has an independent discrete scale with step', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        description: 'A trellis bar chart showing the US population distribution of age groups and gender in 2000.',
        data: {url: 'data/population.json'},
        facet: {column: {field: 'gender', type: 'nominal'}},
        spec: {
          mark: 'bar',
          encoding: {
            y: {
              aggregate: 'sum',
              field: 'people',
              type: 'quantitative',
              axis: {title: 'population'},
            },
            x: {
              field: 'age',
              type: 'ordinal',
            },
            color: {
              field: 'gender',
              type: 'nominal',
              scale: {range: ['#EA98D2', '#659CCA']},
            },
          },
        },
        resolve: {
          scale: {x: 'independent'},
        },
        config: {view: {fill: 'yellow'}},
      });

      const node = new FacetNode(null, model, 'facetName', 'dataName');
      const data = node.assemble();

      expect(data[0]).toEqual({
        name: 'column_domain',
        source: 'dataName',
        transform: [
          {
            type: 'aggregate',
            groupby: ['gender'],
            fields: ['age'],
            ops: ['distinct'],
            as: ['distinct_age'],
          },
        ],
      });
    });

    it('should calculate column and row distinct if child has an independent discrete scale with step and the facet has both row and column', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {
          values: [
            {r: 'r1', c: 'c1', a: 'a1', b: 'b1'},
            {r: 'r1', c: 'c1', a: 'a2', b: 'b2'},
            {r: 'r2', c: 'c2', a: 'a1', b: 'b1'},
            {r: 'r3', c: 'c2', a: 'a3', b: 'b2'},
          ],
        },
        facet: {
          row: {field: 'r', type: 'nominal'},
          column: {field: 'c', type: 'nominal'},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'nominal'},
            x: {field: 'a', type: 'nominal'},
          },
        },
        resolve: {
          scale: {
            x: 'independent',
            y: 'independent',
          },
        },
      });

      const node = new FacetNode(null, model, 'facetName', 'dataName');
      const data = node.assemble();

      // crossed data
      expect(data[0]).toEqual({
        name: 'cross_column_domain_row_domain',
        source: 'dataName',
        transform: [
          {
            type: 'aggregate',
            groupby: ['r', 'c'],
            fields: ['a', 'b'],
            ops: ['distinct', 'distinct'],
          },
        ],
      });

      expect(data[1]).toEqual({
        name: 'column_domain',
        source: 'cross_column_domain_row_domain',
        transform: [
          {
            type: 'aggregate',
            groupby: ['c'],
            fields: ['distinct_a'],
            ops: ['max'],
            as: ['distinct_a'],
          },
        ],
      });

      expect(data[2]).toEqual({
        name: 'row_domain',
        source: 'cross_column_domain_row_domain',
        transform: [
          {
            type: 'aggregate',
            groupby: ['r'],
            fields: ['distinct_b'],
            ops: ['max'],
            as: ['distinct_b'],
          },
        ],
      });
    });

    it('should calculate column and row sort array', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {
          name: 'a',
        },
        facet: {
          row: {field: 'r', type: 'nominal', sort: ['r1', 'r2']},
          column: {field: 'c', type: 'nominal', sort: ['c1', 'c2']},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      const node = new FacetNode(null, model, 'facetName', 'dataName');
      const data = node.assemble();

      expect(data[0]).toEqual({
        name: 'column_domain',
        source: 'dataName',
        transform: [
          {
            type: 'aggregate',
            groupby: ['c'],
            fields: ['column_c_sort_index'],
            ops: ['max'],
            as: ['column_c_sort_index'],
          },
        ],
      });

      expect(data[1]).toEqual({
        name: 'row_domain',
        source: 'dataName',
        transform: [
          {
            type: 'aggregate',
            groupby: ['r'],
            fields: ['row_r_sort_index'],
            ops: ['max'],
            as: ['row_r_sort_index'],
          },
        ],
      });
    });

    it('should calculate column and row sort field', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {
          name: 'a',
        },
        facet: {
          row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'b'}},
          column: {field: 'c', type: 'nominal', sort: {field: 'a'}},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      const node = new FacetNode(null, model, 'facetName', 'dataName');
      const data = node.assemble();

      expect(data[0]).toEqual({
        name: 'column_domain',
        source: 'dataName',
        transform: [
          {
            type: 'aggregate',
            groupby: ['c'],
            fields: ['a'],
            ops: ['min'],
            as: ['a'],
          },
        ],
      });

      expect(data[1]).toEqual({
        name: 'row_domain',
        source: 'dataName',
        transform: [
          {
            type: 'aggregate',
            groupby: ['r'],
            fields: ['b'],
            ops: ['median'],
            as: ['median_b'],
          },
        ],
      });
    });

    it('should assemble lookup datasets for crossed custom facet sort metadata', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {
          name: 'a',
        },
        facet: {
          row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'b'}},
          column: {field: 'c', type: 'nominal', sort: ['c1', 'c2']},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      const node = new FacetNode(null, model, 'facetName', 'dataName');
      const data = node.assemble();

      expect(data).toContainEqual({
        name: 'row_lookup_domain',
        source: 'row_domain',
        transform: [
          {
            type: 'formula',
            expr: `join([isValid(datum["r"]) ? length(toString(datum["r"])) + ':' + toString(datum["r"]) : '-1:'], '|')`,
            as: 'row_facet_key',
          },
        ],
      });

      expect(data).toContainEqual({
        name: 'column_lookup_domain',
        source: 'column_domain',
        transform: [
          {
            type: 'formula',
            expr: `join([isValid(datum["c"]) ? length(toString(datum["c"])) + ':' + toString(datum["c"]) : '-1:'], '|')`,
            as: 'column_facet_key',
          },
        ],
      });

      expect(data.find((d) => d.name === 'crossed_facet_domain')).toBeUndefined();
    });

    it('should sort crossed facets by the original data if the child has an independent discrete scale', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {name: 'a'},
        facet: {
          column: {field: 'c', type: 'nominal', sort: {op: 'median', field: 'v'}},
          row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'v'}},
        },
        spec: {
          mark: 'point',
          encoding: {
            x: {field: 'k', type: 'ordinal'},
            y: {field: 'v', type: 'quantitative'},
          },
        },
        resolve: {scale: {x: 'independent'}},
      });

      const data = new FacetNode(null, model, 'facetName', 'dataName').assemble();
      const key = `join([isValid(datum["c"]) ? length(toString(datum["c"])) + ':' + toString(datum["c"]) : '-1:'], '|')`;

      // The column needs the cardinality of x from the crossed data
      expect(data.slice(1, 3)).toEqual([
        {
          name: 'column_domain_sort',
          source: 'dataName',
          transform: [
            {type: 'aggregate', groupby: ['c'], fields: ['v'], ops: ['median'], as: ['median_v']},
            {type: 'formula', expr: key, as: 'column_facet_key'},
          ],
        },
        {
          name: 'column_domain',
          source: 'cross_column_domain_row_domain',
          transform: [
            {type: 'aggregate', groupby: ['c'], fields: ['distinct_k'], ops: ['max'], as: ['distinct_k']},
            {
              type: 'formula',
              expr: `data("column_domain_sort")[indexof(pluck(data("column_domain_sort"), "column_facet_key"), ${key})]["median_v"]`,
              as: 'median_v',
            },
          ],
        },
      ]);

      // The row doesn't, so it can use the original data
      expect(data[3]).toEqual({
        name: 'row_domain',
        source: 'dataName',
        transform: [{type: 'aggregate', groupby: ['r'], fields: ['v'], ops: ['median'], as: ['median_v']}],
      });
    });
  });

  describe('dependentFields', () => {
    it('should return proper dependent fields', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v2.json',
        data: {
          name: 'a',
        },
        facet: {
          row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'b'}},
          column: {field: 'c', type: 'nominal', sort: [1, 2, 3]},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      const facet = new FacetNode(null, model, 'facetName', 'dataName');

      expect(facet.dependentFields()).toEqual(new Set(['r', 'c', 'b', 'column_c_sort_index']));
    });
  });

  describe('sortIndexFields', () => {
    it('should return the sort index fields of array-sorted channels', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {
          name: 'a',
        },
        facet: {
          row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'b'}},
          column: {field: 'c', type: 'nominal', sort: [1, 2, 3]},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      const facet = new FacetNode(null, model, 'facetName', 'dataName');

      expect(facet.sortIndexFields).toEqual(['column_c_sort_index']);
    });
  });

  describe('canMoveBelowAggregate', () => {
    function facetNodeForFacet(facet: any) {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
        data: {
          name: 'a',
        },
        facet,
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      return new FacetNode(null, model, 'facetName', 'dataName');
    }

    it('should be true without a custom sort', () => {
      const facet = facetNodeForFacet({
        row: {field: 'r', type: 'nominal'},
        column: {field: 'c', type: 'nominal', sort: 'descending'},
      });

      expect(facet.canMoveBelowAggregate).toBe(true);
    });

    it('should be true with sort arrays on unbinned fields', () => {
      const facet = facetNodeForFacet({
        row: {field: 'r', type: 'nominal', sort: ['r1', 'r2']},
        column: {field: 'c', type: 'nominal', sort: [1, 2, 3]},
      });

      expect(facet.canMoveBelowAggregate).toBe(true);
    });

    it('should be false with a sort field definition', () => {
      const facet = facetNodeForFacet({
        row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'b'}},
        column: {field: 'c', type: 'nominal', sort: [1, 2, 3]},
      });

      expect(facet.canMoveBelowAggregate).toBe(false);
    });

    it('should be false with a sort array on a binned field', () => {
      const facet = facetNodeForFacet({
        row: {bin: true, field: 'r', type: 'quantitative', sort: [1, 2, 3]},
      });

      expect(facet.canMoveBelowAggregate).toBe(false);
    });
  });

  describe('hash', () => {
    it('should generate the correct hash', () => {
      const model = parseFacetModelWithScale({
        $schema: 'https://vega.github.io/schema/vega-lite/v2.json',
        data: {
          name: 'a',
        },
        facet: {
          row: {field: 'r', type: 'nominal', sort: {op: 'median', field: 'b'}},
          column: {field: 'c', type: 'nominal', sort: {op: 'median', field: 'a'}},
        },
        spec: {
          mark: 'rect',
          encoding: {
            y: {field: 'b', type: 'quantitative'},
            x: {field: 'a', type: 'quantitative'},
          },
        },
      });

      const facetNode = new FacetNode(null, model, 'facetName', 'dataName');

      expect(facetNode.hash()).toBe(
        'Facet r:{"fields":["r"],"name":"row_domain","sortField":{"field":"b","op":"median"}} c:{"fields":["c"],"name":"column_domain","sortField":{"field":"a","op":"median"}}',
      );
    });
  });
});
