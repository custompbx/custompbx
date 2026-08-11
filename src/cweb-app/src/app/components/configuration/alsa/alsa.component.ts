import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelAlsaParameter,
  AddAlsaParameter,
  StoreNewAlsaParameter,
  StoreDropNewAlsaParameter,
  SwitchAlsaParameter,
  UpdateAlsaParameter
} from '../../../store/config/alsa/config.actions.alsa';
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-alsa',
  templateUrl: './alsa.component.html',
  styleUrls: ['./alsa.component.css']
})
export class AlsaComponent implements OnInit { // Removed OnDestroy

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('alsa');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('alsa'));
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
    // Initialize dispatchers here, as the component logic uses methods defined on `this`.
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewAlsaParam.bind(this),
      switchItem: this.switchAlsaParam.bind(this),
      addItem: this.newAlsaParam.bind(this),
      dropNewItem: this.dropNewAlsaParam.bind(this),
      deleteItem: this.deleteAlsaParam.bind(this),
      updateItem: this.updateAlsaParam.bind(this),
      pasteItems: null,
    };
  }

  updateAlsaParam(param: Iitem) {
    this.store.dispatch(new UpdateAlsaParameter({param: param}));
  }

  switchAlsaParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchAlsaParameter({param: newParam}));
  }

  newAlsaParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddAlsaParameter({index: index, param: param}));
  }

  deleteAlsaParam(param: Iitem) {
    this.store.dispatch(new DelAlsaParameter({param: param}));
  }

  addNewAlsaParam() {
    this.store.dispatch(new StoreNewAlsaParameter(null));
  }

  dropNewAlsaParam(index: number) {
    this.store.dispatch(new StoreDropNewAlsaParameter({index: index}));
  }

}
