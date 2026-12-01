import {DestroyRef, Injectable, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {WsDataService} from './ws-data.service';

export interface DialplanApplicationInfo {
  name: string;
  module?: string;
  description?: string;
  syntax?: string;
}

@Injectable()
export class DialplanApplicationCatalog {
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly entries = signal<readonly DialplanApplicationInfo[]>([]);
  private readonly state = signal<'idle' | 'loading' | 'loaded' | 'failed'>('idle');
  private nextLoadAt = 0;

  readonly applications = this.entries.asReadonly();
  readonly status = this.state.asReadonly();

  load(): void {
    if (this.state() === 'loading' || Date.now() < this.nextLoadAt) return;
    this.state.set('loading');
    this.ws.getDialplanApplications().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: reply => {
        if (reply.error || !Array.isArray(reply.data)) {
          this.loadFailed();
          return;
        }
        this.entries.set(reply.data as DialplanApplicationInfo[]);
        this.nextLoadAt = Date.now() + 60_000;
        this.state.set('loaded');
      },
      error: () => this.loadFailed(),
    });
  }

  private loadFailed(): void {
    this.nextLoadAt = Date.now() + 2000;
    this.state.set('failed');
  }
}
