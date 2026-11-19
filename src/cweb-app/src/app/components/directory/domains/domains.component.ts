import { Component, OnInit, inject, effect } from '@angular/core';

import { Store } from '@ngrx/store';
import { AppState } from '../../../store/app.states';
import {
  GetDirectoryDomainDetails,
  StoreAddNewDirectoryDomainParameter,
  StoreAddNewDirectoryDomainVariable,
  AddDirectoryDomain,
  RenameDirectoryDomain,
  DeleteDirectoryDomain,
  AddDirectoryDomainVariable,
  AddDirectoryDomainParameter,
  StoreDeleteNewDirectoryDomainVariable,
  StoreDeleteNewDirectoryDomainParameter,
  UpdateDirectoryDomainParameter,
  UpdateDirectoryDomainVariable,
  DeleteDirectoryDomainParameter,
  DeleteDirectoryDomainVariable,
  SwitchDirectoryDomainParameter,
  SwitchDirectoryDomainVariable,
  ImportDirectory,
  StorePasteDirectoryDomainVariables,
  StorePasteDirectoryDomainParameters, ImportXMLDomain, SwitchDirectoryDomain,
} from '../../../store/directory/directory.actions';
import { AbstractControl, FormsModule } from '@angular/forms';
import {ConfirmationService} from '../../../services/confirmation.service';
import {ToastService} from '../../../services/toast.service';
import { InnerHeaderComponent } from "../../inner-header/inner-header.component";
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {DisclosureComponent} from '../../disclosure/disclosure.component';
import {KeyValuePadComponent} from "../../key-value-pad/key-value-pad.component";
import {CodeEditorComponent} from "../../code-editor/code-editor.component";
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {AddNameFormComponent} from '../../add-name-form/add-name-form.component';
import {
  selectDirectoryDomainDetails,
  selectDirectoryDomains,
  selectDirectoryError,
} from '../../../store/directory/directory.selectors';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';
import {FreeswitchVariableNames} from '../../../services/freeswitch-variable-names.service';

@Component({
  standalone: true,
  imports: [FormsModule, InnerHeaderComponent, KeyValuePadComponent, CodeEditorComponent, TabNavComponent, DisclosureComponent, AddNameFormComponent, TranslocoPipe],
  selector: 'app-domains',
  providers: [FreeswitchVariableNames],
  templateUrl: './domains.component.html',
  styleUrls: ['./domains.component.css']
})
export class DomainsComponent implements OnInit {

  // --- Dependency Injection using inject() ---
  public store = inject(Store<AppState>);
  private bottomSheet = inject(ConfirmationService);
  private _snackBar = inject(ToastService);
  private i18n = inject(TranslocoService);
  private requestTracker = inject(WsRequestTrackerService);

  private directoryError = this.store.selectSignal(selectDirectoryError);
  public domainsList = this.store.selectSignal(selectDirectoryDomains);
  public listDetails = this.store.selectSignal(selectDirectoryDomainDetails);
  readonly variableNames = inject(FreeswitchVariableNames);
  public loadCounter = this.requestTracker.countSignal('directory');

  // --- Local State as Signals/Properties ---
  public selectedIndex: number = 0;
  public toCopy: number;
  public domainParamDispatchers: object;
  public domainVarDispatchers: object;
  public XMLBody: string;
  public editorInited: boolean;

  // NOTE: lastErrorMessage is now read directly from directoryState()
  // --- Effect for Side Effects (Replaces Subscription logic) ---
  private domainEffect = effect(() => {
    const errorMessage = this.directoryError();

    if (errorMessage) {
      this._snackBar.open('Error: ' + errorMessage + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  ngOnInit() {
    this.domainParamDispatchers = {
      addItemField: StoreAddNewDirectoryDomainParameter,
      switchItem: SwitchDirectoryDomainParameter,
      newItem: AddDirectoryDomainParameter,
      dropNewItem: StoreDeleteNewDirectoryDomainParameter,
      deleteItem: DeleteDirectoryDomainParameter,
      updateItem: UpdateDirectoryDomainParameter,
      pasteItems: StorePasteDirectoryDomainParameters,
    };
    this.domainVarDispatchers = {
      addItemField: StoreAddNewDirectoryDomainVariable,
      switchItem: SwitchDirectoryDomainVariable,
      newItem: AddDirectoryDomainVariable,
      dropNewItem: StoreDeleteNewDirectoryDomainVariable,
      deleteItem: DeleteDirectoryDomainVariable,
      updateItem: UpdateDirectoryDomainVariable,
      pasteItems: StorePasteDirectoryDomainVariables,
    };
  }

  importDirectory() {
    this.store.dispatch(new ImportDirectory(null));
  }

  getDetails(id) {
    this.store.dispatch(new GetDirectoryDomainDetails({ id: id }));
  }

  clearDetails(id) {
    //  this.store.dispatch(new ClearDetails(id));
  }

  switchDomain(object) {
    this.store.dispatch(new SwitchDirectoryDomain({ id: object.id, enabled: !object.enabled }));
  }

  isReadyToSend(nameObject: AbstractControl, valueObject: AbstractControl): boolean {
    return nameObject && valueObject && (nameObject.dirty || valueObject.dirty) && nameObject.valid && valueObject.valid;
  }

  readonly createDomain = (name: string) => new AddDirectoryDomain({name});

  ImportXMLDomain() {
    this.store.dispatch(new ImportXMLDomain({ file: this.XMLBody }));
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

  trackByFnFields(index, item) {
    return item.id;
  }

  isNewReadyToSend(nameObject: AbstractControl, valueObject: AbstractControl): boolean {
    return nameObject && valueObject && nameObject.valid && valueObject.valid;
  }

  copy(key) {
    // Read computed signal value
    if (!this.listDetails()[key]) {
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
          case1Text: this.i18n.translate('directory.confirmDeleteDomain', {name: oldName}),
          case2Text: this.i18n.translate('directory.confirmRenameDomain', {oldName, newName}),
        }
    };
    const sheet = this.bottomSheet.open(config);
    sheet.afterDismissed().subscribe(result => {
      if (!result) {
        return;
      }
      if (action === 'delete') {
        this.store.dispatch(new DeleteDirectoryDomain({ id: id }));
      } else if (action === 'rename') {
        this.store.dispatch(new RenameDirectoryDomain({ id: id, name: newName }));
      }
    });
  }

  onlyValues(obj: object): Array<any> {
    if (!obj) {
      return [];
    }
    return Object.values(obj);
  }

  initEditor() {
    this.editorInited = true;
  }

}
