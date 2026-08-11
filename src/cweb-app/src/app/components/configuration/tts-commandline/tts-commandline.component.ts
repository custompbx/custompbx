import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelTtsCommandlineParameter,
  AddTtsCommandlineParameter,
  StoreNewTtsCommandlineParameter,
  StoreDropNewTtsCommandlineParameter,
  SwitchTtsCommandlineParameter,
  UpdateTtsCommandlineParameter
} from '../../../store/config/tts_commandline/config.actions.tts_commandline'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-tts-commandline', // Changed selector
  templateUrl: './tts-commandline.component.html', // Kept original template reference
  styleUrls: ['./tts-commandline.component.css']
})
export class TtsCommandlineComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'TtsCommandline';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('tts_commandline');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('tts_commandline'));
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
    // Initialize dispatchers here, updated for TtsCommandline
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewTtsCommandlineParam.bind(this),
      switchItem: this.switchTtsCommandlineParam.bind(this),
      addItem: this.newTtsCommandlineParam.bind(this),
      dropNewItem: this.dropNewTtsCommandlineParam.bind(this),
      deleteItem: this.deleteTtsCommandlineParam.bind(this),
      updateItem: this.updateTtsCommandlineParam.bind(this),
      pasteItems: null,
    };
  }

  updateTtsCommandlineParam(param: Iitem) {
    this.store.dispatch(new UpdateTtsCommandlineParameter({param: param}));
  }

  switchTtsCommandlineParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchTtsCommandlineParameter({param: newParam}));
  }

  newTtsCommandlineParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddTtsCommandlineParameter({index: index, param: param}));
  }

  deleteTtsCommandlineParam(param: Iitem) {
    this.store.dispatch(new DelTtsCommandlineParameter({param: param}));
  }

  addNewTtsCommandlineParam() {
    this.store.dispatch(new StoreNewTtsCommandlineParameter(null));
  }

  dropNewTtsCommandlineParam(index: number) {
    this.store.dispatch(new StoreDropNewTtsCommandlineParameter({index: index}));
  }

}
