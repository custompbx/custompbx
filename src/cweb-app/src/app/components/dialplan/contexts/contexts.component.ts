import {ChangeDetectionStrategy, Component, inject, signal, effect, OnInit, Pipe, PipeTransform} from '@angular/core';
import {CommonModule} from "@angular/common";
import {DragDropModule} from '@angular/cdk/drag-drop';
import {ConfirmationService} from '../../../services/confirmation.service';
import {ToastService} from '../../../services/toast.service';
import {Store} from '@ngrx/store';
import {AppState} from '../../../store/app.states';
import {Iaction, Iantiaction, Icondition, Iextension, Iregex} from '../../../store/dialplan/dialplan.reducers';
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
  DialplanDebug, SwitchDialplanDebug, StoreClearDialplanDebug, DialplanSettings, SwitchDialplanStatic
} from '../../../store/dialplan/dialplan.actions';
import {CdkDragDrop} from '@angular/cdk/drag-drop';
import {AbstractControl, FormsModule} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {InnerHeaderComponent} from "../../inner-header/inner-header.component";
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {DisclosureComponent} from '../../disclosure/disclosure.component';
import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {resolvePositionedReorder} from '../../../utils/reorder';
import {CpbxTabPanelDirective} from '../../../directives/cpbx-tab-panel.directive';
import {TranslocoPipe} from '@jsverse/transloco';
import {DialplanConditionEditorComponent} from '../condition-editor/dialplan-condition-editor.component';
import {
  selectDialplanContexts,
  selectDialplanDebug,
  selectDialplanError,
  selectStaticDialplan,
} from '../../../store/dialplan/dialplan.selectors';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';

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

    return result.trim() || 'no conditions';
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, DragDropModule, FormsModule, InnerHeaderComponent, ObjectToNamePipe, CpbxSelectDirective, TabNavComponent, CpbxTabPanelDirective, DisclosureComponent, TranslocoPipe, DialplanConditionEditorComponent],
  selector: 'app-contexts',
  templateUrl: './contexts.component.html',
  styleUrls: ['./contexts.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextsComponent { // Removed OnDestroy

  // --- Dependency Injection using inject() ---
  private store = inject(Store<AppState>);
  private requestTracker = inject(WsRequestTrackerService);
  private bottomSheet = inject(ConfirmationService);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  // Focused store signals keep unrelated dialplan updates from retriggering the page.
  public readonly list = this.store.selectSignal(selectDialplanContexts);
  public readonly debug = this.store.selectSignal(selectDialplanDebug);
  public readonly staticDialplan = this.store.selectSignal(selectStaticDialplan);
  public readonly loadCounter = this.requestTracker.countSignal('dialplan');
  public readonly lastErrorMessage = this.store.selectSignal(selectDialplanError);

  // --- Local Component State as Signals/Properties ---
  public selectedIndex = signal<number>(0);
  readonly mainTabs = ['List', 'Add', 'Rename/Delete', 'Dialplan Settings'];
  readonly mainTabKeys = ['common.tabs.list', 'common.tabs.add', 'common.tabs.deleteRename', 'dialplan.settings'];

  // Properties used for forms (kept as properties for two-way binding with ngModel)
  public newContextName: string = '';
  public newExtensionName: string = '';
  public newContextId: number | null = null;
  public contextId: number | null = null;

  private expanded = []; // This should probably be a signal if it controls UI state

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
    return !control?.dirty;
  }

  getConditions(id: number) {
    this.store.dispatch(new GetConditions({id: id}));
  }

  getActions(id: number) {
    this.store.dispatch(new GetExtensionDetails({id: id}));
  }

  switchContinue(object: Iextension) {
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
    this.store.dispatch(new AddRegex({id: conditionId, index: index, regex: object, contextId: contextId, extensionId: extensionId}));
  }

  addNewRegex(contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new AddNewRegex({contextId: contextId, extensionId: extensionId, conditionId: conditionId}));
  }

  delNewRegex(index: number, contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new DeleteNewRegex({contextId: contextId, extensionId: extensionId, conditionId: conditionId, index: index}));
  }

  updateAction(object: Iaction) {
    this.store.dispatch(new UpdateAction({action: {...object, inline: !!object.inline}}));
  }

  switchAction(object: Iaction) {
    this.store.dispatch(new SwitchAction({action: {...object, enabled: !object.enabled}}));
  }

  deleteAction(object: Iaction) {
    this.openBottomSheetCondition(object, 'action');
  }

  addAction(contextId: number, extensionId: number, conditionId: number, index: number, object: Iaction) {
    this.store.dispatch(new AddAction(
      {id: conditionId, index: index, action: {...object, inline: !!object.inline},
        contextId: contextId, extensionId: extensionId}));
  }

  addNewAction(contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new AddNewAction({contextId: contextId, extensionId: extensionId, conditionId: conditionId}));
  }

  delNewAction(index: number, contextId: number, extensionId: number, conditionId: number) {
    this.store.dispatch(new DeleteNewAction({contextId: contextId, extensionId: extensionId, conditionId: conditionId, index: index}));
  }

  updateAntiaction(object: Iantiaction) {
    this.store.dispatch(new UpdateAntiaction({antiaction: object}));
  }

  switchAntiaction(object: Iantiaction) {
    this.store.dispatch(new SwitchAntiaction({antiaction: {...object, enabled: !object.enabled}}));
  }

  deleteAntiaction(object: Iantiaction) {
    this.openBottomSheetCondition(object, 'antiaction');
  }

  addAntiaction(contextId: number, extensionId: number, conditionId: number, index: number, object: Iantiaction) {
    this.store.dispatch(new AddAntiaction(
      {id: conditionId, index: index, antiaction: object, contextId: contextId, extensionId: extensionId}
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

  onContextSubmit() {
    if (this.newContextName.trim()) {
      this.store.dispatch(new AddContext({name: this.newContextName.trim()}));
      this.newContextName = ''; // Clear input field
    }
  }

  onExtensionSubmit() {
    if (this.newExtensionName.trim() && this.newContextId !== null) {
      this.store.dispatch(new AddExtension({name: this.newExtensionName.trim(), id: this.newContextId}));
      this.newExtensionName = ''; // Clear input field
      this.newContextId = null;
    }
  }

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
    const config = {
      data:
        {
          newName: newName,
          oldName: oldName,
          action: action,
          case1Text: action === 'delete' ? 'Are you sure you want to delete context "' + oldName + '"?' : null,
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
    const config = {
      data:
        {
          newName: newName,
          oldName: oldName,
          action: action,
          case1Text: action === 'delete' ? 'Are you sure you want to delete extension "' + oldName + '"?' : null,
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
    const config = {
      data:
        {
          action: 'delete',
          object: object,
          case1Text: `Are you sure you want to delete this ${type}?`,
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
