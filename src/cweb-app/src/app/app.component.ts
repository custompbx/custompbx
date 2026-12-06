import {Component, DestroyRef, ElementRef, HostListener, inject} from '@angular/core';
import {NavigationEnd, Router, RouterOutlet} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {filter, switchMap} from 'rxjs/operators';
import {UserService} from './services/user.service';
import {ViewportService} from './services/viewport.service';

import {SidenavComponent} from "./components/sidenav/sidenav.component";
import {ServiceStatusComponent} from "./components/service-status/service-status.component";
import {HeaderComponent} from "./components/header/header.component";
import {ConversationsComponent} from "./components/conversations/conversations.component";
import {ToastContainerComponent} from './components/toast-container/toast-container.component';
import {ConfirmationDialogComponent} from './components/confirmation-dialog/confirmation-dialog.component';
import {IconSpriteService} from './services/icon-sprite.service';
import {IMessage, WsDataService} from './services/ws-data.service';
import {ToastService} from './services/toast.service';
import {LocaleService} from './i18n/locale.service';
import {WsErrorMessageService} from './services/ws-error-message.service';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {WorkspacePickerComponent} from './components/instances/workspace-picker.component';
import {InstanceWorkspaceService} from './services/instance-workspace.service';
import {InstanceNavigationService} from './services/instance-navigation.service';

export function isUncorrelatedWsError(message: IMessage): boolean {
  return !message?.request_id && typeof message?.error === 'string' && message.error.length > 0;
}

@Component({
  standalone: true,
  imports: [RouterOutlet, SidenavComponent, ServiceStatusComponent, HeaderComponent, ConversationsComponent, ToastContainerComponent, ConfirmationDialogComponent, TranslocoPipe, WorkspacePickerComponent],
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.css']
})
export class AppComponent {

  login = true;
  public currentComponent: unknown;
  public showRightNav = false;
  public menuOpen = true;
  public readonly compact = this.viewport.compactNavigation;

  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly workspace = inject(InstanceWorkspaceService);

  constructor(
    private router: Router,
    public userService: UserService,
    private viewport: ViewportService,
    iconSprite: IconSpriteService,
    wsData: WsDataService,
    toast: ToastService,
    locale: LocaleService,
    errorMessages: WsErrorMessageService,
    transloco: TranslocoService,
    navigation: InstanceNavigationService,
  ) {
    iconSprite.load();
    router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(event => {
          this.login = event.urlAfterRedirects.startsWith('/login');
          this.showRightNav = false;
          if (this.compact()) this.menuOpen = false;
      });

    wsData.failures
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(message => {
        const error = errorMessages.message(message);
        toast.error(message.instance_id ? `${this.workspace.name(message.instance_id)} · ${error}` : error);
      });

    wsData.workspaceWrites.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      toast.success(transloco.translate('instances.saved', {name: result.name}));
    });

    wsData.status.pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.workspace.selection()) wsData.selectWorkspace().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    });

    wsData.observePush('[Instance] Catalog changed').pipe(
      filter(message => !(message as IMessage).request_id),
      switchMap(() => navigation.refreshCatalog()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (this.workspace.isWorkspacePage() && !this.workspace.current()) {
        void router.navigate(['/instances/overview']);
      }
    });

    wsData.observePush('none')
      .pipe(
        filter(isUncorrelatedWsError),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(message => toast.error(errorMessages.message(message)));
  }

  onRouterOutletActivate(event: unknown): void {
    this.currentComponent = event;
  }

  toggleRightSideNav(): void {
    this.showRightNav = !this.showRightNav;
  }

  toggleNavigation(): void {
    this.menuOpen = !this.menuOpen;
  }

  @HostListener('document:keydown.escape')
  closeCompactNavigation(): void {
    if (this.compact() && this.menuOpen) {
      this.menuOpen = false;
      this.host.nativeElement.querySelector<HTMLElement>('[aria-controls="primary-navigation"]')?.focus();
    }
  }

}
