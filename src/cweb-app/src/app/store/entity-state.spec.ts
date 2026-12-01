import {
  mergeEntityList,
  mergeEntityRecord,
  reconcileEntityList,
  reconcileEntityRecord,
  reconcileValue,
} from './entity-state';

describe('entity state reconciliation', () => {
  it('normalizes and merges a single incremental entity', () => {
    const existing = {1: {id: 1, name: 'one'}, 2: {id: 2, name: 'two'}};
    const result = mergeEntityRecord(existing, {id: 2, name: 'updated'});

    expect(result[1]).toBe(existing[1]);
    expect(result[2]).toEqual({id: 2, name: 'updated'});
  });

  it('preserves fields omitted by a partial websocket entity', () => {
    const details = {parameters: {1: {id: 1, name: 'password'}}};
    const existing = {5: {id: 5, name: '1004', details, talking: false}};
    const result = mergeEntityRecord(existing, {id: 5, talking: true});

    expect(result[5].name).toBe('1004');
    expect(result[5].details).toBe(details);
    expect(result[5].talking).toBeTrue();
  });

  it('reuses all references when repeated JSON data is structurally equal', () => {
    const existing = {5: {id: 5, parent: {id: 1}, flags: ['active']}};
    const result = mergeEntityRecord(existing, {id: 5, parent: {id: 1}, flags: ['active']});

    expect(result).toBe(existing);
    expect(result[5]).toBe(existing[5]);
    expect(result[5].parent).toBe(existing[5].parent);
    expect(result[5].flags).toBe(existing[5].flags);
  });

  it('reconciles only changed nested branches', () => {
    const previous = {profile: {id: 1}, status: {talking: false}};
    const result = reconcileValue(previous, {profile: {id: 1}, status: {talking: true}});

    expect(result).not.toBe(previous);
    expect(result.profile).toBe(previous.profile);
    expect(result.status).not.toBe(previous.status);
  });

  it('de-duplicates repeated events and patches partial updates', () => {
    const existing = [{id: 1, text: 'hello', sender: {id: 2}, delivered: false}];
    const result = mergeEntityList(existing, [
      {id: 1, delivered: true},
      {id: 2, text: 'world', sender: {id: 3}, delivered: false},
    ]);

    expect(result.length).toBe(2);
    expect(result[0]).toEqual({id: 1, text: 'hello', sender: {id: 2}, delivered: true});
    expect(result[0].sender).toBe(existing[0].sender);
  });

  it('keeps the collection reference for a duplicate unchanged event', () => {
    const existing = [{id: 1, text: 'hello'}];
    expect(mergeEntityList(existing, [{id: 1, text: 'hello'}])).toBe(existing);
  });

  it('reconciles authoritative summaries without losing loaded details', () => {
    const details = {conditions: [{id: 9}]};
    const existing = [
      {id: 1, name: 'first', details},
      {id: 2, name: 'removed', details: {}},
    ];

    const result = reconcileEntityList(existing, [{id: 1, name: 'renamed'}]);

    expect(result).toEqual([{id: 1, name: 'renamed', details}]);
    expect(result[0].details).toBe(details);
  });

  it('keeps an authoritative collection stable when the summary repeats', () => {
    const existing = [{id: 1, name: 'first', details: {loaded: true}}];
    expect(reconcileEntityList(existing, [{id: 1, name: 'first'}])).toBe(existing);
  });

  it('reconciles authoritative maps and removes entities absent from the summary', () => {
    const details = {loaded: true};
    const existing = {1: {id: 1, name: 'first', details}, 2: {id: 2, name: 'old', details: {}}};
    const result = reconcileEntityRecord(existing, {1: {id: 1, name: 'renamed'}});

    expect(result).toEqual({1: {id: 1, name: 'renamed', details}});
    expect(result[1].details).toBe(details);
  });
});
