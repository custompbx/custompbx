import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import { WsDataService } from '../../../services/ws-data.service';
import { StorePhoneStatus } from '../../../store/phone/phone.actions';
import { selectPhoneCommand } from '../../../store/phone/phone.selectors';
import { UsersPanelComponent } from './users-panel.component';

describe('UsersPanelComponent', () => {
  let component: UsersPanelComponent;
  let fixture: ComponentFixture<UsersPanelComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [ UsersPanelComponent ],
    })
    .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(UsersPanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('uses the prominent warning status for a ringing user', () => {
    expect(component.getUserCardColor({in_call: true})).toBe('yellow');
  });

  it('dials the system monitoring destination returned by the server', () => {
    const store = TestBed.inject(Store);
    store.dispatch(new StorePhoneStatus({phoneStatus: {isRunning: true}}));
    const command = store.selectSignal(selectPhoneCommand);
    const prepare = spyOn(TestBed.inject(WsDataService), 'universalSender').and.returnValue(
      of({data: {destination: 'cpbx-monitor-test'}}),
    );
    const uuid = '02a23405-2428-430a-bbbf-96d80a3498ea';

    component.connectToUser({name: '1001', in_call: true, last_uuid: uuid}, 'example.test');

    expect(prepare).toHaveBeenCalledOnceWith('[Phone][Prepare] Call monitor', {uuid});
    expect(command().callTo).toBe('cpbx-monitor-test');
  });

  it('keeps an active extension without a channel ID from receiving a direct call', () => {
    const store = TestBed.inject(Store);
    store.dispatch(new StorePhoneStatus({phoneStatus: {isRunning: true}}));
    const command = store.selectSignal(selectPhoneCommand);
    const user = {name: '1001', in_call: true, sip_register: true};

    expect(component.canConnectToUser(user)).toBeFalse();
    component.connectToUser(user, 'example.test');

    expect(command().callTo).toBeUndefined();
  });

  it('starts and advances the timer when a user is idle', () => {
    const user = {
      id: 10,
      enabled: true,
      sip_register: true,
      call_date: 0,
    } as any;

    spyOn(Date, 'now').and.returnValues(100_000, 103_000);

    expect(component.userActionTimer(user)).toBe(0);
    expect(component.userActionTimer(user)).toBe(3);
  });

  it('resets the timer whenever the user status changes', () => {
    const user = {
      id: 11,
      enabled: true,
      sip_register: true,
      call_date: 0,
      in_call: false,
      talking: false,
    } as any;

    spyOn(Date, 'now').and.returnValues(
      100_000,
      105_000,
      106_000,
      109_000,
      110_000,
      114_000,
    );

    expect(component.userActionTimer(user)).toBe(0);
    expect(component.userActionTimer(user)).toBe(5);

    user.in_call = true;
    user.call_date = 50;
    expect(component.userActionTimer(user)).toBe(0);
    expect(component.userActionTimer(user)).toBe(3);

    user.talking = true;
    expect(component.userActionTimer(user)).toBe(0);
    expect(component.userActionTimer(user)).toBe(4);
  });

  it('uses call_date when first rendering an active call', () => {
    const user = {
      id: 12,
      enabled: true,
      in_call: true,
      talking: false,
      call_date: 90,
    } as any;

    spyOn(Date, 'now').and.returnValue(100_000);

    expect(component.userActionTimer(user)).toBe(10);
  });
});
