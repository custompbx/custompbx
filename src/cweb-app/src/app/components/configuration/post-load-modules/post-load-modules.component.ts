import {Component, computed, inject, effect} from '@angular/core';
import {Iitem} from '../../../store/config/config.state.struct';
import {Store} from '@ngrx/store';
import {AppState} from '../../../store/app.states';
import {
  createConfigurationModuleSelector,
  selectConfigurationError,
  injectConfigurationLoadCounter,
} from '../../../store/config/config.selectors';
import {ToastService} from '../../../services/toast.service';
import {AvailableModules} from '../../../services/available-modules.service';
import {
  DelPostLoadModule,
  AddPostLoadModule,
  SwitchPostLoadModule,
  UpdatePostLoadModule
} from '../../../store/config/post_load_modules/config.actions.PostLoadModules';
import {InnerHeaderComponent} from "../../inner-header/inner-header.component";
import {KeyValuePad2Component} from "../../key-value-pad-2/key-value-pad-2.component";
import {AddNameFormComponent} from '../../add-name-form/add-name-form.component';
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {ModuleNotExistsBannerComponent} from '../module-not-exists-banner/module-not-exists-banner.component';

@Component({
  standalone: true,
  imports: [InnerHeaderComponent, KeyValuePad2Component, AddNameFormComponent, TabNavComponent, ModuleNotExistsBannerComponent],
  selector: 'app-post-load-modules',
  providers: [AvailableModules],
  templateUrl: './post-load-modules.component.html',
  styleUrls: ['../generated-config-page.css']
})
export class PostLoadModulesComponent {

  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);

  public globalSettingsMask: object = {};

  public list = this.store.selectSignal(createConfigurationModuleSelector('post_load_modules'));
  readonly available = inject(AvailableModules);
  readonly moduleSuggestions = computed(() => {
    const registered = new Set(Object.values(this.list().modules ?? {})
      .filter(module => !!module?.name).map(module => module.name.toLowerCase()));
    return this.available.modules().filter(name => !registered.has(name.toLowerCase())).map(name => ({name}));
  });
  public loadCounter = injectConfigurationLoadCounter();
  private lastErrorMessage = this.store.selectSignal(selectConfigurationError);

  public selectedIndex: number = 0;
  public globalSettingsDispatchers: object;

  private snackbarEffect = effect(() => {
    const errorMessage = this.lastErrorMessage();
    if (errorMessage) {
      this._snackBar.open('Error: ' + errorMessage + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  constructor() {
    this.globalSettingsMask = {name: {name: 'name'}};

    this.globalSettingsDispatchers = {
      switchItem: this.switchPostLoadModule.bind(this),
      deleteItem: this.deletePostLoadModule.bind(this),
      updateItem: this.updatePostLoadModule.bind(this),
      pasteItems: null,
    };
  }

  updatePostLoadModule(param: Iitem) {
    this.store.dispatch(new UpdatePostLoadModule({param: param}));
  }

  switchPostLoadModule(param: Iitem) {
    const newParam = <Iitem>{...param};
    newParam.enabled = !newParam.enabled;
    this.store.dispatch(new SwitchPostLoadModule({param: newParam}));
  }

  readonly createModule = (name: string) => new AddPostLoadModule({param: {name, enabled: true}});

  deletePostLoadModule(param: Iitem) {
    this.store.dispatch(new DelPostLoadModule({param: param}));
  }

}
