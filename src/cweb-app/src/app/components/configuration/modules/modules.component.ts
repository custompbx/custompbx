import {Component, inject, signal, computed, effect} from '@angular/core';
import {CommonModule} from "@angular/common";
import {Store} from '@ngrx/store';
import {AppState} from '../../../store/app.states';
import {selectModulesPageState} from '../../../store/config/config.selectors';
import {
  AutoloadModule,
  FromScratchConfModule, ImportAllModules,
  ImportConfModule, ImportXMLModuleConfig, LoadModule,
  ReloadModule,
  SwitchModule, TruncateModuleConfig,
  UnloadModule
} from '../../../store/config/config.actions';
import {ConfirmationService} from '../../../services/confirmation.service';
import {ToastService} from '../../../services/toast.service';
import {RouterLink} from '@angular/router';
import {FormsModule} from "@angular/forms";
import {InnerHeaderComponent} from "../../inner-header/inner-header.component";
import {CodeEditorComponent} from "../../code-editor/code-editor.component";
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {DisclosureComponent} from '../../disclosure/disclosure.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, InnerHeaderComponent, RouterLink, CodeEditorComponent, TabNavComponent, DisclosureComponent, TranslocoPipe],
  selector: 'app-modules',
  templateUrl: './modules.component.html',
  styleUrls: ['./modules.component.css']
})
export class ModulesComponent {

  readonly selectedTab = signal(0);

  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private bottomSheet = inject(ConfirmationService);
  private requestTracker = inject(WsRequestTrackerService);

  private pageState = this.store.selectSignal(selectModulesPageState);
  public list = computed(() => this.pageState().moduleCatalog);
  public loadCounter = this.requestTracker.countSignal('configuration');
  private lastErrorMessage = computed(() => this.pageState().errorMessage || '');

  public autoload = computed(() => {
    const postLoadModules = this.pageState().postLoadModules;
    const newAutoload: { [key: string]: any } = {};
    if (postLoadModules.modules) {
      Object.keys(postLoadModules.modules).forEach(
        e => {
          const moduleEntry = postLoadModules.modules![e];
          if (moduleEntry?.name) {
            newAutoload[moduleEntry.name] = moduleEntry;
          }
        }
      );
    }
    return newAutoload;
  });

  public selectedIndex: number = 0;
  public XMLBody = signal<string>('');
  public editorInited = signal<boolean>(false);

  private snackbarEffect = effect(() => {
    const errorMessage = this.lastErrorMessage();
    if (errorMessage) {
      this._snackBar.open('Error: ' + errorMessage + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  reloadModule(module: number) {
    this.store.dispatch(new ReloadModule({id: module}));
  }

  unloadModule(module: number) {
    this.store.dispatch(new UnloadModule({id: module}));
  }

  loadModule(module: number) {
    this.store.dispatch(new LoadModule({id: module}));
  }

  switchModule(module: number, enabled: boolean) {
    this.store.dispatch(new SwitchModule({id: module, enabled: !enabled}));
  }

  importConfigModule(module: string) {
    this.store.dispatch(new ImportConfModule({name: module}));
  }

  createConfigModule(module: string) {
    this.store.dispatch(new FromScratchConfModule({name: module}));
  }

  importConfigAllModules() {
    this.store.dispatch(new ImportAllModules({}));
  }

  autoLoadModule(module: number) {
    this.store.dispatch(new AutoloadModule({id: module}));
  }

  ImportXMLModuleConfig() {
    this.store.dispatch(new ImportXMLModuleConfig({file: this.XMLBody()}));
  }

  isModuleConf(item: any): boolean {
    switch (typeof item) {
      case null:
      case 'object':
        return true;
      default:
        return false;
    }
  }

  escapeModuleName(str: string): string {
    return str.replace(/_/g, '-');
  }

  openBottomSheetModule(id: number, name: string, action: string): void {
    const config = {
      data:
        {
          name: name,
          action: action,
          case1Text: 'Are you sure you want to delete config of module "' + name + '"?',
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      if (action === 'delete') {
        this.store.dispatch(new TruncateModuleConfig({id: id}));
      }
    });
  }

  initEditor() {
    this.editorInited.set(true);
  }
}
