import {DOCUMENT} from '@angular/common';
import {inject, Injectable} from '@angular/core';
import {
  ActivatedRouteSnapshot, BaseRouteReuseStrategy, CanActivateFn, CanDeactivateFn,
  NavigationCancel, NavigationEnd, NavigationError, Router, UrlTree,
} from '@angular/router';
import {Store} from '@ngrx/store';
import {TranslocoService} from '@jsverse/transloco';
import {catchError, map, Observable, of, shareReplay, switchMap, take, tap} from 'rxjs';
import {AppState} from '../store/app.states';
import {ConfirmationService} from './confirmation.service';
import {CookiesStorageService} from './cookies-storage.service';
import {
  InstanceWorkspaceService, isMonitoringWorkspaceRoute, isWorkspaceRoute, resetWorkspaceData, WorkspaceInstance,
} from './instance-workspace.service';
import {WsDataService} from './ws-data.service';

@Injectable({providedIn: 'root'})
export class InstanceNavigationService {
  private readonly ws = inject(WsDataService);
  private readonly cookie = inject(CookiesStorageService);
  private readonly router = inject(Router);
  private readonly store = inject(Store<AppState>);
  private readonly confirmation = inject(ConfirmationService);
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  readonly workspace = inject(InstanceWorkspaceService);
  private catalogRequest?: Observable<void>;
  private catalogToken: string | null | undefined;
  private transition?: {navigationId: number; instanceId: number | null; active: boolean};

  constructor() {
    this.router.events.subscribe(event => {
      if (!(event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) ||
        this.transition?.navigationId !== event.id) return;
      const previous = this.transition;
      this.transition = undefined;
      if (!(event instanceof NavigationEnd)) {
        this.ws.leaveWorkspace().subscribe();
        this.workspace.choose(previous.instanceId, previous.active);
        if (this.workspace.selection()) this.ws.selectWorkspace().subscribe();
      }
      this.workspace.switching.set(false);
    });
  }

  refreshCatalog(): Observable<void> {
    return this.ws.getAvailableInstances().pipe(
      tap(response => {
        if (response.error && this.workspace.configured()) return;
        this.workspace.setCatalog(response.id ?? 0,
          Array.isArray(response.data) ? response.data as WorkspaceInstance[] : [], response.workspace_events ?? []);
      }),
      map(() => undefined),
    );
  }

  catalog(): Observable<void> {
    const token = this.cookie.getToken();
    if (this.catalogToken !== token || !this.catalogRequest) {
      if (this.catalogToken !== token) this.workspace.clear();
      this.catalogToken = token;
      this.catalogRequest = this.refreshCatalog().pipe(catchError(() => of(undefined)), shareReplay(1));
    }
    return this.catalogRequest;
  }

  activate(route: ActivatedRouteSnapshot): Observable<boolean | UrlTree> {
    return this.catalog().pipe(
      switchMap(() => {
        const path = route.routeConfig?.path;
        const active = isWorkspaceRoute(path);
        const requested = route.queryParamMap.get('instance');
        const explicit = requested === null ? null : Number(requested);
        const options = this.workspace.options();
        const home = this.workspace.localId();
        const preferred = active ? explicit ?? home : explicit ?? this.workspace.current()?.id ?? home;
        const station = options.find(item => item.id === preferred)
          ?? (explicit === null ? options[0] : undefined);
        if (path === 'settings' && explicit !== null && !station) {
          return of(this.router.createUrlTree(['/instances/overview']));
        }
        if (active && this.workspace.configured() && (!station || (station.read_only && !isMonitoringWorkspaceRoute(route.routeConfig?.path)))) {
          return of(this.router.createUrlTree(['/instances/overview'], {queryParams: station ? {instance: station.id} : {}}));
        }
        if (this.workspace.configured() &&
          (station?.id !== this.workspace.current()?.id || active !== this.workspace.isWorkspacePage())) {
          const navigation = this.router.currentNavigation();
          if (navigation) {
            this.transition = {navigationId: navigation.id, instanceId: this.workspace.current()?.id ?? null,
              active: this.workspace.isWorkspacePage()};
            this.workspace.switching.set(true);
          }
        }
        if (!active && this.workspace.selection()) this.ws.leaveWorkspace().subscribe();
        const changed = this.workspace.choose(station?.id ?? null, active) && this.workspace.configured();
        if (active && this.workspace.selection()) {
          return this.ws.selectWorkspace().pipe(
            map(response => {
              if (response.error_code === 'permission_denied') return this.router.createUrlTree(['/instances/overview']);
              if (changed) this.store.dispatch({type: resetWorkspaceData});
              return true;
            }),
          );
        }
        if (changed) this.store.dispatch({type: resetWorkspaceData});
        return of(true);
      }),
      take(1),
    );
  }

  change(id: number): Promise<boolean> {
    if (!this.workspace.options().some(station => station.id === id)) return Promise.resolve(false);
    const url = this.router.parseUrl(this.router.url);
    const path = url.root.children['primary']?.segments.map(segment => segment.path).join('/');
    if (!this.workspace.isWorkspacePage() && path !== 'settings' && path !== 'instances' && path !== 'instances/overview') {
      return this.router.navigate(['/dashboard'], {queryParams: {instance: id}});
    }
    url.queryParams = {...url.queryParams, instance: id};
    return this.router.navigateByUrl(url);
  }

  confirmSwitch(component: unknown, from: ActivatedRouteSnapshot, to: ActivatedRouteSnapshot): boolean | Observable<boolean> {
    if (from.routeConfig?.path === 'fs-cli' || (!isWorkspaceRoute(to.routeConfig?.path) && to.routeConfig?.path !== 'settings') ||
      (component && typeof component === 'object' && 'confirmLeave' in component)) {
      return true;
    }
    const nextId = Number(to.queryParamMap.get('instance') ?? this.workspace.localId());
    const current = this.workspace.current();
    if (!current || !nextId || nextId === current.id || from.queryParamMap.get('instance') === String(nextId) ||
      !Array.from(this.document.querySelectorAll('.app-main .ng-dirty, .over-component .ng-dirty'))
        .some(field => !field.closest('app-record-search, app-paginator'))) {
      return true;
    }
    const draft = component && typeof component === 'object' && 'workspaceSaveAction' in component
      ? component as {workspaceSaveAction(): (() => Observable<boolean>) | undefined} : undefined;
    const saveAction = draft?.workspaceSaveAction();
    return this.confirmation.open({data: {
      title: this.transloco.translate('instances.switchChanges'),
      message: this.transloco.translate('instances.switchDraft', {from: this.workspace.name(current.id), to: this.workspace.name(nextId)}),
      confirmText: this.transloco.translate('dialplanUx.discard'),
      cancelText: this.transloco.translate('common.actions.cancel'),
      saveText: this.transloco.translate('common.actions.save'),
      saveAction,
    }}).afterDismissed().pipe(take(1));
  }

}

export const activateInstanceWorkspace: CanActivateFn = route => inject(InstanceNavigationService).activate(route);

export const confirmWorkspaceSwitch: CanDeactivateFn<unknown> = (component, route, _state, next) => {
  let destination = next.root;
  while (destination.firstChild) destination = destination.firstChild;
  return inject(InstanceNavigationService).confirmSwitch(component, route, destination);
};

export class WorkspaceRouteReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(future: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot): boolean {
    return super.shouldReuseRoute(future, current) &&
      (!isWorkspaceRoute(future.routeConfig?.path) || future.queryParamMap.get('instance') === current.queryParamMap.get('instance'));
  }
}
