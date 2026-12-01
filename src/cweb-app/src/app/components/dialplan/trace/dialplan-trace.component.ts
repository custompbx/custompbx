import {ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {finalize, timer} from 'rxjs';
import {WsDataService} from '../../../services/ws-data.service';

interface TraceStep {
  kind: 'lookup' | 'condition' | 'action' | 'antiaction' | 'execute' | 'log';
  source: 'internal' | 'static' | 'esl';
  outcome?: 'pass' | 'fail' | 'skipped' | 'started' | 'finished';
  context?: string;
  extension?: string;
  condition_id?: number;
  field?: string;
  value?: string;
  expression?: string;
  application?: string;
  data?: string;
  detail?: string;
}

interface TraceSnapshot {
  state: 'idle' | 'waiting' | 'capturing' | 'complete' | 'stopped' | 'expired';
  filter?: {from: string; to: string};
  call?: {uuid: string; from: string; to: string; context: string};
  mode?: 'internal' | 'static';
  steps?: TraceStep[];
  cause?: string;
  truncated?: boolean;
}

@Component({
  selector: 'app-dialplan-trace',
  imports: [FormsModule, TranslocoPipe],
  templateUrl: './dialplan-trace.component.html',
  styleUrl: './dialplan-trace.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialplanTraceComponent {
  private readonly ws = inject(WsDataService);
  private readonly i18n = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private reading = false;
  private version = 0;

  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly trace = signal<TraceSnapshot>({state: 'idle'});
  protected readonly busy = signal(false);
  protected readonly ready = signal(false);
  protected readonly error = signal('');
  protected readonly active = computed(() => ['waiting', 'capturing'].includes(this.trace().state));
  protected readonly canStart = computed(() => this.ready() && !this.active() && !this.busy() &&
    !!(this.from().trim() || this.to().trim()));
  protected readonly routingSteps = computed(() => (this.trace().steps ?? []).filter(step => step.kind !== 'log' && step.kind !== 'execute'));
  protected readonly executionSteps = computed(() => (this.trace().steps ?? []).filter(step => step.kind === 'execute'));
  protected readonly stepGroups = computed(() => [
    {label: 'dialplanTrace.routing', steps: this.routingSteps()},
    {label: 'dialplanTrace.execute', steps: this.executionSteps()},
  ].filter(group => group.steps.length));
  protected readonly rawLogs = computed(() => (this.trace().steps ?? []).filter(step => step.kind === 'log'));
  protected readonly staticConditionsMissing = computed(() => this.trace().mode === 'static' && !this.active() &&
    !this.routingSteps().some(step => step.source === 'static' && step.kind === 'condition'));

  constructor() {
    timer(0, 1000).pipe(takeUntilDestroyed()).subscribe(() => {
      if ((!this.ready() && !this.error()) || this.active()) this.refresh();
    });
  }

  protected refresh(): void {
    if (this.reading || this.busy()) return;
    this.reading = true;
    const version = this.version;
    this.ws.dialplanTrace('Get').pipe(
      finalize(() => { this.reading = false; }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(reply => {
      if (version !== this.version || this.busy()) return;
      const synced = this.update(reply);
      if (synced && !this.ready()) {
        this.from.set(this.trace().filter?.from ?? '');
        this.to.set(this.trace().filter?.to ?? '');
        this.ready.set(true);
      }
    });
  }

  protected start(): void {
    if (this.canStart()) this.send('Start', {trace_from: this.from().trim(), trace_to: this.to().trim()});
  }

  protected stop(): void {
    if (this.active() && !this.busy()) this.send('Stop');
  }

  private send(operation: 'Start' | 'Stop', filter?: Record<string, string>): void {
    this.version++;
    this.busy.set(true);
    this.error.set('');
    this.ws.dialplanTrace(operation, filter).pipe(
      finalize(() => this.busy.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(reply => this.update(reply));
  }

  private update(reply: {error?: string; data?: unknown}): boolean {
    if (reply.error) {
      this.error.set(reply.error);
      return false;
    }
    const snapshot = reply.data as TraceSnapshot;
    if (!snapshot?.state) {
      this.error.set(this.i18n.translate('dialplanTrace.requestFailed'));
      return false;
    }
    this.error.set('');
    this.trace.set(snapshot);
    return true;
  }
}
