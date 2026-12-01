import {ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector, afterNextRender, computed, effect, inject, signal, viewChild, viewChildren, Pipe, PipeTransform} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {CommonModule} from "@angular/common";
import {DragDropModule} from '@angular/cdk/drag-drop';
import {ConfirmationService} from '../../../services/confirmation.service';
import {Store} from '@ngrx/store';
import {Actions, ofType} from '@ngrx/effects';
import {AppState} from '../../../store/app.states';
import {selectIsAuthenticated} from '../../../store/auth/auth.selectors';
import {Iaction, Iantiaction, Icondition, Icontext, Iextension, Iregex} from '../../../store/dialplan/dialplan.reducers';
import {
  AddContext,
  AddExtension,
  DeleteAction,
  DeleteAntiaction,
  DeleteCondition,
  DeleteContext,
  DeleteExtension,
  GetExtensionDetails,
  GetConditions,
  GetExtensions,
  MoveAction,
  MoveAntiaction,
  MoveCondition,
  MoveExtension,
  RenameContext,
  RenameExtension,
  SwitchAction,
  SwitchAntiaction,
  SwitchCondition,
  UpdateAction,
  UpdateAntiaction,
  UpdateCondition,
  UpdateRegex,
  SwitchRegex,
  DeleteRegex,
  AddNewAction,
  AddNewAntiaction,
  AddNewRegex,
  DeleteNewAction,
  DeleteNewAntiaction,
  DeleteNewRegex,
  AddRegex,
  AddAction,
  AddAntiaction,
  AddCondition,
  SwitchExtensionContinue,
  ImportDialplan,
  DialplanDebug, SwitchDialplanDebug, StoreClearDialplanDebug, DialplanSettings, SwitchDialplanStatic,
  DialplanActionTypes, GetContexts, StoreAddCondition, StoreAddExtension, StoreGetContexts, StoreGetExtensions, StoreGetConditions,
} from '../../../store/dialplan/dialplan.actions';
import {CdkDragDrop} from '@angular/cdk/drag-drop';
import {AbstractControl, FormsModule} from '@angular/forms';
import {InnerHeaderComponent} from "../../inner-header/inner-header.component";
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {DisclosureComponent} from '../../disclosure/disclosure.component';
import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {resolvePositionedReorder} from '../../../utils/reorder';
import {CpbxTabPanelDirective} from '../../../directives/cpbx-tab-panel.directive';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {AddNameFormComponent} from '../../add-name-form/add-name-form.component';
import {DialplanConditionEditorComponent} from '../condition-editor/dialplan-condition-editor.component';
import {DialplanXmlImportComponent} from '../xml-import/dialplan-xml-import.component';
import {DialplanTraceComponent} from '../trace/dialplan-trace.component';
import {
  selectDialplanContexts,
  selectDialplanDebug,
  selectStaticDialplan,
} from '../../../store/dialplan/dialplan.selectors';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';
import {isSafeReadOperation} from '../../../services/ws-data.service';
import {DialplanRequestState} from '../../../services/dialplan-request-state.service';
import {DialplanApplicationCatalog} from '../../../services/dialplan-application-catalog.service';
import {FreeswitchVariableNames} from '../../../services/freeswitch-variable-names.service';
import {hasInlineCreationFeedback} from '../../../services/creation-requests.service';
import {DialplanViewState} from './dialplan-view-state.service';
import {Observable, map, tap} from 'rxjs';

