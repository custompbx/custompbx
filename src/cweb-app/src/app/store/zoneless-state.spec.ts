import {reducer as conversationsReducer, initialState as conversationsInitial} from './conversations/conversations.reducer';
import {
  GetConversationPrivateCalls,
  GetConversationPrivateMessages,
  StoreConversationError,
  StoreGetConversationPrivateMessages,
  StoreGetNewConversationMessage,
} from './conversations/conversations.actions';
import {reducer as headerReducer, initialState as headerInitial} from './header/header.reducer';
import {StartPhone, ToggleShowPhone} from './header/header.actions';
import {updateNestedState} from './config/config.reducers';
import {initialState as configInitial} from './config/config.state.struct';
import {reducer as directoryReducer} from './config/directory/config.reducer.directory';
import {ConfigActionTypes as DirectoryActions} from './config/directory/config.actions.directory';
import {reducer as fifoReducer} from './config/fifo/config.reducer.fifo';
import {ConfigActionTypes as FifoActions} from './config/fifo/config.actions.fifo';
import {reducer as ospReducer} from './config/osp/config.reducer.osp';
import {ConfigActionTypes as OspActions} from './config/osp/config.actions.osp';
import {reducer as lcrReducer} from './config/lcr/config.reducer.lcr';
import {ConfigActionTypes as LcrActions} from './config/lcr/config.actions.lcr';
import {reducer as httpCacheReducer} from './config/http_cache/config.reducer.http_cache';
import {ConfigActionTypes as HttpCacheActions} from './config/http_cache/config.actions.http_cache';
import {reducer as distributorReducer} from './config/distributor/config.reducer.distributor';
import {ConfigActionTypes as DistributorActions} from './config/distributor/config.actions.distributor';
import {reducer as dialplanReducer} from './dialplan/dialplan.reducers';
import {DialplanActionTypes} from './dialplan/dialplan.actions';
import {reducer as callcenterReducer} from './config/callcenter/config.reducer.callcenter';
import {ConfigActionTypes as CallcenterActions} from './config/callcenter/config.actions.callcenter';
import {reducer as sofiaReducer} from './config/sofia/config.reducer.sofia';
import {ConfigActionTypes as SofiaActions} from './config/sofia/config.actions.sofia';
import {reducer as instancesReducer, initialState as instancesInitial} from './instances/instances.reducers';
import {ConfigActionTypes as InstanceActions} from './instances/instances.actions';
import {reducer as globalsReducer, initialState as globalsInitial} from './global-variables/global-variables.reducer';
import {ConfigActionTypes as GlobalActions} from './global-variables/global-variables.actions';
import {reducer as cdrReducer, initialState as cdrInitial} from './cdr/cdr.reducers';
import {CDRActionTypes} from './cdr/cdr.actions';
import {reducer as fscliReducer, initialState as fscliInitial} from './fscli/fscli.reducers';
import {FSCLIActionTypes} from './fscli/fscli.actions';
import {reducer as dataFlowReducer, initialState as dataFlowInitial} from './dataFlow/dataFlow.reducers';
import {DataFlowActionTypes} from './dataFlow/dataFlow.actions';

