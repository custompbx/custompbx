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
    return {service, socket, messages, generation};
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
});

class SubjectProxy<T> extends Subject<T> {
  constructor(source: Subject<any>, private event: string) {
    super();
    source.subscribe(message => {
      if (message.MessageType === this.event) this.next(message);
    });
  }
}
