import * as log from '../../src/log/index.js';
import {parseLayerModel} from '../util.js';

describe('Layer', () => {
  describe('datum-only layer data warning', () => {
    it(
      'warns when a datum-only layer inherits data',
      log.wrap((localLogger) => {
        parseLayerModel({
          data: {values: [{a: 1}, {a: 2}]},
          layer: [
            {
              mark: 'line',
              encoding: {
                x: {field: 'a', type: 'quantitative'},
                y: {field: 'a', type: 'quantitative'},
              },
            },
            {
              mark: 'rule',
              encoding: {
                y: {datum: 300},
              },
            },
          ],
        });

        expect(localLogger.warns).toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );

    it(
      'does not warn when the datum-only layer has its own data',
      log.wrap((localLogger) => {
        parseLayerModel({
          data: {values: [{a: 1}, {a: 2}]},
          layer: [
            {
              mark: 'line',
              encoding: {
                x: {field: 'a', type: 'quantitative'},
                y: {field: 'a', type: 'quantitative'},
              },
            },
            {
              data: {values: [{}]},
              mark: 'rule',
              encoding: {
                y: {datum: 300},
              },
            },
          ],
        });

        expect(localLogger.warns).not.toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );

    it(
      'does not warn when the datum-only layer inherits singleton data',
      log.wrap((localLogger) => {
        parseLayerModel({
          data: {values: [{a: 1}, {a: 2}]},
          layer: [
            {
              mark: 'line',
              encoding: {
                x: {field: 'a', type: 'quantitative'},
                y: {field: 'a', type: 'quantitative'},
              },
            },
            {
              data: {values: [{}]},
              layer: [
                {
                  mark: 'rule',
                  encoding: {
                    y: {datum: 300},
                  },
                },
              ],
            },
          ],
        });

        expect(localLogger.warns).not.toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );

    it(
      'does not warn when the layer encoding uses a field',
      log.wrap((localLogger) => {
        parseLayerModel({
          data: {values: [{a: 1}, {a: 2}]},
          layer: [
            {
              mark: 'rule',
              encoding: {
                y: {datum: 300},
                color: {field: 'a', type: 'nominal'},
              },
            },
          ],
        });

        expect(localLogger.warns).not.toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );

    it(
      'warns when a value-only layer inherits data',
      log.wrap((localLogger) => {
        parseLayerModel({
          data: {values: [{a: 1}, {a: 2}]},
          layer: [
            {
              mark: 'rule',
              encoding: {
                y: {value: 300},
              },
            },
          ],
        });

        expect(localLogger.warns).toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );

    it(
      'does not warn when a conditional encoding uses a field',
      log.wrap((localLogger) => {
        parseLayerModel({
          data: {values: [{a: 1}, {a: 2}]},
          layer: [
            {
              mark: 'point',
              encoding: {
                y: {datum: 300},
                color: {
                  value: 'gray',
                  condition: {test: 'datum.a > 0', field: 'a', type: 'nominal'},
                },
              },
            },
          ],
        });

        expect(localLogger.warns).not.toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );

    it(
      'does not warn without inherited data',
      log.wrap((localLogger) => {
        parseLayerModel({
          layer: [
            {
              mark: 'rule',
              encoding: {
                y: {datum: 300},
              },
            },
          ],
        });

        expect(localLogger.warns).not.toContain(log.message.DATUM_ONLY_LAYER_INHERITS_DATA);
      }),
    );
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
