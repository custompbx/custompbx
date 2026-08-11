import {
  PendingWsRequest,
  WsRequestTrackerService,
  classifyWsRequestScope
} from './ws-request-tracker.service';

describe('WsRequestTrackerService', () => {
  const request = (requestId: string, method: string, scope: PendingWsRequest['scope']): PendingWsRequest => ({
    requestId,
    method,
    responseType: method,
    scope,
    startedAt: 1,
  });

  it('classifies feature request methods without confusing configuration modules', () => {
    expect(classifyWsRequestScope('[Config] Get_sofia_profiles')).toBe('sofia');
    expect(classifyWsRequestScope('[Config] Get_callcenter_agents')).toBe('callcenter');
    expect(classifyWsRequestScope('[Settings][Users] Get')).toBe('settings');
    expect(classifyWsRequestScope('GetDirectoryUsers')).toBe('directory');
    expect(classifyWsRequestScope('[Dialplan][Get] Contexts')).toBe('dialplan');
    expect(classifyWsRequestScope('GetDialplanDirectory')).toBe('global');
    expect(classifyWsRequestScope('[CDR] Get')).toBe('cdr');
    expect(classifyWsRequestScope('GetHEPDetails')).toBe('hep');
    expect(classifyWsRequestScope('GetLogs')).toBe('logs');
    expect(classifyWsRequestScope('SendFSCLICommand')).toBe('fscli');
    expect(classifyWsRequestScope('GetInstances')).toBe('instances');
    expect(classifyWsRequestScope('UpdateGlobalVariable')).toBe('globalVariables');
    expect(classifyWsRequestScope('GetDashboard')).toBe('dashboard');
    expect(classifyWsRequestScope('[Config] Get_acl')).toBe('configuration');
  });

  it('counts requests by scope and operation and completes them idempotently', () => {
    const tracker = new WsRequestTrackerService();
    tracker.begin(request('one', 'GetDirectoryUsers', 'directory'));
    tracker.begin(request('two', 'GetDirectoryUsers', 'directory'));
    tracker.begin(request('three', '[Config] Get_sofia_profiles', 'sofia'));

    expect(tracker.count()).toBe(3);
    expect(tracker.count('directory')).toBe(2);
    expect(tracker.count('directory', 'GetDirectoryUsers')).toBe(2);
    expect(tracker.isPending('sofia')).toBeTrue();

    tracker.complete('one');
    tracker.complete('one');
    tracker.complete('unknown');

    expect(tracker.count('directory')).toBe(1);
    expect(tracker.pendingRequests()['two'].requestId).toBe('two');
  });
});
