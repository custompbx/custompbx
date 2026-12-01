import {fakeAsync, tick} from '@angular/core/testing';
import {Subject} from 'rxjs';
import {isSafeReadOperation, shouldRetryRead, stableRequestKey, WsDataService} from './ws-data.service';
import {WsRequestTrackerService} from './ws-request-tracker.service';

describe('WsDataService', () => {
  function createHarness() {
    const messages = new Subject<any>();
    const status = new Subject<boolean>();
    const generation = new Subject<number>();
    const socket = {
      status,
      generation,
      messages,
      send: jasmine.createSpy('send').and.returnValue(true),
      on: jasmine.createSpy('on').and.callFake((event: string) =>
        new SubjectProxy(messages, event)
      )
    } as any;
    const requestTracker = new WsRequestTrackerService();
    const service = new WsDataService(socket, {getToken: () => 'token'} as any, requestTracker);
    return {service, socket, messages, status, generation, requestTracker};
  }

  it('builds stable request keys independent of object key order', () => {
    expect(stableRequestKey('GetItems', 'GetItems', {filter: {b: 2, a: 1}}))
      .toBe(stableRequestKey('GetItems', 'GetItems', {filter: {a: 1, b: 2}}));
    expect(stableRequestKey('GetItems', 'GetItems', {id: 1}))
      .not.toBe(stableRequestKey('GetItems', 'GetItems', {id: 2}));
  });

  it('shares an identical in-flight safe read between subscribers', () => {
    const {service, socket, messages} = createHarness();
    const first: any[] = [];
    const second: any[] = [];
    const request$ = service.universalSender('GetAclLists', {filter: {b: 2, a: 1}});

    request$.subscribe(response => first.push(response));
    service.universalSender('GetAclLists', {filter: {a: 1, b: 2}})
      .subscribe(response => second.push(response));

    expect(socket.send).toHaveBeenCalledTimes(1);
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({MessageType: 'GetAclLists', request_id: requestId, data: {items: []}});

    expect(first).toEqual(second);
    expect(first.length).toBe(1);
  });

  it('does not deduplicate safe reads with different payloads', () => {
    const {service, socket} = createHarness();

    service.universalSender('GetAclLists', {page: 1}).subscribe();
    service.universalSender('GetAclLists', {page: 2}).subscribe();

    expect(socket.send).toHaveBeenCalledTimes(2);
  });

  it('tracks concurrent requests independently until their matching responses arrive', () => {
    const {service, socket, messages, requestTracker} = createHarness();

    service.universalSender('GetDirectoryDomains', {page: 1}).subscribe();
    const firstRequestId = socket.send.calls.mostRecent().args[1].request_id;
    service.universalSender('GetDirectoryDomains', {page: 2}).subscribe();
    const secondRequestId = socket.send.calls.mostRecent().args[1].request_id;

    expect(requestTracker.count('directory')).toBe(2);
    messages.next({MessageType: 'GetDirectoryDomains', request_id: firstRequestId});
    expect(requestTracker.count('directory')).toBe(1);

    messages.next({MessageType: 'GetDirectoryDomains', request_id: firstRequestId});
    expect(requestTracker.count('directory')).toBe(1);

    messages.next({MessageType: 'GetDirectoryDomains', request_id: secondRequestId});
    expect(requestTracker.count('directory')).toBe(0);
  });

  it('cancels an abandoned safe read and permits a fresh identical request', () => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];
    const first = service.universalSender('GetAclLists', {}).subscribe(response => received.push(response));
    const staleRequestId = socket.send.calls.mostRecent().args[1].request_id;

    first.unsubscribe();
    messages.next({MessageType: 'GetAclLists', request_id: staleRequestId, data: {stale: true}});
    service.universalSender('GetAclLists', {}).subscribe(response => received.push(response));

    expect(socket.send).toHaveBeenCalledTimes(2);
    const currentRequestId = socket.send.calls.mostRecent().args[1].request_id;
    expect(currentRequestId).not.toBe(staleRequestId);
    messages.next({MessageType: 'GetAclLists', request_id: currentRequestId, data: {items: []}});
    expect(received).toEqual([{MessageType: 'GetAclLists', request_id: currentRequestId, data: {items: []}}]);
  });

  it('subscribes before sending and matches a response by request id', () => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];

    service.universalSender('update', {id: 7}).subscribe(value => received.push(value));
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({MessageType: 'update', request_id: 'another'});
    messages.next({MessageType: 'update', request_id: requestId, data: {id: 7}});

    expect(received).toEqual([{MessageType: 'update', request_id: requestId, data: {id: 7}}]);
  });

  it('resends a live subscription once for each connection generation', () => {
    const {service, socket, generation} = createHarness();
    const subscription = service.subscriptionSender('GetDirectoryUsers', {}).subscribe();

    generation.next(1);
    generation.next(1);
    generation.next(2);

    expect(socket.send).toHaveBeenCalledTimes(2);
    expect(socket.send.calls.mostRecent().args[1].keep_subscription).toBeTrue();
    subscription.unsubscribe();
  });

  it('requests daemon status once per connection generation', () => {
    const {service, socket, generation, messages} = createHarness();
    const received: any[] = [];
    const subscription = service.watchDaemonStatus().subscribe(message => received.push(message));

    generation.next(1);
    generation.next(1);
    generation.next(2);
    messages.next({MessageType: 'connection', dbConnection: true, eslConnection: true});

    expect(socket.send.calls.allArgs()).toEqual([
      ['get_status', {}],
      ['get_status', {}],
    ]);
    expect(received.length).toBe(1);

    subscription.unsubscribe();
    generation.next(3);
    expect(socket.send).toHaveBeenCalledTimes(2);
  });

  it('sends a request queued while disconnected exactly once after connection', () => {
    const {service, socket, messages, status} = createHarness();
    socket.send.and.returnValues(false, true);
    const received: any[] = [];

    service.universalSender('update', {id: 7}).subscribe(value => received.push(value));
    expect(socket.send).toHaveBeenCalledTimes(1);

    status.next(true);
    expect(socket.send).toHaveBeenCalledTimes(2);
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({MessageType: 'update', request_id: requestId, data: {id: 7}});
    status.next(false);
    status.next(true);

    expect(received).toEqual([{MessageType: 'update', request_id: requestId, data: {id: 7}}]);
    expect(socket.send).toHaveBeenCalledTimes(2);
  });

  it('does not replay an in-flight mutation after reconnect', () => {
    const {service, socket, status, generation} = createHarness();

    service.universalSender('update', {id: 7}).subscribe();
    status.next(false);
    generation.next(2);
    status.next(true);

    expect(socket.send).toHaveBeenCalledTimes(1);
  });

  it('terminates an in-flight mutation immediately when its connection drops', () => {
    const {service, socket, status, requestTracker} = createHarness();
    const received: any[] = [];
    const failures: any[] = [];

    service.failures.subscribe(failure => failures.push(failure));
    service.universalSender('UpdateAclList', {id: 7}).subscribe(response => received.push(response));
    expect(requestTracker.count()).toBe(1);
    status.next(false);

    expect(received.length).toBe(1);
    expect(received[0].error_code).toBe('websocket_disconnected');
    expect(failures.length).toBe(1);
    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(requestTracker.count()).toBe(0);
  });

  it('keeps a not-yet-sent request queued through an offline status', () => {
    const {service, socket, messages, status} = createHarness();
    const received: any[] = [];
    socket.send.and.returnValues(false, true);

    service.universalSender('UpdateAclList', {id: 7}).subscribe(response => received.push(response));
    status.next(false);
    expect(received).toEqual([]);

    status.next(true);
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({MessageType: 'UpdateAclList', request_id: requestId, data: {id: 7}});

    expect(received.length).toBe(1);
    expect(received[0].data).toEqual({id: 7});
  });

  it('terminates an unanswered mutation without replaying it', fakeAsync(() => {
    const {service, socket, status, generation, requestTracker} = createHarness();
    const received: any[] = [];
    const failures: any[] = [];

    service.failures.subscribe(failure => failures.push(failure));
    service.universalSender('update', {id: 7}).subscribe(response => received.push(response));
    expect(requestTracker.count()).toBe(1);
    tick(15001);
    status.next(false);
    generation.next(2);
    status.next(true);

    expect(received[0].error_code).toBe('request_timeout');
    expect(failures[0].error_code).toBe('request_timeout');
    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(requestTracker.count()).toBe(0);
  }));

  it('retries one retryable read with a fresh request id', fakeAsync(() => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];
    const failures: any[] = [];

    service.failures.subscribe(failure => failures.push(failure));
    service.universalSender('GetAclLists', {}).subscribe(response => received.push(response));
    const firstRequestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({
      MessageType: 'GetAclLists',
      request_id: firstRequestId,
      error: 'database unavailable',
      error_code: 'dependency_unavailable',
      retryable: true,
    });
    tick(500);

    expect(socket.send).toHaveBeenCalledTimes(2);
    const secondRequestId = socket.send.calls.mostRecent().args[1].request_id;
    expect(secondRequestId).not.toBe(firstRequestId);
    messages.next({MessageType: 'GetAclLists', request_id: secondRequestId, data: {items: []}});

    expect(received).toEqual([{MessageType: 'GetAclLists', request_id: secondRequestId, data: {items: []}}]);
    expect(failures).toEqual([]);
  }));

  it('waits for reconnection before retrying a disconnected read and ignores its stale response', () => {
    const {service, socket, messages, status} = createHarness();
    const received: any[] = [];
    const failures: any[] = [];

    service.failures.subscribe(failure => failures.push(failure));
    service.universalSender('GetAclLists', {}).subscribe(response => received.push(response));
    const staleRequestId = socket.send.calls.mostRecent().args[1].request_id;

    status.next(false);
    messages.next({MessageType: 'GetAclLists', request_id: staleRequestId, data: {stale: true}});
    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(received).toEqual([]);

    status.next(true);
    expect(socket.send).toHaveBeenCalledTimes(2);
    const currentRequestId = socket.send.calls.mostRecent().args[1].request_id;
    expect(currentRequestId).not.toBe(staleRequestId);
    messages.next({MessageType: 'GetAclLists', request_id: currentRequestId, data: {items: []}});

    expect(received).toEqual([{MessageType: 'GetAclLists', request_id: currentRequestId, data: {items: []}}]);
    expect(failures).toEqual([]);
  });

  it('reports the second disconnect instead of retrying a read indefinitely', () => {
    const {service, socket, status} = createHarness();
    const received: any[] = [];

    service.universalSender('GetAclLists', {}).subscribe(response => received.push(response));
    status.next(false);
    status.next(true);
    expect(socket.send).toHaveBeenCalledTimes(2);

    status.next(false);
    status.next(true);

    expect(received.length).toBe(1);
    expect(received[0].error_code).toBe('websocket_disconnected');
    expect(socket.send).toHaveBeenCalledTimes(2);
  });

  it('does not retry a mutation even when the failure is retryable', fakeAsync(() => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];

    service.universalSender('UpdateAclList', {id: 7}).subscribe(response => received.push(response));
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({
      MessageType: 'UpdateAclList',
      request_id: requestId,
      error: 'database unavailable',
      error_code: 'dependency_unavailable',
      retryable: true,
    });
    tick(501);

    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(received[0].error_code).toBe('dependency_unavailable');
  }));

  it('accepts a correlated unknown-event failure without waiting for timeout', fakeAsync(() => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];

    service.universalSender('MissingOperation', {}).subscribe(response => received.push(response));
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({
      MessageType: 'none',
      request_id: requestId,
      error: 'unknown event',
      error_code: 'unknown_event',
      retryable: false,
    });
    tick(15001);

    expect(received.length).toBe(1);
    expect(received[0].error_code).toBe('unknown_event');
  }));

  it('terminates a request when a correlated auth failure uses a legacy response type', fakeAsync(() => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];

    service.universalSender('UpdateAclList', {id: 7}).subscribe(response => received.push(response));
    const requestId = socket.send.calls.mostRecent().args[1].request_id;
    messages.next({
      MessageType: 'connection',
      request_id: requestId,
      error: 'authentication required',
      error_code: 'authentication_required',
      no_token: true,
    });
    tick(15001);

    expect(received.length).toBe(1);
    expect(received[0].error_code).toBe('authentication_required');
  }));

  it('ignores an uncorrelated malformed response and terminates by timeout', fakeAsync(() => {
    const {service, socket, messages} = createHarness();
    const received: any[] = [];

    service.universalSender('update', {id: 7}).subscribe(response => received.push(response));
    messages.next({MessageType: 'update', data: {invalid: true}});
    tick(15001);

    expect(received.length).toBe(1);
    expect(received[0].error_code).toBe('request_timeout');
    expect(socket.send).toHaveBeenCalledTimes(1);
  }));

  it('stops reconciling a subscription after it is unsubscribed', () => {
    const {service, socket, generation} = createHarness();
    const subscription = service.subscriptionSender('GetDirectoryUsers', {}).subscribe();

    generation.next(1);
    subscription.unsubscribe();
    generation.next(2);

    expect(socket.send).toHaveBeenCalledTimes(1);
  });
});

describe('WebSocket retry policy', () => {
  it('recognizes only read-shaped operations as safe to retry', () => {
    expect(isSafeReadOperation('GetDirectoryUsers')).toBeTrue();
    expect(isSafeReadOperation('[Config][Get] Sofia')).toBeTrue();
    expect(isSafeReadOperation('get_settings')).toBeTrue();
    expect(isSafeReadOperation('UpdateDirectoryUser')).toBeFalse();
  });

  it('allows only the first retryable read failure to retry', () => {
    const failure = {MessageType: 'GetDirectoryUsers', error: 'offline', retryable: true};
    expect(shouldRetryRead('GetDirectoryUsers', failure, 0)).toBeTrue();
    expect(shouldRetryRead('GetDirectoryUsers', failure, 1)).toBeFalse();
    expect(shouldRetryRead('UpdateDirectoryUser', failure, 0)).toBeFalse();
  });
});

class SubjectProxy<T> extends Subject<T> {
  constructor(source: Subject<any>, private event: string) {
    super();
    source.subscribe(message => {
      if (message.MessageType === this.event) this.next(message);
    });
  }
}
