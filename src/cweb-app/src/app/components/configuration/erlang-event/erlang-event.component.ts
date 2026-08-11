import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelErlangEventParameter,
  AddErlangEventParameter,
  StoreNewErlangEventParameter,
  StoreDropNewErlangEventParameter,
  SwitchErlangEventParameter,
  UpdateErlangEventParameter
} from '../../../store/config/erlang_event/config.actions.erlang_event'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-erlang-event', // Changed selector
  templateUrl: './erlang-event.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class ErlangEventComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'ErlangEvent';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('erlang_event');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('erlang_event'));
  // --- Local Component State ---
  public selectedIndex: number = 0;
  public globalSettingsDispatchers: object;

  // --- Effect for Side Effects (Error handling) ---
  private snackbarEffect = effect(() => {
    const errorMessage = this.lastErrorMessage();
    if (errorMessage) {
      this._snackBar.open('Error: ' + errorMessage + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  ngOnInit() {
    // Initialize dispatchers here, updated for ErlangEvent
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewErlangEventParam.bind(this),
      switchItem: this.switchErlangEventParam.bind(this),
      addItem: this.newErlangEventParam.bind(this),
      dropNewItem: this.dropNewErlangEventParam.bind(this),
      deleteItem: this.deleteErlangEventParam.bind(this),
      updateItem: this.updateErlangEventParam.bind(this),
      pasteItems: null,
    };
  }

  updateErlangEventParam(param: Iitem) {
    this.store.dispatch(new UpdateErlangEventParameter({param: param}));
  }

  switchErlangEventParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchErlangEventParameter({param: newParam}));
  }

  newErlangEventParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddErlangEventParameter({index: index, param: param}));
  }

  deleteErlangEventParam(param: Iitem) {
    this.store.dispatch(new DelErlangEventParameter({param: param}));
  }

  addNewErlangEventParam() {
    this.store.dispatch(new StoreNewErlangEventParameter(null));
  }

  dropNewErlangEventParam(index: number) {
    this.store.dispatch(new StoreDropNewErlangEventParameter({index: index}));
  }

}
