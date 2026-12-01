import {
  AfterViewInit, Component, computed, DestroyRef, effect,
  ElementRef, EventEmitter, HostListener, inject, OnDestroy, Output,
  signal, ViewChild
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {debounceTime, distinctUntilChanged, filter, map, Subject, Subscription} from 'rxjs';
import {Store} from '@ngrx/store';
import {AppState} from '../../store/app.states';
import {ToastService} from '../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {StoreCommand} from '../../store/phone/phone.actions';
import {WsDataService} from '../../services/ws-data.service';
import {PersistentSubscription} from '../../store/dataFlow/dataFlow.actions';
import {GetWebUsers} from '../../store/settings/settings.actions';
import {
  GetConversationPrivateCalls,
  GetConversationPrivateMessages,
  GetNewConversationMessage,
  SendConversationPrivateCall,
  SendConversationPrivateMessage,
  StoreCurrentUser,
  StoreGetNewConversationMessage
} from '../../store/conversations/conversations.actions';
import {UserService} from '../../services/user.service';
import {StartPhone, ToggleShowPhone} from '../../store/header/header.actions';
import {GetDirectoryUsers} from '../../store/directory/directory.actions';
import {CommonModule} from "@angular/common";
import {FormsModule} from "@angular/forms";
import {FormatTimerPipe} from "../../pipes/format-timer.pipe";
import {LoadingBarComponent} from '../loading-bar/loading-bar.component';
import {IconComponent} from '../icon/icon.component';
import {LocaleService} from '../../i18n/locale.service';
import {TranslocoPipe} from '@jsverse/transloco';
import {
  selectSettingsError,
  selectWebUsers,
} from '../../store/settings/settings.selectors';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {
  selectPhoneIsRunning,
  selectPhoneStatus,
  selectPhoneTimer,
  selectPhoneUserName,
} from '../../store/phone/phone.selectors';
import {
  selectConversationCalls,
  selectConversationError,
  selectConversationEventData,
  selectConversationMessages,
  selectConversationScrollDown,
} from '../../store/conversations/conversations.selectors';
import {
  selectDirectoryDomains,
  selectDirectoryError,
  selectDirectoryUsers,
} from '../../store/directory/directory.selectors';

const scrollTop = 64;

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, FormatTimerPipe, LoadingBarComponent, IconComponent, TranslocoPipe],
  selector: 'app-conversations',
  templateUrl: './conversations.component.html',
  styleUrls: ['./conversations.component.css']
})
export class ConversationsComponent implements AfterViewInit, OnDestroy {

  @ViewChild('scrollContainer') scrollContainer!: ElementRef<HTMLElement>;
  @ViewChild('conversationDialog') conversationDialog!: ElementRef<HTMLElement>;
  @Output() closeConversations = new EventEmitter<void>();

