import {Component, computed, DestroyRef, effect, inject, signal} from '@angular/core';
import {CommonModule} from "@angular/common";
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Store} from '@ngrx/store';
import {firstValueFrom} from 'rxjs';
import {createEditSession, require as requireAce} from 'ace-builds';
import 'ace-builds/src-noconflict/mode-xml';
import 'ace-builds/src-noconflict/ext-beautify';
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
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {CreationAction, CreationReply, CreationRequests} from '../../../services/creation-requests.service';
import {AvailableModules} from '../../../services/available-modules.service';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';

const maxXmlMessageBytes = (1 << 20) - 1024;
type ConfigMode = 'scratch' | 'freeswitch';
interface ConfigResult {
  name: string;
  error?: string;
  unconfirmed?: boolean;
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, InnerHeaderComponent, RouterLink, TabNavComponent, TranslocoPipe],
  providers: [AvailableModules],
  selector: 'app-modules',
  templateUrl: './modules.component.html',
  styleUrls: ['./modules.component.css']
})
export class ModulesComponent {

  readonly selectedTab = signal(0);
  readonly availableTab = 3;
  readonly tabs = ['List', 'Add configurations', 'Import from XML', 'Available modules', 'Truncate'];
  readonly tabKeys = ['common.tabs.list', 'moduleAddUx.addConfigurations', 'configuration.importFromXml',
    'moduleAddUx.availableModules', 'configuration.truncate'];

  private store = inject(Store<AppState>);
  private _snackBar = inject(ToastService);
  private bottomSheet = inject(ConfirmationService);
  private requestTracker = inject(WsRequestTrackerService);
  private readonly requests = inject(CreationRequests);
  private readonly destroyRef = inject(DestroyRef);

  private pageState = this.store.selectSignal(selectModulesPageState);
  public list = computed(() => this.pageState().moduleCatalog);
  public loadCounter = this.requestTracker.countSignal('configuration');
  readonly available = inject(AvailableModules);
  readonly availableSearch = signal('');
  readonly filteredAvailable = computed(() => {
    const query = this.availableSearch().trim().toLowerCase();
    return this.available.modules().filter(name => name.toLowerCase().includes(query));
  });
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

  readonly moduleSearch = signal('');
  readonly selection = signal<ReadonlySet<string>>(new Set());
  readonly results = signal<ConfigResult[]>([]);
  readonly total = signal(0);
  readonly configMode = signal<ConfigMode>('scratch');
  readonly batchBusy = signal(false);
  readonly savedCount = computed(() => this.results().filter(result => !result.error && !result.unconfirmed).length);
  readonly savedModules = computed(() => new Set(this.results()
    .filter(result => !result.error && !result.unconfirmed).map(result => result.name)));
  readonly candidates = computed(() => Object.keys(this.list())
    .filter(name => this.isModuleConf(this.list()[name]) && (!this.list()[name]?.id || this.savedModules().has(name)))
    .sort());
  readonly visibleCandidates = computed(() => {
    const search = this.moduleSearch().trim().toLowerCase().replace(/^mod_/, '').replace(/-/g, '_');
    return this.candidates().filter(name => name.includes(search));
  });
  readonly selectableCandidates = computed(() => this.visibleCandidates()
    .filter(name => !this.list()[name]?.id && !this.savedModules().has(name)));
  readonly selectedModules = computed(() => this.candidates()
    .filter(name => !this.list()[name]?.id && !this.savedModules().has(name) && this.selection().has(name)));

  readonly xmlBody = signal('');
  readonly xmlReading = signal(false);
  readonly xmlBusy = signal(false);
  readonly xmlReply = signal<CreationReply | null>(null);
  readonly xmlErrorKey = signal('');
  readonly allBusy = signal(false);
  readonly allReply = signal<CreationReply | null>(null);
  readonly busy = computed(() => this.batchBusy() || this.allBusy() || this.xmlBusy());
  readonly xmlOversize = computed(() => {
    const text = this.xmlBody();
    return text.length > maxXmlMessageBytes || new TextEncoder().encode(JSON.stringify(text)).length > maxXmlMessageBytes;
  });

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

