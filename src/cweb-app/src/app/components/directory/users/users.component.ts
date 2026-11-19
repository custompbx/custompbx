import {Component, OnDestroy, OnInit, ViewChild, inject, signal, computed} from '@angular/core';
import {Store} from '@ngrx/store';
import {AppState} from '../../../store/app.states';
import {
  GetDirectoryUserDetails,
  AddDirectoryUserParameter,
  AddDirectoryUserVariable,
  StoreDeleteNewDirectoryUserParameter,
  StoreDeleteNewDirectoryUserVariable,
  StoreAddNewDirectoryUserParameter,
  StoreAddNewDirectoryUserVariable,
  DeleteDirectoryUserVariable,
  DeleteDirectoryUserParameter,
  UpdateDirectoryUserParameter,
  UpdateDirectoryUserVariable,
  UpdateDirectoryUserCache,
  UpdateDirectoryUserCidr,
  AddDirectoryUser,
  DirectoryActionTypes,
  DeleteDirectoryUser,
  UpdateDirectoryUserName,
  SwitchDirectoryUser,
  SwitchDirectoryUserParameter,
  SwitchDirectoryUserVariable,
  StorePasteDirectoryUserVariables,
  StorePasteDirectoryUserParameters,
  ImportXMLDomainUser,
  UpdateDirectoryUserNumberAlias,
  GetWebDirectoryUsersTemplatesList,
  GetWebDirectoryUsersTemplateForm, CreateWebDirectoryUsersByTemplate
} from '../../../store/directory/directory.actions';
import {AbstractControl, FormsModule} from '@angular/forms';
import {ConfirmationService} from '../../../services/confirmation.service';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {InnerHeaderComponent} from "../../inner-header/inner-header.component";
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {DisclosureComponent} from '../../disclosure/disclosure.component';
import {KeyValuePadComponent} from "../../key-value-pad/key-value-pad.component";
import {CodeEditorComponent} from "../../code-editor/code-editor.component";
import {
  selectDirectoryDomains,
  selectDirectoryTemplateItems,
  selectDirectoryTemplates,
  selectDirectoryUsers,
} from '../../../store/directory/directory.selectors';
import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {IconComponent} from '../../icon/icon.component';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {AddNameFormComponent} from '../../add-name-form/add-name-form.component';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';
import {FreeswitchVariableNames} from '../../../services/freeswitch-variable-names.service';

@Component({
  standalone: true,
  imports: [FormsModule, InnerHeaderComponent, KeyValuePadComponent, CodeEditorComponent, CpbxSelectDirective, TabNavComponent, DisclosureComponent, IconComponent, AddNameFormComponent, TranslocoPipe],
  selector: 'app-users',
  providers: [FreeswitchVariableNames],
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.css']
})
export class UsersComponent implements OnInit, OnDestroy {

