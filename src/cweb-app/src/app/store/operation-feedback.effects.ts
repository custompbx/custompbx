import {inject, Injectable} from '@angular/core';
import {Actions, createEffect} from '@ngrx/effects';
import {filter, mergeMap, take, tap} from 'rxjs/operators';
import {ToastService} from '../services/toast.service';
import {hasInlineCreationFeedback} from '../services/creation-requests.service';
import {
  operationKindFromType,
  operationMetadata,
  operationSuccessKey,
  OperationFeedbackAction,
} from '../services/operation-feedback';
import {TranslocoService} from '@jsverse/transloco';

export function hasOperationError(response: any): boolean {
  return Boolean(response?.error || response?.Error || response?.errorMessage || response?.errors?.length);
}

export function isConfirmedOperation(action: OperationFeedbackAction & {payload?: any}): boolean {
  const response = action.payload?.response;
  return response != null && typeof response === 'object'
    && !action.operationFailed
    && Boolean(operationMetadata(action))
    && !hasOperationError(response);
}

export function isFailedOperation(action: OperationFeedbackAction): boolean {
  return action.operationFailed === true && Boolean(operationMetadata(action));
}

export function operationMessage(type: string): string {
  const kind = operationKindFromType(type);
  return kind ? operationSuccessKey(kind) : 'feedback.changesSaved';
}

@Injectable()
export class OperationFeedbackEffects {
  private readonly actions$ = inject(Actions);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslocoService);

  readonly completed$ = createEffect(() => this.actions$.pipe(
    filter(isConfirmedOperation),
    filter((action: OperationFeedbackAction & {payload?: {response?: object}}) =>
      !hasInlineCreationFeedback(action.payload?.response)),
    mergeMap((action: OperationFeedbackAction) =>
      this.i18n.selectTranslate(operationSuccessKey(operationMetadata(action)!.kind)).pipe(take(1))),
    tap(message => this.toast.success(message)),
  ), {dispatch: false});

}
