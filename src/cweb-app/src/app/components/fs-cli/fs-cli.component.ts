import {Component, inject, signal, effect} from '@angular/core';

import {Store} from '@ngrx/store';
import {AppState} from '../../store/app.states';
import {ToastService} from '../../services/toast.service';
import {SendFSCLICommand} from '../../store/fscli/fscli.actions';
import {FormsModule} from "@angular/forms";
import {ResizeInputDirective} from "../../directives/resize-input.directive";
import {InnerHeaderComponent} from "../inner-header/inner-header.component";
import {TranslocoPipe} from '@jsverse/transloco';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {
  selectFsCliData,
  selectFsCliError,
} from '../../store/operational.selectors';

@Component({
  standalone: true,
  imports: [FormsModule, ResizeInputDirective, InnerHeaderComponent, TranslocoPipe],
  selector: 'app-fs-cli',
  templateUrl: './fs-cli.component.html',
  styleUrls: ['./fs-cli.component.css']
})
export class FsCliComponent {

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private requestTracker = inject(WsRequestTrackerService);

  public list = this.store.selectSignal(selectFsCliData);
  public loadCounter = this.requestTracker.countSignal('fscli');
  private lastErrorMessage = this.store.selectSignal(selectFsCliError);

  // --- Local State as Signal (for two-way binding) ---
  public command = signal<string>('');

  private snackbarEffect = effect(() => {
    const errorMessage = this.lastErrorMessage();

    if (errorMessage) {
      this._snackBar.open('Error: ' + errorMessage + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  runCommand() {
    // Access signal value using command()
    if (this.command().trim()) {
      this.store.dispatch(new SendFSCLICommand({name: this.command().trim()}));
    }
  }
}
