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

  it('renders a container-width bar chart when its hidden container becomes visible', async () => {
    const container = document.createElement('div');
    container.style.width = '500px';
    container.style.display = 'none';
    document.body.appendChild(container);

    const spec: TopLevelSpec = {
      width: 'container',
      data: {
        values: [
          {category: 'A', amount: 28},
          {category: 'B', amount: 55},
        ],
      },
      mark: 'bar',
      encoding: {
        x: {field: 'category', type: 'nominal'},
        y: {field: 'amount', type: 'quantitative'},
      },
    };

    const view = new View(parse(compile(spec).spec), {container, renderer: 'svg'});
    try {
      await view.runAsync();
      const chart = container.querySelector('svg')!;
      expect(chart.getAttribute('width')).toBe('0');

      container.style.display = 'block';

      await expect.poll(() => chart.getBoundingClientRect().width).toBe(500);
    } finally {
      view.finalize();
      container.remove();
    }
  });
});
