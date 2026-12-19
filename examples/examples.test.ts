import {Ajv, ErrorObject} from 'ajv';
import draft6Schema from 'ajv/lib/refs/json-schema-draft-06.json';
import fs from 'node:fs';
import path from 'node:path';
import {Spec as VgSpec} from 'vega';
import vgSchema from '../node_modules/vega/build/vega-schema.json';
import vlSchema from '../build/vega-lite-schema.json';
import {compile} from '../src/compile/compile.js';
import {Encoding} from '../src/encoding.js';
import * as log from '../src/log/index.js';
import {TopLevelSpec} from '../src/spec/index.js';
import {duplicate} from '../src/util.js';

// Workaround for https://github.com/ajv-validator/ajv-formats/issues/85
import _addFormats from 'ajv-formats';
const addFormats = _addFormats as unknown as typeof _addFormats.default;

// import {inspect} from 'util';

const ajv = new Ajv({
  allowUnionTypes: true,
  strictTypes: false,
  strictTuples: false,
});

ajv.addFormat('color-hex', () => true);
addFormats(ajv);

// for Vega until it's fixed
ajv.addMetaSchema(draft6Schema);
ajv.addKeyword('defs');
ajv.addKeyword('refs');

const validateVl = ajv.compile(vlSchema);
const validateVg = ajv.compile(vgSchema);

function validateVL(spec: TopLevelSpec) {
  const valid = validateVl(spec);
  const errors = validateVl.errors;
  if (!valid) {
    // uncomment to show schema validation error details
    // console.log(inspect(errors, {depth: 10, colors: true}));
  }

  expect(errors?.map((err: ErrorObject) => err.message).join(', ')).toBeUndefined();
  expect(valid).toBe(true);

  expect(spec.$schema.substring(0, 42)).toBe('https://vega.github.io/schema/vega-lite/v6');
}

function validateVega(vegaSpec: VgSpec) {
  const valid = validateVg(vegaSpec);
  const errors = validateVg.errors;
  if (!valid) {
    // uncomment to show schema validation  error details
    // console.log(inspect(errors, {depth: 10, colors: true}));
  }

  expect(errors?.map((err: ErrorObject) => err.message).join(', ')).toBeUndefined();
  expect(valid).toBe(true);
}

const BROKEN_SUFFIX = '_broken.vl.json';
const FUTURE_SUFFIX = '_future.vl.json';

const examples = fs.readdirSync('examples/specs').map((file) => `examples/specs/${file}`);
const normalizedExamples = fs
  .readdirSync('examples/specs/normalized')
  .map((file) => `examples/specs/normalized/${file}`);

for (const example of [...examples, ...normalizedExamples]) {
  if (path.extname(example) !== '.json') {
    continue;
  }
  const jsonSpec = JSON.parse(fs.readFileSync(example).toString());
  const originalSpec = duplicate(jsonSpec);

  describe(
    example,
    log.wrap((localLogger) => {
      const vegaSpec: VgSpec = compile(jsonSpec).spec;

      it('should not cause any side effects', () => {
        expect(jsonSpec).toEqual(originalSpec);
      });

      it('should be valid Vega-Lite with proper $schema', () => {
        if (example.endsWith(FUTURE_SUFFIX)) {
          return;
        }
        validateVL(jsonSpec);
      });

      it('should not produce any warning', () => {
        if (example.endsWith(BROKEN_SUFFIX)) {
          return;
        }

        expect(localLogger.warns).toEqual([]);
      });

      it('should produce valid Vega', () => {
        if (example.endsWith(BROKEN_SUFFIX)) {
          return;
        }

        validateVega(vegaSpec);
      });
    }),
  );
}

describe('Datum encodings', () => {
  const cases: Encoding<string>[] = [
    {color: {datum: 'A', scale: {range: ['red']}, legend: null}},
    {color: {datum: 'A', condition: {test: 'true', field: 'a', type: 'nominal'}}},
    {color: {field: 'a', type: 'nominal', condition: {test: 'true', datum: 'A'}}},
    {text: {datum: 'A', condition: {test: 'true', field: 'a', type: 'nominal'}}},
    {color: {datum: 'A', condition: [{test: 'true', value: 'red'}]}},
    {text: {datum: 0, condition: {test: 'true', aggregate: 'count', type: 'quantitative'}}},
    {href: {field: 'a', type: 'nominal', condition: {test: 'true', datum: 'A'}}},
  ];

  it.each(cases)('accepts %j on a mark and a layer', (encoding) => {
    const data = {values: [{a: 'A'}]};
    const specs: TopLevelSpec[] = [
      {data, encoding, mark: 'text'},
      {data, encoding, layer: [{mark: 'text'}]},
    ];
    for (const spec of specs) {
      expect(validateVl(spec)).toBe(true);
      validateVega(compile(spec).spec);
    }
  });

  it.each([
    {datum: 'A', typo: true},
    {field: 'a', condition: {test: 'true', field: 'b'}},
    {field: 'a', value: 'red'},
    {field: 'a', condition: {test: 'true'}},
    {datum: 'A', condition: {test: 'true', aggregate: 'mean'}},
  ])('rejects invalid shared color definitions %j', (color) => {
    expect(validateVl({data: {values: [{}]}, encoding: {color}, layer: [{mark: 'point'}]})).toBe(false);
  });
});
