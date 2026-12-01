import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';

import { PhoneComponent } from './phone.component';

describe('PhoneComponent', () => {
  let component: PhoneComponent;
  let fixture: ComponentFixture<PhoneComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [ PhoneComponent ],
    })
    .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(PhoneComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('announces phone connection status without stealing focus', () => {
    const region = fixture.nativeElement.querySelector('[role="region"]') as HTMLElement;
    const status = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;

    expect(region.getAttribute('aria-label')).toBe('phone.title');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('aria-atomic')).toBe('true');
  });
});
