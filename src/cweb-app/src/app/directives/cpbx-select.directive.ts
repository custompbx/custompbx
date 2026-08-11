import {
  AfterViewInit,
  Directive,
  DoCheck,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  Renderer2,
} from '@angular/core';

let activeSelect: CpbxSelectDirective | undefined;

@Directive({
  selector: 'select.cpbx-select',
  standalone: true,
})
export class CpbxSelectDirective implements AfterViewInit, DoCheck, OnDestroy {
  private wrapper?: HTMLElement;
  private button?: HTMLButtonElement;
  private menu?: HTMLElement;
  private observer?: MutationObserver;
  private removeDocumentClick?: () => void;
  private removeSelectChange?: () => void;
  private removeWindowResize?: () => void;
  private open = false;
  private renderedState = '';
  private readonly repositionOnScroll = () => this.positionMenu();

  constructor(
    private readonly elementRef: ElementRef<HTMLSelectElement>,
    private readonly renderer: Renderer2,
    private readonly zone: NgZone,
  ) {}

  ngAfterViewInit(): void {
    const select = this.select;

    this.wrapper = this.renderer.createElement('div');
    this.renderer.addClass(this.wrapper, 'cpbx-select-menu');

    this.button = this.renderer.createElement('button');
    this.button.type = 'button';
    this.renderer.addClass(this.button, 'cpbx-select-menu__button');

    this.menu = this.renderer.createElement('div');
    this.renderer.addClass(this.menu, 'cpbx-select-menu__panel');
    this.renderer.setAttribute(this.menu, 'role', select.multiple ? 'listbox' : 'menu');
    if (select.multiple) this.renderer.setAttribute(this.menu, 'aria-multiselectable', 'true');

    const parent = select.parentElement;
    if (!parent) return;
    parent.insertBefore(this.wrapper, select);
    this.wrapper.appendChild(select);
    this.wrapper.appendChild(this.button);
    this.wrapper.appendChild(this.menu);

    this.renderer.addClass(select, 'cpbx-select--native-hidden');

    this.removeSelectChange = this.renderer.listen(select, 'change', () => this.refresh());
    this.renderer.listen(this.button, 'click', (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (select.disabled) return;
      this.setOpen(!this.open);
    });

    this.zone.runOutsideAngular(() => {
      this.removeDocumentClick = this.renderer.listen('document', 'click', (event: MouseEvent) => {
        const target = event.target as Node;
        if (!this.wrapper?.contains(target) && !this.menu?.contains(target)) this.setOpen(false);
      });
      this.removeWindowResize = this.renderer.listen('window', 'resize', () => this.positionMenu());
      window.addEventListener('scroll', this.repositionOnScroll, true);
      this.observer = new MutationObserver(() => {
        // Angular can register async options before its value accessor updates
        // their selected state. Refresh after the current render turn.
        queueMicrotask(() => this.refresh());
      });
      this.observer.observe(select, { childList: true, subtree: true, attributes: true });
    });

    this.refresh();
  }

  ngDoCheck(): void {
    if (!this.button || !this.menu) return;
    const state = this.currentState();
    if (state !== this.renderedState) this.refresh();
  }

  ngOnDestroy(): void {
    if (activeSelect === this) activeSelect = undefined;
    this.observer?.disconnect();
    this.removeDocumentClick?.();
    this.removeSelectChange?.();
    this.removeWindowResize?.();
    window.removeEventListener('scroll', this.repositionOnScroll, true);
    this.menu?.remove();
  }

  @HostListener('disabled')
  refresh(): void {
    if (!this.button || !this.menu) return;
    const select = this.select;
    this.button.disabled = select.disabled;
    this.button.textContent = this.buttonText();
    this.button.setAttribute('aria-expanded', String(this.open));
    this.button.setAttribute('aria-haspopup', 'listbox');
    this.renderOptions();
    this.renderedState = this.currentState();
  }

  private currentState(): string {
    const select = this.select;
    return JSON.stringify({
      disabled: select.disabled,
      optionCount: select.options.length,
      selected: Array.from(select.options)
        .filter((option) => option.selected)
        .map((option) => option.value),
    });
  }

  private get select(): HTMLSelectElement {
    return this.elementRef.nativeElement;
  }

  private buttonText(): string {
    const selected = Array.from(this.select.selectedOptions)
      .filter((option) => !option.disabled || option.value)
      .map((option) => option.textContent?.trim())
      .filter(Boolean) as string[];

    if (selected.length) return selected.join(', ');

    const placeholder = Array.from(this.select.options).find((option) => option.disabled && option.hidden);
    return placeholder?.textContent?.trim() || 'Select';
  }

