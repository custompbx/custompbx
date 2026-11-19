import {DestroyRef, Injectable, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {WsDataService} from './ws-data.service';

@Injectable()
export class AvailableModules {
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly names = signal<readonly string[]>([]);
  private readonly state = signal<'idle' | 'loading' | 'loaded' | 'failed'>('idle');
  private nextLoadAt = 0;

  readonly modules = this.names.asReadonly();
  readonly status = this.state.asReadonly();

  load(force = false): void {
    if (this.state() === 'loading' || (!force && Date.now() < this.nextLoadAt)) return;
    this.state.set('loading');
    this.ws.getAvailableModules().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: reply => {
        if (reply.error || !Array.isArray(reply.data)) {
          this.loadFailed();
          return;
        }
        this.names.set(reply.data.filter((name): name is string => typeof name === 'string' && !!name));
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
