import {ChangeDetectionStrategy, Component, effect, ElementRef, HostListener, inject, signal} from '@angular/core';
import {DOCUMENT} from '@angular/common';
import {finalize, take} from 'rxjs';
import {ConfirmationService} from '../../services/confirmation.service';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';

@Component({
  selector: 'app-confirmation-dialog',
  standalone: true,
  templateUrl: './confirmation-dialog.component.html',
  styleUrl: './confirmation-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmationDialogComponent {
  readonly confirmation = inject(ConfirmationService);
  readonly workspace = inject(InstanceWorkspaceService);
  readonly saving = signal(false);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private previouslyFocused: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const request = this.confirmation.request();
      if (request) {
        if (!this.previouslyFocused) {
          this.previouslyFocused = this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
        }
        queueMicrotask(() => this.initialFocus());
      } else {
        this.restoreFocus();
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  handleDocumentKeydown(event: KeyboardEvent): void {
    if (!this.confirmation.request()) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(false);
      return;
    }
    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  close(confirmed: boolean): void {
    if (!this.saving()) this.confirmation.close(confirmed);
  }

  save(): void {
    const request = this.confirmation.request();
    const action = request?.data.saveAction;
    if (!action || this.saving()) return;
    this.saving.set(true);
    action().pipe(take(1), finalize(() => this.saving.set(false))).subscribe(saved => {
      if (saved && this.confirmation.request() === request) this.confirmation.close(true);
    });
  }

  title(): string {
    const data = this.confirmation.request()?.data;
    if (data?.title) return data.title;
    if (data?.action === 'delete') return 'Confirm deletion';
    if (data?.action === 'rename') return 'Confirm rename';
    return 'Confirm action';
  }

  message(): string {
    const data = this.confirmation.request()?.data;
    if (data?.message) return data.message;
    if (data?.action === 'delete' && data.case1Text) return data.case1Text;
    if (data?.action === 'rename' && data.case2Text) return data.case2Text;
    return 'This action may change the current configuration.';
  }

  private initialFocus(): void {
    this.elementRef.nativeElement.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
  }

  private trapFocus(event: KeyboardEvent): void {
    const dialog = this.elementRef.nativeElement.querySelector<HTMLElement>('.confirmation-dialog');
    const focusable = Array.from(dialog?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? []);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && this.document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && this.document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private restoreFocus(): void {
    const target = this.previouslyFocused;
    this.previouslyFocused = null;
    if (target?.isConnected) {
      queueMicrotask(() => target.focus());
    }
  }
}
