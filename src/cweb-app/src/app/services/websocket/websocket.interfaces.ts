import {Observable} from 'rxjs';

export interface IWebsocketService {
  status: Observable<boolean>;
  generation: Observable<number>;
  messages: Observable<IWsMessage<unknown>>;
  on<T>(message: string): Observable<IWsMessage<T>>;
  send(MessageType: string, data: IWsRequestData): boolean;
}

/** Canonical wire envelope mirrored by web/testdata/websocket-contracts.json. */
export interface IWsRequestEnvelope<TData extends IWsRequestData = IWsRequestData> {
  event: string;
  data: TData;
}

export interface WebSocketConfig {
  url: string;
  reconnectInterval?: number;
  reconnectAttempts?: number;
}

export interface IWsMessage<T> {
  MessageType: string;
  request_id?: string;
  error?: string;
  error_code?: string;
  retryable?: boolean;
  exists?: boolean;
  data?: T;
  [key: string]: unknown;
}

export interface IWsRequestData {
  request_id?: string;
  keep_subscription?: boolean;
  [key: string]: unknown;
}
