import {Component, inject, computed, OnInit, effect} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {select, Store} from '@ngrx/store';
import {AppState, selectConfigurationState} from '../../../store/app.states';
import {AbstractControl} from '@angular/forms';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {
  DelEventMulticastParameter,
  AddEventMulticastParameter,
  StoreNewEventMulticastParameter,
  StoreDropNewEventMulticastParameter,
  SwitchEventMulticastParameter,
  UpdateEventMulticastParameter
} from '../../../store/config/event_multicast/config.actions.event_multicast'; // Changed path
import {Iitem, IsimpleModule, State} from '../../../store/config/config.state.struct';
import {SimpleConfigPageComponent} from "../simple-config-page/simple-config-page.component";
import {createConfigurationModuleErrorSelector, createConfigurationModuleSelector, selectConfigurationLoadCounter} from '../../../store/config/config.selectors';

@Component({
  standalone: true,
  imports: [SimpleConfigPageComponent],
  selector: 'app-event-multicast', // Changed selector
  templateUrl: './event-multicast.component.html', // Kept original template reference
  styleUrls: ['../generated-config-page.css']
})
export class EventMulticastComponent implements OnInit { // Removed OnDestroy
  public moduleName: string = 'EventMulticast';

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Select only this module so unrelated configuration events do not rerender the page.
  private readonly selectModule = createConfigurationModuleSelector('event_multicast');
  public list = this.store.selectSignal(this.selectModule);
  public loadCounter = this.store.selectSignal(selectConfigurationLoadCounter);
  private lastErrorMessage = this.store.selectSignal(createConfigurationModuleErrorSelector('event_multicast'));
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
    // Initialize dispatchers here, updated for EventMulticast
    this.globalSettingsDispatchers = {
      addNewItemField: this.addNewEventMulticastParam.bind(this),
      switchItem: this.switchEventMulticastParam.bind(this),
      addItem: this.newEventMulticastParam.bind(this),
      dropNewItem: this.dropNewEventMulticastParam.bind(this),
      deleteItem: this.deleteEventMulticastParam.bind(this),
      updateItem: this.updateEventMulticastParam.bind(this),
      pasteItems: null,
    };
  }

  updateEventMulticastParam(param: Iitem) {
    this.store.dispatch(new UpdateEventMulticastParameter({param: param}));
  }

  switchEventMulticastParam(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchEventMulticastParameter({param: newParam}));
  }

  newEventMulticastParam(index: number, name: string, value: string) {
    const param = <Iitem>{
      enabled: true,
      name: name,
      value: value
    };

    this.store.dispatch(new AddEventMulticastParameter({index: index, param: param}));
  }

  deleteEventMulticastParam(param: Iitem) {
    this.store.dispatch(new DelEventMulticastParameter({param: param}));
  }

  addNewEventMulticastParam() {
    this.store.dispatch(new StoreNewEventMulticastParameter(null));
  }

  dropNewEventMulticastParam(index: number) {
    this.store.dispatch(new StoreDropNewEventMulticastParameter({index: index}));
  }

}
