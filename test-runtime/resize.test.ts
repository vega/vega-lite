import {parse, resetSVGDefIds, View} from 'vega';
import {describe, expect, it} from 'vitest';
import {compile, TopLevelSpec} from '../src/index.js';

describe('Responsive container sizing at runtime', () => {
  it('updates width and height when the container resizes', async () => {
    document.body.innerHTML = '';
    resetSVGDefIds();

    const div = document.createElement('div');
    div.style.width = '240px';
    div.style.height = '160px';
    document.body.appendChild(div);

    const spec: TopLevelSpec = {
      width: 'container',
      height: 'container',
      padding: 0,
      data: {values: [{a: 0}]},
      mark: 'point',
    };

    const view = new View(parse(compile(spec).spec), {container: div, renderer: 'svg'});
    await view.runAsync();

    expect(view.signal('width')).toBe(240);
    expect(view.signal('height')).toBe(160);

    div.style.width = '360px';
    div.style.height = '220px';

    await expect.poll(() => view.signal('width')).toBe(360);
    await expect.poll(() => view.signal('height')).toBe(220);

    view.finalize();
  });
});

describe('Shared step sizes in concatenated charts', () => {
  it('keeps the bars and axes inside the SVG when fitting a step-based width', async () => {
    const child = {
      mark: 'bar',
      encoding: {
        x: {field: 'a', type: 'ordinal', axis: {labelAngle: 0}},
        y: {field: 'b', type: 'quantitative'},
      },
    } as const;
    const spec: TopLevelSpec = {
      data: {
        values: [
          {a: 'A', b: 28},
          {a: 'B', b: 55},
          {a: 'C', b: 43},
        ],
      },
      vconcat: [child, child],
      resolve: {scale: {x: 'shared'}},
      autosize: {type: 'fit-x', contains: 'padding'},
    };
    const div = document.createElement('div');
    document.body.appendChild(div);
    const view = new View(parse(compile(spec).spec), {container: div, renderer: 'svg'});
    try {
      await view.runAsync();
      const svg = div.querySelector('svg');
      const viewport = svg.getBoundingClientRect();
      const content = svg.firstElementChild.getBoundingClientRect();
      expect(content.width).toBeGreaterThan(0);
      expect(content.left).toBeGreaterThanOrEqual(viewport.left);
      expect(content.right).toBeLessThanOrEqual(viewport.right);
    } finally {
      view.finalize();
      div.remove();
    }
  });
});
