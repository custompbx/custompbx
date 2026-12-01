import { TestBed, waitForAsync } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { AppComponent, isUncorrelatedWsError } from './app.component';

describe('global WebSocket errors', () => {
  it('shows only protocol failures that are not owned by a request', () => {
    expect(isUncorrelatedWsError({MessageType: 'none', error: 'bad message'})).toBeTrue();
    expect(isUncorrelatedWsError({
      MessageType: 'none',
      request_id: 'request-1',
      error: 'bad message',
    })).toBeFalse();
    expect(isUncorrelatedWsError({MessageType: 'none'})).toBeFalse();
  });
});

describe('AppComponent', () => {
  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [
        RouterTestingModule,
        AppComponent
      ],
    }).compileComponents();
  }));

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.debugElement.componentInstance;
    expect(app).toBeTruthy();
  });
});
