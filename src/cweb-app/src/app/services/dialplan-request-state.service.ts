import {Injectable, computed, signal} from '@angular/core';
import {MonoTypeOperatorFunction, finalize, tap} from 'rxjs';

type DraftKind = 'action' | 'antiaction' | 'regex';
export type DialplanRequestKind = DraftKind | 'condition' | 'addCondition' | 'context' | 'extension' |
  'contexts' | 'extensions' | 'conditions' | 'details';
export type DialplanRequestStatus = 'pending' | 'saved' | 'failed';

@Injectable({providedIn: 'root'})
export class DialplanRequestState {
  private readonly states = signal<Record<string, DialplanRequestStatus>>({});
  readonly hasPendingSaves = computed(() => Object.entries(this.states()).some(([key, status]) =>
    status === 'pending' && !/^(contexts|extensions|conditions|details):/.test(key)));

  status(kind: DialplanRequestKind, id = 0, index?: number): DialplanRequestStatus | undefined {
    return this.states()[this.key(kind, id, index)];
  }

  isPending(kind: DialplanRequestKind, id = 0, index?: number): boolean {
    return this.status(kind, id, index) === 'pending';
  }

  begin(kind: DialplanRequestKind, id = 0, index?: number): boolean {
    if (this.isPending(kind, id, index)) return false;
    this.set(kind, id, index, 'pending');
    return true;
  }

  track<T extends {error?: string}>(kind: DialplanRequestKind, id = 0, index?: number): MonoTypeOperatorFunction<T> {
    return source => source.pipe(
      tap(response => this.set(kind, id, index, response.error ? 'failed' : 'saved')),
      finalize(() => {
        if (this.isPending(kind, id, index)) this.set(kind, id, index, 'failed');
      }),
    );
  }

  private set(kind: DialplanRequestKind, id: number, index: number | undefined, status: DialplanRequestStatus): void {
    this.states.update(current => ({...current, [this.key(kind, id, index)]: status}));
  }

  private key(kind: DialplanRequestKind, id: number, index?: number): string {
    return kind + ':' + id + (index === undefined ? '' : ':' + index);
  }
}
