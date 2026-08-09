import {Injectable, signal} from '@angular/core';
import {defer, Observable, Subscription} from 'rxjs';
import {distinctUntilChanged, filter, map, take, timeout} from 'rxjs/operators';
import { WebsocketService } from './websocket';
import { WS } from './websocket.events';
import {CookiesStorageService} from './cookies-storage.service';
import {Iuser} from '../store/auth/auth.reducers';

export interface IMessage {
  MessageType: string;
  request_id?: string;
  error?: string;
  error_code?: string;
  retryable?: boolean;
}

@Injectable({
  providedIn: 'root'
})

export class WsDataService {
  public readonly websocketService: WebsocketService;
  private readonly connected = signal(false);

  public get isConnected(): boolean {
    return this.connected();
  }

  constructor(
    private wsService: WebsocketService,
    private cookie: CookiesStorageService
  ) {
    this.websocketService = this.wsService;
    this.websocketService.status.subscribe(connected => this.connected.set(connected));
  }

  logIn(login: string, password: string): Observable<any> {
    return this.request(WS.ON.LOGIN, {login, password});
  }

  getUserByToken(): Observable<any> {
    return this.request(WS.ON.RELOGIN, {token: this.cookie.getToken()});
  }

  getSettings(): Observable<any> {
    return this.request('get_settings', {token: this.cookie.getToken()}, WS.ON.SETTINGS);
  }

  setSettings(data: {}): Observable<any> {
    return this.request('set_settings', {token: this.cookie.getToken(), ...data}, WS.ON.SETTINGS);
  }

  universalSender(method: string, data: any): Observable<any> {
    return this.request(method, {token: this.cookie.getToken(), ...data});
  }

  private request(method: string, data: Record<string, unknown>, responseType = method): Observable<any> {
    return defer(() => {
      const requestId = this.createRequestId();
      const response$ = this.websocketService.on<IMessage>(responseType).pipe(
        filter(message => message.request_id === requestId),
        take(1),
        timeout(15000)
      );
      return new Observable(subscriber => {
        const responseSubscription = response$.subscribe(subscriber);
        const sendSubscription = this.sendWhenConnected(method, {
          token: this.cookie.getToken(),
          ...data,
          request_id: requestId
        });
        return () => {
          responseSubscription.unsubscribe();
          sendSubscription.unsubscribe();
        };
      });
    });
  }

  subscriptionSender(method: string, data: any): Observable<any> {
    return new Observable(subscriber => {
      const messages = this.websocketService.on<IMessage>(method).subscribe(subscriber);
      const generations = this.websocketService.generation.pipe(distinctUntilChanged()).subscribe(() => {
        this.websocketService.send(method, {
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

  proceedMessageType(method: string): Observable<any> {
    return this.websocketService.on<IMessage>(method);
  }

  waitDaemonData(): Observable<any> {
    this.websocketService.send('get_status', {});
    return this.websocketService.on<IMessage>(WS.ON.CONNECTION);
  }

  getStatus(): Observable<Iuser> {
    this.websocketService.send('login');
    return this.websocketService.on<IMessage>(WS.ON.STATUS).pipe(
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

  private sendWhenConnected(method: string, data: Record<string, unknown>): Subscription {
    if (this.websocketService.send(method, data)) {
      return new Subscription();
    }
    return this.websocketService.status.pipe(filter(Boolean), take(1)).subscribe(() => {
      this.websocketService.send(method, data);
    });
  }
}
