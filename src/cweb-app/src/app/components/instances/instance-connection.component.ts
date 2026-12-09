import {ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, signal, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule, NgForm} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {finalize, map, Observable, of} from 'rxjs';
import {WsDataService} from '../../services/ws-data.service';

interface ESLSettings {
  host: string;
  port: number;
  pass: string;
  timeout: number;
  collect_logs: number;
}

@Component({
  selector: 'app-instance-connection',
  standalone: true,
  imports: [FormsModule, TranslocoPipe],
  template: `
    @if (settings(); as esl) {
      <form class="cpbx-form-panel cpbx-form-panel--stack" #form="ngForm" (ngSubmit)="save().subscribe()">
        <div class="cpbx-edit-row">
          <label class="cpbx-field"><span class="cpbx-label">{{ 'settingsPage.host' | transloco }}</span>
            <input class="cpbx-input" name="host" required [(ngModel)]="esl.host">
          </label>
          <label class="cpbx-field"><span class="cpbx-label">{{ 'settingsPage.port' | transloco }}</span>
            <input class="cpbx-input" type="number" name="port" min="1" max="65535" required [(ngModel)]="esl.port">
          </label>
          <label class="cpbx-field"><span class="cpbx-label">{{ 'settingsPage.password' | transloco }}</span>
            <input class="cpbx-input" name="pass" type="password" autocomplete="new-password" [(ngModel)]="esl.pass">
          </label>
          <label class="cpbx-field"><span class="cpbx-label">{{ 'settingsPage.timeout' | transloco }}</span>
            <input class="cpbx-input" type="number" name="timeout" min="1" required [(ngModel)]="esl.timeout">
          </label>
          <label class="cpbx-field"><span class="cpbx-label">{{ 'settingsPage.collectLogs' | transloco }}</span>
            <input class="cpbx-input" type="number" name="collect_logs" min="0" max="7" required [(ngModel)]="esl.collect_logs">
          </label>
        </div>
        <button type="submit" class="cpbx-button cpbx-button--primary"
          [disabled]="!form.valid || !form.dirty || busy()">{{ 'common.actions.save' | transloco }}</button>
        @if (saved()) {
          <p role="status">{{ 'instances.restartConnection' | transloco }}</p>
        }
      </form>
    } @else if (loading()) {
      <p role="status">{{ 'instances.overviewLoading' | transloco:{name: instanceName()} }}</p>
    } @else {
      <button type="button" class="cpbx-button cpbx-button--secondary" (click)="load()">{{ 'liveDashboard.refresh' | transloco }}</button>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstanceConnectionComponent implements OnInit {
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  readonly instanceId = input.required<number>();
  readonly instanceName = input.required<string>();
  readonly settings = signal<ESLSettings | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly saved = signal(false);
  private readonly form = viewChild(NgForm);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.ws.universalSender('GetInstanceConnection', {instance_id: this.instanceId()}).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)),
    ).subscribe(response => {
      if (!response.error && response.data) this.settings.set(response.data);
    });
  }

  workspaceSaveAction(): (() => Observable<boolean>) | undefined {
    return this.form()?.valid && this.form()?.dirty && !this.busy() ? () => this.save() : undefined;
  }

  save(): Observable<boolean> {
    const form = this.form();
    if (!form?.valid || !form.dirty || this.busy()) return of(false);
    this.busy.set(true);
    this.saved.set(false);
    const payload = {freeswitch: {esl: this.settings()}};
    return this.ws.universalSender('SetInstanceConnection', {instance_id: this.instanceId(), payload}).pipe(
      takeUntilDestroyed(this.destroyRef),
      map(response => {
        if (response.error || !response.data) return false;
        this.settings.set(response.data);
        form.resetForm({...response.data, pass: ''});
        this.saved.set(true);
        return true;
      }),
      finalize(() => this.busy.set(false)),
    );
  }
}
