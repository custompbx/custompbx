import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import {provideMockActions} from '@ngrx/effects/testing';
import {EMPTY} from 'rxjs';

import { SettingsComponent } from './settings.component';

describe('SettingsComponent', () => {
  let component: SettingsComponent;
  let fixture: ComponentFixture<SettingsComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [ SettingsComponent ],
      providers: [provideMockActions(() => EMPTY)],
    })
    .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(SettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
