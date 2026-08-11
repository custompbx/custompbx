import {
  appendDraft,
  commitDraft,
  dropDraft,
  removeEntity,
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
});
