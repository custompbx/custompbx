import {BehaviorSubject, Subject} from 'rxjs';
import {dispatchWhenConnected} from './dispatch-when-connected';

describe('dispatchWhenConnected', () => {
  it('dispatches immediately and refreshes once after each reconnect', () => {
    const status = new BehaviorSubject<boolean>(true);
    const dispatch = jasmine.createSpy('dispatch');

    dispatchWhenConnected({isConnected: true, websocketService: {status}}, dispatch);
    status.next(true);
    status.next(false);
    status.next(false);
    status.next(true);
    status.next(true);

    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('waits for the first connection and keeps refreshing while active', () => {
    const status = new Subject<boolean>();
    const dispatch = jasmine.createSpy('dispatch');

    const subscription = dispatchWhenConnected(
      {isConnected: false, websocketService: {status}},
      dispatch
    );
    status.next(false);
    status.next(true);
    status.next(true);
    status.next(false);
    status.next(true);

    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(subscription.closed).toBeFalse();
  });

  it('replaces the previous page refresh when a new route resolves', () => {
    const status = new BehaviorSubject<boolean>(true);
    const connection = {isConnected: true, websocketService: {status}};
    const oldPageDispatch = jasmine.createSpy('oldPageDispatch');
    const activePageDispatch = jasmine.createSpy('activePageDispatch');

    const oldRegistration = dispatchWhenConnected(connection, oldPageDispatch);
    dispatchWhenConnected(connection, activePageDispatch);
    status.next(false);
    status.next(true);

    expect(oldRegistration.closed).toBeTrue();
    expect(oldPageDispatch).toHaveBeenCalledTimes(1);
    expect(activePageDispatch).toHaveBeenCalledTimes(2);
  });

  it('keeps subscription and manual-query routes one-shot', () => {
    const status = new BehaviorSubject<boolean>(true);
    const dispatch = jasmine.createSpy('dispatch');

    dispatchWhenConnected(
      {isConnected: true, websocketService: {status}},
      dispatch,
      {refreshOnReconnect: false},
    );
    status.next(false);
    status.next(true);

    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('cancels a waiting one-shot route when navigation replaces it', () => {
    const status = new BehaviorSubject<boolean>(false);
    const connection = {isConnected: false, websocketService: {status}};
    const oldPageDispatch = jasmine.createSpy('oldPageDispatch');
    const activePageDispatch = jasmine.createSpy('activePageDispatch');

    const oldRegistration = dispatchWhenConnected(
      connection,
      oldPageDispatch,
      {refreshOnReconnect: false},
    );
    dispatchWhenConnected(connection, activePageDispatch);
    status.next(true);

    expect(oldRegistration.closed).toBeTrue();
    expect(oldPageDispatch).not.toHaveBeenCalled();
    expect(activePageDispatch).toHaveBeenCalledTimes(1);
  });
});