  // --- Dependency Injection using inject() ---
  protected store = inject(Store<AppState>);
  private bottomSheet = inject(ConfirmationService);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);
  private i18n = inject(TranslocoService);
  private requestTracker = inject(WsRequestTrackerService);

  public list = this.store.selectSignal(selectDirectoryDomains);
  public userList = this.store.selectSignal(selectDirectoryUsers);
  readonly variableNames = inject(FreeswitchVariableNames);
  public usersTemplates = this.store.selectSignal(selectDirectoryTemplates);
  public templatesItems = this.store.selectSignal(selectDirectoryTemplateItems);
  public loadCounter = this.requestTracker.countSignal('directory');
  readonly addingUser = this.requestTracker.countSignal(undefined, DirectoryActionTypes.AddDirectoryUser);

  // --- Local State as Signals/Properties ---
  public bulkUsers = 1;
  public domainId: number;
  public newUserDomainId: number | null = null;
  readonly userSearch = signal('');
  public selectedIndex: number = 0;
  public toCopy: number;
  public userParamDispatchers: object;
  public userVarDispatchers: object;
  public domainIds = signal<Array<number>>([]);
  public XMLBody: string;
  public editorInited: boolean;

  ngOnInit() {
    this.userParamDispatchers = {
      addItemField: StoreAddNewDirectoryUserParameter,
      switchItem: SwitchDirectoryUserParameter,
      newItem: AddDirectoryUserParameter,
      dropNewItem: StoreDeleteNewDirectoryUserParameter,
      deleteItem: DeleteDirectoryUserParameter,
      updateItem: UpdateDirectoryUserParameter,
      pasteItems: StorePasteDirectoryUserParameters,
    };
    this.userVarDispatchers = {
      addItemField: StoreAddNewDirectoryUserVariable,
      switchItem: SwitchDirectoryUserVariable,
      newItem: AddDirectoryUserVariable,
      dropNewItem: StoreDeleteNewDirectoryUserVariable,
      deleteItem: DeleteDirectoryUserVariable,
      updateItem: UpdateDirectoryUserVariable,
      pasteItems: StorePasteDirectoryUserVariables,
    };
  }

  pasteVars(to: number) {
    this.store.dispatch(new StorePasteDirectoryUserVariables({from_id: this.toCopy, to_id: to}));
  }

  pasteParams(to: number) {
    this.store.dispatch(new StorePasteDirectoryUserParameters({from_id: this.toCopy, to_id: to}));
  }


  ngOnDestroy() {
    // NgRx selectors are signal-backed and require no manual subscription cleanup.
    // We only keep the router data cleanup logic if necessary.
    if (this.route.snapshot?.data?.reconnectUpdater) {
      this.route.snapshot.data.reconnectUpdater.unsubscribe();
    }
  }

  getDetails(id) {
    this.store.dispatch(new GetDirectoryUserDetails({id: id}));
  }

  clearDetails(id) {
    //  this.store.dispatch(new ClearDetails(id));
  }

  switchUser(object) {
    this.store.dispatch(new SwitchDirectoryUser({id: object.id, enabled: !object.enabled}));
  }

  updateCache(userId: number, valueObject: AbstractControl) {
    const value = valueObject.value;
    valueObject.reset();
    this.store.dispatch(new UpdateDirectoryUserCache({value: value, id: userId}));
  }

  updateCidr(userId: number, valueObject: AbstractControl) {
    const value = valueObject.value;
    valueObject.reset();
    this.store.dispatch(new UpdateDirectoryUserCidr({value: value, id: userId}));
  }

  updateNumberAlias(userId: number, valueObject: AbstractControl) {
    const value = valueObject.value;
    valueObject.reset();
    this.store.dispatch(new UpdateDirectoryUserNumberAlias({value: value, id: userId}));
  }

  isvalueReadyToSend(valueObject: AbstractControl): boolean {
    return valueObject && valueObject.dirty && valueObject.valid;
  }

  isReadyToSend(nameObject: AbstractControl, valueObject: AbstractControl): boolean {
    return nameObject && valueObject && (nameObject.dirty || valueObject.dirty) && nameObject.valid && valueObject.valid;
  }

  readonly createUser = (name: string, units: number) => new AddDirectoryUser({name, id: this.newUserDomainId, bulk: units});

  validBulk(): boolean {
    return Number.isInteger(this.bulkUsers) && this.bulkUsers >= 1 && this.bulkUsers <= 100;
  }

  readonly userGroups = computed(() => this.onlyValues(this.list()).map(domain => ({
    domain,
    users: this.onlyValuesByParent(this.userList(), domain.id),
  })));

  readonly matchingUserIds = computed(() => {
    const query = this.userSearch().trim().toLocaleLowerCase();
    return new Set(this.onlyValues(this.userList()).filter(user =>
      !query || String(user.name ?? '').toLocaleLowerCase().includes(query)
        || String(user.number_alias ?? '').toLocaleLowerCase().includes(query)
    ).map(user => user.id));
  });

  readonly userCounts = computed(() => {
    let visible = 0;
    let total = 0;
    for (const group of this.userGroups()) {
      total += group.users.length;
      if (this.domainSelected(group.domain.id)) {
        visible += group.users.filter(user => this.matchingUserIds().has(user.id)).length;
      }
    }
    return {visible, total};
  });

  domainSelected(id: number): boolean {
    return !this.domainIds().length || this.domainIds().includes(id);
  }

  groupVisible(group: {domain: {id: number}; users: Array<{id: number}>}): boolean {
    return this.domainSelected(group.domain.id)
      && group.users.some(user => this.matchingUserIds().has(user.id));
  }

  hasUserFilters(): boolean {
    return !!this.userSearch().trim() || this.domainIds().length > 0;
  }

  resetUserFilters(): void {
    this.userSearch.set('');
    this.domainIds.set([]);
  }

  checkDirty(condition: AbstractControl): boolean {
    if (condition) {
      return !condition.dirty;
    } else {
      return true;
    }
  }

  isArray(obj: any): boolean {
    return Array.isArray(obj);
  }

  trackByFn(index, item) {
    return index; // or item.id
  }

  trackByFnId(index, item) {
    return item.id;
  }

  isNewReadyToSend(nameObject: AbstractControl, valueObject: AbstractControl): boolean {
    return nameObject && valueObject && nameObject.valid && valueObject.valid;
  }

  ImportXMLUser() {
    this.store.dispatch(new ImportXMLDomainUser({file: this.XMLBody, id: this.newUserDomainId}));
  }

  copy(key) {
    // Read computed signal value
    if (!this.userList()[key]) {
      this.toCopy = 0;
      return;
    }
    this.toCopy = key;
    this._snackBar.open(this.i18n.translate('common.copied'), null, {
      duration: 700,
      // horizontalPosition: 'right',
      // verticalPosition: 'top',
    });
  }

  openBottomSheet(id, newName, oldName, action): void {
    const config = {
      data:
        {
          newName: newName,
          oldName: oldName,
          action: action,
          case1Text: this.i18n.translate('directory.confirmDeleteUser', {name: oldName}),
          case2Text: this.i18n.translate('directory.confirmRenameUser', {oldName, newName}),
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      if (action === 'delete') {
        this.store.dispatch(new DeleteDirectoryUser({id: id}));
      } else if (action === 'rename') {
        this.store.dispatch(new UpdateDirectoryUserName({id: id, name: newName}));
      }
    });
  }

  objectLenght(obj: object): number {
    return Object.keys(obj).length;
  }

  onlyValues(obj: object): Array<any> {
    if (!obj) {
      return [];
    }
    return Object.values(obj);
  }

  onlyValuesByParent(obj: object, parentId: number): Array<any> {
    if (!obj) {
      return [];
    }
    // Access userList computed signal here
    return Object.values(obj).filter((u: any) => u.parent && u.parent.id === parentId);
  }

  initEditor() {
    this.editorInited = true;
  }

  trackById(index, item) {
    return item.id;
  }

  GetWebDirectoryUsersTemplatesList() {
    this.store.dispatch(new GetWebDirectoryUsersTemplatesList(null));
  }

  GetWebDirectoryUsersTemplateForm(id) {
    this.store.dispatch(new GetWebDirectoryUsersTemplateForm({id}));
  }

  createFromTemplate(templateId: number) {
    return (name: string) => {
      const template = this.templatesItems()[templateId];
      return new CreateWebDirectoryUsersByTemplate({
        data: {
          ...template, name,
          parameters: template.parameters?.map(parameter => ({...parameter})),
          variables: template.variables?.map(variable => ({...variable})),
        },
      });
    };
  }

}
