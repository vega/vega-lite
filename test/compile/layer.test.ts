import {parseLayerModel} from '../util.js';
import {compile} from '../../src/compile/compile.js';

describe('Layer', () => {
  it('should keep the shared domain sort when a sort channel is missing from one layer', () => {
    const spec = {
      data: {
        values: [
          {label: 'Food', amount: 1200},
          {label: 'Drink', amount: 230},
        ],
      },
      encoding: {
        y: {field: 'label', sort: '-x', title: null, axis: null},
      },
      layer: [
        {
          mark: 'bar',
          encoding: {
            x: {field: 'amount', type: 'quantitative'},
          },
        },
        {
          mark: 'text',
          encoding: {
            text: {field: 'label'},
          },
        },
      ],
    };

    const {spec: compiled} = compile(spec);
    expect(compiled.scales.find((scale) => scale.name === 'y').domain).toMatchObject({
      sort: {field: 'amount', order: 'descending'},
    });

    const {spec: withoutSortField} = compile({...spec, layer: [spec.layer[1]]});
    expect(withoutSortField.scales.find((scale) => scale.name === 'y').domain).not.toHaveProperty('sort');
  });

  describe('parseScale', () => {
    it('should merge domains', () => {
      const model = parseLayerModel({
        layer: [
          {
            mark: 'point',
            encoding: {
              x: {field: 'a', type: 'ordinal'},
            },
          },
          {
            mark: 'point',
            encoding: {
              x: {field: 'b', type: 'ordinal'},
            },
          },
        ],
      });
      expect(model.children).toHaveLength(2);
      model.parseScale();

      expect(model.component.scales['x'].get('domains')).toEqual([
        {
          data: 'layer_0_main',
          field: 'a',
          sort: true,
        },
        {
          data: 'layer_1_main',
          field: 'b',
          sort: true,
        },
      ]);
    });

    it('should use explicit domains if specified', () => {
      const model = parseLayerModel({
        layer: [
          {
            mark: 'point',
            encoding: {
              x: {scale: {domain: [1, 2, 3]}, field: 'b', type: 'ordinal'},
            },
          },
          {
            mark: 'point',
            encoding: {
              x: {field: 'b', type: 'ordinal'},
            },
          },
        ],
      });
      model.parseScale();

      expect(model.component.scales['x'].get('domains')).toEqual([[1, 2, 3]]);
    });
  });

  describe('dual axis chart', () => {
    const model = parseLayerModel({
      layer: [
        {
          mark: 'point',
          encoding: {
            x: {field: 'a', type: 'quantitative'},
          },
        },
        {
          mark: 'point',
          encoding: {
            x: {field: 'b', type: 'quantitative'},
          },
        },
      ],
      resolve: {
        scale: {
          x: 'independent',
        },
      },
    });

    it('should have two children', () => {
      expect(model.children).toHaveLength(2);
    });

    it('should leave scales in children when set to be independent', () => {
      model.parseScale();

      expect(model.component.scales['x']).toBeUndefined();
      expect(model.children[0].component.scales['x'].get('domains')).toEqual([
        {
          data: 'layer_0_main',
          field: 'a',
        },
      ]);
      expect(model.children[1].component.scales['x'].get('domains')).toEqual([
        {
          data: 'layer_1_main',
          field: 'b',
        },
      ]);
    });

    it('should create second axis on top', () => {
      model.parseAxesAndHeaders();

      expect(model.component.axes['x']).toHaveLength(2);
      expect(model.component.axes['x'][1].implicit.orient).toBe('top');
    });
  });
});
