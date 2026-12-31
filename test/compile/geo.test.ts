import {parse, View} from 'vega';
import {compile} from '../../src/compile/compile.js';
import {TopLevelSpec} from '../../src/spec/index.js';

const coordinates = {
  longitude: {field: 'lon', type: 'quantitative'},
  latitude: {field: 'lat', type: 'quantitative'},
} as const;

async function render(input: TopLevelSpec) {
  const {spec} = compile(input);
  const view = new View(parse(spec), {renderer: 'none'});
  try {
    await view.runAsync();
    const scene = view.scenegraph() as any;
    return scene.root.items[0].items[0].items as {x: number; y: number; defined?: boolean; datum: {lon: number}}[];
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

  it('accepts numeric strings and zero in nested coordinate fields', async () => {
    const items = await render({
      mark: 'point',
      data: {values: [{place: {lon: '0', lat: '0'}}, {place: {lon: 42, lat: ' 20 '}}, {place: {lon: 'x', lat: 30}}]},
      encoding: {longitude: {field: 'place.lon'}, latitude: {field: 'place.lat'}},
    });
    expect(items).toHaveLength(2);
    expect(items.every(({x, y}) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });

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
