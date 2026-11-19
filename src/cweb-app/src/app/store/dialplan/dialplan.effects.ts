import {Injectable} from '@angular/core';
import {Actions, createEffect, ofType} from '@ngrx/effects';
import {Observable, of} from 'rxjs';
import {
  AddAction,
  AddAntiaction,
  AddCondition,
  AddContext,
  AddExtension,
  DeleteAction,
  DeleteAntiaction,
  DeleteCondition,
  DeleteContext,
  DeleteExtension,
  DialplanActionTypes,
  Failure,
  GetExtensionDetails,
  GetConditions,
  GetContexts,
  GetExtensions,
  MoveAction,
  MoveAntiaction,
  MoveCondition,
  MoveExtension,
  RenameContext,
  RenameExtension,
  StoreAddAction,
  StoreAddAntiaction,
  StoreAddCondition,
  StoreAddContext,
  StoreAddExtension,
  StoreDeleteAction,
  StoreDeleteAntiaction,
  StoreDeleteCondition,
  StoreDeleteContext,
  StoreDeleteExtension,
  StoreGetExtensionDetails,
  StoreGetConditions,
  StoreGetContexts,
  StoreGetExtensions,
  StoreMoveAction,
  StoreMoveAntiaction,
  StoreMoveCondition,
  StoreMoveExtension,
  StoreRenameContext,
  StoreRenameExtension,
  StoreSwitchAction,
  StoreSwitchAntiaction,
  StoreSwitchCondition,
  StoreSwitchContext,
  StoreSwitchExtension,
  StoreUpdateAction,
  StoreUpdateAntiaction,
  StoreUpdateCondition,
  StoreUpdateExtension,
  SwitchAction,
  SwitchAntiaction,
  SwitchCondition,
  SwitchContext,
  SwitchExtension,
  UpdateAction,
  UpdateAntiaction,
  UpdateCondition,
  UpdateExtension,
  AddRegex,
  StoreAddRegex,
  DeleteRegex,
  StoreDeleteRegex,
  SwitchRegex,
  StoreSwitchRegex,
  UpdateRegex,
  StoreUpdateRegex,
  DeleteNewAction,
  DeleteNewAntiaction,
  DeleteNewRegex,
  SwitchExtensionContinue,
  StoreSwitchExtensionContinue,
  SwitchDialplanDebug,
  StoreSwitchDialplanDebug,
  DialplanDebug,
  StoreDialplanDebug,
  DialplanSettings,
  StoreDialplanSettings,
  StoreSwitchDialplanStatic, SwitchDialplanStatic,
} from './dialplan.actions';
import {catchError, concatMap, filter, map, mergeMap, switchMap} from 'rxjs/operators';
import {WsDataService} from '../../services/ws-data.service';
import {DialplanRequestState} from '../../services/dialplan-request-state.service';

@Injectable({
  providedIn: 'root'
})
export class DialplanEffects {

  constructor(
    private actions: Actions,
    private ws: WsDataService,
    private draftRequests: DialplanRequestState,
  ) {
  }

