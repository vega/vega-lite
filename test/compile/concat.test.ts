import * as log from '../../src/log/index.js';
import {DEFAULT_SPACING} from '../../src/spec/base.js';
import {parseConcatModel} from '../util.js';

describe('ConcatModel', () => {
  describe('concat', () => {
    it('initializes a shared interval selection from a later view', () => {
      const model = parseConcatModel({
        hconcat: [
          {
            mark: 'point',
            encoding: {x: {field: 'a', type: 'quantitative'}},
            params: [{name: 'brush', select: {type: 'interval', encodings: ['x']}}],
          },
          {
            mark: 'point',
            encoding: {x: {field: 'b', type: 'quantitative'}},
            params: [{name: 'brush', select: {type: 'interval', encodings: ['x']}, value: {x: [10, 20]}}],
          },
        ],
      });
      model.parseScale();
      model.parseSelections();

      expect(model.assembleSelectionData([])).toEqual([
        {
          name: 'brush_store',
          values: [{unit: 'concat_1', fields: [{field: 'b', channel: 'x', type: 'R'}], values: [[10, 20]]}],
        },
      ]);
    });

    it('should correctly apply columns config', () => {
      const model = parseConcatModel({
        concat: [
          {
            mark: 'point',
            encoding: {
              x: {field: 'a', type: 'ordinal'},
            },
          },
          {
            mark: 'bar',
            encoding: {
              x: {field: 'b', type: 'ordinal'},
              y: {field: 'c', type: 'quantitative'},
            },
          },
        ],
        config: {
          concat: {columns: 1},
        },
      });

      expect(model.layout).toMatchObject({columns: 1, spacing: DEFAULT_SPACING});
    });
  });

  describe('merge scale domains', () => {
    it('should instantiate all children in vconcat', () => {
      const model = parseConcatModel({
        vconcat: [
          {
            mark: 'point',
            encoding: {
              x: {field: 'a', type: 'ordinal'},
            },
          },
          {
            mark: 'bar',
            encoding: {
              x: {field: 'b', type: 'ordinal'},
              y: {field: 'c', type: 'quantitative'},
            },
          },
        ],
      });

      expect(model.children).toHaveLength(2);
      expect(model.layout.columns).toBe(1);
    });

    it('should instantiate all children in hconcat', () => {
      const model = parseConcatModel({
        hconcat: [
          {
            mark: 'point',
            encoding: {
              x: {field: 'a', type: 'ordinal'},
            },
          },
          {
            mark: 'bar',
            encoding: {
              x: {field: 'b', type: 'ordinal'},
              y: {field: 'c', type: 'quantitative'},
            },
          },
        ],
      });

      expect(model.children).toHaveLength(2);
      expect(model.layout.columns).toBeUndefined();
    });

    it('should create correct layout for vconcat', () => {
      const model = parseConcatModel({
        vconcat: [
          {
            mark: 'point',
            encoding: {},
          },
          {
            mark: 'bar',
            encoding: {},
          },
        ],
      });

      expect(model.assembleLayout()).toEqual({
        padding: DEFAULT_SPACING,
        columns: 1,
        bounds: 'full',
        align: 'each',
      });
    });

    it('should create correct layout for hconcat', () => {
      const model = parseConcatModel({
        hconcat: [
          {
            mark: 'point',
            encoding: {},
          },
          {
            mark: 'bar',
            encoding: {},
          },
        ],
      });

      expect(model.layout.columns).toBeUndefined();

      expect(model.assembleLayout()).toEqual({
        padding: DEFAULT_SPACING,
        bounds: 'full',
        align: 'each',
      });
    });
  });

  describe('resolve', () => {
    it('resolves xOffset and yOffset scales independently by default', () => {
      const model = parseConcatModel({
        hconcat: [
          {
            mark: 'bar',
            encoding: {
              x: {field: 'a', type: 'nominal'},
              xOffset: {field: 'b', type: 'nominal'},
              y: {field: 'c', type: 'quantitative'},
            },
          },
          {
            mark: 'bar',
            encoding: {
              x: {field: 'a', type: 'nominal'},
              xOffset: {field: 'b', type: 'nominal'},
              y: {field: 'c', type: 'quantitative'},
            },
          },
        ],
      });
      model.parseScale();

      expect(model.component.resolve.scale.xOffset).toBe('independent');
      expect(model.component.scales.xOffset).toBeUndefined();
      expect(model.children[0].getScaleComponent('xOffset').get('name')).toBe('concat_0_xOffset');
      expect(model.children[1].getScaleComponent('xOffset').get('name')).toBe('concat_1_xOffset');
    });

    it(
      'cannot share axes',
      log.wrap((localLogger) => {
        parseConcatModel({
          hconcat: [],
          resolve: {
            axis: {
              x: 'shared',
            },
          },
        });
        expect(localLogger.warns[0]).toEqual(log.message.CONCAT_CANNOT_SHARE_AXIS);
      }),
    );
  });
});
