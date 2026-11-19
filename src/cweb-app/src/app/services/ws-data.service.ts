import {Injectable, signal} from '@angular/core';
import {defer, merge, Observable, of, Subject, Subscription, timer} from 'rxjs';
import {catchError, distinctUntilChanged, filter, finalize, map, shareReplay, switchMap, take, tap, timeout} from 'rxjs/operators';
import { WebsocketService } from './websocket';
import {IWsMessage} from './websocket/websocket.interfaces';
import { WS } from './websocket.events';
import {CookiesStorageService} from './cookies-storage.service';
import {CreationRequests} from './creation-requests.service';
import {Iuser} from '../store/auth/auth.reducers';
import {
  WsRequestScope,
  WsRequestTrackerService,
  classifyWsRequestScope
} from './ws-request-tracker.service';

export interface IMessage {
  MessageType: string;
  request_id?: string;
  error?: string;
  error_code?: string;
  retryable?: boolean;
  retry_after_seconds?: number;
}

export interface WsFailure extends IMessage {
  error: string;
}

const REQUEST_TIMEOUT_MS = 15000;
const SAFE_READ_RETRY_DELAY_MS = 500;
const WEBSOCKET_DISCONNECTED = 'websocket_disconnected';
export const LOGIN_RATE_LIMITED = 'login_rate_limited';

export function isSafeReadOperation(method: string): boolean {
  const normalized = method.trim();
  return normalized === 'get_settings'
    || normalized.startsWith('Get')
    || /\[get\]/i.test(normalized)
    || /^get_/i.test(normalized);
}

export function shouldRetryRead(method: string, response: IMessage, attempt: number): boolean {
  return attempt === 0
    && isSafeReadOperation(method)
    && response.retryable === true
    && Boolean(response.error);
}

export function stableRequestKey(method: string, responseType: string, data: Record<string, unknown>): string {
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
      return Object.keys(value as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((result, key) => {
          result[key] = normalize((value as Record<string, unknown>)[key]);
          return result;
        }, {});
    }
    return value;
  };
  return `${method}\u0000${responseType}\u0000${JSON.stringify(normalize(data))}`;
}

@Injectable({
  providedIn: 'root'
})

export class WsDataService {
  private readonly failureMessages = new Subject<WsFailure>();
  private readonly connected = signal(false);
  private readonly inFlightReads = new Map<string, Observable<IMessage>>();

  readonly failures = this.failureMessages.asObservable();
  readonly status: Observable<boolean>;

  public get isConnected(): boolean {
    return this.connected();
  }

  constructor(
    private wsService: WebsocketService,
    private cookie: CookiesStorageService,
    private requestTracker: WsRequestTrackerService,
    private creationRequests: CreationRequests = new CreationRequests(),
  ) {
    this.status = this.wsService.status;
    this.status.subscribe(connected => this.connected.set(connected));
  }

  logIn(login: string, password: string): Observable<IMessage & {token?: string; user?: Iuser}> {
    return this.request(WS.ON.LOGIN, {login, password}, WS.ON.LOGIN, 'global',
      response => response.error_code !== LOGIN_RATE_LIMITED);
  }

  getUserByToken(): Observable<any> {
    return this.request(WS.ON.RELOGIN, {token: this.cookie.getToken()});
  }

  getSettings(): Observable<any> {
    return this.request('get_settings', {token: this.cookie.getToken()}, WS.ON.SETTINGS, 'settings');
  }

  setSettings(data: {}): Observable<any> {
    return this.request('set_settings', {token: this.cookie.getToken(), ...data}, WS.ON.SETTINGS, 'settings');
  }

  getDialplanApplications(): Observable<IMessage & {data?: unknown}> {
    const method = '[Dialplan][Get] Applications';
    return this.request(method, {}, method, 'dialplan', () => false);
  }

  getFsCliCommands(): Observable<IMessage & {data?: unknown}> {
    const method = '[FSCLI][Get] Commands';
    return this.request(method, {}, method, 'fscli', () => false);
  }

  dialplanTrace(operation: 'Get' | 'Start' | 'Stop', filter: Record<string, string> = {}): Observable<IMessage & {data?: unknown}> {
    const method = `[Dialplan][${operation}] Trace`;
    return this.request(method, filter, method, 'dialplanTrace', () => false);
  }

  getAvailableModules(): Observable<IMessage & {data?: unknown}> {
    const method = '[Config][Get] Available modules';
    return this.request(method, {}, method, 'configuration', () => false);
  }

  getDirectoryVariableNames(): Observable<IMessage & {data?: unknown}> {
    const method = '[Directory][Get] Variable names';
    return this.request(method, {}, method, 'directory', () => false);
  }

  universalSender(method: string, data: any): Observable<any> {
    const receipt = this.creationRequests.claim(method, data);
    const request = this.request(method, {token: this.cookie.getToken(), ...data}, method,
      classifyWsRequestScope(method), () => !receipt || receipt.subscriber.closed);
    return receipt ? this.creationRequests.observe(request, receipt) : request;
  }

