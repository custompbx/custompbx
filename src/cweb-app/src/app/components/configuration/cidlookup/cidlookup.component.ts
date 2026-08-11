import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelCidlookupParameter,
  AddCidlookupParameter,
  StoreNewCidlookupParameter,
  StoreDropNewCidlookupParameter,
  SwitchCidlookupParameter,
  UpdateCidlookupParameter
} from '../../../store/config/cidlookup/config.actions.cidlookup'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-cidlookup', // Changed selector
  templateUrl: './cidlookup.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class CidlookupComponent implements OnInit { // Removed OnDestroy

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('cidlookup');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('cidlookup'));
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
    // Initialize dispatchers here, updated for Cidlookup
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewCidlookupParam.bind(this),
      switchItem: this.switchCidlookupParam.bind(this),
      addItem: this.newCidlookupParam.bind(this),
      dropNewItem: this.dropNewCidlookupParam.bind(this),
      deleteItem: this.deleteCidlookupParam.bind(this),
      updateItem: this.updateCidlookupParam.bind(this),
      pasteItems: null,
    };
  }

  updateCidlookupParam(param: Iitem) {
    this.store.dispatch(new UpdateCidlookupParameter({param: param}));
  }

  switchCidlookupParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchCidlookupParameter({param: newParam}));
  }

  newCidlookupParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddCidlookupParameter({index: index, param: param}));
  }

  deleteCidlookupParam(param: Iitem) {
    this.store.dispatch(new DelCidlookupParameter({param: param}));
  }

  addNewCidlookupParam() {
    this.store.dispatch(new StoreNewCidlookupParameter(null));
  }

  dropNewCidlookupParam(index: number) {
    this.store.dispatch(new StoreDropNewCidlookupParameter({index: index}));
  }

}
