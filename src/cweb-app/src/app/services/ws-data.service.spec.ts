import {fakeAsync, tick} from '@angular/core/testing';
import {Subject} from 'rxjs';
import {WsDataService} from './ws-data.service';

describe('WsDataService', () => {
  function createHarness() {
    const messages = new Subject<any>();
    const status = new Subject<boolean>();
    const generation = new Subject<number>();
    const socket = {
      status,
      generation,
      send: jasmine.createSpy('send').and.returnValue(true),
      on: jasmine.createSpy('on').and.callFake((event: string) =>
        new SubjectProxy(messages, event)
      )
    } as any;
    const service = new WsDataService(socket, {getToken: () => 'token'} as any);
    return {service, socket, messages, status, generation};
  }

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

  it('terminates an unanswered mutation without replaying it', fakeAsync(() => {
    const {service, socket, status, generation} = createHarness();
    let errors = 0;

    service.universalSender('update', {id: 7}).subscribe({error: () => errors++});
    tick(15001);
    status.next(false);
    generation.next(2);
    status.next(true);

    expect(errors).toBe(1);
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

class SubjectProxy<T> extends Subject<T> {
  constructor(source: Subject<any>, private event: string) {
    super();
    source.subscribe(message => {
      if (message.MessageType === this.event) this.next(message);
    });
  }
}