describe('zoneless reducer reference guarantees', () => {
  it('appends conversation messages without mutating the previous peer array', () => {
    const oldMessage = {id: 1, text: 'old'} as any;
    const oldMessages = Object.freeze([oldMessage]);
    const state = {
      ...conversationsInitial,
      user: {id: 10},
      conversations: {20: oldMessages},
    } as any;
    const message = {id: 2, sender_id: {id: 20}, receiver_id: {id: 10}, text: 'new'};

    const next = conversationsReducer(state, StoreGetNewConversationMessage({response: {data: message}}));

    expect(next).not.toBe(state);
    expect(next.conversations).not.toBe(state.conversations);
    expect(next.conversations[20]).not.toBe(oldMessages);
    expect(next.conversations[20]).toEqual([oldMessage, message]);
    expect(oldMessages).toEqual([oldMessage]);
  });

  it('appends call events to a fresh call collection', () => {
    const oldCalls = Object.freeze([{id: 1}] as any[]);
    const state = {...conversationsInitial, user: {id: 10}, calls: {20: oldCalls}} as any;
    const call = {id: 2, sender_id: {id: 20}, receiver_id: {id: 10}, duration: 0};

    const next = conversationsReducer(state, StoreGetNewConversationMessage({response: {data: call}}));

    expect(next.calls).not.toBe(state.calls);
    expect(next.calls[20]).not.toBe(oldCalls);
    expect(next.calls[20] as any).toEqual([{id: 1}, call]);
    expect(next.event).toEqual({type: 'new-call', data: {sid: 20, rid: 10}});
  });

  it('de-duplicates repeated conversation pushes and patches partial updates', () => {
    const original = {
      id: 1,
      sender_id: {id: 20},
      receiver_id: {id: 10},
      text: 'hello',
      timestamp: 100,
      delivered: false,
    } as any;
    const state = {...conversationsInitial, user: {id: 10}, conversations: {20: [original]}} as any;

    const duplicate = conversationsReducer(
      state,
      StoreGetNewConversationMessage({response: {data: {...original, sender_id: {id: 20}, receiver_id: {id: 10}}}}),
    );
    const updated = conversationsReducer(
      duplicate,
      StoreGetNewConversationMessage({
        response: {data: {id: 1, sender_id: {id: 20}, receiver_id: {id: 10}, delivered: true}},
      }),
    ) as any;

    expect(duplicate).toBe(state);
    expect(updated.conversations[20][0].text).toBe('hello');
    expect(updated.conversations[20][0].delivered).toBeTrue();
    expect(updated.conversations[20][0].sender_id).toBe(original.sender_id);
  });

  it('orders out-of-order conversation pushes when timestamps are available', () => {
    const later = {id: 2, sender_id: {id: 20}, receiver_id: {id: 10}, text: 'later', timestamp: 200};
    const earlier = {id: 1, sender_id: {id: 20}, receiver_id: {id: 10}, text: 'earlier', timestamp: 100};
    const state = {...conversationsInitial, user: {id: 10}, conversations: {20: [later]}} as any;

    const next = conversationsReducer(
      state,
      StoreGetNewConversationMessage({response: {data: earlier}}),
    );

    expect(next.conversations[20].map(message => message.id)).toEqual([1, 2]);
  });

  it('tracks concurrent conversation requests until every request settles', () => {
    const messagesLoading = conversationsReducer(conversationsInitial, GetConversationPrivateMessages({id: 20}));
    const bothLoading = conversationsReducer(messagesLoading, GetConversationPrivateCalls({id: 20}));
    const oneComplete = conversationsReducer(
      bothLoading,
      StoreGetConversationPrivateMessages({response: {data: []}, payload: {id: 20}}),
    );
    const allComplete = conversationsReducer(oneComplete, StoreConversationError({error: 'request_timeout'}));

    expect(bothLoading.loadCounter).toBe(2);
    expect(oneComplete.loadCounter).toBe(1);
    expect(allComplete.loadCounter).toBe(0);
  });

  it('honors an explicit false phone visibility request', () => {
    const shown = {...headerInitial, phone: {...headerInitial.phone, shown: true}};
    const hidden = headerReducer(shown, ToggleShowPhone({show: false}));

    expect(hidden.phone).not.toBe(shown.phone);
    expect(hidden.phone.shown).toBeFalse();
    expect(headerReducer(hidden, ToggleShowPhone({})).phone.shown).toBeTrue();
  });

  it('starts the header phone without changing its visibility', () => {
    const started = headerReducer(headerInitial, StartPhone({}));

    expect(started).not.toBe(headerInitial);
    expect(started.phone).not.toBe(headerInitial.phone);
    expect(started.phone.started).toBeTrue();
    expect(started.phone.shown).toBeFalse();
  });

  it('clones every level updated by updateNestedState', () => {
    const state = {module: {profiles: {1: {parameters: {old: true}}}}};
    const next = updateNestedState(state, [{path: ['module', 'profiles', '1', 'parameters'], value: {fresh: true}}]);

    expect(next).not.toBe(state);
    expect(next.module).not.toBe(state.module);
    expect(next.module.profiles).not.toBe(state.module.profiles);
    expect(next.module.profiles[1]).not.toBe(state.module.profiles[1]);
    expect(state.module.profiles[1].parameters).toEqual({old: true});
    expect((next as any).module.profiles[1].parameters).toEqual({fresh: true});
  });

  const nestedParameterCases = [
    {
      name: 'Directory',
      reducer: directoryReducer,
      type: DirectoryActions.StoreGetDirectoryProfileParameters,
      module: 'directory',
      child: 'profiles',
      collection: 'parameters',
    },
    {
      name: 'OSP',
      reducer: ospReducer,
      type: OspActions.StoreGetOspProfileParameters,
      module: 'osp',
      child: 'profiles',
      collection: 'parameters',
    },
    {
      name: 'LCR',
      reducer: lcrReducer,
      type: LcrActions.StoreGetLcrProfileParameters,
      module: 'lcr',
      child: 'profiles',
      collection: 'parameters',
    },
    {
      name: 'FIFO',
      reducer: fifoReducer,
      type: FifoActions.StoreGetFifoFifoMembers,
      module: 'fifo',
      child: 'fifos',
      collection: 'members',
    },
  ];

  for (const testCase of nestedParameterCases) {
    it(`publishes fresh nested references for ${testCase.name} websocket data`, () => {
      const oldCollection = {9: {id: 9, name: 'old'}};
      const oldChild = {id: 1, [testCase.collection]: oldCollection};
      const moduleState = {[testCase.child]: {1: oldChild}};
      const state = {...configInitial, [testCase.module]: moduleState, loadCounter: 1} as any;
      const data = {10: {id: 10, name: 'new', parent: {id: 1}}};

      const next = (testCase.reducer as any)(state, {
        type: testCase.type,
        payload: {response: {data}},
      } as any) as any;

      expect(next).not.toBe(state);
      expect(next[testCase.module]).not.toBe(moduleState);
      expect(next[testCase.module][testCase.child]).not.toBe(moduleState[testCase.child]);
      expect(next[testCase.module][testCase.child][1]).not.toBe(oldChild);
      expect(next[testCase.module][testCase.child][1][testCase.collection]).not.toBe(oldCollection);
      expect(oldCollection[10]).toBeUndefined();
      expect(next[testCase.module][testCase.child][1][testCase.collection][10]).toEqual(data[10]);
    });
  }

  it('publishes fresh HTTP Cache profile and provider references', () => {
    const oldProfile = {id: 1, domains: {9: {id: 9}}, azure: {}, aws_s3: {}};
    const httpCache = {settings: {}, profiles: {1: oldProfile}};
    const state = {...configInitial, http_cache: httpCache, loadCounter: 1} as any;
    const domains = {10: {id: 10, parent: {id: 1}}};

    const next = httpCacheReducer(state, {
      type: HttpCacheActions.StoreGetHttpCacheProfileParameters,
      payload: {response: {data: {domains, azure: {}, aws_s3: {}}}},
    } as any) as any;

    expect(next.http_cache).not.toBe(httpCache);
    expect(next.http_cache.profiles).not.toBe(httpCache.profiles);
    expect(next.http_cache.profiles[1]).not.toBe(oldProfile);
    expect(next.http_cache.profiles[1].domains).not.toBe(oldProfile.domains);
    expect(next.http_cache.profiles[1].domains).toEqual(domains);
  });

  it('publishes fresh Distributor list and node references', () => {
    const oldNodes = {9: {id: 9}};
    const oldList = {id: 1, nodes: oldNodes};
    const distributor = {lists: {1: oldList}};
    const state = {...configInitial, distributor, loadCounter: 1} as any;
    const nodes = {10: {id: 10, parent: {id: 1}}};

    const next = distributorReducer(state, {
      type: DistributorActions.StoreGetDistributorNodes,
      payload: {id: 1, response: {data: nodes}},
    } as any) as any;

    expect(next.distributor).not.toBe(distributor);
    expect(next.distributor.lists).not.toBe(distributor.lists);
    expect(next.distributor.lists[1]).not.toBe(oldList);
    expect(next.distributor.lists[1].nodes).toBe(nodes);
  });

  it('updates dialplan condition data without mutating extensions or conditions', () => {
    const oldCondition = {
      id: 4,
      position: 1,
      enabled: true,
      regexes: [],
      actions: [],
      antiactions: [],
      newRegexes: [],
      newActions: [],
      newAntiactions: [],
      new: [],
    };
    const oldExtension = {id: 3, position: 1, name: 'ext', continue: '', conditions: [oldCondition]};
    const context = {id: 2, name: 'ctx', extensions: [oldExtension]};
    const state = {contexts: {2: context}, debug: {log: [], enabled: false}, staticDialplan: false, loadCounter: 1, errorMessage: null};

    const next = dialplanReducer(state as any, {
      type: DialplanActionTypes.STORE_UPDATE_CONDITION,
      payload: {response: {id: 2, dialplan_conditions: {3: [{...oldCondition, enabled: false}]}}},
    } as any);

    expect(next.contexts).not.toBe(state.contexts);
    expect(next.contexts[2]).not.toBe(context);
    expect(next.contexts[2].extensions).not.toBe(context.extensions);
    expect(next.contexts[2].extensions[0]).not.toBe(oldExtension);
    expect(next.contexts[2].extensions[0].conditions[0]).not.toBe(oldCondition);
    expect(oldCondition.enabled).toBeTrue();
    expect(next.contexts[2].extensions[0].conditions[0].enabled).toBeFalse();
  });

  it('keeps dialplan details across repeated summaries and removes stale extensions', () => {
    const conditions: any = [{id: 4, position: 1, actions: [{id: 7}], regexes: [], antiactions: []}];
    const extension = {id: 3, position: 1, name: 'ext', continue: '', conditions};
    const stale = {id: 9, position: 2, name: 'stale', continue: '', conditions: []};
    const context = {id: 2, name: 'ctx', extensions: [extension, stale]};
    const state = {...conversationsInitial, contexts: {2: context}, debug: {}, staticDialplan: false, loadCounter: 1} as any;
    const action = {
      type: DialplanActionTypes.STORE_GET_EXTENSIONS,
      payload: {response: {id: 2, dialplan_extensions: [{id: 3, position: 1, name: 'ext'}]}},
    } as any;

    const next = dialplanReducer(state, action);
    const repeated = dialplanReducer({...next, loadCounter: 1}, action);

    expect(next.contexts[2].extensions.length).toBe(1);
    expect(next.contexts[2].extensions[0].conditions).toBe(conditions);
    expect(repeated.contexts).toBe(next.contexts);
  });

  it('never lets a dialplan failure make the loading counter negative', () => {
    const next = dialplanReducer(
      {contexts: {}, debug: {} as any, staticDialplan: false, loadCounter: 0, errorMessage: null},
      {type: DialplanActionTypes.UPDATE_FAILURE} as any,
    );
    expect(next.loadCounter).toBe(0);
  });

  it('merges partial instance pushes and keeps duplicate responses stable', () => {
    const instance = {id: 1, name: 'main', host: 'fs', port: 8021, description: 'old', enabled: true};
    const state = {...instancesInitial, instances: {1: instance}, loadCounter: 1} as any;
    const action = {
      type: InstanceActions.StoreUpdateInstanceDescription,
      payload: {response: {fs_instances: {1: {id: 1, description: 'new'}}}},
    } as any;

    const next = instancesReducer(state, action) as any;
    const repeated = instancesReducer({...next, loadCounter: 1}, action) as any;

    expect(next.instances[1].name).toBe('main');
    expect(next.instances[1].description).toBe('new');
    expect(repeated.instances).toBe(next.instances);
  });

  it('merges partial global-variable pushes without dropping fields', () => {
    const variable = {id: 1, name: 'domain', value: 'old', type: 'var', enabled: true, position: 1, dynamic: false};
    const state = {...globalsInitial, globalVariables: {1: variable}, loadCounter: 1};
    const action = {
      type: GlobalActions.StoreUpdateGlobalVariable,
      payload: {response: {global_variables: {1: {id: 1, value: 'new'}}}},
    } as any;

    const next = globalsReducer(state, action);
    const repeated = globalsReducer({...next, loadCounter: 1}, action);

    expect(next.globalVariables[1].name).toBe('domain');
    expect(next.globalVariables[1].value).toBe('new');
    expect(repeated.globalVariables).toBe(next.globalVariables);
  });

  it('preserves loaded Callcenter queue details across summary pushes', () => {
    const parameters = {9: {id: 9, name: 'strategy', value: 'longest-idle-agent'}};
    const queue = {id: 1, name: 'support', parameters};
    const state = {
      ...configInitial,
      callcenter: {...configInitial.callcenter, queues: {1: queue}},
      loadCounter: 1,
    } as any;
    const action = {
      type: CallcenterActions.StoreGetCallcenterQueues,
      payload: {response: {data: {1: {id: 1, name: 'support'}}}},
    } as any;

    const next = callcenterReducer(state, action) as any;
    const repeated = callcenterReducer(next, action) as any;

    expect(next.callcenter.queues[1].parameters).toBe(parameters);
    expect(repeated.callcenter.queues).toBe(next.callcenter.queues);
    expect(repeated.callcenter.queues[1]).toBe(next.callcenter.queues[1]);
  });

  it('preserves loaded Sofia profile details and stable gateway references', () => {
    const gateways = {7: {id: 7, name: 'carrier', parent: {id: 1}}};
    const profile = {id: 1, name: 'external', gateways};
    const state = {
      ...configInitial,
      sofia: {...configInitial.sofia, profiles: {1: profile}},
      loadCounter: 1,
    } as any;
    const profilesAction = {
      type: SofiaActions.STORE_GET_SOFIA_PROFILES,
      payload: {response: {data: {1: {id: 1, name: 'external'}}}},
    } as any;

    const next = sofiaReducer(state, profilesAction) as any;
    expect(next.sofia.profiles[1].gateways).toBe(gateways);

    const gatewaysAction = {
      type: SofiaActions.STORE_GET_SOFIA_PROFILE_GATEWAYS,
      payload: {profileId: 1, response: {data: {7: {id: 7, name: 'carrier', parent: {id: 1}}}}},
    } as any;
    const gatewayNext = sofiaReducer(next, gatewaysAction) as any;
    expect(gatewayNext.sofia.profiles[1].gateways).toBe(gateways);
    expect(gatewayNext.sofia.profiles[1].gateways[7]).toBe(gateways[7]);
  });

  it('never lets query or command failures make loading counters negative', () => {
    const cdr = cdrReducer(cdrInitial, {type: CDRActionTypes.UPDATE_FAILURE} as any);
    const fscli = fscliReducer(fscliInitial, {type: FSCLIActionTypes.UPDATE_FAILURE} as any);
    const dashboard = dataFlowReducer(dataFlowInitial, {type: DataFlowActionTypes.UPDATE_FAILURE} as any);

    expect(cdr.loadCounter).toBe(0);
    expect(fscli.loadCounter).toBe(0);
    expect(dashboard.loadCounter).toBe(0);
  });

  it('merges partial dashboard entity pushes and keeps duplicate results stable', () => {
    const profile = {id: 1, name: 'external', enabled: true, started: true, state: 'RUNNING', uri: 'sip:external'};
    const state = {
      ...dataFlowInitial,
      dashboardData: {
        ...dataFlowInitial.dashboardData,
        sofia_profiles: [profile],
        sofia_gateways: [],
        domain_sip_regs: {'example.test': 2},
        domain_verto_regs: {'example.test': 1},
      },
      loadCounter: 1,
    } as any;
    const action = {
      type: DataFlowActionTypes.STORE_GET_DASHBOARD,
      payload: {response: {dashboard_data: {
        sofia_profiles: [{id: 1, state: 'DOWN'}],
        domain_sip_regs: {'new.test': 3},
      }}},
    } as any;

    const next = dataFlowReducer(state, action) as any;
    const repeated = dataFlowReducer({...next, loadCounter: 1}, action) as any;

    expect(next.dashboardData.sofia_profiles[0].name).toBe('external');
    expect(next.dashboardData.sofia_profiles[0].state).toBe('DOWN');
    expect(next.dashboardData.domain_sip_regs).toEqual({'example.test': 2, 'new.test': 3});
    expect(next.dashboardData.domain_verto_regs).toEqual({'example.test': 1});
    expect(repeated.dashboardData).toBe(next.dashboardData);
  });
});
