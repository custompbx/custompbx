import {StoreGetDirectoryUsers} from './directory.actions';
import {initialState, reducer} from './directory.reducers';

describe('directory reducer subscription reconciliation', () => {
  it('merges an incremental user update by id without duplicating users', () => {
    const seeded = reducer(initialState, new StoreGetDirectoryUsers({
      response: {
        data: {
          domains: {1: {id: 1, name: 'example.test', enabled: true}},
          directory_users: {
            5: {id: 5, name: '1004', enabled: true, in_call: false, talking: false},
            6: {id: 6, name: '1005', enabled: true, in_call: false, talking: false},
          },
        },
      },
    }));

    const updated = reducer(seeded, new StoreGetDirectoryUsers({
      response: {
        data: {
          directory_users: {
            id: 5,
            name: '1004',
            enabled: true,
            in_call: true,
            talking: true,
            last_uuid: 'call-1',
          },
        },
      },
    }));

    expect(Object.keys(updated.users)).toEqual(['5', '6']);
    expect(updated.users[5]).toEqual(jasmine.objectContaining({
      id: 5,
      in_call: true,
      talking: true,
      last_uuid: 'call-1',
    }));
    expect(updated.users[6]).toEqual(seeded.users[6]);
    expect(updated.domains).toEqual(seeded.domains);
    expect(updated.loadCounter).toBe(0);
  });

  it('applies repeated authoritative updates to the same stable entity', () => {
    const first = reducer(initialState, new StoreGetDirectoryUsers({
      response: {data: {directory_users: {id: 5, name: '1004', in_call: true, talking: false}}},
    }));
    const answered = reducer(first, new StoreGetDirectoryUsers({
      response: {data: {directory_users: {id: 5, name: '1004', in_call: true, talking: true}}},
    }));
    const ended = reducer(answered, new StoreGetDirectoryUsers({
      response: {data: {directory_users: {id: 5, name: '1004', in_call: false, talking: false}}},
    }));

    expect(Object.keys(ended.users)).toEqual(['5']);
    expect(ended.users[5]).toEqual(jasmine.objectContaining({in_call: false, talking: false}));
  });
});