  private request(
    method: string,
    data: Record<string, unknown>,
    responseType = method,
    scope: WsRequestScope = classifyWsRequestScope(method),
    reportFailure: (response: IMessage) => boolean = () => true,
  ): Observable<any> {
    if (!isSafeReadOperation(method)) return this.createRequest(method, data, responseType, scope, reportFailure);

    const key = stableRequestKey(method, responseType, data);
    return defer(() => {
      const existing = this.inFlightReads.get(key);
      if (existing) return existing;

      const request$ = this.createRequest(method, data, responseType, scope, reportFailure).pipe(
        finalize(() => this.inFlightReads.delete(key)),
        shareReplay({bufferSize: 1, refCount: true})
      );
      this.inFlightReads.set(key, request$);
      return request$;
    });
  }

  private createRequest(
    method: string,
    data: Record<string, unknown>,
    responseType: string,
    scope: WsRequestScope,
    reportFailure: (response: IMessage) => boolean,
  ): Observable<IMessage> {
    return this.requestAttempt(method, data, responseType, scope, 0).pipe(
      tap(response => {
        if (response?.error && reportFailure(response)) this.failureMessages.next(response as WsFailure);
      })
    );
  }

  private requestAttempt(
    method: string,
    data: Record<string, unknown>,
    responseType: string,
    scope: WsRequestScope,
    attempt: number,
  ): Observable<IMessage> {
    return this.singleRequest(method, data, responseType, scope).pipe(
      switchMap(response => {
        if (!shouldRetryRead(method, response, attempt)) return of(response);
        const retryTrigger: Observable<unknown> = response.error_code === WEBSOCKET_DISCONNECTED
          ? this.wsService.status.pipe(filter(Boolean), take(1))
          : timer(SAFE_READ_RETRY_DELAY_MS);
        return retryTrigger.pipe(
          switchMap(() => this.requestAttempt(method, data, responseType, scope, attempt + 1))
        );
      })
    );
  }

  private singleRequest(
    method: string,
    data: Record<string, unknown>,
    responseType: string,
    scope: WsRequestScope,
  ): Observable<IMessage> {
    return defer(() => {
      const requestId = this.createRequestId();
      this.requestTracker.begin({
        requestId,
        method,
        responseType,
        scope,
        startedAt: Date.now(),
      });
      const sent = new Subject<void>();
      // Match on the complete wire stream. Authentication and authorization
      // failures retain their legacy response types (connection/no_access),
      // which must still terminate the request that produced them.
      const matchingResponse$ = this.wsService.messages.pipe(
        map(message => message as IMessage),
        filter(message => message.request_id === requestId)
      );
      const disconnected$ = sent.pipe(
        take(1),
        switchMap(() => this.wsService.status.pipe(filter(connected => !connected), take(1))),
        map((): IMessage => ({
          MessageType: responseType,
          request_id: requestId,
          error: 'WebSocket connection was lost',
          error_code: WEBSOCKET_DISCONNECTED,
          retryable: true,
        }))
      );
      const response$ = merge(matchingResponse$, disconnected$).pipe(
        take(1),
        timeout(REQUEST_TIMEOUT_MS),
        catchError(() => of<IMessage>({
          MessageType: responseType,
          request_id: requestId,
          error: 'request timed out',
          error_code: 'request_timeout',
          retryable: true,
        }))
      );
      return new Observable<IMessage>(subscriber => {
        const responseSubscription = response$.subscribe(subscriber);
        const sendSubscription = this.sendWhenConnected(method, {
          token: this.cookie.getToken(),
          ...data,
          request_id: requestId
        }, () => {
          sent.next();
          sent.complete();
        });
        return () => {
          responseSubscription.unsubscribe();
          sendSubscription.unsubscribe();
          sent.complete();
        };
      }).pipe(finalize(() => this.requestTracker.complete(requestId)));
    });
  }

  subscriptionSender(method: string, data: any): Observable<any> {
    return new Observable(subscriber => {
      const messages = this.wsService.on<IMessage>(method).subscribe(subscriber);
      const generations = this.wsService.generation.pipe(distinctUntilChanged()).subscribe(() => {
        this.wsService.send(method, {
          token: this.cookie.getToken(),
          ...data,
          keep_subscription: true
        });
      });
      return () => {
        messages.unsubscribe();
        generations.unsubscribe();
      };
    });
  }

  observePush<T = unknown>(method: string): Observable<IWsMessage<T>> {
    return this.wsService.on<T>(method);
  }

  watchDaemonStatus(): Observable<IMessage> {
    return new Observable(subscriber => {
      const messages = this.wsService.on<IMessage>(WS.ON.CONNECTION).subscribe(subscriber);
      const generations = this.wsService.generation.pipe(distinctUntilChanged()).subscribe(() => {
        this.wsService.send('get_status', {});
      });
      return () => {
        messages.unsubscribe();
        generations.unsubscribe();
      };
    });
  }

  getStatus(): Observable<Iuser> {
    this.wsService.send('login');
    return this.wsService.on<IMessage>(WS.ON.STATUS).pipe(
      filter((action) => 'status' === action.MessageType),
      map(message => <Iuser>{})
    );
  }

  private createRequestId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  private sendWhenConnected(
    method: string,
    data: Record<string, unknown>,
    onSent: () => void = () => undefined,
  ): Subscription {
    if (this.wsService.send(method, data)) {
      onSent();
      return new Subscription();
    }
    return this.wsService.status.pipe(filter(Boolean), take(1)).subscribe(() => {
      if (this.wsService.send(method, data)) onSent();
    });
  }
}
