import {Actions} from '@ngrx/effects';
import {Subject, of, throwError} from 'rxjs';

import {createActionHelper} from './actions-helper';
import {createEffectForActions} from './effects-helper';

describe('createEffectForActions', () => {
  const request = createActionHelper('AddAclList');
  const completed = createActionHelper('StoreAclList');
  const failed = createActionHelper('StoreGotAclError');

  it('adds explicit write metadata to ambiguous completion actions', () => {
    const source = new Subject<any>();
    const ws = {universalSender: () => of({id: 9})} as any;
    let result: any;

    createEffectForActions(new Actions(source), ws, request, completed, failed).subscribe(action => result = action);
    source.next(request({name: 'trusted'}));

    expect(result.type).toBe('StoreAclList');
    expect(result.operationFeedback).toEqual({kind: 'add', sourceType: 'AddAclList'});
  });

  it('always emits the failure action for server and transport errors', () => {
    const serverSource = new Subject<any>();
    const transportSource = new Subject<any>();
    const failures: any[] = [];

    createEffectForActions(
      new Actions(serverSource),
      {universalSender: () => of({error: 'rejected'})} as any,
      request,
      completed,
      failed,
    ).subscribe(action => failures.push(action));
    createEffectForActions(
      new Actions(transportSource),
      {universalSender: () => throwError(() => new Error('offline'))} as any,
      request,
      completed,
      failed,
    ).subscribe(action => failures.push(action));

    serverSource.next(request({}));
    transportSource.next(request({}));

    expect(failures.length).toBe(2);
    expect(failures.every(action => action.type === 'StoreGotAclError')).toBeTrue();
    expect(failures.every(action => action.operationFailed === true)).toBeTrue();
    expect(failures.map(action => action.operationError)).toEqual(['rejected', 'offline']);
  });

  it('does not cancel an earlier mutation when another request starts', () => {
    const source = new Subject<any>();
    const firstResponse = new Subject<any>();
    const secondResponse = new Subject<any>();
    const responses = [firstResponse, secondResponse];
    const ws = {universalSender: () => responses.shift()!} as any;
    const results: any[] = [];

    createEffectForActions(new Actions(source), ws, request, completed, failed)
      .subscribe(action => results.push(action));
    source.next(request({name: 'one'}));
    source.next(request({name: 'two'}));
    firstResponse.next({id: 1});
    firstResponse.complete();
    secondResponse.next({id: 2});
    secondResponse.complete();

    expect(results.length).toBe(2);
    expect(results.every(action => action.type === 'StoreAclList')).toBeTrue();
  });

  it('can explicitly suppress operation feedback for quiet operations', () => {
    const source = new Subject<any>();
    const ws = {universalSender: () => of({id: 9})} as any;
    let result: any;

    createEffectForActions(
      new Actions(source),
      ws,
      request,
      completed,
      failed,
      undefined,
      false,
    ).subscribe(action => result = action);
    source.next(request({name: 'trusted'}));

    expect(result.type).toBe('StoreAclList');
    expect(result.operationFeedback).toBeFalse();
  });
});