  private renderOptions(): void {
    if (!this.menu) return;
    this.menu.replaceChildren();

    Array.from(this.select.children).forEach((child) => {
      if (child instanceof HTMLOptGroupElement) {
        const group = this.renderer.createElement('div') as HTMLElement;
        this.renderer.addClass(group, 'cpbx-select-menu__group');
        const label = this.renderer.createElement('div') as HTMLElement;
        this.renderer.addClass(label, 'cpbx-select-menu__group-label');
        label.textContent = child.label;
        group.appendChild(label);
        Array.from(child.children).forEach((option) => {
          if (option instanceof HTMLOptionElement) group.appendChild(this.optionButton(option));
        });
        this.menu?.appendChild(group);
      } else if (child instanceof HTMLOptionElement) {
        if (child.hidden) return;
        this.menu?.appendChild(this.optionButton(child));
      }
    });
  }

  private optionButton(option: HTMLOptionElement): HTMLElement {
    const row = this.renderer.createElement('button') as HTMLButtonElement;
    row.type = 'button';
    this.renderer.addClass(row, 'cpbx-select-menu__option');
    if (option.selected) this.renderer.addClass(row, 'cpbx-select-menu__option--selected');
    if (option.disabled) row.disabled = true;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(option.selected));

    const mark = this.renderer.createElement('span') as HTMLElement;
    this.renderer.addClass(mark, 'cpbx-select-menu__mark');
    mark.textContent = option.selected ? '✓' : '';

    const text = this.renderer.createElement('span') as HTMLElement;
    text.textContent = option.textContent?.trim() || '';

    row.appendChild(mark);
    row.appendChild(text);

    this.renderer.listen(row, 'click', (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (option.disabled) return;
      this.selectOption(option);
    });

    return row;
  }

  private selectOption(option: HTMLOptionElement): void {
    const select = this.select;
    if (select.multiple) {
      option.selected = !option.selected;
    } else {
      Array.from(select.options).forEach((candidate) => (candidate.selected = candidate === option));
      this.setOpen(false);
    }

    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    this.refresh();
  }

  private setOpen(next: boolean): void {
    if (!this.wrapper || !this.button || !this.menu || this.open === next) return;

    if (next && activeSelect && activeSelect !== this) activeSelect.setOpen(false);

    this.open = next;
    activeSelect = next ? this : activeSelect === this ? undefined : activeSelect;
    this.wrapper.classList.toggle('cpbx-select-menu--open', this.open);
    this.button.setAttribute('aria-expanded', String(this.open));

    if (this.open) {
      document.body.appendChild(this.menu);
      this.menu.classList.add('cpbx-select-menu__panel--open');
      this.positionMenu();
      return;
    }

    this.menu.classList.remove('cpbx-select-menu__panel--open');
    this.menu.removeAttribute('style');
    this.wrapper.appendChild(this.menu);
  }

  private positionMenu(): void {
    if (!this.open || !this.button || !this.menu) return;

    const viewportPadding = 8;
    const gap = 6;
    const buttonRect = this.button.getBoundingClientRect();

    // Hidden tab content and detached controls have zero-sized rectangles. Do
    // not leave their portalled menus stranded at the viewport origin.
    if (!this.button.isConnected || buttonRect.width <= 0 || buttonRect.height <= 0) {
      this.setOpen(false);
      return;
    }

    const width = Math.min(
      Math.max(buttonRect.width, 160),
      Math.max(window.innerWidth - viewportPadding * 2, 160),
    );
    const left = Math.min(
      Math.max(buttonRect.left, viewportPadding),
      Math.max(window.innerWidth - width - viewportPadding, viewportPadding),
    );

    const spaceBelow = window.innerHeight - buttonRect.bottom - gap - viewportPadding;
    const spaceAbove = buttonRect.top - gap - viewportPadding;
    const opensAbove = spaceAbove > spaceBelow && spaceBelow < 160;
    const availableHeight = Math.max(opensAbove ? spaceAbove : spaceBelow, 80);

    this.menu.style.setProperty('inset', '0 auto auto 0', 'important');
    this.menu.style.setProperty('margin', '0', 'important');
    this.menu.style.setProperty('max-height', `${Math.min(288, availableHeight)}px`);
    this.menu.style.setProperty('max-width', `calc(100vw - ${viewportPadding * 2}px)`);
    this.menu.style.setProperty('min-width', `${width}px`);
    this.menu.style.setProperty('position', 'fixed', 'important');
    this.menu.style.setProperty('width', `${width}px`);

    const renderedHeight = this.menu.getBoundingClientRect().height;
    const top = opensAbove
      ? Math.max(viewportPadding, buttonRect.top - gap - renderedHeight)
      : Math.min(buttonRect.bottom + gap, window.innerHeight - viewportPadding - renderedHeight);

    // Translate from a known viewport origin. This remains stable when the
    // panel is portalled out of a scrolled or transformed page container.
    this.menu.style.setProperty(
      'transform',
      `translate3d(${Math.round(left)}px, ${Math.round(Math.max(viewportPadding, top))}px, 0)`,
      'important',
    );
  }
}
