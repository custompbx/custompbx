import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelPythonParameter,
  AddPythonParameter,
  StoreNewPythonParameter,
  StoreDropNewPythonParameter,
  SwitchPythonParameter,
  UpdatePythonParameter
} from '../../../store/config/python/config.actions.python'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-python', // Changed selector
  templateUrl: './python.component.html', // Kept original template reference
  styleUrls: ['./python.component.css']
})
export class PythonComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'Python';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('python');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('python'));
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
    // Initialize dispatchers here, updated for Python
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewPythonParam.bind(this),
      switchItem: this.switchPythonParam.bind(this),
      addItem: this.newPythonParam.bind(this),
      dropNewItem: this.dropNewPythonParam.bind(this),
      deleteItem: this.deletePythonParam.bind(this),
      updateItem: this.updatePythonParam.bind(this),
      pasteItems: null,
    };
  }

  updatePythonParam(param: Iitem) {
    this.store.dispatch(new UpdatePythonParameter({param: param}));
  }

  switchPythonParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchPythonParameter({param: newParam}));
  }

  newPythonParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddPythonParameter({index: index, param: param}));
  }

  deletePythonParam(param: Iitem) {
    this.store.dispatch(new DelPythonParameter({param: param}));
  }

  addNewPythonParam() {
    this.store.dispatch(new StoreNewPythonParameter(null));
  }

  dropNewPythonParam(index: number) {
    this.store.dispatch(new StoreDropNewPythonParameter({index: index}));
  }

}
