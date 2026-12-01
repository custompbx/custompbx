import {ComponentFixture, TestBed} from '@angular/core/testing';

import {ToastContainerComponent} from './toast-container.component';
import {ToastService} from '../../services/toast.service';

describe('ToastContainerComponent', () => {
  let fixture: ComponentFixture<ToastContainerComponent>;
  let toast: ToastService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [ToastContainerComponent]}).compileComponents();
    fixture = TestBed.createComponent(ToastContainerComponent);
    toast = TestBed.inject(ToastService);
  });

  it('announces normal and error notifications with appropriate urgency', () => {
    toast.success('Saved', 60_000);
    toast.error('Failed', 60_000);
    fixture.detectChanges();

    const messages = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.toast')
    );
    expect(fixture.nativeElement.querySelector('.toast-stack').getAttribute('role')).toBe('region');
    expect(messages[0].getAttribute('role')).toBe('status');
    expect(messages[0].getAttribute('aria-live')).toBe('polite');
    expect(messages[1].getAttribute('role')).toBe('alert');
    expect(messages[1].getAttribute('aria-live')).toBe('assertive');
    expect(messages.every(message => message.getAttribute('aria-atomic') === 'true')).toBeTrue();

    toast.messages.set([]);
  });

  it('provides a labelled keyboard-operable dismiss action', () => {
    toast.open('Information', null, {duration: 60_000, tone: 'info'});
    fixture.detectChanges();
    const close = fixture.nativeElement.querySelector('.toast__close') as HTMLButtonElement;

    expect(close.getAttribute('aria-label')).toBe('Dismiss notification');
    close.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.toast')).toBeNull();
  });
});
