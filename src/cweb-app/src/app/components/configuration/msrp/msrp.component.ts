import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelMsrpParameter,
  AddMsrpParameter,
  StoreNewMsrpParameter,
  StoreDropNewMsrpParameter,
  SwitchMsrpParameter,
  UpdateMsrpParameter
} from '../../../store/config/msrp/config.actions.msrp'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-msrp', // Changed selector
  templateUrl: './msrp.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class MsrpComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'Msrp';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('msrp');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('msrp'));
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
    // Initialize dispatchers here, updated for Msrp
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewMsrpParam.bind(this),
      switchItem: this.switchMsrpParam.bind(this),
      addItem: this.newMsrpParam.bind(this),
      dropNewItem: this.dropNewMsrpParam.bind(this),
      deleteItem: this.deleteMsrpParam.bind(this),
      updateItem: this.updateMsrpParam.bind(this),
      pasteItems: null,
    };
  }

  updateMsrpParam(param: Iitem) {
    this.store.dispatch(new UpdateMsrpParameter({param: param}));
  }

  switchMsrpParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchMsrpParameter({param: newParam}));
  }

  newMsrpParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddMsrpParameter({index: index, param: param}));
  }

  deleteMsrpParam(param: Iitem) {
    this.store.dispatch(new DelMsrpParameter({param: param}));
  }

  addNewMsrpParam() {
    this.store.dispatch(new StoreNewMsrpParameter(null));
  }

  dropNewMsrpParam(index: number) {
    this.store.dispatch(new StoreDropNewMsrpParameter({index: index}));
  }

}
