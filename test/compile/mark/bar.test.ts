import {PositionFieldDef, SecondaryFieldDef} from '../../../src/channeldef.js';
import {bar} from '../../../src/compile/mark/bar.js';
import {DEFAULT_STEP} from '../../../src/config.js';
import {defaultBarConfig} from '../../../src/mark.js';
import {parseUnitModelWithScaleAndLayoutSize} from '../../util.js';

describe('Mark: Bar', () => {
  describe('pixel alignment', () => {
    const binned = {field: 'rating', type: 'quantitative' as const, bin: true};
    const count = {aggregate: 'count' as const, type: 'quantitative' as const};
    const histogram = {
      data: {values: [{rating: 1}, {rating: 9}]},
      mark: {type: 'bar' as const, binSpacing: 0},
      encoding: {x: binned, y: count},
    };

    it('aligns the x axis of vertical histograms with no bin spacing', () => {
      const {pixelAlign, x, x2} = bar.encodeEntry(parseUnitModelWithScaleAndLayoutSize(histogram));
      expect(pixelAlign).toEqual({
        signal:
          "abs(scale('x', datum['bin_maxbins_10_rating_end']) - scale('x', datum['bin_maxbins_10_rating'])) >= (0.25) ? 'x' : false",
      });
      expect(x).toMatchObject({offset: {signal: expect.stringMatching(/^0\.5 \+/)}});
      expect(x2).toMatchObject({offset: {signal: expect.stringMatching(/^0\.5 \+/)}});
    });

    it('aligns the y axis of horizontal histograms', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        ...histogram,
        encoding: {x: count, y: binned},
        config: {bar: {minBandSize: 0}},
      });
      expect(bar.encodeEntry(model).pixelAlign).toEqual({value: 'y'});
    });

    it('does not align histograms with positive bin spacing', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        ...histogram,
        mark: {type: 'bar', binSpacing: 0.2},
      });
      expect(bar.encodeEntry(model).pixelAlign).toBeUndefined();
    });

    it('does not infer adjacency for pre-binned intervals or partial-width bars', () => {
      const preBinned = parseUnitModelWithScaleAndLayoutSize({
        ...histogram,
        encoding: {x: {...binned, bin: 'binned'}, x2: {field: 'end'}, y: count},
      });
      const partial = parseUnitModelWithScaleAndLayoutSize({
        ...histogram,
        mark: {...histogram.mark, width: {band: 0.9}},
      });
      expect(bar.encodeEntry(preBinned).pixelAlign).toBeUndefined();
      expect(bar.encodeEntry(partial).pixelAlign).toBeUndefined();
    });

    it('allows disabling alignment', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({...histogram, mark: {...histogram.mark, pixelAlign: false}});
      expect(bar.encodeEntry(model).pixelAlign).toEqual({value: false});
    });
  });

  describe('simple vertical', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar, with y from zero to field value and with band value for x/width', () => {
      expect(props.x).toEqual({scale: 'x', field: 'Origin'});
      expect(props.width).toEqual({signal: `max(0.25, bandwidth('x'))`});
      expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
      expect(props.y2).toEqual({scale: 'y', value: 0});
      expect(props.height).toBeUndefined();
    });
  });

  it('should draw vertical grouped bar, with y from zero to field value and with band value for x/width', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        xOffset: {field: 'SubOrigin', type: 'nominal'},
        y: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });
    const props = bar.encodeEntry(model);
    expect(props.x).toEqual({scale: 'x', field: 'Origin', offset: {scale: 'xOffset', field: 'SubOrigin'}});
    expect(props.width).toEqual({signal: `max(0.25, bandwidth('xOffset'))`});
    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({scale: 'y', value: 0});
    expect(props.height).toBeUndefined();
  });

  it('should draw ranged bars within a discrete y band when yOffset is continuous', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {field: 'Cylinders', type: 'ordinal'},
        yOffset: {field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    expect(props.y).toEqual({scale: 'y', field: 'Cylinders', offset: {scale: 'yOffset', field: 'Acceleration'}});
    expect(props.y2).toEqual({
      scale: 'y',
      field: 'Cylinders',
      offset: {scale: 'yOffset', value: 0},
    });
    expect(props.height).toBeUndefined();
  });

  it('should draw horizontal bar, with y from zero to field value and bar with quantitative x, x2, and y', () => {
    const x: PositionFieldDef<string> = {field: 'q_start', type: 'quantitative'};
    const x2: SecondaryFieldDef<string> = {field: 'q_end'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        x2,
        y: {type: 'quantitative', field: 'Acceleration'},
      },
    });
    const props = bar.encodeEntry(model);
    expect(props.x).toEqual({scale: 'x', field: 'q_start'});
    expect(props.x2).toEqual({scale: 'x', field: 'q_end'});
    expect(props.yc).toEqual({scale: 'y', field: 'Acceleration'});
    expect(props.y).toBeUndefined();
    expect(props.height).toEqual({value: defaultBarConfig.continuousBandSize});
  });

  it('should draw vertical bar, with y from zero to field value and bar with binned x, x2, and y', () => {
    const x: PositionFieldDef<string> = {field: 'bin_start', type: 'quantitative', bin: 'binned'};
    const x2: SecondaryFieldDef<string> = {field: 'bin_end'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        x2,
        y: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);
    expect(props.x).toEqual({scale: 'x', field: 'bin_end'});
    expect(props.x2).toEqual({scale: 'x', field: 'bin_start', offset: 1});
    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({scale: 'y', value: 0});
  });

  it('should draw vertical bar, with y from zero to field value and with band value for x/width when domain that includes zero is specified', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean', scale: {domain: [-1, 1]}},
      },
    });
    const props = bar.encodeEntry(model);

    expect(props.x).toEqual({scale: 'x', field: 'Origin'});
    expect(props.width).toEqual({signal: `max(0.25, bandwidth('x'))`});
    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({scale: 'y', value: 0});
    expect(props.height).toBeUndefined();
  });

  it('should draw vertical bar, with y from "group: height" to field value when domain that excludes zero is specified', () => {
    const y: PositionFieldDef<string> = {
      type: 'quantitative',
      field: 'Acceleration',
      aggregate: 'mean',
      scale: {domain: [1, 2]},
    };
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y,
      },
    });
    const props = bar.encodeEntry(model);

    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({signal: `scale('y', domain('y')[0])`});
    expect(props.height).toBeUndefined();
  });

  it('should draw vertical bar, with y from zeroOrMin to field value when zero=false for y-scale', () => {
    const y: PositionFieldDef<string> = {
      type: 'quantitative',
      field: 'Acceleration',
      aggregate: 'mean',
      scale: {zero: false},
    };
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y,
      },
    });
    const props = bar.encodeEntry(model);

    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({signal: `scale('y', inrange(0, domain('y')) ? 0 : domain('y')[0])`});
    expect(props.height).toBeUndefined();
  });

  it('should draw vertical bar, with y from min to field value when explicit domain does not include zero for y-scale', () => {
    const y: PositionFieldDef<string> = {
      type: 'quantitative',
      field: 'Acceleration',
      aggregate: 'mean',
      scale: {domain: [1, 5]},
    };
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y,
      },
    });
    const props = bar.encodeEntry(model);

    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({signal: `scale('y', domain('y')[0])`});
    expect(props.height).toBeUndefined();
  });

  it("should draw vertical bar, with y from axis's min to field value when y-scale type is log", () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean', scale: {type: 'log'}},
      },
    });
    const props = bar.encodeEntry(model);

    expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
    expect(props.y2).toEqual({signal: `scale('y', domain('y')[0])`});
    expect(props.height).toBeUndefined();
  });

  describe('simple horizontal', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar from zero to field value and with band value for x/width', () => {
      expect(props.y).toEqual({scale: 'y', field: 'Origin'});
      expect(props.height).toEqual({signal: `max(0.25, bandwidth('y'))`});
      expect(props.x).toEqual({scale: 'x', field: 'mean_Acceleration'});
      expect(props.x2).toEqual({scale: 'x', value: 0});
      expect(props.width).toBeUndefined();
    });
  });

  it('should round the left or right end of horizontal bars', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', cornerRadiusEnd: 5},
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {field: 'Acceleration', type: 'quantitative', stack: null},
      },
    });
    const props = bar.encodeEntry(model);
    const roundRight = [{test: 'scale("x", datum["Acceleration"]) > scale("x", 0)', value: 5}, {value: 0}];
    const roundLeft = [{test: 'scale("x", datum["Acceleration"]) < scale("x", 0)', value: 5}, {value: 0}];

    expect(props).toMatchObject({
      cornerRadiusTopRight: roundRight,
      cornerRadiusBottomRight: roundRight,
      cornerRadiusTopLeft: roundLeft,
      cornerRadiusBottomLeft: roundLeft,
    });
  });

  it('should round the top or bottom end of vertical bars', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', cornerRadiusEnd: 5},
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {field: 'Acceleration', type: 'quantitative', stack: null},
      },
    });
    const props = bar.encodeEntry(model);
    const roundTop = [{test: 'scale("y", datum["Acceleration"]) < scale("y", 0)', value: 5}, {value: 0}];
    const roundBottom = [{test: 'scale("y", datum["Acceleration"]) > scale("y", 0)', value: 5}, {value: 0}];

    expect(props).toMatchObject({
      cornerRadiusTopLeft: roundTop,
      cornerRadiusTopRight: roundTop,
      cornerRadiusBottomLeft: roundBottom,
      cornerRadiusBottomRight: roundBottom,
    });
  });

  it('should fall back to explicit corner and generic cornerRadius properties at the non-value end', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', cornerRadiusEnd: 5, cornerRadiusBottomLeft: 8, cornerRadius: 2},
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {field: 'Acceleration', type: 'quantitative', stack: null},
      },
    });
    const props = bar.encodeEntry(model);
    const topEnd = 'scale("y", datum["Acceleration"]) < scale("y", 0)';
    const bottomEnd = 'scale("y", datum["Acceleration"]) > scale("y", 0)';

    expect(props).toMatchObject({
      // cornerRadiusEnd overrides the value end; other corners keep their own radius.
      cornerRadiusTopLeft: [{test: topEnd, value: 5}, {value: 2}],
      cornerRadiusTopRight: [{test: topEnd, value: 5}, {value: 2}],
      cornerRadiusBottomLeft: [{test: bottomEnd, value: 5}, {value: 8}],
      cornerRadiusBottomRight: [{test: bottomEnd, value: 5}, {value: 2}],
    });
  });

  it('should not let a config cornerRadiusEnd override mark corner radii', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', cornerRadius: 2, cornerRadiusTopLeft: 8},
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {field: 'Acceleration', type: 'quantitative', stack: null},
      },
      config: {bar: {cornerRadiusEnd: 5}},
    });
    const props = bar.encodeEntry(model);

    // Mark-level properties beat the config-level cornerRadiusEnd.
    expect(props.cornerRadiusTopLeft).toEqual({value: 8});
    expect(props.cornerRadius).toEqual({value: 2});
    expect(props.cornerRadiusBottomLeft).toBeUndefined();
  });

  it('should apply mark cornerRadiusEnd to all corners for ranged bars', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/population.json'},
      mark: {type: 'bar', cornerRadiusEnd: 5},
      encoding: {
        y: {field: 'age', type: 'ordinal'},
        x: {field: 'people', aggregate: 'q1', type: 'quantitative'},
        x2: {field: 'people', aggregate: 'q3'},
      },
    });

    const props = bar.encodeEntry(model);
    expect(props.cornerRadius).toEqual({value: 5});
    expect(props.cornerRadiusTopRight).toBeUndefined();
    expect(props.cornerRadiusBottomRight).toBeUndefined();
  });

  it('should not let a config cornerRadiusEnd override the mark cornerRadius of ranged bars', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/population.json'},
      mark: {type: 'bar', cornerRadius: 2},
      encoding: {
        y: {field: 'age', type: 'ordinal'},
        x: {field: 'people', aggregate: 'q1', type: 'quantitative'},
        x2: {field: 'people', aggregate: 'q3'},
      },
      config: {bar: {cornerRadiusEnd: 5}},
    });

    const props = bar.encodeEntry(model);
    expect(props.cornerRadius).toEqual({value: 2});
  });

  describe('simple horizontal with height band', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', height: {band: 0.6}},
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar from zero to field value and with band value for x/width', () => {
      expect(props.y).toEqual({scale: 'y', field: 'Origin', band: 0.2});
      expect(props.height).toEqual({signal: `max(0.25, 0.6 * bandwidth('y'))`});
      expect(props.x).toEqual({scale: 'x', field: 'mean_Acceleration'});
      expect(props.x2).toEqual({scale: 'x', value: 0});
      expect(props.width).toBeUndefined();
    });
  });

  it('should draw vertical bar, with y from zero to field value and bar with binned y, y2, and x', () => {
    const y: PositionFieldDef<string> = {field: 'bin_start', type: 'quantitative', bin: 'binned'};
    const y2: SecondaryFieldDef<string> = {field: 'bin_end'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        y2,
        x: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);
    expect(props.y).toEqual({scale: 'y', field: 'bin_end', offset: 1});
    expect(props.y2).toEqual({scale: 'y', field: 'bin_start'});
    expect(props.x).toEqual({scale: 'x', field: 'mean_Acceleration'});
    expect(props.x2).toEqual({scale: 'x', value: 0});
  });

  it('should draw horizontal bar, with y from zero to field value and bar with quantitative y, y2, and x', () => {
    const y: PositionFieldDef<string> = {field: 'q_start', type: 'quantitative'};
    const y2: SecondaryFieldDef<string> = {field: 'q_end'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        y2,
        x: {type: 'quantitative', field: 'Acceleration'},
      },
    });
    const props = bar.encodeEntry(model);
    expect(props.y).toEqual({scale: 'y', field: 'q_start'});
    expect(props.y2).toEqual({scale: 'y', field: 'q_end'});
    expect(props.xc).toEqual({scale: 'x', field: 'Acceleration'});
    expect(props.x).toBeUndefined();
    expect(props.width).toEqual({value: defaultBarConfig.continuousBandSize});
  });

  describe('simple horizontal with point scale', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal', scale: {type: 'point'}},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar from zero to field value and y with center position and height = discreteHeight - 2', () => {
      expect(props.yc).toEqual({scale: 'y', field: 'Origin'});
      expect(props.height).toEqual({value: DEFAULT_STEP - 2});
      expect(props.x).toEqual({scale: 'x', field: 'mean_Acceleration'});
      expect(props.x2).toEqual({scale: 'x', value: 0});
      expect(props.width).toBeUndefined();
    });
  });

  describe('simple horizontal with size value', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
        size: {value: 5},
      },
    });
    const props = bar.encodeEntry(model);

    it('should set height to 5 and center y', () => {
      expect(props.height).toEqual({value: 5});
      expect(props.yc).toEqual({scale: 'y', field: 'Origin', band: 0.5});
    });
  });

  describe('simple horizontal with size value in mark def', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', size: 5},
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should set height to 5 and center y', () => {
      expect(props.height).toEqual({value: 5});
      expect(props.yc).toEqual({scale: 'y', field: 'Origin', band: 0.5});
    });
  });

  describe('simple horizontal with size field', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
        size: {aggregate: 'mean', field: 'Horsepower', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar from zero to field value and with band value for yc/height', () => {
      expect(props.yc).toEqual({scale: 'y', field: 'Origin', band: 0.5});
      expect(props.height).toEqual({scale: 'size', field: 'mean_Horsepower'});
      expect(props.x).toEqual({scale: 'x', field: 'mean_Acceleration'});
      expect(props.x2).toEqual({scale: 'x', value: 0});
      expect(props.width).toBeUndefined();
    });
  });

  describe('horizontal binned', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y and y2', () => {
      expect(props.y2).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower'});
      expect(props.y).toEqual({
        scale: 'y',
        field: 'bin_maxbins_10_Horsepower_end',
        offset: defaultBarConfig.binSpacing,
      });
      expect(props.height).toBeUndefined();
    });
  });

  describe('horizontal binned with offset', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', yOffset: 5},
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y and y2', () => {
      expect(props.y2).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower', offset: 5});
      expect(props.y).toEqual({
        scale: 'y',
        field: 'bin_maxbins_10_Horsepower_end',
        offset: defaultBarConfig.binSpacing + 5,
      });
      expect(props.height).toBeUndefined();
    });
  });

  describe('horizontal binned with offset signal', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', yOffset: {signal: 'a'}},
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y and y2', () => {
      expect(props.y2).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower', offset: {signal: '0.5 + (a + -0.5)'}});
      expect(props.y).toEqual({
        scale: 'y',
        field: 'bin_maxbins_10_Horsepower_end',
        offset: {
          signal: '0.5 + (a + 0.5)',
        },
      });
      expect(props.height).toBeUndefined();
    });
  });

  describe('horizontal binned, sort descending', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative', sort: 'descending'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y and y2', () => {
      expect(props.y2).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower', offset: defaultBarConfig.binSpacing});
      expect(props.y).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower_end'});
      expect(props.height).toBeUndefined();
    });
  });

  describe('horizontal binned, reverse', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative', scale: {reverse: true}};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y and y2', () => {
      expect(props.y2).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower', offset: defaultBarConfig.binSpacing});
      expect(props.y).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower_end'});
      expect(props.height).toBeUndefined();
    });
  });

  describe('vertical binned', () => {
    const x: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};

    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        y: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with x and x2', () => {
      expect(props.x2).toEqual({scale: 'x', field: 'bin_maxbins_10_Horsepower', offset: defaultBarConfig.binSpacing});

      expect(props.x).toEqual({scale: 'x', field: 'bin_maxbins_10_Horsepower_end'});
      expect(props.width).toBeUndefined();
    });
  });

  describe('vertical binned, with width', () => {
    const x: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};

    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', width: 5},
      encoding: {
        x,
        y: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with xc and width', () => {
      expect(props.xc).toEqual({
        signal: 'scale("x", 0.5 * datum["bin_maxbins_10_Horsepower"] + 0.5 * datum["bin_maxbins_10_Horsepower_end"])',
      });
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('vertical binned, sort descending', () => {
    const x: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative', sort: 'descending'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        y: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with x and x2', () => {
      expect(props.x2).toEqual({scale: 'x', field: 'bin_maxbins_10_Horsepower'});
      expect(props.x).toEqual({
        scale: 'x',
        field: 'bin_maxbins_10_Horsepower_end',
        offset: defaultBarConfig.binSpacing,
      });
      expect(props.width).toBeUndefined();
    });
  });

  describe('horizontal binned with ordinal', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {bin: true, field: 'Horsepower', type: 'ordinal'},
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y', () => {
      expect(props.y).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower_range'});
      expect(props.height).toEqual({signal: `max(0.25, bandwidth('y'))`});
    });
  });

  describe('vertical binned with ordinal', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {bin: true, field: 'Horsepower', type: 'ordinal'},
        y: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y', () => {
      expect(props.x).toEqual({scale: 'x', field: 'bin_maxbins_10_Horsepower_range'});
      expect(props.width).toEqual({signal: `max(0.25, bandwidth('x'))`});
    });
  });

  describe('horizontal binned with no spacing', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {binSpacing: 0, minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y and y2', () => {
      expect(props.y2).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower', offset: 0.5});
      expect(props.y).toEqual({scale: 'y', field: 'bin_maxbins_10_Horsepower_end', offset: 0.5});
      expect(props.height).toBeUndefined();
    });
  });

  describe('vertical binned with no spacing', () => {
    const x: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        y: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
      config: {bar: {binSpacing: 0, minBandSize: null}},
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with x and x2', () => {
      expect(props.x2).toEqual({scale: 'x', field: 'bin_maxbins_10_Horsepower', offset: 0.5});
      expect(props.x).toEqual({scale: 'x', field: 'bin_maxbins_10_Horsepower_end', offset: 0.5});
      expect(props.width).toBeUndefined();
    });
  });

  describe('simple horizontal binned with size', () => {
    const y: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y,
        x: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
        size: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with y centered on bin_mid and height = size field', () => {
      expect(props.yc).toEqual({
        signal: 'scale("y", 0.5 * datum["bin_maxbins_10_Horsepower"] + 0.5 * datum["bin_maxbins_10_Horsepower_end"])',
      });
      expect(props.height).toEqual({scale: 'size', field: 'mean_Acceleration'});
    });
  });

  describe('vertical binned with size', () => {
    const x: PositionFieldDef<string> = {bin: true, field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        y: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
        size: {aggregate: 'mean', field: 'Acceleration', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should draw bar with x centered on bin_mid and width = size field', () => {
      expect(props.xc).toEqual({
        signal: 'scale("x", 0.5 * datum["bin_maxbins_10_Horsepower"] + 0.5 * datum["bin_maxbins_10_Horsepower_end"])',
      });
      expect(props.width).toEqual({scale: 'size', field: 'mean_Acceleration'});
    });
  });

  describe('vertical, with log', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {scale: {type: 'log'}, type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });
    const props = bar.encodeEntry(model);

    it("should end on axis's min and has no height", () => {
      expect(props.y2).toEqual({signal: "scale('y', domain('y')[0])"});
      expect(props.height).toBeUndefined();
    });
  });

  describe('horizontal, with log', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {scale: {type: 'log'}, type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });

    const props = bar.encodeEntry(model);

    it("should end on axis's min and has no width", () => {
      expect(props.x2).toEqual({signal: `scale('x', domain('x')[0])`});
      expect(props.width).toBeUndefined();
    });
  });

  describe('vertical, with fit mode', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      width: 120,
      height: 120,
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {aggregate: 'mean', field: 'Horsepower', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should use x and with band true', () => {
      expect(props.x).toEqual({
        scale: 'x',
        field: 'Origin',
      });
      expect(props.width).toEqual({signal: `max(0.25, bandwidth('x'))`});
    });
  });

  describe('horizontal, with fit mode', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      width: 120,
      height: 120,
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {aggregate: 'mean', field: 'Horsepower', type: 'quantitative'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should use y with band true', () => {
      expect(props.y).toEqual({
        scale: 'y',
        field: 'Origin',
      });
      expect(props.height).toEqual({signal: `max(0.25, bandwidth('y'))`});
    });
  });

  describe('vertical with zero=false', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Origin', type: 'nominal'},
        y: {scale: {zero: false}, type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });
    const props = bar.encodeEntry(model);

    it("should end on axis's or zero", () => {
      expect(props.y2).toEqual({signal: `scale('y', inrange(0, domain('y')) ? 0 : domain('y')[0])`});
      expect(props.height).toBeUndefined();
    });
  });

  describe('horizontal with zero=false', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        y: {field: 'Origin', type: 'nominal'},
        x: {scale: {zero: false}, type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });

    const props = bar.encodeEntry(model);
    it("should end on axis's or zero and have no width", () => {
      expect(props.x2).toEqual({signal: `scale('x', inrange(0, domain('x')) ? 0 : domain('x')[0])`});
      expect(props.width).toBeUndefined();
    });
  });

  describe('1D vertical', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: {type: 'bar', width: {band: 0.5}},
      encoding: {
        y: {type: 'quantitative', field: 'Acceleration', aggregate: 'mean'},
      },
    });
    const props = bar.encodeEntry(model);
    it('should have y end on axis, have no-height and have x-offset', () => {
      expect(props.y).toEqual({scale: 'y', field: 'mean_Acceleration'});
      expect(props.y2).toEqual({scale: 'y', value: 0});
      expect(props.height).toBeUndefined();
      expect(props.xc).toEqual({
        mult: 0.5,
        signal: 'width',
      });
      expect(props.width).toEqual({mult: 0.5, field: {group: 'width'}});
    });
  });

  describe('1D vertical with size value', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
        size: {value: 5},
      },
      data: {url: 'data/movies.json'},
    });
    const props = bar.encodeEntry(model);

    it('should have width = 5', () => {
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('1D vertical with config.mark.size', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
      },
      data: {url: 'data/movies.json'},
      config: {
        mark: {size: 5},
      },
    });
    const props = bar.encodeEntry(model);

    it('should not use config.mark.size', () => {
      expect(props.width).toEqual({signal: '0.9 * width'});
    });
  });

  describe('1D vertical with config.bar.discreteBandSize', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/movies.json'},
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
      },
      config: {
        bar: {discreteBandSize: 5},
      },
    });
    const props = bar.encodeEntry(model);

    it('should have width = 5', () => {
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('2D vertical with point scale and config.bar.discreteBandSize', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/movies.json'},
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
        x: {type: 'nominal', field: 'Major_Genre', scale: {type: 'point'}},
      },
      config: {
        bar: {discreteBandSize: 5},
      },
    });
    const props = bar.encodeEntry(model);

    it('should have width = 5', () => {
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('2D vertical with config.bar.discreteBandSize', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/movies.json'},
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
        x: {type: 'nominal', field: 'Major_Genre'},
      },
      config: {
        bar: {discreteBandSize: 5},
      },
    });
    const props = bar.encodeEntry(model);

    it('should have width = 5', () => {
      expect(props.xc).toEqual({field: 'Major_Genre', scale: 'x', band: 0.5});
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('1D vertical with config.bar.size', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/movies.json'},
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
      },
      config: {
        bar: {size: 5},
      },
    });
    const props = bar.encodeEntry(model);

    it('should have width = 5', () => {
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('1D vertical with config.style.bar.size', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/movies.json'},
      mark: 'bar',
      encoding: {
        y: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'},
      },
      config: {
        style: {bar: {size: 5}},
      },
    });
    const props = bar.encodeEntry(model);

    it('should have width = 5', () => {
      expect(props.width).toEqual({value: 5});
    });
  });

  describe('1D horizontal', () => {
    const model = parseUnitModelWithScaleAndLayoutSize({
      mark: 'bar',
      encoding: {x: {type: 'quantitative', field: 'US_Gross', aggregate: 'sum'}},
      data: {url: 'data/movies.json'},
    });
    const props = bar.encodeEntry(model);

    it('should end on axis, have no width, and have y-offset', () => {
      expect(props.x).toEqual({scale: 'x', field: 'sum_US_Gross'});
      expect(props.x2).toEqual({scale: 'x', value: 0});
      expect(props.width).toBeUndefined();
      expect(props.yc).toEqual({
        mult: 0.5,
        signal: 'height',
      });
    });
  });

  describe('QxQ horizontal', () => {
    // This is generally a terrible idea, but we should still test
    // if the output show expected results
    const y: PositionFieldDef<string> = {field: 'Horsepower', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x: {field: 'Acceleration', type: 'quantitative'},
        y,
      },
      config: {
        mark: {orient: 'horizontal'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should produce horizontal bar using x, x2', () => {
      expect(props.x).toEqual({scale: 'x', field: 'Acceleration_end'});
      expect(props.x2).toEqual({scale: 'x', field: 'Acceleration_start'});
      expect(props.yc).toEqual({scale: 'y', field: 'Horsepower'});
      expect(props.height).toEqual({value: defaultBarConfig.continuousBandSize});
    });
  });

  describe('QxQ vertical', () => {
    // This is generally a terrible idea, but we should still test
    // if the output show expected results
    const x: PositionFieldDef<string> = {field: 'Acceleration', type: 'quantitative'};
    const model = parseUnitModelWithScaleAndLayoutSize({
      data: {url: 'data/cars.json'},
      mark: 'bar',
      encoding: {
        x,
        y: {field: 'Horsepower', type: 'quantitative'},
      },
      config: {
        mark: {orient: 'vertical'},
      },
    });
    const props = bar.encodeEntry(model);

    it('should produce horizontal bar using x, x2', () => {
      expect(props.xc).toEqual({scale: 'x', field: 'Acceleration'});
      expect(props.width).toEqual({value: defaultBarConfig.continuousBandSize});
      expect(props.y).toEqual({scale: 'y', field: 'Horsepower_end'});
      expect(props.y2).toEqual({scale: 'y', field: 'Horsepower_start'});
    });
  });

  describe('OxN', () => {
    // This is generally a terrible idea, but we should still test
    // if the output show expected results
    it('should produce vertical bar using x, width', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        data: {url: 'data/cars.json'},
        mark: 'bar',
        encoding: {
          x: {field: 'Origin', type: 'nominal'},
          y: {field: 'Cylinders', type: 'ordinal'},
        },
      });
      const props = bar.encodeEntry(model);

      expect(props.x).toEqual({scale: 'x', field: 'Origin'});
      expect(props.width).toEqual({signal: `max(0.25, bandwidth('x'))`});
      expect(props.y).toEqual({scale: 'y', field: 'Cylinders'});
      expect(props.height).toEqual({signal: `max(0.25, bandwidth('y'))`});
    });
  });

  describe('ranged bar', () => {
    // TODO: gantt chart with temporal

    // TODO: gantt chart with ordinal

    it('vertical bars should work with aggregate', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        data: {url: 'data/population.json'},
        mark: 'bar',
        encoding: {
          x: {field: 'age', type: 'ordinal'},
          y: {field: 'people', aggregate: 'q1', type: 'quantitative'},
          y2: {field: 'people', aggregate: 'q3'},
        },
      });

      const props = bar.encodeEntry(model);
      expect(props.x).toEqual({scale: 'x', field: 'age'});
      expect(props.y).toEqual({scale: 'y', field: 'q1_people'});
      expect(props.y2).toEqual({scale: 'y', field: 'q3_people'});
    });

    it('horizontal bars should work with aggregate', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        data: {url: 'data/population.json'},
        mark: 'bar',
        encoding: {
          y: {field: 'age', type: 'ordinal'},
          x: {field: 'people', aggregate: 'q1', type: 'quantitative'},
          x2: {field: 'people', aggregate: 'q3'},
        },
      });

      const props = bar.encodeEntry(model);
      expect(props.y).toEqual({scale: 'y', field: 'age'});
      expect(props.x).toEqual({scale: 'x', field: 'q1_people'});
      expect(props.x2).toEqual({scale: 'x', field: 'q3_people'});
    });

    it('should apply config cornerRadiusEnd to all corners for ranged bars', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        data: {url: 'data/population.json'},
        mark: 'bar',
        encoding: {
          y: {field: 'age', type: 'ordinal'},
          x: {field: 'people', aggregate: 'q1', type: 'quantitative'},
          x2: {field: 'people', aggregate: 'q3'},
        },
        config: {bar: {cornerRadiusEnd: 5}},
      });

      const props = bar.encodeEntry(model);
      expect(props.cornerRadius).toEqual({value: 5});
      expect(props.cornerRadiusTopRight).toBeUndefined();
      expect(props.cornerRadiusBottomRight).toBeUndefined();
    });
  });

  describe('vertical binned data', () => {
    describe('default offset', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        mark: 'bar',
        encoding: {
          x: {
            field: 'bin_start',
            bin: 'binned',
            type: 'quantitative',
            axis: {
              tickMinStep: 2,
            },
          },
          x2: {
            field: 'bin_end',
          },
          y: {
            field: 'count',
            type: 'quantitative',
          },
        },
        config: {bar: {minBandSize: null}},
      });
      const props = bar.encodeEntry(model);

      it('should draw bar with x and x2', () => {
        expect(props.x2).toEqual({scale: 'x', field: 'bin_start', offset: 1});
        expect(props.x).toEqual({scale: 'x', field: 'bin_end'});
        expect(props.y).toEqual({scale: 'y', field: 'count_end'});
        expect(props.y2).toEqual({scale: 'y', field: 'count_start'});
        expect(props.width).toBeUndefined();
      });
    });

    describe('custom offset', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        mark: {type: 'bar', binSpacing: 10},
        encoding: {
          x: {
            field: 'bin_start',
            bin: 'binned',
            type: 'quantitative',
            axis: {
              tickMinStep: 2,
            },
          },
          x2: {
            field: 'bin_end',
          },
          y: {
            field: 'count',
            type: 'quantitative',
          },
        },
        config: {bar: {minBandSize: null}},
      });
      const props = bar.encodeEntry(model);

      it('should draw bar with x and x2', () => {
        expect(props.x2).toEqual({scale: 'x', field: 'bin_start', offset: 5.5});
        expect(props.x).toEqual({scale: 'x', field: 'bin_end', offset: -4.5});
        expect(props.y).toEqual({scale: 'y', field: 'count_end'});
        expect(props.y2).toEqual({scale: 'y', field: 'count_start'});
        expect(props.width).toBeUndefined();
      });
    });
  });

  describe('horizontal binned data', () => {
    describe('default offset', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        mark: 'bar',
        encoding: {
          y: {
            field: 'bin_start',
            bin: 'binned',
            type: 'quantitative',
            axis: {
              tickMinStep: 2,
            },
          },
          y2: {
            field: 'bin_end',
          },
          x: {
            field: 'count',
            type: 'quantitative',
          },
        },
        config: {bar: {minBandSize: null}},
      });
      const props = bar.encodeEntry(model);

      it('should draw bar with y and y2', () => {
        expect(props.y2).toEqual({scale: 'y', field: 'bin_start'});
        expect(props.y).toEqual({scale: 'y', field: 'bin_end', offset: 1});
        expect(props.x).toEqual({scale: 'x', field: 'count_end'});
        expect(props.x2).toEqual({scale: 'x', field: 'count_start'});
        expect(props.width).toBeUndefined();
      });
    });

    describe('custom offset', () => {
      const model = parseUnitModelWithScaleAndLayoutSize({
        mark: {type: 'bar', binSpacing: 10},
        encoding: {
          y: {
            field: 'bin_start',
            bin: 'binned',
            type: 'quantitative',
            axis: {
              tickMinStep: 2,
            },
          },
          y2: {
            field: 'bin_end',
          },
          x: {
            field: 'count',
            type: 'quantitative',
          },
        },
        config: {bar: {minBandSize: null}},
      });
      const props = bar.encodeEntry(model);

      it('should draw bar with y and y2', () => {
        expect(props.y2).toEqual({scale: 'y', field: 'bin_start', offset: -4.5});
        expect(props.y).toEqual({scale: 'y', field: 'bin_end', offset: 5.5});
        expect(props.x).toEqual({scale: 'x', field: 'count_end'});
        expect(props.x2).toEqual({scale: 'x', field: 'count_start'});
        expect(props.width).toBeUndefined();
      });
    });
  });
});