  // Injectable services
  private userService = inject(UserService);
  private store = inject(Store<AppState>);
  private requestTracker = inject(WsRequestTrackerService);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);
  private ws = inject(WsDataService);
  private destroyRef = inject(DestroyRef);
  private localeService = inject(LocaleService);

  public user = this.userService.userSignal; // Already a signal
  public readonly userList = this.store.selectSignal(selectWebUsers);
  public readonly loadCounter = this.requestTracker.countSignal('settings');
  public readonly webUsersErrorMessage = this.store.selectSignal(selectSettingsError);

  // Phone State
  private readonly phoneStatusState = this.store.selectSignal(selectPhoneStatus);
  public readonly phoneStatus = this.store.selectSignal(selectPhoneIsRunning);
  public readonly phoneUser = this.store.selectSignal(selectPhoneUserName);
  public readonly totalTime = this.store.selectSignal(selectPhoneTimer);
  public isRegistered = computed(() => this.phoneStatusState()?.registered || false);
  public inCall = computed(() => this.phoneStatusState()?.inCall || false);
  public isRinging = computed(() => this.phoneStatusState()?.status === 'ringing');

  // Conversations State
  public readonly messagesSignal = this.store.selectSignal(selectConversationMessages);
  public readonly callsSignal = this.store.selectSignal(selectConversationCalls);
  public readonly conversationsErrorMessage = this.store.selectSignal(selectConversationError);
  public readonly scrollDown = this.store.selectSignal(selectConversationScrollDown);
  private readonly eventData = this.store.selectSignal(selectConversationEventData);

  // Directory State
  public readonly directoryDomains = this.store.selectSignal(selectDirectoryDomains);
  private readonly directoryUsersSignal = this.store.selectSignal(selectDirectoryUsers);
  public readonly directoryErrorMessage = this.store.selectSignal(selectDirectoryError);

  // Component State (Now converted to Signals)
  public currentChat = signal<number | null>(null);
  public currentVoice = signal<number | null>(null);
  public lastCallsAmount = signal(0);
  public showItems = signal<{ [key: number]: any[] }>({});
  public toChat = signal(false);

  // Standard properties (UI/event handling)
  public searchUser = '';
  public newMsg = '';
  public fixedTopGapScrolled: number = scrollTop;
  public isInbound: boolean = false;
  public inConversationsCall: boolean = false;
  public isMouseOverChat: boolean = false;
  public isUpdatingChat: boolean = false;
  private previousScrollItemIndex: number | null = null;
  private wheelEvent$ = new Subject<WheelEvent>();
  private wheelSubscription: Subscription;
  private readonly previouslyFocused = document.activeElement as HTMLElement | null;

  // Effects for Side Effects and Derived UI Updates
  private menuUpdateEffect = effect(() => {
    const currentUser = this.user();
    this.store.dispatch(StoreCurrentUser({user: currentUser}));
  });

  private errorHandlingEffect = effect(() => {
    const errors = [
      this.webUsersErrorMessage(),
      this.conversationsErrorMessage(),
      this.directoryErrorMessage()
    ].filter(e => !!e);

    if (errors.length > 0) {
      this._snackBar.open('Error: ' + errors[0] + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  private phoneStatusEffect = effect(() => {
    // Logic from original phone$ subscription
    const inCall = this.inCall();
    const isRinging = this.isRinging();
    const isRegistered = this.isRegistered();

    // Reset isInbound flag
    if (this.isInbound && ((!isRinging && !inCall) || (inCall && this.currentChat() !== this.currentVoice()))) {
      this.isInbound = false;
    }

    // Reset inConversationsCall if main call drops
    if (!inCall && this.inConversationsCall) {
      this.inConversationsCall = false;
    }
  });


  private conversationUpdateEffect = effect(() => {
    const messages = this.messagesSignal();
    const calls = this.callsSignal();
    const currentScrollDown = this.scrollDown();
    const eventData = this.eventData();
    const currentChatId = this.currentChat();

    if (currentChatId !== null && messages[currentChatId]) {
      const chatMessages = messages[currentChatId];
      const chatCalls = calls[currentChatId] || [];
      const currentLastCallsAmount = this.lastCallsAmount();

      if (currentScrollDown) {
        this.scrollToBottom();
      } else {
        setTimeout(() => {
          this.restoreScrollPosition();
        }, 0);
      }
      this.isUpdatingChat = false;

      // Logic for merging messages and calls based on count/infinite scroll
      let newShowItems: any[] = [];
      if (chatMessages.length === 0) {
        newShowItems = chatCalls;
      } else if (chatMessages.length <= 20) {
        newShowItems = [
          ...chatMessages,
          ...chatCalls
        ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      } else if (chatMessages.length > 20) {
        const firstMes = chatMessages[0];
        const lastCall = chatCalls.length >= 20 ? chatCalls[chatCalls.length - 1] : null;

        if (lastCall && currentLastCallsAmount !== chatCalls.length && lastCall.created_at < firstMes.created_at) {
          this.lastCallsAmount.set(chatCalls.length);
          this.store.dispatch(GetConversationPrivateCalls({id: currentChatId, up_to_time: lastCall.created_at}));
        } else {
          newShowItems = [
            ...chatMessages,
            ...chatCalls.filter((a: any) => new Date(a.created_at).getTime() >= new Date(firstMes.created_at).getTime())
          ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        }
      }

      // Update showItems signal
      this.showItems.update(items => ({
        ...items,
        [currentChatId]: newShowItems
      }));
    }

    // Handle incoming new-call event (from mes.event)
    if (eventData?.type === 'new-call') {
      const data = eventData.data;
      if (this.user().id === data.rid) {
        if (currentChatId === data.sid) {
          this.voiceCall();
          this.isInbound = true;
        }
        if (!this.isRegistered()) {
          setTimeout(() => this.store.dispatch(StoreCommand({register: true})), 100);
        }
      }
    }
  });

  constructor() {
    this.store.dispatch(GetNewConversationMessage(null));
    this.setupWebSocketAndInitialData();

    // Setup wheel event handling subscription and ensure cleanup
    this.wheelSubscription = this.wheelEvent$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        debounceTime(100),
        filter(() => !!this.scrollContainer),
        filter(() => this.isMouseOverChat),
        filter(() => !this.isUpdatingChat),
        filter(() => !this.toChat()),
        map(() => {
          const element = this.scrollContainer.nativeElement;
          const currentChatId = this.currentChat();
          const items = this.showItems()[currentChatId!];

          if (currentChatId !== null && element && this.hasVerticalScrollbar(element) && element.scrollTop === 0 && items) {
            const message = items[0];
            // Capture scroll position before dispatching
            for (let i = 0; i < this.scrollContainer.nativeElement.children[0].children.length; i++) {
              const child = this.scrollContainer.nativeElement.children[0].children[i] as HTMLElement;
              if (child.offsetTop + child.offsetHeight > scrollTop) {
                this.previousScrollItemIndex = parseInt(child.getAttribute('data-index') || '0', 10);
                break;
              }
            }
            this.store.dispatch(GetConversationPrivateMessages({id: currentChatId, up_to_time: message.created_at}));
            this.isUpdatingChat = true;
          }
        })
      )
      .subscribe();
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.dialogFocusableElements()[0]?.focus());
  }

  ngOnDestroy(): void {
    if (this.previouslyFocused?.isConnected) {
      this.previouslyFocused.focus();
    }
  }

  requestClose(): void {
    this.closeConversations.emit();
  }

  @HostListener('document:keydown', ['$event'])
  handleDialogKeydown(event: KeyboardEvent): void {
    if (document.querySelector('[role="alertdialog"]')) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.requestClose();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }

    const focusable = this.dialogFocusableElements();
    if (!focusable.length) {
      event.preventDefault();
      this.conversationDialog?.nativeElement.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private dialogFocusableElements(): HTMLElement[] {
    const dialog = this.conversationDialog?.nativeElement;
    if (!dialog) {
      return [];
    }
    return Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(element => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true');
  }

  private setupWebSocketAndInitialData() {
    const persistentActions = [new GetWebUsers(null).type, StoreGetNewConversationMessage.type];

    const initializeData = () => {
      this.store.dispatch(new PersistentSubscription({values: persistentActions}));
      this.store.dispatch(new GetWebUsers(null));
      if (Object.entries(this.directoryUsersSignal() || {}).length === 0) {
        this.store.dispatch(new GetDirectoryUsers(null));
      }
    };

    this.ws.status.pipe(
      distinctUntilChanged(),
      filter(connected => connected),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => initializeData());
  }

  @HostListener('wheel', ['$event'])
  onScroll(event: WheelEvent) {
    this.wheelEvent$.next(event);
  }

  @HostListener('mouseover', ['$event'])
  onMouseOver(event: MouseEvent) {
    if (this.scrollContainer && this.scrollContainer.nativeElement.contains(event.target as Node)) {
      this.isMouseOverChat = true;
    }
  }

  @HostListener('mouseout', ['$event'])
  onMouseOut(event: MouseEvent) {
    if (this.scrollContainer && this.scrollContainer.nativeElement.contains(event.target as Node)) {
      this.isMouseOverChat = false;
    }
  }

  connectToUser() {
    const currentChatId = this.currentChat();
    const currentVoiceId = this.currentVoice();

    if (this.isRinging()) {
      this.store.dispatch(StoreCommand({answer: true}));
      return;
    }
    if (this.inConversationsCall) {
      this.hangup();
      return;
    }
    if (currentVoiceId === null || !this.userList()[currentVoiceId]) {
      return;
    }

    const targetUser = this.userList()[currentVoiceId];
    if (!targetUser.sip_id?.Valid) {
      return;
    }

    const sipUser = this.directoryUsersSignal()[targetUser.sip_id.Int64];
    if (!sipUser) {
      return;
    }
    const domainName = sipUser.parent?.id ? this.directoryDomains()[sipUser.parent.id]?.name : '';
    if (!domainName) {
      return;
    }
    const fullName = sipUser.name + '@' + domainName;

    this.store.dispatch(SendConversationPrivateCall({id: currentChatId!}));
    this.store.dispatch(StoreCommand({callTo: fullName}));
    this.inConversationsCall = true;
  }

  getLogins(filterString: string = ''): any[] {
    const userArray = Object.values(this.userList() || {});
    const filteredUsers = userArray.filter(user => user.login.includes(filterString));
    const sortedUsers = filteredUsers.sort((a, b) => a.id - b.id);
    return sortedUsers;
  }

  scrollToBottom() {
    if (this.scrollContainer && this.scrollContainer.nativeElement) {
      setTimeout(() => {
        this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
      }, 0);
    }
  }

  sendMsg() {
    const currentChatId = this.currentChat();
    if (!this.newMsg || currentChatId === null) {
      return;
    }
    this.store.dispatch(SendConversationPrivateMessage({id: currentChatId, text: this.newMsg}));
    this.newMsg = '';
    this.scrollToBottom();
  }

  enterChat(user: { id: number }) {
    this.isInbound = false;
    this.previousScrollItemIndex = null;
    this.isUpdatingChat = false;

    if (this.currentChat() !== user.id) {
      this.currentChat.set(user.id);
      this.currentVoice.set(null);
      this.lastCallsAmount.set(0); // Reset for new chat
      this.store.dispatch(GetConversationPrivateMessages({id: user.id}));
      this.store.dispatch(GetConversationPrivateCalls({id: user.id}));
    }
    this.scrollToBottom();
  }

  convertDate(timestamp: string): string {
    const value = new Date(timestamp);
    const today = value.toDateString() === new Date().toDateString();
    return this.localeService.formatDate(value, today
      ? {hour: '2-digit', minute: '2-digit'}
      : {year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
  }

  voiceCall() {
    this.store.dispatch(StartPhone(null));
    this.store.dispatch(ToggleShowPhone({show: false}));
    this.currentVoice.set(this.currentChat());
    this.toChat.set(true);
  }

  backToChat() {
    this.toChat.set(false);
    if (this.inCall()) {
      this.store.dispatch(ToggleShowPhone({show: true}));
    }
    setTimeout(() => this.scrollToBottom(), 0);
  }

  hasVerticalScrollbar(element: HTMLElement): boolean {
    return element.scrollHeight > element.clientHeight;
  }

  restoreScrollPosition() {
    if (this.previousScrollItemIndex === null || !this.scrollContainer) {
      return;
    }
    const children = this.scrollContainer.nativeElement.children[0]?.children;
    if (!children) return;

    for (let i = 0; i < children.length; i++) {
      const child = children[i] as HTMLElement;
      if (parseInt(child.getAttribute('data-index') || '0', 10) === this.previousScrollItemIndex) {
        // Scroll slightly above the element to restore context
        this.scrollContainer.nativeElement.scrollTop = child.offsetTop - child.offsetHeight;
        break;
      }
    }
    this.previousScrollItemIndex = null; // Clear after restoring
  }

  hangup() {
    this.store.dispatch(StoreCommand({hangup: true}));
  }
}
