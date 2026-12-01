import {Component, computed, inject} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {Store} from '@ngrx/store';
import {interval, map, startWith, switchMap, takeWhile} from 'rxjs';
import {UserService} from '../../services/user.service';
import {WS} from '../../services/websocket.events';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {AppState} from '../../store/app.states';
import {LogIn} from '../../store/auth/auth.actions';
import {Iuser} from '../../store/auth/auth.reducers';
import {selectLoginRetryUntil} from '../../store/auth/auth.selectors';

@Component({
    standalone: true,
    imports: [FormsModule, TranslocoPipe],
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.css']
})
export class LoginComponent {
  private readonly store = inject(Store<AppState>);
  private readonly requests = inject(WsRequestTrackerService);
  readonly userService = inject(UserService);

  readonly retrySeconds = toSignal(this.store.select(selectLoginRetryUntil).pipe(
    switchMap(deadline => interval(1000).pipe(
      startWith(0),
      map(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000))),
      takeWhile(seconds => seconds > 0, true),
    )),
  ), {initialValue: 0});
  readonly signInDisabled = computed(() => this.retrySeconds() > 0 || this.requests.isPending('global', WS.ON.LOGIN));
  user: Iuser = {};

  onSubmit(): void {
    if (this.signInDisabled()) return;
    const payload = {
      login: this.user.login,
      password: this.user.password
    };
    this.store.dispatch(new LogIn(payload));
  }
}
