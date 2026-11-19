import {Injectable} from '@angular/core';
import {Actions, createEffect, ofType} from '@ngrx/effects';
import {Observable, of} from 'rxjs';
import {
  Failure,
  ConfigActionTypes,
  GetModules,
  StoreGetModules,
  ReloadModule,
  StoreReloadModule,
  StoreUnloadModule,
  UnloadModule,
  SwitchModule,
  StoreSwitchModule,
  StoreImportConfModule,
  AutoloadModule,
  StoreAutoloadModule,
  StoreImportAllModules,
  StoreFromScratchConfModule,
  LoadModule,
  StoreLoadModule,
  TruncateModuleConfig,
  StoreTruncateModuleConfig,
  StoreImportXMLModuleConfig,
  StoreGotModuleError,
} from './config.actions';
import {catchError, map, mergeMap, switchMap} from 'rxjs/operators';
import {WsDataService} from '../../services/ws-data.service';
import {CreationAction, creationErrorForStore} from '../../services/creation-requests.service';
import {Action} from '@ngrx/store';

@Injectable({
  providedIn: 'root'
})
export class ConfigEffects {

  constructor(
    private actions: Actions,
    private ws: WsDataService,
  ) {
  }

  GetModules: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.GET_MODULES),
      map((action: GetModules) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              if (response.error) {
                return new StoreGotModuleError({error: response.error});
              }
              return new StoreGetModules({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  ReloadModule: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.RELOAD_MODULE),
      map((action: ReloadModule) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              if (response.error) {
                return new StoreGotModuleError({error: response.error});
              }
              return new StoreReloadModule({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  ImportAllModules = this.updateCatalog(ConfigActionTypes.IMPORT_ALL_MODULES, response =>
    new StoreImportAllModules({response}));

  UnloadModule: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.UNLOAD_MODULE),
      map((action: UnloadModule) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              if (response.error) {
                return new StoreGotModuleError({error: response.error});
              }
              return new StoreUnloadModule({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  LoadModule: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.LOAD_MODULE),
      map((action: LoadModule) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              if (response.error) {
                return new StoreGotModuleError({error: response.error});
              }
              return new StoreLoadModule({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  SwitchModule: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.SWITCH_MODULE),
      map((action: SwitchModule) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              if (response.error) {
                return new StoreGotModuleError({error: response.error});
              }
              return new StoreSwitchModule({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  ImportConfModule = this.updateCatalog(ConfigActionTypes.IMPORT_MODULE, response =>
    new StoreImportConfModule({response}));

  FromScratchConfModule = this.updateCatalog(ConfigActionTypes.FROM_SCRATCH_MODULE, response =>
    new StoreFromScratchConfModule({response}));

  AutoloadModule: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.AUTOLOAD_MODULE),
      map((action: AutoloadModule) => action),
      switchMap(action => {
        return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              if (response.error) {
                return new StoreGotModuleError({error: response.error});
              }
              return new StoreAutoloadModule({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  TruncateModuleConfig: Observable<any> = createEffect(() => {
    return this.actions.pipe(
      ofType(ConfigActionTypes.TruncateModuleConfig),
      map((action: TruncateModuleConfig) => action),
      switchMap(action => {
          return this.ws.universalSender(action.type, action.payload).pipe(
            map((response) => {
              return new StoreTruncateModuleConfig({response});
            }),
            catchError((error) => {
              console.log(error);
              return of(new Failure({error: error}));
            }),
          );
        }
      ));
  });

  ImportXMLModuleConfig = this.updateCatalog(ConfigActionTypes.ImportXMLModuleConfig, response =>
    new StoreImportXMLModuleConfig({response}));

  private updateCatalog(event: ConfigActionTypes, completed: (response: any) => Action) {
    return createEffect(() => this.actions.pipe(
      ofType<CreationAction>(event),
      mergeMap(action => this.ws.universalSender(action.type, action.payload).pipe(
        map(response => response.error && !response.modules
          ? new StoreGotModuleError({error: creationErrorForStore(response)})
          : completed(response)),
        catchError(error => of(new Failure({error}))),
      )),
    ));
  }
}
