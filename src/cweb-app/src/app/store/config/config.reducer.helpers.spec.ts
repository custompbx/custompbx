import {
  appendSavedEntitiesAsDrafts,
  appendDraft,
  commitDraft,
  dropDraft,
  removeEntity,
  updateEntityParameters,
  upsertEntity,
} from './config.reducer.helpers';

interface TestEntity {
  id: number;
  value: string;
}

type TestCollection = Record<number, TestEntity> & {new: unknown[]};

describe('configuration reducer collection helpers', () => {
  let collection: TestCollection;

  beforeEach(() => {
    collection = {
      1: {id: 1, value: 'one'},
      2: {id: 2, value: 'two'},
      new: [{value: 'draft'}],
    };
  });

  it('removes a saved entity without changing drafts or the source collection', () => {
    const result = removeEntity(collection, 1);

    expect(result[1]).toBeUndefined();
    expect(result[2]).toEqual(collection[2]);
    expect(result.new).toEqual(collection.new);
    expect(collection[1]).toBeDefined();
  });

  [
    {description: 'adds', entity: {id: 3, value: 'three'}},
    {description: 'updates', entity: {id: 2, value: 'updated'}},
  ].forEach(({description, entity}) => {
    it(`${description} a saved entity immutably`, () => {
      const result = upsertEntity(collection, entity);

      expect(result[entity.id]).toEqual(entity);
      expect(collection[entity.id]).not.toBe(entity);
      expect(result.new).toBe(collection.new);
    });
  });

  it('appends an empty draft without changing existing drafts', () => {
    const result = appendDraft(collection);

    expect(result.new).toEqual([{value: 'draft'}, {}]);
    expect(collection.new).toEqual([{value: 'draft'}]);
  });

  it('drops a draft by retaining its stable index as null', () => {
    const source = {...collection, new: [{id: 1}, {id: 2}, {id: 3}]};
    const result = dropDraft(source, 1);

    expect(result.new).toEqual([{id: 1}, null, {id: 3}]);
    expect(source.new).toEqual([{id: 1}, {id: 2}, {id: 3}]);
  });

  [
    {description: 'without a draft index', index: undefined, expectedDrafts: [{value: 'draft'}]},
    {description: 'with a draft index', index: 0, expectedDrafts: [null]},
  ].forEach(({description, index, expectedDrafts}) => {
    it(`commits a saved entity ${description}`, () => {
      const entity = {id: 3, value: 'three'};
      const result = commitDraft(collection, entity, index);

      expect(result[3]).toEqual(entity);
      expect(result.new).toEqual(expectedDrafts);
      expect(collection[3]).toBeUndefined();
      expect(collection.new).toEqual([{value: 'draft'}]);
    });
  });

  it('updates one entity parameter collection without changing its siblings', () => {
    const first = {id: 1, parameters: collection};
    const second = {id: 2, parameters: {...collection, new: []}};
    const entities = {1: first, 2: second};
    const result = updateEntityParameters(entities, 1, parameters => appendDraft(parameters));

    expect(result[1].parameters.new).toEqual([{value: 'draft'}, {}]);
    expect(result[2]).toBe(second);
    expect(entities[1]).toBe(first);
    expect(first.parameters.new).toEqual([{value: 'draft'}]);
  });

  it('returns the original collection when the parameter owner does not exist', () => {
    const entities = {1: {id: 1, parameters: collection}};

    expect(updateEntityParameters(entities, 2, appendDraft)).toBe(entities);
  });

  it('copies only saved entities into the target draft collection', () => {
    const target = {...collection, new: [{value: 'existing draft'}]};
    const source = {
      3: {id: 3, value: 'three'},
      4: {id: 4, value: 'four'},
      new: [{value: 'source draft'}],
    } as TestCollection;
    const result = appendSavedEntitiesAsDrafts(target, source);

    expect(result.new).toEqual([
      {value: 'existing draft'},
      source[3],
      source[4],
    ]);
    expect(target.new).toEqual([{value: 'existing draft'}]);
  });
});
