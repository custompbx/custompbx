import {Injectable, inject} from '@angular/core';
import {Store} from '@ngrx/store';
import {AppState} from '../store/app.states';
import {LogOut} from '../store/auth/auth.actions';
import {
  selectAuthenticatedUser,
  selectAuthError,
  selectIsAuthenticated,
} from '../store/auth/auth.selectors';

@Injectable({
  providedIn: 'root'
})
export class UserService {

  private store = inject(Store<AppState>);

  public readonly isAuthenticatedSignal = this.store.selectSignal(selectIsAuthenticated);
  public readonly userSignal = this.store.selectSignal(selectAuthenticatedUser);
  public readonly errorMessageSignal = this.store.selectSignal(selectAuthError);

  public get isAuthenticated(): boolean {
    return this.isAuthenticatedSignal();
  }

  public get user(): any {
    return this.userSignal();
  }

  public get errorMessage(): any {
    return this.errorMessageSignal();
  }

  public logOut(): void {
    this.store.dispatch(new LogOut);
  }
}
