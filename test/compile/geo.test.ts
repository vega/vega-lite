import {parse, View} from 'vega';
import {compile} from '../../src/compile/compile.js';
import {TopLevelSpec} from '../../src/spec/index.js';

const coordinates = {
  longitude: {field: 'lon', type: 'quantitative'},
  latitude: {field: 'lat', type: 'quantitative'},
} as const;

async function render(input: TopLevelSpec, checkView?: (view: View) => void) {
  const {spec} = compile(input);
  const view = new View(parse(spec), {renderer: 'none'});
  try {
    await view.runAsync();
    checkView?.(view);
    const scene = view.scenegraph() as any;
    return scene.root.items[0].items.find((mark: {role: string}) => mark.role === 'mark').items as {
      x: number;
      y: number;
      defined?: boolean;
      datum: {lon: number};
    }[];
  } finally {
    view.finalize();
  }
}

describe('invalid geographic coordinates', () => {
  const locations = [
    {lon: 0, lat: 0},
    {lon: 1, lat: 1},
    {lon: 2, lat: 2},
    {lon: 3, lat: 3},
  ];
  const route = [...locations.slice(0, 2), {lon: null, lat: 1}, ...locations.slice(2)];
  const base = {projection: {type: 'equirectangular'}, encoding: coordinates} as const;

  it('excludes invalid positions before fitting the projection', async () => {
    const values = [
      ...locations,
      {lon: null, lat: 1},
      {lon: 2, lat: NaN},
      {lon: 2},
      {lon: '', lat: 0},
      {lon: '  ', lat: 0},
      {lon: false, lat: 0},
      {lon: 1, lat: Infinity},
      {lon: 155, lat: 134},
      {lon: -181, lat: 0},
    ];
    const items = await render({...base, mark: 'point', data: {values}});
    const valid = await render({...base, mark: 'point', data: {values: locations}});
    expect(items.map(({x, y}) => [x, y])).toEqual(valid.map(({x, y}) => [x, y]));
  });

  it('breaks a line at a missing coordinate without joining the two segments', async () => {
    const items = await render({...base, mark: 'line', data: {values: route}});
    expect(items.map((item) => item.defined)).toEqual([true, true, false, true, true]);
  });

  it('preserves path breaks after aggregation has replaced the source coordinates', async () => {
    const items = await render({
      ...base,
      mark: 'line',
      data: {values: route},
      encoding: {...coordinates, strokeWidth: {aggregate: 'count', type: 'quantitative'}},
    });
    expect(items.map((item) => item.defined)).toEqual([true, true, false, true, true]);
  });

  it.each([undefined, null])('accepts nested coordinates with format.parse set to %s', async (formatParse) => {
    const items = await render({
      mark: 'point',
      data: {
        format: {parse: formatParse},
        values: [{place: {lon: '0', lat: '0'}}, {place: {lon: 42, lat: ' 20 '}}, {place: {lon: 'x', lat: 30}}],
      },
      encoding: {longitude: {field: 'place.lon'}, latitude: {field: 'place.lat'}},
    });
    expect(items).toHaveLength(2);
    expect(items.every(({x, y}) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });

  it('preserves the full legend domain when only the points are filtered', async () => {
    const items = await render(
      {
        ...base,
        config: {mark: {invalid: 'break-paths-show-domains'}},
        data: {values: route.map((d) => ({...d, group: d.lon === null ? 'missing' : 'valid'}))},
        mark: 'point',
        encoding: {...coordinates, color: {field: 'group', type: 'nominal'}},
      },
      (view) => expect(view.scale('color').domain()).toEqual(['missing', 'valid']),
    );
    expect(items).toHaveLength(4);
  });

  it('filters a path scale domain without removing the gap in the trail', async () => {
    const items = await render(
      {
        ...base,
        mark: {type: 'trail', invalid: 'break-paths-filter-domains'},
        data: {values: route.map((d) => ({...d, value: d.lon === null ? 999 : d.lon}))},
        encoding: {...coordinates, size: {field: 'value', type: 'quantitative', scale: {nice: false}}},
      },
      (view) => expect(view.scale('size').domain()).toEqual([0, 3]),
    );
    expect(items.map((item) => item.defined)).toEqual([true, true, false, true, true]);
  });

  it.each(['line', 'point'] as const)(
    'uses explicit x and y instead of geographic coordinates for %s',
    async (mark) => {
      const items = await render({
        ...base,
        mark,
        data: {values: route.map((d, i) => ({...d, index: i}))},
        encoding: {...coordinates, x: {field: 'index', type: 'quantitative'}, y: {field: 'lat', type: 'quantitative'}},
      });
      expect(items).toHaveLength(5);
      if (mark === 'line') expect(items.map((item) => item.defined)).toEqual([true, true, true, true, true]);
    },
  );

  it('connects across gaps in filter mode and preserves rows in show mode', async () => {
    const input = {...base, data: {values: route}};
    const line = await render({...input, mark: {type: 'line', invalid: 'filter'}});
    expect(line.map((item) => item.datum.lon)).toEqual([0, 1, 2, 3]);
    const points = await render({...input, mark: 'point', config: {mark: {invalid: 'show'}}});
    expect(points).toHaveLength(route.length);
  });

  it('checks both endpoints of a rule even with an explicit projection scale', async () => {
    const items = await render({
      data: {
        values: [
          {lon: -180, lat: 90, end: 180},
          {lon: 1, lat: 0, end: null},
        ],
      },
      projection: {type: 'equirectangular', scale: 100},
      mark: 'rule',
      encoding: {...coordinates, longitude2: {field: 'end'}, latitude2: {datum: -90}},
    });
    expect(items.map((item) => item.datum.lon)).toEqual([-180]);
  });
});
