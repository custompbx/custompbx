import {Injectable} from '@angular/core';
import {Action} from '@ngrx/store';
import {Observable, Subscriber} from 'rxjs';
import {tap} from 'rxjs/operators';

export interface CreationAction extends Action {
  payload: object;
}

export interface CreationReply {
  error?: string;
  error_code?: string;
  total?: number;
}

interface CreationReceipt {
  method: string;
  subscriber: Subscriber<CreationReply>;
}

const inlineReplies = new WeakSet<object>();

export function hasInlineCreationFeedback(reply: object | undefined): boolean {
  return !!reply && inlineReplies.has(reply);
}

export function creationErrorForStore(reply: CreationReply): string | null {
  return hasInlineCreationFeedback(reply) ? null : reply.error ?? null;
}

@Injectable({providedIn: 'root'})
export class CreationRequests {
  private readonly pending = new WeakMap<object, CreationReceipt>();

  submit(action: CreationAction, dispatch: () => void): Observable<CreationReply> {
    return new Observable(subscriber => {
      const receipt = {method: action.type, subscriber};
      // Effects submit the same payload object to WsDataService. The receipt
      // stays in the browser and follows only the WebSocket request it started.
      this.pending.set(action.payload, receipt);
      subscriber.add(() => {
        if (this.pending.get(action.payload) === receipt) this.pending.delete(action.payload);
      });
      dispatch();
    });
  }

  claim(method: string, payload: object | null | undefined): CreationReceipt | undefined {
    if (!payload) return;
    const receipt = this.pending.get(payload);
    if (receipt?.method !== method) return;
    this.pending.delete(payload);
    return receipt;
  }

  observe<T extends CreationReply>(request: Observable<T>, receipt: CreationReceipt): Observable<T> {
    return request.pipe(tap({
      next: reply => {
        if (!receipt.subscriber.closed) inlineReplies.add(reply);
        // Let the existing effect dispatch its reducer update before the next
        // item in a batch starts or a form reveals refreshed list data.
        queueMicrotask(() => {
          receipt.subscriber.next(reply);
          receipt.subscriber.complete();
        });
      },
      error: () => queueMicrotask(() => receipt.subscriber.error(new Error('creation request failed'))),
      complete: () => queueMicrotask(() => receipt.subscriber.complete()),
      unsubscribe: () => queueMicrotask(() => receipt.subscriber.error(new Error('creation request interrupted'))),
    }));
  }
}
