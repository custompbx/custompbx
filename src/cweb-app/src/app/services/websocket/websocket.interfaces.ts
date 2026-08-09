import { Observable } from 'rxjs';

export interface IWebsocketService {
    status: Observable<boolean>;
    generation: Observable<number>;
    on<T>(message: string): Observable<IWsMessage<T>>;
    send(MessageType: string, data: IWsRequestData): boolean;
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
    data?: T;
}

export interface IWsRequestData {
    request_id?: string;
    [key: string]: unknown;
}