@Pipe({
  name: 'objectDataToName',
  standalone: true // Making the pipe standalone
})
export class ObjectToNamePipe implements PipeTransform {
  transform(value: object): string {
    const keys = Object.keys(value);
    let result = '';
    keys.forEach(
      (key) => {
        // Exclude internal fields and empty strings
        if (typeof value[key] !== 'string' || value[key] === '' || key === 'id' || key === 'position' || key === 'enabled') {
          return;
        }
        result += key + '=' + value[key] + ' ';
      }
    );

    return result.trim();
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, DragDropModule, FormsModule, InnerHeaderComponent, ObjectToNamePipe, CpbxSelectDirective, TabNavComponent, CpbxTabPanelDirective, DisclosureComponent, AddNameFormComponent, TranslocoPipe, DialplanConditionEditorComponent, DialplanXmlImportComponent, DialplanTraceComponent],
  selector: 'app-contexts',
  providers: [DialplanApplicationCatalog, FreeswitchVariableNames],
  templateUrl: './contexts.component.html',
  styleUrls: ['./contexts.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextsComponent {
  private store = inject(Store<AppState>);
  private requestTracker = inject(WsRequestTrackerService);
  private bottomSheet = inject(ConfirmationService);
  private readonly actions = inject(Actions);
  private readonly i18n = inject(TranslocoService);
  private readonly injector = inject(Injector);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly editors = viewChildren(DialplanConditionEditorComponent);
  private readonly addForms = viewChildren(AddNameFormComponent);
  private readonly xmlImport = viewChild(DialplanXmlImportComponent);
  private readonly authenticated = this.store.selectSignal(selectIsAuthenticated);
  readonly requests = inject(DialplanRequestState);
  readonly view = inject(DialplanViewState);

  // Focused store signals keep unrelated dialplan updates from retriggering the page.
  public readonly list = this.store.selectSignal(selectDialplanContexts);
  public readonly debug = this.store.selectSignal(selectDialplanDebug);
  public readonly staticDialplan = this.store.selectSignal(selectStaticDialplan);
  public readonly loadCounter = this.requestTracker.countSignal('dialplan');
  readonly savingChanges = computed(() => this.requests.hasPendingSaves() ||
    this.addForms().some(form => form.busy()) ||
    Object.values(this.requestTracker.pendingRequests()).some(({scope, method}) =>
      scope === 'dialplan' && method !== DialplanActionTypes.DIALPLAN_DEBUG &&
      method !== DialplanActionTypes.DIALPLAN_SETTINGS && !isSafeReadOperation(method)));

  readonly selectedIndex = this.view.tab;
  readonly contextSearch = this.view.search;
  readonly extensionSearch = this.view.extensionSearch;
  readonly contexts = computed(() => Object.values(this.list() ?? {}));
  readonly searchText = computed(() => this.contextSearch().trim().toLocaleLowerCase());
  readonly visibleContextCount = computed(() => this.contexts().filter(context => this.contextMatches(context)).length);
  readonly searchLoading = computed(() => !!this.searchText() && this.contexts().some(context =>
    !context.extensions && this.requests.status('extensions', context.id) !== 'failed'));
  readonly searchFailed = computed(() => !!this.searchText() && this.contexts().some(context =>
    !context.extensions && this.requests.status('extensions', context.id) === 'failed'));
  readonly xmlImportTab = 4;
  readonly traceTab = 5;
  readonly mainTabs = ['List', 'Add', 'Rename/Delete', 'Dialplan Settings', 'Import from XML', 'Call trace'];
  readonly mainTabKeys = ['common.tabs.list', 'common.tabs.add', 'common.tabs.deleteRename', 'dialplan.settings', 'configuration.importFromXml', 'dialplanTrace.title'];

  // Properties used for forms (kept as properties for two-way binding with ngModel)
  public newContextId: number | null = null;
  public contextId: number | null = null;
  readonly inlineContextId = signal<number | null>(null);
  private readonly collapsedDuringSearch = signal<Record<number, string>>({});
  inlineExtensionName = '';

  constructor() {
    this.actions.pipe(ofType<StoreAddExtension>(DialplanActionTypes.STORE_ADD_EXTENSION), takeUntilDestroyed())
      .subscribe(({payload}) => {
        const id = payload.response.id;
        if (payload.response.error || hasInlineCreationFeedback(payload.response)) return;
        if (this.inlineContextId() === id) {
          this.inlineContextId.set(null);
          this.inlineExtensionName = '';
          this.focusAfterRender('#dialplan-add-extension-' + id);
        }
      });
    this.actions.pipe(ofType<StoreGetContexts>(DialplanActionTypes.STORE_GET_CONTEXTS), takeUntilDestroyed())
      .subscribe(({payload}) => {
        if (payload.response.error) return;
        for (const context of this.contexts()) {
          if (this.searchText() || this.view.isExpanded('context', context.id)) this.getExtensions(context.id);
        }
      });
    this.actions.pipe(ofType<StoreGetExtensions>(DialplanActionTypes.STORE_GET_EXTENSIONS), takeUntilDestroyed())
      .subscribe(({payload}) => {
        if (payload.response.error) return;
        const context = this.list()?.[payload.response.id];
        for (const extension of context?.extensions ?? []) {
          if (this.view.isExpanded('extension', extension.id)) this.getConditions(extension.id);
        }
      });
    this.actions.pipe(ofType<StoreGetConditions>(DialplanActionTypes.STORE_GET_CONDITIONS), takeUntilDestroyed())
      .subscribe(({payload}) => {
        if (payload.response.error) return;
        const context = this.list()?.[payload.response.id];
        for (const extension of context?.extensions ?? []) {
          if (!this.view.isExpanded('extension', extension.id)) continue;
          for (const condition of extension.conditions ?? []) {
            if (this.view.isExpanded('condition', condition.id)) this.getActions(condition.id);
          }
        }
      });
    this.actions.pipe(ofType<StoreAddCondition>(DialplanActionTypes.STORE_ADD_CONDITION), takeUntilDestroyed())
      .subscribe(({payload}) => {
        if (payload.response.error) return;
        const conditions = Object.values(payload.response.dialplan_conditions ?? {})[0] as Icondition[] | undefined;
        const condition = conditions?.[0];
        if (!condition) return;
        this.view.setExpanded('condition', condition.id, true);
        this.getActions(condition.id);
        this.focusAfterRender('#dialplan-condition-' + condition.id + ' input');
      });
    effect(onCleanup => {
      if (!this.searchText()) return;
      const contexts = this.contexts();
      const request = setTimeout(() => {
        for (const context of contexts) {
          if (!context.extensions && !this.requests.status('extensions', context.id)) this.getExtensions(context.id);
        }
      }, 200);
      onCleanup(() => clearTimeout(request));
    });
    afterNextRender(() => {
      window.scrollTo(0, this.view.scrollPosition);
      if (this.selectedIndex() === 3) this.mainTabChanged(3);
    });
  }

  protected readonly inlineActions: Record<string, boolean> = {
    'check_acl': true,
    'eval': true,
    'event': true,
    'export': true,
    'log': true,
    'presence': true,
    'set': true,
    'set_global': true,
    'set_profile_var': true,
    'set_user': true,
    'unset': true,
    'verbose_events': true,
    'cidlookup': true,
    'curl': true,
    'easyroute': true,
    'enum': true,
    'lcr': true,
    'nibblebill': true,
    'odbc_query': true,
  };

  setExtensionSearch(contextId: number, value: string): void {
    this.extensionSearch.update(current => ({...current, [contextId]: value}));
  }

  contextMatches(context: Icontext): boolean {
    const query = this.searchText();
    return this.matches(context.name, query) || Boolean(context.extensions?.some(extension => this.matches(extension.name, query)));
  }

  contextExpanded(context: Icontext): boolean {
    const query = this.searchText();
    if (query && this.collapsedDuringSearch()[context.id] === query) return false;
    return this.view.isExpanded('context', context.id) ||
      (!!query && !this.matches(context.name, query) && this.hasMatchingExtensions(context));
  }

  setContextExpanded(context: Icontext, open: boolean): void {
    this.view.setExpanded('context', context.id, open);
    this.collapsedDuringSearch.update(current => ({...current, [context.id]: open ? '' : this.searchText()}));
  }

  hasMatchingExtensions(context: Icontext): boolean {
    return Boolean(context.extensions?.some(extension => this.extensionMatches(context, extension)));
  }

  extensionMatches(context: Icontext, extension: Iextension): boolean {
    const global = this.searchText();
    if (global) return this.matches(context.name, global) || this.matches(extension.name, global);
    const local = this.extensionSearch()[context.id]?.trim().toLocaleLowerCase() ?? '';
    return this.matches(extension.name, local);
  }

  private matches(name: string, query: string): boolean {
    return (name ?? '').toLocaleLowerCase().includes(query);
  }

  reloadSearch(): void {
    for (const context of this.contexts()) {
      if (!context.extensions) this.getExtensions(context.id);
    }
  }

  retryContexts(): void {
    this.store.dispatch(new GetContexts(null));
  }

  addExtensionFor(contextId: number): void {
    this.inlineContextId.set(contextId);
    this.focusAfterRender('#dialplan-extension-name-' + contextId);
  }

  submitInlineExtension(contextId: number): void {
    if (this.inlineExtensionName.trim() && !this.requests.isPending('extension', contextId)) {
      this.store.dispatch(new AddExtension({name: this.inlineExtensionName.trim(), id: contextId}));
    }
  }

  cancelInlineExtension(contextId: number): void {
    this.inlineContextId.set(null);
    this.inlineExtensionName = '';
    this.focusAfterRender('#dialplan-add-extension-' + contextId);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)?.focus(), {injector: this.injector});
  }

  confirmLeave(): boolean | Observable<boolean> {
    this.view.scrollPosition = window.scrollY;
    if (!this.authenticated()) {
      if (this.hasEdits()) this.discardDraftRows();
      return true;
    }
    if (this.savingChanges()) {
      return this.bottomSheet.open({data: {
        title: this.i18n.translate('dialplanUx.saving'),
        message: this.i18n.translate('dialplanUx.waitForSave'),
        cancelText: this.i18n.translate('dialplanUx.stayOnPage'),
        dismissOnly: true,
      }}).afterDismissed().pipe(map(() => false));
    }
    if (!this.hasEdits()) return true;
    return this.bottomSheet.open({data: {
      title: this.i18n.translate('dialplanUx.unsaved'),
      message: this.i18n.translate('dialplanUx.discardPrompt'),
      confirmText: this.i18n.translate('dialplanUx.discard'),
      cancelText: this.i18n.translate('common.actions.cancel'),
    }}).afterDismissed().pipe(tap(discard => {
      if (discard) this.discardDraftRows();
    }));
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.savingChanges() || this.hasEdits()) event.preventDefault();
  }

  private hasEdits(): boolean {
    return Boolean(this.addForms().some(form => form.hasEdits()) || this.inlineExtensionName.trim() ||
      this.xmlImport()?.hasEdits() || this.editors().some(editor => editor.hasEdits()));
  }

  private discardDraftRows(): void {
    for (const context of this.contexts()) {
      for (const extension of context.extensions ?? []) {
        for (const condition of extension.conditions ?? []) {
          condition.newActions?.forEach((item, index) => {
            if (item) this.delNewAction(index, context.id, extension.id, condition.id);
          });
          condition.newAntiactions?.forEach((item, index) => {
            if (item) this.delNewAntiaction(index, context.id, extension.id, condition.id);
          });
          condition.newRegexes?.forEach((item, index) => {
            if (item) this.delNewRegex(index, context.id, extension.id, condition.id);
          });
        }
      }
    }
  }

  dropExtension(event: CdkDragDrop<string[]>, parent: Array<any>) {
    const change = resolvePositionedReorder(parent, event.previousIndex, event.currentIndex);
    if (change) this.store.dispatch(new MoveExtension(change.move));
  }

  dropCondition(event: CdkDragDrop<string[]>, parent: Array<any>) {
    const change = resolvePositionedReorder(parent, event.previousIndex, event.currentIndex);
    if (change) this.store.dispatch(new MoveCondition(change.move));
  }

  dropAction(event: CdkDragDrop<string[]>, parent: Array<any>) {
    const change = resolvePositionedReorder(parent, event.previousIndex, event.currentIndex);
    if (change) this.store.dispatch(new MoveAction(change.move));
  }

  dropAntiaction(event: CdkDragDrop<string[]>, parent: Array<any>) {
    const change = resolvePositionedReorder(parent, event.previousIndex, event.currentIndex);
    if (change) this.store.dispatch(new MoveAntiaction(change.move));
  }

  mainTabChanged(event: number) {
    this.selectedIndex.set(event);
    if (event === 3) { // Assuming index 3 is for Debug/Settings
      this.store.dispatch(new DialplanDebug({keep_subscription: true}));
      this.store.dispatch(new DialplanSettings(null));
    }
  }

  trackByFn(index: number, item: any): number {
    return index;
  }

  trackById(index: number, item: any) {
    return item.id;
  }

  getExtensions(id: number) {
    this.store.dispatch(new GetExtensions({id: id}));
  }

  selectContext(id: number | null) {
    if (id !== null) this.store.dispatch(new GetExtensions({id}));
  }

  checkDirty(control: AbstractControl | null | undefined): boolean {
    return !control?.dirty || !control.valid || !control.value?.trim();
  }

  getConditions(id: number) {
    this.store.dispatch(new GetConditions({id: id}));
  }

  getActions(id: number) {
    this.store.dispatch(new GetExtensionDetails({id: id}));
  }

  switchContinue(object: Iextension, event: Event) {
    (event.target as HTMLInputElement).checked = object.continue === 'true';
    this.store.dispatch(new SwitchExtensionContinue({id: object.id, value: object.continue === 'true' ? '' : 'true'}));
  }

  addCondition(id: number) {
    this.store.dispatch(new AddCondition({id: id}));
  }

  updateCondition(object: Icondition) {
    this.store.dispatch(new UpdateCondition({condition: object}));
  }

  switchCondition(object: Icondition) {
    this.store.dispatch(new SwitchCondition({condition: {...object, enabled: !object.enabled}}));
  }

  deleteCondition(object: Icondition) {
    this.openBottomSheetCondition(object, 'condition');
  }

  updateRegex(object: Iregex) {
    this.store.dispatch(new UpdateRegex({regex: object}));
  }

  switchRegex(object: Iregex) {
    this.store.dispatch(new SwitchRegex({regex: {...object, enabled: !object.enabled}}));
  }

  deleteRegex(object: Iregex) {
    this.openBottomSheetCondition(object, 'regex');
  }

  addRegex(contextId: number, extensionId: number, conditionId: number, index: number, object: Iregex) {
    this.store.dispatch(new AddRegex({id: conditionId, index, regex: {...object}, contextId, extensionId}));
  }

  addNewRegex(contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new AddNewRegex({contextId: contextId, extensionId: extensionId, conditionId: conditionId}));
  }

  delNewRegex(index: number, contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new DeleteNewRegex({contextId: contextId, extensionId: extensionId, conditionId: conditionId, index: index}));
  }

  updateAction(object: Iaction) {
    this.store.dispatch(new UpdateAction({action: {...object, data: object.data ?? '', inline: !!object.inline}}));
  }

  switchAction(object: Iaction) {
    this.store.dispatch(new SwitchAction({action: {...object, enabled: !object.enabled}}));
  }

  deleteAction(object: Iaction) {
    this.openBottomSheetCondition(object, 'action');
  }

  addAction(contextId: number, extensionId: number, conditionId: number, index: number, object: Iaction) {
    this.store.dispatch(new AddAction(
      {id: conditionId, index: index, action: {...object, data: object.data ?? '', inline: !!object.inline},
        contextId: contextId, extensionId: extensionId}));
  }

  addNewAction(contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new AddNewAction({contextId: contextId, extensionId: extensionId, conditionId: conditionId}));
  }

  delNewAction(index: number, contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new DeleteNewAction({contextId: contextId, extensionId: extensionId, conditionId: conditionId, index: index}));
  }

  updateAntiaction(object: Iantiaction) {
    this.store.dispatch(new UpdateAntiaction({antiaction: {...object, data: object.data ?? ''}}));
  }

  switchAntiaction(object: Iantiaction) {
    this.store.dispatch(new SwitchAntiaction({antiaction: {...object, enabled: !object.enabled}}));
  }

  deleteAntiaction(object: Iantiaction) {
    this.openBottomSheetCondition(object, 'antiaction');
  }

  addAntiaction(contextId: number, extensionId: number, conditionId: number, index: number, object: Iantiaction) {
    this.store.dispatch(new AddAntiaction(
      {id: conditionId, index, antiaction: {...object, data: object.data ?? ''}, contextId, extensionId}
    ));
  }

  addNewAntiaction(contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new AddNewAntiaction({contextId: contextId, extensionId: extensionId, conditionId: conditionId}));
  }

  delNewAntiaction(index: number, contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new DeleteNewAntiaction({contextId: contextId, extensionId: extensionId, conditionId: conditionId, index: index}));
  }

  importDialplan() {
    this.store.dispatch(new ImportDialplan(null));
  }

  openXmlImport(contextId: number | null = null): void {
    this.xmlImport()?.selectTarget(contextId);
    this.mainTabChanged(this.xmlImportTab);
    this.focusAfterRender('#dialplan-xml-source');
  }

  readonly createContext = (name: string) => new AddContext({name});

  readonly createExtension = (name: string) => new AddExtension({name, id: this.newContextId});

  switchDebug() {
    // Read current state from the signal
    const currentDebug = this.debug();
    this.store.dispatch(new SwitchDialplanDebug({enabled: !currentDebug.enabled}));
  }

  switchNoProceed() {
    // Read current state from the signal
    const currentStatic = this.staticDialplan();
    this.store.dispatch(new SwitchDialplanStatic({enabled: !currentStatic}));
  }

  clearDebug() {
    this.store.dispatch(new StoreClearDialplanDebug(null));
  }

  openBottomSheetContext(id: number, newName: string, oldName: string, action: 'delete' | 'rename'): void {
    newName = newName?.trim();
    if (action === 'rename' && (!newName || newName === oldName)) return;
    const config = {
      data:
        {
          newName: newName,
          oldName: oldName,
          action: action,
          case1Text: action === 'delete' ? 'Delete context "' + oldName + '" and all its extensions, conditions and actions?' : null,
          case2Text: action === 'rename' ? 'Are you sure you want to rename context "' + oldName + '" to "' + newName + '"?' : null,
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      if (action === 'delete') {
        this.store.dispatch(new DeleteContext({id: id}));
      } else if (action === 'rename') {
        this.store.dispatch(new RenameContext({id: id, name: newName}));
      }
    });
  }

  openBottomSheetExtension(id: number, newName: string, oldName: string, action: 'delete' | 'rename'): void {
    newName = newName?.trim();
    if (action === 'rename' && (!newName || newName === oldName)) return;
    const config = {
      data:
        {
          newName: newName,
          oldName: oldName,
          action: action,
          case1Text: action === 'delete' ? 'Delete extension "' + oldName + '" and all its conditions and actions?' : null,
          case2Text: action === 'rename' ? 'Are you sure you want to rename extension "' + oldName + '" to "' + newName + '"?' : null,
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      if (action === 'delete') {
        this.store.dispatch(new DeleteExtension({id: id}));
      } else if (action === 'rename') {
        this.store.dispatch(new RenameExtension({id: id, name: newName}));
      }
    });
  }

  openBottomSheetCondition(object: Icondition | Iregex | Iaction | Iantiaction, type: string): void {
    let description = 'position ' + object.position;
    if ('application' in object) description = '"' + object.application + '"';
    else if (object.field || object.expression) description = '"' + [object.field, object.expression].filter(Boolean).join(' ') + '"';
    const config = {
      data:
        {
          action: 'delete',
          object: object,
          case1Text: type === 'condition'
            ? `Delete condition ${description} and all its regexes, actions and antiactions?`
            : `Delete ${type} ${description}?`,
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      switch (type) {
        case 'condition':
          this.store.dispatch(new DeleteCondition({condition: object as Icondition}));
          break;
        case 'regex':
          this.store.dispatch(new DeleteRegex({regex: object as Iregex}));
          break;
        case 'action':
          this.store.dispatch(new DeleteAction({action: object as Iaction}));
          break;
        case 'antiaction':
          this.store.dispatch(new DeleteAntiaction({antiaction: object as Iantiaction}));
          break;
      }
    });
  }

  onlyValues(obj: object | null): Array<any> {
    if (!obj) {
      return [];
    }
    return Object.values(obj);
  }
}
