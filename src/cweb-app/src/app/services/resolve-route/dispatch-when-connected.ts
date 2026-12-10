import {Observable, Subscription} from 'rxjs';
import {distinctUntilChanged, filter, take} from 'rxjs/operators';

export interface ConnectionSource {
  readonly isConnected: boolean;
  readonly status: Observable<boolean>;
  readonly workspaceRecovered?: Observable<void>;
}

export interface ResolverDispatchOptions {
  /**
   * Refresh this resolver's safe read whenever the active WebSocket reconnects.
   * Disable this for persistent subscriptions and user-triggered query pages.
   */
  readonly refreshOnReconnect?: boolean;
}

const activePageRefreshes = new WeakMap<object, Subscription>();

function trackActivePage(connection: object, registration: Subscription): Subscription {
  if (registration.closed) return registration;
  activePageRefreshes.set(connection, registration);
  registration.add(() => {
    if (activePageRefreshes.get(connection) === registration) {
      activePageRefreshes.delete(connection);
    }
  });
  return registration;
}

/**
 * Runs a route resolver now (or on the next connection) and keeps only the
 * latest route's reconnect refresh active. Navigating to another resolved
 * route automatically retires the previous registration.
 */
export function dispatchWhenConnected(
  connection: ConnectionSource,
  dispatch: () => void,
  options: ResolverDispatchOptions = {},
): Subscription {
  activePageRefreshes.get(connection)?.unsubscribe();

  if (options.refreshOnReconnect === false) {
    if (connection.isConnected) {
      dispatch();
      return new Subscription();
    }

    return trackActivePage(connection, connection.status.pipe(
      filter(connected => connected),
      take(1)
    ).subscribe(() => dispatch()));
  }

  let wasConnected = connection.isConnected;
  if (connection.isConnected) {
    dispatch();
  }

  const registration = connection.status.pipe(
    distinctUntilChanged()
  ).subscribe(connected => {
    if (!connected) {
      wasConnected = false;
      return;
    }
    if (wasConnected) return;
    wasConnected = true;
    dispatch();
  });
  if (connection.workspaceRecovered) {
    registration.add(connection.workspaceRecovered.subscribe(dispatch));
  }

  return trackActivePage(connection, registration);
}
