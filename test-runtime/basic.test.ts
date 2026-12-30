import {describe, expect, it} from 'vitest';
import {TopLevelSpec} from '../src/index.js';
import {embed} from './util.js';

describe('Basic', () => {
  for (const type of ['line', 'area'] as const) {
    for (const interpolate of ['step-before', 'step-after'] as const) {
      it(`should draw a horizontal ${interpolate} ${type} in dimension order`, async () => {
        const view = await embed({
          width: 20,
          height: 2,
          data: {
            values: [
              {x: 4, y: 1},
              {x: 1, y: 0},
              {x: 20, y: 2},
            ],
          },
          mark: {type, orient: 'horizontal', interpolate},
          encoding: {x: {field: 'x', type: 'quantitative'}, y: {field: 'y', type: 'quantitative'}},
        });
        const path = document.querySelector(`.mark-${type}.role-mark path`).getAttribute('d');
        // An area continues along its baseline after drawing the same stepped edge as a line.
        const edge = interpolate === 'step-before' ? 'M1,2L1,1L4,1L4,0L20,0' : 'M1,2L4,2L4,1L20,1L20,0';
        view.finalize();
        expect(path).toContain(edge);
      });
    }
  }

  it('should render a chart', async () => {
    const spec: TopLevelSpec = {
      mark: 'bar',
      data: {
        values: [
          {a: 'A', b: 28},
          {a: 'B', b: 55},
          {a: 'C', b: 43},
          {a: 'D', b: 91},
          {a: 'E', b: 81},
          {a: 'F', b: 53},
          {a: 'G', b: 19},
          {a: 'H', b: 87},
          {a: 'I', b: 52},
        ],
      },
      encoding: {
        x: {field: 'a'},
        y: {field: 'b', type: 'quantitative'},
      },
    };

    const view = await embed(spec);

    const svg = await view.toSVG();

    await expect(svg).toMatchFileSnapshot('./snapshots/basic.svg');
  });
});
