import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelEasyrouteParameter,
  AddEasyrouteParameter,
  StoreNewEasyrouteParameter,
  StoreDropNewEasyrouteParameter,
  SwitchEasyrouteParameter,
  UpdateEasyrouteParameter
} from '../../../store/config/easyroute/config.actions.easyroute'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-easyroute', // Changed selector
  templateUrl: './easyroute.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class EasyrouteComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'Easyroute';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('easyroute');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('easyroute'));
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
    // Initialize dispatchers here, updated for Easyroute
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewEasyrouteParam.bind(this),
      switchItem: this.switchEasyrouteParam.bind(this),
      addItem: this.newEasyrouteParam.bind(this),
      dropNewItem: this.dropNewEasyrouteParam.bind(this),
      deleteItem: this.deleteEasyrouteParam.bind(this),
      updateItem: this.updateEasyrouteParam.bind(this),
      pasteItems: null,
    };
  }

  updateEasyrouteParam(param: Iitem) {
    this.store.dispatch(new UpdateEasyrouteParameter({param: param}));
  }

  switchEasyrouteParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchEasyrouteParameter({param: newParam}));
  }

  newEasyrouteParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddEasyrouteParameter({index: index, param: param}));
  }

  deleteEasyrouteParam(param: Iitem) {
    this.store.dispatch(new DelEasyrouteParameter({param: param}));
  }

  addNewEasyrouteParam() {
    this.store.dispatch(new StoreNewEasyrouteParameter(null));
  }

  dropNewEasyrouteParam(index: number) {
    this.store.dispatch(new StoreDropNewEasyrouteParameter({index: index}));
  }

}
