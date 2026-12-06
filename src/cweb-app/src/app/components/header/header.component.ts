import {
  Component,
  ComponentRef, computed, effect, ElementRef, EventEmitter, HostListener, inject,
  Input,
  OnDestroy, Output,
  ViewChild,
  ViewContainerRef
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {UserService} from '../../services/user.service';
import {Iuser} from '../../store/auth/auth.reducers';
import {Store} from '@ngrx/store';
import {AppState} from '../../store/app.states';
import {StartPhone, ToggleShowPhone} from '../../store/header/header.actions';
import {PhoneComponent} from "../phone/phone.component";
import {NavigationEnd, Router, RouterLink} from "@angular/router";
import {IconComponent} from '../icon/icon.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {LocaleService} from '../../i18n/locale.service';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {ViewportService} from '../../services/viewport.service';
import {WorkspacePickerComponent} from '../instances/workspace-picker.component';
import {
  selectHeaderPhoneHidden,
  selectHeaderPhoneStarted,
} from '../../store/header/header.selectors';


@Component({
  standalone: true,
  imports: [PhoneComponent, RouterLink, IconComponent, TranslocoPipe, WorkspacePickerComponent],
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css']
})
export class HeaderComponent implements OnDestroy {

  public readonly user = computed<Iuser | null>(() => this.userService.userSignal());
  public clone = true;

  @Input() currentComponent;
  @Input() navigationExpanded = true;
  @Output() showRightSideNav = new EventEmitter<boolean>();
  @Output() toggleMenu = new EventEmitter<void>();
  @ViewChild('componentContainer', {read: ViewContainerRef}) container: ViewContainerRef;
  @ViewChild('localeMenu', {read: ElementRef}) localeMenu?: ElementRef<HTMLDetailsElement>;
  @ViewChild('userMenu', {read: ElementRef}) userMenu?: ElementRef<HTMLDetailsElement>;
  componentRef: ComponentRef<any>;

  private userService = inject(UserService);
  private resolver = inject(ViewContainerRef);
  private store = inject(Store<AppState>);
  public readonly localeService = inject(LocaleService);
  readonly workspace = inject(InstanceWorkspaceService);
  readonly compact = inject(ViewportService).compactNavigation;
  public readonly startPhone = this.store.selectSignal(selectHeaderPhoneStarted);
  public readonly hidePhone = this.store.selectSignal(selectHeaderPhoneHidden);

  constructor() {
    const router = inject(Router);
    router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      const state = router.lastSuccessfulNavigation()?.extras.state;
      if (event instanceof NavigationEnd && state?.['recordSearch'] && state['fromDuplicate'] && !this.clone) {
        this.closeClone();
      }
    });
    effect(() => {
      this.workspace.selection();
      if (!this.clone) this.closeClone();
    });
  }

  ngOnDestroy() {
    this.componentRef?.destroy();
  }

  logOut(): void {
    this.userService.logOut();
  }

  showHidePhone() {
    if (!this.startPhone()) {
      this.store.dispatch(StartPhone(null));
    }
    this.store.dispatch(ToggleShowPhone(null));
  }

  changeLocale(locale: string, menu?: HTMLDetailsElement): void {
    this.localeService.setLocale(locale);
    if (menu) {
      this.closeMenu(menu, true);
    }
  }

  openMenuFromKeyboard(event: KeyboardEvent, menu: HTMLDetailsElement): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    event.preventDefault();
    menu.open = true;
    queueMicrotask(() => {
      const items = this.menuItems(menu);
      (event.key === 'ArrowUp' ? items.at(-1) : items[0])?.focus();
    });
  }

  navigateMenu(event: KeyboardEvent, menu: HTMLDetailsElement): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeMenu(menu, true);
      return;
    }

    const items = this.menuItems(menu);
    if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      return;
    }
    event.preventDefault();
    const activeIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Home') {
      items[0].focus();
    } else if (event.key === 'End') {
      items.at(-1)?.focus();
    } else {
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = activeIndex < 0
        ? (offset > 0 ? 0 : items.length - 1)
        : (activeIndex + offset + items.length) % items.length;
      items[nextIndex].focus();
    }
  }

  @HostListener('document:click', ['$event'])
  closeMenusOnOutsideClick(event: Event): void {
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }

    this.closeMenuWhenOutside(this.localeMenu?.nativeElement, target);
    this.closeMenuWhenOutside(this.userMenu?.nativeElement, target);
  }

  @HostListener('document:keydown.escape')
  closeMenusOnEscape(): void {
    const localeMenu = this.localeMenu?.nativeElement;
    const userMenu = this.userMenu?.nativeElement;
    const activeMenu = userMenu?.open ? userMenu : localeMenu?.open ? localeMenu : undefined;
    this.closeMenu(localeMenu);
    this.closeMenu(userMenu);
    this.focusMenuTrigger(activeMenu);
  }

  showHideConversations() {
    this.showRightSideNav.emit(true);
  }

  cloneComponent() {
    if (!this.clone) {
      this.closeClone();
      return;
    }
    if (!this.currentComponent) {
      return;
    }
    this.clone = false;
    this.container.clear();
    if (typeof this.currentComponent.getChildComponentFactory === 'function') {
      const componentClass = this.currentComponent.getChildComponentFactory().componentType;
      this.componentRef = this.resolver.createComponent(componentClass);
    } else {
      this.componentRef = this.resolver.createComponent(this.currentComponent.constructor);
    }
    const hostElement = this.componentRef.location.nativeElement;
    hostElement.classList.add('over-component');
  }

  private closeClone(): void {
    this.componentRef?.destroy();
    this.componentRef = undefined;
    this.container.clear();
    this.clone = true;
  }

  private closeMenuWhenOutside(menu: HTMLDetailsElement | undefined, target: Node): void {
    if (menu?.open && !menu.contains(target)) {
      this.closeMenu(menu);
    }
  }

  closeMenu(menu: HTMLDetailsElement | undefined, restoreFocus = false): void {
    if (menu) {
      menu.open = false;
      if (restoreFocus) {
        this.focusMenuTrigger(menu);
      }
    }
  }

  private menuItems(menu: HTMLDetailsElement): HTMLElement[] {
    return Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'))
      .filter(item => item.getClientRects().length > 0);
  }

  private focusMenuTrigger(menu: HTMLDetailsElement | undefined): void {
    menu?.querySelector<HTMLElement>('summary')?.focus();
  }

}
