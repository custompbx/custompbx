import { Component, computed, inject, effect, viewChild } from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Store } from '@ngrx/store';
import {Actions, ofType} from '@ngrx/effects';
import {filter} from 'rxjs/operators';
import { AppState } from '../../store/app.states';
import {
  AddWebUser,
  ClearWebUserAvatar,
  DeleteWebUser,
  GetSettings,
  GetWebUsers,
  RenameWebUser,
  SetSettings,
  SettingsActionTypes,
  UpdateSettings,
  SwitchWebUser,
  UpdateWebUserAvatar,
  UpdateWebUserLocale,
  UpdateWebUserPassword,
  UpdateWebUserSipUser,
  UpdateWebUserStun,
  UpdateWebUserVertoWs,
  UpdateWebUserWebRTCLib,
  UpdateWebUserWs,
  GetUserTokens,
  RemoveUserToken,
  AddUserToken,
  UpdateWebUserGroup,
  GetWebDirectoryUsersTemplates,
  AddWebDirectoryUsersTemplate,
  GetWebDirectoryUsersTemplateParameters,
  GetWebDirectoryUsersTemplateVariables,
  DelWebDirectoryUsersTemplate,
  AddWebDirectoryUsersTemplateParameter,
  UpdateWebDirectoryUsersTemplateParameter,
  StoreNewWebDirectoryUsersTemplateParameter,
  DelWebDirectoryUsersTemplateParameter,
  StoreDelNewWebDirectoryUsersTemplateParameter,
  UpdateWebDirectoryUsersTemplate,
  StoreDelNewWebDirectoryUsersTemplateVariable,
  DelWebDirectoryUsersTemplateVariable,
  StoreNewWebDirectoryUsersTemplateVariable, UpdateWebDirectoryUsersTemplateVariable, AddWebDirectoryUsersTemplateVariable,
} from '../../store/settings/settings.actions';
import {ConfirmationService} from '../../services/confirmation.service';
import {ToastService} from '../../services/toast.service';
import { AbstractControl, FormsModule, NgForm } from '@angular/forms';
import { GetDirectoryDomains, GetDirectoryUsers } from '../../store/directory/directory.actions';
import { InnerHeaderComponent } from "../inner-header/inner-header.component";
import {TabNavComponent} from '../tab-nav/tab-nav.component';
import {ResizeInputDirective} from "../../directives/resize-input.directive";
import {CpbxSelectDirective} from '../../directives/cpbx-select.directive';
import {DisclosureComponent} from '../disclosure/disclosure.component';
import {IconComponent} from '../icon/icon.component';
import {SUPPORTED_LOCALES} from '../../i18n/locale.registry';
import {LocaleService} from '../../i18n/locale.service';
import {TranslocoPipe} from '@jsverse/transloco';
import {AddNameFormComponent} from '../add-name-form/add-name-form.component';
import {
  selectNewWebUsersTemplateParameters,
  selectNewWebUsersTemplateVariables,
  selectSettingsData,
  selectSettingsError,
  selectVertoWsUris,
  selectWebGroups,
  selectWebUsers,
  selectWebUsersTemplateParameters,
  selectWebUsersTemplates,
  selectWebUsersTemplateVariables,
  selectWssUris,
} from '../../store/settings/settings.selectors';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {operationMetadata} from '../../services/operation-feedback';
import {InstanceConnectionComponent} from '../instances/instance-connection.component';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {
  selectDirectoryDomains,
  selectDirectoryError,
  selectDirectoryUsers,
} from '../../store/directory/directory.selectors';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, InnerHeaderComponent, ResizeInputDirective, CpbxSelectDirective, TabNavComponent, DisclosureComponent, IconComponent, AddNameFormComponent, TranslocoPipe, InstanceConnectionComponent],
  selector: 'app-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css']
})
// Removed OnInit and OnDestroy as toSignal handles subscriptions and cleanup
export class SettingsComponent {

  public webUsersTabIndex = 0;
  public webUserTemplatesTabIndex = 0;

  // Injectable services
  private store = inject(Store<AppState>);
  private requestTracker = inject(WsRequestTrackerService);
  private bottomSheet = inject(ConfirmationService);
  private _snackBar = inject(ToastService);
  private localeService = inject(LocaleService);
  private readonly connectionsForm = viewChild<NgForm>('sets');
  private readonly instanceConnection = viewChild(InstanceConnectionComponent);
  readonly workspace = inject(InstanceWorkspaceService);
  readonly remoteInstance = computed(() => {
    const station = this.workspace.current();
    return station && station.id !== this.workspace.localId() ? station : undefined;
  });

  workspaceSaveAction() {
    return this.connectionsForm()?.dirty ? undefined : this.instanceConnection()?.workspaceSaveAction();
  }

