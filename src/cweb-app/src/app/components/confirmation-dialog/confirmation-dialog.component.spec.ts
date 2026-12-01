import {ComponentFixture, TestBed} from '@angular/core/testing';
import {ConfirmationDialogComponent} from './confirmation-dialog.component';
import {ConfirmationService} from '../../services/confirmation.service';

describe('ConfirmationDialogComponent', () => {
  let fixture: ComponentFixture<ConfirmationDialogComponent>;
  let confirmation: ConfirmationService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [ConfirmationDialogComponent]}).compileComponents();
    fixture = TestBed.createComponent(ConfirmationDialogComponent);
    confirmation = TestBed.inject(ConfirmationService);
    fixture.detectChanges();
  });

  it('focuses the safe action when opened and restores prior focus when closed', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();

    confirmation.open({data: {action: 'delete'}});
    fixture.detectChanges();
    await fixture.whenStable();

    const cancel = fixture.nativeElement.querySelector('[data-initial-focus]') as HTMLButtonElement;
    expect(document.activeElement).toBe(cancel);

    cancel.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('traps tab focus inside the dialog', async () => {
    confirmation.open({data: {action: 'delete'}});
    fixture.detectChanges();
    await fixture.whenStable();
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    const cancel = buttons[0];
    const confirm = buttons[1];

    confirm.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', bubbles: true, cancelable: true}));
    expect(document.activeElement).toBe(cancel);

    cancel.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', shiftKey: true, bubbles: true, cancelable: true}));
    expect(document.activeElement).toBe(confirm);
  });

  it('closes on Escape', () => {
    confirmation.open({data: {action: 'delete'}});
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));

    expect(confirmation.request()).toBeNull();
  });
});
