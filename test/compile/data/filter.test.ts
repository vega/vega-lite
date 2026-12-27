import {AncestorParse} from '../../../src/compile/data/index.js';
import {FilterNode} from '../../../src/compile/data/filter.js';
import {ParseNode} from '../../../src/compile/data/formatparse.js';
import {parseTransformArray} from '../../../src/compile/data/parse.js';
import {Dict} from '../../../src/util.js';
import {parseUnitModel} from '../../util.js';
import {PlaceholderDataFlowNode} from './util.js';

describe('compile/data/filter', () => {
  it('should create parse for filtered fields', () => {
    const model = parseUnitModel({
      data: {url: 'a.json'},
      transform: [
        {filter: {field: 'a', equal: {year: 2000}}},
        {filter: {field: 'b', oneOf: ['a', 'b']}},
        {filter: {field: 'c', range: [{year: 2000}, {year: 2001}]}},
        {filter: {field: 'd', range: [1, 2]}},
        {filter: {field: 'e', lt: {year: 2000}}},
        {filter: {field: 'f', lte: {year: 2000}}},
        {filter: {field: 'g', gte: {year: 2000}}},
        {filter: {field: 'h', gt: {year: 2000}}},
      ],
      mark: 'point',
      encoding: {},
    });

    let parse: Dict<string> = {};

    // extract the parse from the parse nodes that were generated along with the filter nodes
    const root = new PlaceholderDataFlowNode(null);
    parseTransformArray(root, model, new AncestorParse());
    let node = root.children[0];

    while (node.numChildren() > 0) {
      if (node instanceof ParseNode) {
        parse = {...parse, ...node.parse};
      }
      expect(node.numChildren()).toBe(1);
      node = node.children[0];
    }

    expect(parse).toEqual({
      a: 'date',
      b: 'string',
      c: 'date',
      d: 'number',
      e: 'date',
      f: 'date',
      g: 'date',
      h: 'date',
    });
  });

  describe('dependentFields and producedFields', () => {
    it('returns the right fields', () => {
      const node = new FilterNode(null, null, 'datum.foo > 2');

      expect(node.dependentFields()).toEqual(new Set(['foo']));
      expect(node.producedFields()).toEqual(new Set());
    });
  });

  describe('hash', () => {
    it('should generate the correct hash', () => {
      const filterNode = new FilterNode(null, null, {field: 'a', equal: {year: 2000}});
      expect(filterNode.hash()).toBe('Filter datum["a"]===time(datetime(2000, 0, 1, 0, 0, 0, 0))');
    });
  });

  describe('clone', () => {
    it('should never clone parent', () => {
      const parent = new PlaceholderDataFlowNode(null);
      const filter = new FilterNode(parent, null, 'false');
      expect(filter.clone().parent).toBeNull();
    });
  });

  describe('assemble()', () => {
    it('matches every row for an empty conjunction', () => {
      expect(new FilterNode(null, null, {and: []}).assemble().expr).toBe('true');
    });

    it('matches no rows for an empty disjunction', () => {
      expect(new FilterNode(null, null, {or: []}).assemble().expr).toBe('false');
    });

    it('can negate an empty disjunction', () => {
      expect(new FilterNode(null, null, {not: {or: []}}).assemble().expr).toBe('!(false)');
    });

    it('converts expr in predicates correctly', () => {
      const node = new FilterNode(null, null, {field: 'foo', equal: {expr: 'bar'}});
      expect(node.assemble().expr).toBe('datum["foo"]===bar');
    });
  });
});
