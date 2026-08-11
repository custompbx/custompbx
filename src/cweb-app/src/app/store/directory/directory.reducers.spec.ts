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

  it('preserves loaded details when an incremental status event contains only summary fields', () => {
    const parameters = {1: {id: 1, name: 'password', value: 'secret'}} as any;
    const variables = {2: {id: 2, name: 'accountcode', value: '1004'}} as any;
    const state = {
      ...initialState,
      users: {
        5: {id: 5, name: '1004', enabled: true, parameters, variables},
      },
    } as any;

    const updated = reducer(state, new StoreGetDirectoryUsers({
      response: {data: {directory_users: {id: 5, in_call: true, talking: false}}},
    }));

    expect(updated.users[5].parameters).toBe(parameters);
    expect(updated.users[5].variables).toBe(variables);
    expect((updated.users[5] as any).in_call).toBeTrue();
  });

  it('retains collection and entity references for an identical repeated push', () => {
    const first = reducer(initialState, new StoreGetDirectoryUsers({
      response: {
        data: {
          directory_users: {
            id: 5,
            name: '1004',
            parent: {id: 1},
            in_call: true,
            talking: true,
          },
        },
      },
    }));
    const repeated = reducer(first, new StoreGetDirectoryUsers({
      response: {
        data: {
          directory_users: {
            id: 5,
            name: '1004',
            parent: {id: 1},
            in_call: true,
            talking: true,
          },
        },
      },
    }));

    expect(repeated.users).toBe(first.users);
    expect(repeated.users[5]).toBe(first.users[5]);
    expect((repeated.users[5] as any).parent).toBe((first.users[5] as any).parent);
  });
});
