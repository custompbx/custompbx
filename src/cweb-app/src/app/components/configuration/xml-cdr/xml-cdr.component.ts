import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelXmlCdrParameter,
  AddXmlCdrParameter,
  StoreNewXmlCdrParameter,
  StoreDropNewXmlCdrParameter,
  SwitchXmlCdrParameter,
  UpdateXmlCdrParameter
} from '../../../store/config/xml_cdr/config.actions.xml_cdr'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-xml-cdr', // Changed selector
  templateUrl: './xml-cdr.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class XmlCdrComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'XmlCdr';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('xml_cdr');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('xml_cdr'));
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
    // Initialize dispatchers here, updated for XmlCdr
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewXmlCdrParam.bind(this),
      switchItem: this.switchXmlCdrParam.bind(this),
      addItem: this.newXmlCdrParam.bind(this),
      dropNewItem: this.dropNewXmlCdrParam.bind(this),
      deleteItem: this.deleteXmlCdrParam.bind(this),
      updateItem: this.updateXmlCdrParam.bind(this),
      pasteItems: null,
    };
  }

  updateXmlCdrParam(param: Iitem) {
    this.store.dispatch(new UpdateXmlCdrParameter({param: param}));
  }

  switchXmlCdrParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchXmlCdrParameter({param: newParam}));
  }

  newXmlCdrParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddXmlCdrParameter({index: index, param: param}));
  }

  deleteXmlCdrParam(param: Iitem) {
    this.store.dispatch(new DelXmlCdrParameter({param: param}));
  }

  addNewXmlCdrParam() {
    this.store.dispatch(new StoreNewXmlCdrParameter(null));
  }

  dropNewXmlCdrParam(index: number) {
    this.store.dispatch(new StoreDropNewXmlCdrParameter({index: index}));
  }

}