  prepareModule(name: string): void {
    if (!this.busy()) {
      this.moduleSearch.set('');
      this.toggleModule(name, true);
    }
    this.selectedTab.set(1);
  }

  tabChanged(tab: number): void {
    if (tab === this.availableTab) this.available.load();
  }

  toggleModule(name: string, selected: boolean): void {
    this.selection.update(values => {
      const next = new Set(values);
      if (selected) next.add(name);
      else next.delete(name);
      return next;
    });
  }

  selectVisible(): void {
    this.selection.update(values => new Set([...values, ...this.selectableCandidates()]));
  }

  clearSelection(): void {
    this.selection.set(new Set());
  }

  async submitConfigs(mode: ConfigMode): Promise<void> {
    const names = this.selectedModules();
    if (this.busy() || !names.length) return;
    this.configMode.set(mode);
    this.total.set(names.length);
    this.results.set([]);
    this.batchBusy.set(true);
    try {
      for (const name of names) {
        const action = mode === 'scratch' ? new FromScratchConfModule({name}) : new ImportConfModule({name});
        const reply = await this.send(action);
        if (this.destroyRef.destroyed) return;
        const unconfirmed = this.isUnconfirmed(reply);
        this.results.update(results => [...results, {name, error: reply.error, unconfirmed}]);
        if (!reply.error) this.toggleModule(name, false);
        if (unconfirmed || (reply.error && !['conflict', 'invalid_request', 'not_found'].includes(reply.error_code ?? ''))) break;
      }
    } finally {
      this.batchBusy.set(false);
    }
  }

  async importConfigAllModules(): Promise<void> {
    if (this.busy()) return;
    this.allReply.set(null);
    this.allBusy.set(true);
    try {
      this.allReply.set(await this.send(new ImportAllModules({})));
    } finally {
      this.allBusy.set(false);
    }
  }

  autoLoadModule(module: number) {
    this.store.dispatch(new AutoloadModule({id: module}));
  }

  setXml(text: string): void {
    this.xmlBody.set(text);
    this.xmlErrorKey.set('');
    this.xmlReply.set(null);
  }

  formatXml(): void {
    const session = createEditSession(this.xmlBody());
    try {
      session.setUseWorker(false);
      session.setMode(new (requireAce('ace/mode/xml').Mode)());
      requireAce('ace/ext/beautify').beautify(session);
      this.setXml(session.getValue());
    } finally {
      session.destroy();
    }
  }

  async readXml(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy() || this.xmlReading()) return;
    this.xmlReply.set(null);
    this.xmlErrorKey.set('');
    if (file.size > maxXmlMessageBytes) {
      this.xmlErrorKey.set('dialplanUx.xmlTooLarge');
      return;
    }
    this.xmlReading.set(true);
    try {
      this.setXml(await file.text());
    } catch {
      this.xmlErrorKey.set('dialplanUx.xmlReadFailed');
    } finally {
      this.xmlReading.set(false);
    }
  }

  async importXml(): Promise<void> {
    if (this.busy() || this.xmlReading() || this.xmlOversize() || this.xmlErrorKey() || !this.xmlBody().trim()) return;
    this.xmlReply.set(null);
    this.xmlBusy.set(true);
    try {
      const reply = await this.send(new ImportXMLModuleConfig({file: this.xmlBody()}));
      if (!reply.error) this.xmlBody.set('');
      this.xmlReply.set(reply);
    } finally {
      this.xmlBusy.set(false);
    }
  }

  private async send(action: CreationAction): Promise<CreationReply> {
    try {
      return await firstValueFrom(this.requests.submit(action, () => this.store.dispatch(action)).pipe(
        takeUntilDestroyed(this.destroyRef),
      ));
    } catch {
      return {error: 'request interrupted', error_code: 'request_timeout'};
    }
  }

  isUnconfirmed(reply: CreationReply): boolean {
    return reply.error_code === 'request_timeout' || reply.error_code === 'websocket_disconnected';
  }

  isModuleConf(item: unknown): boolean {
    return typeof item === 'object';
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

}