  ImportDialplan: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.IMPORT_DIALPLAN),
      map((action: GetContexts) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map(() => new GetContexts(null)),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  GetContexts: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.GET_CONTEXTS),
      map((action: GetContexts) => action),
      filter(action => this.draftRequests.begin('contexts')),
      mergeMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('contexts'),
            map((response) => {
              return new StoreGetContexts({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  AddContext: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.ADD_CONTEXT),
      map((action: AddContext) => action),
      filter(action => this.draftRequests.begin('context')),
      mergeMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('context'),
            map((response) => {
              return new StoreAddContext({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  RenameContext: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.RENAME_CONTEXT),
      map((action: RenameContext) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreRenameContext({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DeleteContext: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DELETE_CONTEXT),
      map((action: DeleteContext) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDeleteContext({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchContext: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_CONTEXT),
      map((action: SwitchContext) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchContext({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  GetConditions: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.GET_CONDITIONS),
      map((action: GetConditions) => action),
      filter(action => this.draftRequests.begin('conditions', action.payload.id)),
      mergeMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('conditions', action.payload.id),
            map((response) => {
              return new StoreGetConditions({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  AddCondition: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.ADD_CONDITION),
      map((action: AddCondition) => action),
      filter(action => this.draftRequests.begin('addCondition', action.payload.id)),
      mergeMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('addCondition', action.payload.id),
            map((response) => {
              return new StoreAddCondition({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DeleteCondition: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DELETE_CONDITION),
      map((action: DeleteCondition) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDeleteCondition({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchCondition: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_CONDITION),
      map((action: SwitchCondition) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchCondition({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  GetExtensions: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.GET_EXTENSIONS),
      map((action: GetExtensions) => action),
      filter(action => this.draftRequests.begin('extensions', action.payload.id)),
      mergeMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('extensions', action.payload.id),
            map((response) => {
              return new StoreGetExtensions({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  AddExtension: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.ADD_EXTENSION),
      map((action: AddExtension) => action),
      filter(action => this.draftRequests.begin('extension', action.payload.id)),
      concatMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('extension', action.payload.id),
            map((response) => {
              return new StoreAddExtension({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  RenameExtension: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.RENAME_EXTENSION),
      map((action: RenameExtension) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreRenameExtension({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DeleteExtension: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DELETE_EXTENSION),
      map((action: DeleteExtension) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDeleteExtension({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchExtension: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_EXTENSION),
      map((action: SwitchExtension) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchExtension({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchExtensionContinue: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_EXTENSION_CONTINUE),
      map((action: SwitchExtension) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchExtensionContinue({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  GetActions: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.GET_EXTENSION_DETAILS),
      map((action: GetExtensionDetails) => action),
      filter(action => this.draftRequests.begin('details', action.payload.id)),
      mergeMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('details', action.payload.id),
            map((response) => {
              return new StoreGetExtensionDetails({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  AddAction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.ADD_ACTION),
      map((action: AddAction) => action),
      filter(({payload}) => this.draftRequests.begin('action', payload.id, payload.index)),
      concatMap(action => {
          return this.ws.universalSender(action.type, {id: action.payload.id, action: action.payload.action}).pipe(
            this.draftRequests.track('action', action.payload.id, action.payload.index),
            mergeMap(response => {
              const update = new StoreAddAction({response});
              return response.error ? [update] : [update, new DeleteNewAction({
                contextId: action.payload.contextId,
                extensionId: action.payload.extensionId,
                conditionId: action.payload.id,
                index: action.payload.index,
              })];
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DeleteAction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DELETE_ACTION),
      map((action: DeleteAction) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDeleteAction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchAction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_ACTION),
      map((action: SwitchAction) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchAction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  AddAntiaction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.ADD_ANTIACTION),
      map((action: AddAntiaction) => action),
      filter(({payload}) => this.draftRequests.begin('antiaction', payload.id, payload.index)),
      concatMap(action => {
        return this.ws.universalSender(action.type, {id: action.payload.id, antiaction: action.payload.antiaction}).pipe(
          this.draftRequests.track('antiaction', action.payload.id, action.payload.index),
          mergeMap(response => {
            const update = new StoreAddAntiaction({response});
            return response.error ? [update] : [update, new DeleteNewAntiaction({
              contextId: action.payload.contextId,
              extensionId: action.payload.extensionId,
              conditionId: action.payload.id,
              index: action.payload.index,
            })];
          }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DeleteAntiaction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DELETE_ANTIACTION),
      map((action: DeleteAntiaction) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDeleteAntiaction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchAntiaction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_ANTIACTION),
      map((action: SwitchAntiaction) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchAntiaction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  UpdateAction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.UPDATE_ACTION),
      map((action: UpdateAction) => action),
      filter(action => this.draftRequests.begin('action', action.payload.action.id)),
      concatMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('action', action.payload.action.id),
            map((response) => {
              return new StoreUpdateAction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  UpdateAntiaction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.UPDATE_ANTIACTION),
      map((action: UpdateAntiaction) => action),
      filter(action => this.draftRequests.begin('antiaction', action.payload.antiaction.id)),
      concatMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('antiaction', action.payload.antiaction.id),
            map((response) => {
              return new StoreUpdateAntiaction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  UpdateExtension: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.UPDATE_EXTENSION),
      map((action: UpdateExtension) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreUpdateExtension({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  MoveExtension: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.MOVE_EXTENSION),
      map((action: MoveExtension) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreMoveExtension({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  MoveCondition: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.MOVE_CONDITION),
      map((action: MoveCondition) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreMoveCondition({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  MoveAction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.MOVE_ACTION),
      map((action: MoveAction) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreMoveAction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  MoveAntiaction: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.MOVE_ANTIACTION),
      map((action: MoveAntiaction) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreMoveAntiaction({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  UpdateCondition: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.UPDATE_CONDITION),
      map((action: UpdateCondition) => action),
      filter(action => this.draftRequests.begin('condition', action.payload.condition.id)),
      mergeMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            this.draftRequests.track('condition', action.payload.condition.id),
            map((response) => {
              return new StoreUpdateCondition({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  AddRegex: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.ADD_REGEX),
      map((action: AddRegex) => action),
      filter(({payload}) => this.draftRequests.begin('regex', payload.id, payload.index)),
      concatMap(action => {
        return this.ws.universalSender(action.type, {id: action.payload.id, regex: action.payload.regex}).pipe(
          this.draftRequests.track('regex', action.payload.id, action.payload.index),
          mergeMap(response => {
            const update = new StoreAddRegex({response});
            return response.error ? [update] : [update, new DeleteNewRegex({
              contextId: action.payload.contextId,
              extensionId: action.payload.extensionId,
              conditionId: action.payload.id,
              index: action.payload.index,
            })];
          }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DeleteRegex: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DELETE_REGEX),
      map((action: DeleteRegex) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDeleteRegex({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  ChangeRegex = createEffect(() => this.actions.pipe(
    ofType<UpdateRegex | SwitchRegex>(DialplanActionTypes.UPDATE_REGEX, DialplanActionTypes.SWITCH_REGEX),
    filter(action => this.draftRequests.begin('regex', action.payload.regex.id)),
    concatMap(action => this.ws.universalSender(action.type, action.payload).pipe(
      this.draftRequests.track('regex', action.payload.regex.id),
      map(response => action.type === DialplanActionTypes.UPDATE_REGEX
        ? new StoreUpdateRegex({response})
        : new StoreSwitchRegex({response})),
      catchError(error => of(new Failure({error}))),
    )),
  ));

  DialplanDebug: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DIALPLAN_DEBUG),
      map((action: DialplanDebug) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDialplanDebug({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchDialplanDebug: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_DIALPLAN_DEBUG),
      map((action: SwitchDialplanDebug) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchDialplanDebug({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  DialplanSettings: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.DIALPLAN_SETTINGS),
      map((action: DialplanSettings) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreDialplanSettings({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchDialplanStatic: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(DialplanActionTypes.SWITCH_DIALPLAN_STATIC),
      map((action: SwitchDialplanStatic) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreSwitchDialplanStatic({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

}
