import {Component, DestroyRef, computed, effect, inject, signal, untracked} from '@angular/core';
import {takeUntilDestroyed, toSignal} from '@angular/core/rxjs-interop';

import {Store} from '@ngrx/store';
import {AppState} from '../../store/app.states';
import {ToastService} from '../../services/toast.service';
import {FSCLIActionTypes, SendFSCLICommand} from '../../store/fscli/fscli.actions';
import {FormsModule} from "@angular/forms";
import {InnerHeaderComponent} from "../inner-header/inner-header.component";
import {TranslocoPipe} from '@jsverse/transloco';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {WsDataService} from '../../services/ws-data.service';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {NameAutocompleteComponent, NameSuggestion, SuggestionState} from '../name-autocomplete/name-autocomplete.component';
import {
  selectFsCliData,
  selectFsCliError,
} from '../../store/operational.selectors';

@Component({
  standalone: true,
  imports: [FormsModule, InnerHeaderComponent, TranslocoPipe, NameAutocompleteComponent],
  selector: 'app-fs-cli',
  templateUrl: './fs-cli.component.html',
  styleUrls: ['./fs-cli.component.css']
})
export class FsCliComponent {

  private readonly store = inject(Store<AppState>);
  private readonly snackBar = inject(ToastService);
  private readonly requestTracker = inject(WsRequestTrackerService);
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly workspace = inject(InstanceWorkspaceService);
  private readonly connected = toSignal(this.ws.status, {initialValue: this.ws.isConnected});
  private readonly catalogReachable = computed(() => {
    const status = this.workspace.status();
    return this.connected() && status?.available !== false && status?.esl !== false;
  });
  private readonly catalogRequested = signal(false);
  private nextCatalogLoad = 0;

  readonly list = this.store.selectSignal(selectFsCliData);
  readonly loadCounter = this.requestTracker.countSignal('fscli');
  private readonly lastErrorMessage = this.store.selectSignal(selectFsCliError);

  readonly command = signal('');
  readonly commands = signal<readonly NameSuggestion[]>([]);
  readonly catalogStatus = signal<SuggestionState>('idle');
  readonly canRun = computed(() => this.connected() && this.workspace.status()?.available !== false && !!this.command().trim() &&
    !this.requestTracker.isPending('fscli', FSCLIActionTypes.SendFSCLICommand));
  readonly syntax = computed(() => {
    const [name] = this.command().trimStart().toLowerCase().split(/\s+/, 1);
    return this.commands().find(command => command.name.toLowerCase() === name)?.syntax;
  });

  private snackbarEffect = effect(() => {
    const errorMessage = this.lastErrorMessage();

    if (errorMessage) {
      this.snackBar.open('Error: ' + errorMessage + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  private readonly catalogRecovery = effect(() => {
    if (this.catalogRequested() && this.catalogReachable()) {
      untracked(() => this.loadCommands());
    }
  });

  loadCommands(): void {
    this.catalogRequested.set(true);
    if (!this.catalogReachable()) {
      this.catalogStatus.set('failed');
      return;
    }
    if (this.catalogStatus() === 'loading' || Date.now() < this.nextCatalogLoad) return;
    this.catalogStatus.set('loading');
    this.ws.getFsCliCommands().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: reply => {
        if (reply.error || !Array.isArray(reply.data)) {
          this.catalogStatus.set('failed');
          return;
        }
        this.commands.set(reply.data as NameSuggestion[]);
        this.catalogStatus.set('loaded');
        this.nextCatalogLoad = Date.now() + 60_000;
      },
      error: () => this.catalogStatus.set('failed'),
    });
  }

  runCommand(event?: KeyboardEvent): void {
    event?.preventDefault();
    if (!this.canRun()) return;
    this.nextCatalogLoad = 0;
    this.store.dispatch(new SendFSCLICommand({name: this.command().trim()}));
  }
}