  formatDate(value: Date | number | string): string {
    return this.localeService.formatDate(value, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  public readonly loadCounter = this.requestTracker.countSignal('settings');
  readonly savingConnections = this.requestTracker.countSignal('settings', 'set_settings');
  public readonly settings = this.store.selectSignal(selectSettingsData);
  public readonly users = this.store.selectSignal(selectWebUsers);
  public readonly usersTemplates = this.store.selectSignal(selectWebUsersTemplates);
  public readonly usersTemplateParameters = this.store.selectSignal(selectWebUsersTemplateParameters);
  public readonly newParameters = this.store.selectSignal(selectNewWebUsersTemplateParameters);
  public readonly usersTemplateVariables = this.store.selectSignal(selectWebUsersTemplateVariables);
  public readonly newVariables = this.store.selectSignal(selectNewWebUsersTemplateVariables);
  public readonly usersGroups = this.store.selectSignal(selectWebGroups);
  public readonly wssUris = this.store.selectSignal(selectWssUris);
  public readonly vertoWsUris = this.store.selectSignal(selectVertoWsUris);
  public readonly settingsError = this.store.selectSignal(selectSettingsError);

  public readonly directoryDomains = this.store.selectSignal(selectDirectoryDomains);
  public readonly directoryUsersSignal = this.store.selectSignal(selectDirectoryUsers);
  public readonly directoryError = this.store.selectSignal(selectDirectoryError);

  // --- Local Component State & Constants ---
  public readonly userLocales = SUPPORTED_LOCALES;
  public password: string = '';
  public groupId: number | null = null;
  public acceptFile: 'image/*' = 'image/*';
  public domainId: number | null = null;

  // Handles errors from the settings state
  private settingsSideEffect = effect(() => {
    const settingsError = this.settingsError();
    if (settingsError) {
      this._snackBar.open('Error: ' + settingsError + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  // Handles errors from the directory state
  private directorySideEffect = effect(() => {
    const directoryError = this.directoryError();
    if (directoryError) {
      this._snackBar.open('Error: ' + directoryError + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  constructor() {
    inject(Actions).pipe(
      ofType<UpdateSettings>(SettingsActionTypes.STORE_SETTINGS),
      filter(action => operationMetadata(action)?.sourceType === SettingsActionTypes.SET_SETTINGS),
      takeUntilDestroyed(),
    ).subscribe(() => this.connectionsForm()?.form.markAsPristine());
  }

  getConnectionsSettings() {
    this.store.dispatch(new GetSettings(null));
  }

  getWebUsers() {
    // Accessing signal value with parentheses
    if (Object.entries(this.directoryUsersSignal()).length === 0 && this.directoryUsersSignal().constructor === Object) {
      this.store.dispatch(new GetDirectoryUsers(null));
    }
    this.store.dispatch(new GetWebUsers(null));
  }

  onSubmit(form: NgForm): void {
    if (form.invalid || !form.dirty || this.savingConnections()) return;
    this.store.dispatch(new SetSettings(this.settings()));
  }

  readonly createWebUser = (name: string) => new AddWebUser({login: name, password: this.password, group_id: this.groupId});

  updatePassword(id: number, pass: string) {
    this.store.dispatch(new UpdateWebUserPassword({password: pass, id: id}));
  }

  updateLocale(id: number, locale: string) {
    this.store.dispatch(new UpdateWebUserLocale({value: locale, id}));
  }

  updateGroup(id: number, pass: number) {
    this.store.dispatch(new UpdateWebUserGroup({group_id: pass, id: id}));
  }

  updateSipUser(id: number, pass: number) {
    this.store.dispatch(new UpdateWebUserSipUser({param_id: pass, id: id}));
  }

  updateWs(id: number, ws: string) {
    this.store.dispatch(new UpdateWebUserWs({value: ws, id: id}));
  }

  updateVertoWs(id: number, ws: string) {
    this.store.dispatch(new UpdateWebUserVertoWs({value: ws, id: id}));
  }

  updateWebRTCLib(id: number, lib: string) {
    this.store.dispatch(new UpdateWebUserWebRTCLib({value: lib, id: id}));
  }

  updateStun(id: number, stun: string) {
    this.store.dispatch(new UpdateWebUserStun({value: stun, id: id}));
  }

  switchWebUser(object: any) {
    this.store.dispatch(new SwitchWebUser({Enabled: !object.enabled, id: object.id}));
  }

  AddUserToken(id: number) {
    this.store.dispatch(new AddUserToken({id: id}));
  }

  // ngOnDestroy is removed

  checkDirty(condition: AbstractControl | null): boolean {
    if (condition) {
      return !condition.dirty;
    } else {
      return true;
    }
  }

  objectLength (obj: object): number {
    return Object.keys(obj).length;
  }

  isvalueReadyToSend(valueObject: AbstractControl | null): boolean {
    return valueObject && valueObject.dirty && valueObject.valid;
  }

  openBottomSheet(id: number, newName: string, oldName: string, action: string): void {
    const config = {
      data:
        {
          newName: newName,
          oldName: oldName,
          action: action,
          case1Text: 'Are you sure you want to delete user "' + oldName + '"?',
          case2Text: 'Are you sure you want to rename user "' + oldName + '" to "' + newName + '"?',
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      if (action === 'delete') {
        this.store.dispatch(new DeleteWebUser({id: id}));
      } else if (action === 'rename') {
        this.store.dispatch(new RenameWebUser({id: id, name: newName}));
      }
    });
  }

  chooseAvatar(event: any, id: number) {
    if (!event.files[0] || !event.files[0].size || event.files[0].size > 512000) {
      this._snackBar.open('Error: bad file size!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
      return;
    }
    const file_reader = new FileReader();
    file_reader.onload = function(evt) {
      this.store.dispatch(new UpdateWebUserAvatar({file: file_reader.result, id: id}));
    }.bind(this);
    file_reader.readAsDataURL(event.files[0]);
  }

  clearAvatar(id: number) {
    this.store.dispatch(new ClearWebUserAvatar({file: '', id: id}));
  }

  getUserTokens(id: number) {
    this.store.dispatch(new GetUserTokens({id: id}));
  }

  openBottomSheetRemoveToken(id: number): void {
    const config = {
      data:
        {
          case1Text: 'Are you sure you want to remove this token?',
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      this.store.dispatch(new RemoveUserToken({id: id}));
    });
  }
  onlyValues(obj: object): Array<any> {
    if (!obj) {
      return [];
    }
    return Object.values(obj);
  }

  getWebUsersTemplates() {
    this.store.dispatch(new GetDirectoryDomains(null));
    this.store.dispatch(new GetWebDirectoryUsersTemplates(null));
  }

  readonly createTemplate = (name: string) =>
    new AddWebDirectoryUsersTemplate({data: {name, domain: {id: this.domainId}}});

  delWebUsersTemplates(id: number) {
    this.store.dispatch(new DelWebDirectoryUsersTemplate({id: id}));
  }

  getWebUsersTemplateDetails(id: number) {
    this.store.dispatch(new GetWebDirectoryUsersTemplateParameters({id: id}));
    this.store.dispatch(new GetWebDirectoryUsersTemplateVariables({id: id}));
  }

  UpdateWebDirectoryUsersTemplate(template: any) {
    this.store.dispatch(new UpdateWebDirectoryUsersTemplate({data: template}));
  }

  DelWebDirectoryUsersTemplate(name: string, id: number): void {
    const config = {
      data:
        {
          action: 'delete',
          case1Text: 'Are you sure you want to delete template "' + name + '"?',
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      this.store.dispatch(new DelWebDirectoryUsersTemplate({id: id}));
    });
  }

  UpdateWebDirectoryUsersTemplateParameter(param: any, key: string | null) {
    if (key) {
      param = {...param};
      param[key] = !param[key];
    }

    this.store.dispatch(
      new UpdateWebDirectoryUsersTemplateParameter({data: param})
    );
  }

  AddWebDirectoryUsersTemplateParameter(param: any, id: number, index: number) {
    param = {...param, parent: {id}};
    this.store.dispatch(
      new AddWebDirectoryUsersTemplateParameter({data: param, index: index})
    );
  }

  DelWebDirectoryUsersTemplateParameter(id: number) {
    this.store.dispatch(
      new DelWebDirectoryUsersTemplateParameter({id: id})
    );
  }

  StoreNewWebDirectoryUsersTemplateParameter(id: number) {
    this.store.dispatch(
      new StoreNewWebDirectoryUsersTemplateParameter({id: id})
    );
  }

  StoreDelNewWebDirectoryUsersTemplateParameter(id: number, index: number) {
    this.store.dispatch(
      new StoreDelNewWebDirectoryUsersTemplateParameter({id: id, index: index})
    );
  }

  UpdateWebDirectoryUsersTemplateVariable(variable: any, key: string | null) {
    if (key) {
      variable = {...variable};
      variable[key] = !variable[key];
    }

    this.store.dispatch(
      new UpdateWebDirectoryUsersTemplateVariable({data: variable})
    );
  }

  AddWebDirectoryUsersTemplateVariable(variable: any, id: number, index: number) {
    variable = {...variable, parent: {id}};
    this.store.dispatch(
      new AddWebDirectoryUsersTemplateVariable({data: variable, index: index})
    );
  }

  DelWebDirectoryUsersTemplateVariable(id: number) {
    this.store.dispatch(
      new DelWebDirectoryUsersTemplateVariable({id: id})
    );
  }

  StoreNewWebDirectoryUsersTemplateVariable(id: number) {
    this.store.dispatch(
      new StoreNewWebDirectoryUsersTemplateVariable({id: id})
    );
  }

  StoreDelNewWebDirectoryUsersTemplateVariable(id: number, index: number) {
    this.store.dispatch(
      new StoreDelNewWebDirectoryUsersTemplateVariable({id: id, index: index})
    );
  }

  onlyValuesByParent(obj: object, parentId: number): Array<any> {
    if (!obj) {
      return [];
    }
    return Object.values(obj).filter((u: any) => u.parent.id === Number(parentId));
  }
}
