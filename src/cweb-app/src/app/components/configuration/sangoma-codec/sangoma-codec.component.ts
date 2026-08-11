import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelSangomaCodecParameter,
  AddSangomaCodecParameter,
  StoreNewSangomaCodecParameter,
  StoreDropNewSangomaCodecParameter,
  SwitchSangomaCodecParameter,
  UpdateSangomaCodecParameter
} from '../../../store/config/sangoma_codec/config.actions.sangoma_codec'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-sangoma-codec', // Changed selector
  templateUrl: './sangoma-codec.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class SangomaCodecComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'SangomaCodec';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('sangoma_codec');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('sangoma_codec'));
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
    // Initialize dispatchers here, updated for SangomaCodec
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewSangomaCodecParam.bind(this),
      switchItem: this.switchSangomaCodecParam.bind(this),
      addItem: this.newSangomaCodecParam.bind(this),
      dropNewItem: this.dropNewSangomaCodecParam.bind(this),
      deleteItem: this.deleteSangomaCodecParam.bind(this),
      updateItem: this.updateSangomaCodecParam.bind(this),
      pasteItems: null,
    };
  }

  updateSangomaCodecParam(param: Iitem) {
    this.store.dispatch(new UpdateSangomaCodecParameter({param: param}));
  }

  switchSangomaCodecParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchSangomaCodecParameter({param: newParam}));
  }

  newSangomaCodecParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddSangomaCodecParameter({index: index, param: param}));
  }

  deleteSangomaCodecParam(param: Iitem) {
    this.store.dispatch(new DelSangomaCodecParameter({param: param}));
  }

  addNewSangomaCodecParam() {
    this.store.dispatch(new StoreNewSangomaCodecParameter(null));
  }

  dropNewSangomaCodecParam(index: number) {
    this.store.dispatch(new StoreDropNewSangomaCodecParameter({index: index}));
  }

}
