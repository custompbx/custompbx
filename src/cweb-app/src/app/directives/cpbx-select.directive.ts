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
let selectInstanceId = 0;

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
  private readonly removeListeners: Array<() => void> = [];
  private open = false;
  private activeOptionIndex = -1;
  private renderedState = '';
  private readonly menuId = `cpbx-select-listbox-${++selectInstanceId}`;
  private readonly buttonId = `${this.menuId}-button`;
  private originalTabIndex: string | null = null;
  private originalAriaHidden: string | null = null;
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
    this.button.id = this.buttonId;
    this.renderer.addClass(this.button, 'cpbx-select-menu__button');
    this.renderer.setAttribute(this.button, 'role', 'combobox');
    this.renderer.setAttribute(this.button, 'aria-autocomplete', 'none');
    this.renderer.setAttribute(this.button, 'aria-controls', this.menuId);
    this.renderer.setAttribute(this.button, 'aria-haspopup', 'listbox');

    this.menu = this.renderer.createElement('div');
    this.renderer.addClass(this.menu, 'cpbx-select-menu__panel');
    this.renderer.setAttribute(this.menu, 'id', this.menuId);
    this.renderer.setAttribute(this.menu, 'role', 'listbox');
    if (select.multiple) this.renderer.setAttribute(this.menu, 'aria-multiselectable', 'true');

    const parent = select.parentElement;
    if (!parent) return;
    parent.insertBefore(this.wrapper, select);
    this.wrapper.appendChild(select);
    this.wrapper.appendChild(this.button);
    this.wrapper.appendChild(this.menu);

    this.renderer.addClass(select, 'cpbx-select--native-hidden');
    this.originalTabIndex = select.getAttribute('tabindex');
    this.originalAriaHidden = select.getAttribute('aria-hidden');
    this.renderer.setAttribute(select, 'tabindex', '-1');
    this.renderer.setAttribute(select, 'aria-hidden', 'true');

    Array.from(select.labels ?? []).forEach((label) => {
      this.removeListeners.push(this.renderer.listen(label, 'click', (event: MouseEvent) => {
        if (event.target === this.button) return;
        event.preventDefault();
        this.button?.focus();
      }));
    });

    this.removeSelectChange = this.renderer.listen(select, 'change', () => this.refresh());
    this.removeListeners.push(this.renderer.listen(this.button, 'click', (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (select.disabled) return;
      this.setOpen(!this.open);
    }));
    this.removeListeners.push(this.renderer.listen(this.button, 'keydown', (event: KeyboardEvent) => {
      this.handleKeydown(event);
    }));

    this.zone.runOutsideAngular(() => {
      this.removeDocumentClick = this.renderer.listen('document', 'click', (event: MouseEvent) => {
        const target = event.target as Node;
        if (!this.wrapper?.contains(target) && !this.menu?.contains(target)) this.setOpen(false);
      });
      this.removeWindowResize = this.renderer.listen('window', 'resize', () => this.positionMenu());
      this.removeListeners.push(this.renderer.listen('document', 'visibilitychange', () => {
        if (document.hidden) this.setOpen(false);
      }));
      this.removeListeners.push(this.renderer.listen('window', 'pagehide', () => this.setOpen(false)));
      window.addEventListener('scroll', this.repositionOnScroll, true);
      this.observer = new MutationObserver(() => {
        // Angular can register async options before its value accessor updates
        // their selected state. Refresh after the current render turn.
        queueMicrotask(() => this.refresh());
      });
      this.observer.observe(select, { childList: true, subtree: true, attributes: true, characterData: true });
    });

    this.refresh();
  }

  ngDoCheck(): void {
    if (!this.button || !this.menu) return;
    if (this.open) {
      const rect = this.button.getBoundingClientRect();
      if (!this.button.isConnected || rect.width <= 0 || rect.height <= 0) this.setOpen(false);
    }
    const state = this.currentState();
    if (state !== this.renderedState) this.refresh();
  }

  ngOnDestroy(): void {
    if (activeSelect === this) activeSelect = undefined;
    this.observer?.disconnect();
    this.removeDocumentClick?.();
    this.removeSelectChange?.();
    this.removeWindowResize?.();
    this.removeListeners.splice(0).forEach((remove) => remove());
    window.removeEventListener('scroll', this.repositionOnScroll, true);
    this.menu?.remove();
    this.restoreAttribute('tabindex', this.originalTabIndex);
    this.restoreAttribute('aria-hidden', this.originalAriaHidden);
  }

  @HostListener('disabled')
  refresh(): void {
    if (!this.button || !this.menu) return;
    const select = this.select;
    this.button.disabled = select.disabled;
    this.button.textContent = this.buttonText();
    this.button.setAttribute('aria-expanded', String(this.open));
    this.syncAccessibleName();
    this.ensureActiveOption();
    this.renderOptions();
    this.syncActiveDescendant();
    if (this.open) {
      queueMicrotask(() => {
        this.positionMenu();
        this.scrollActiveOptionIntoView();
      });
    }
    this.renderedState = this.currentState();
  }

  private currentState(): string {
    const select = this.select;
    return JSON.stringify({
      disabled: select.disabled,
      multiple: select.multiple,
      options: Array.from(select.options).map((option) => ({
        disabled: this.isOptionDisabled(option),
        hidden: option.hidden,
        selected: option.selected,
        text: option.textContent,
        value: option.value,
      })),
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
    const optionIndex = Array.from(this.select.options).indexOf(option);
    const row = this.renderer.createElement('button') as HTMLButtonElement;
    row.type = 'button';
    this.renderer.addClass(row, 'cpbx-select-menu__option');
    if (option.selected) this.renderer.addClass(row, 'cpbx-select-menu__option--selected');
    if (optionIndex === this.activeOptionIndex) this.renderer.addClass(row, 'cpbx-select-menu__option--active');
    if (this.isOptionDisabled(option)) row.disabled = true;
    row.id = `${this.menuId}-option-${optionIndex}`;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(option.selected));
    row.setAttribute('tabindex', '-1');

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
      if (this.isOptionDisabled(option)) return;
      this.selectOption(option);
    });
    this.renderer.listen(row, 'mouseenter', () => {
      if (!this.isOptionDisabled(option)) this.setActiveOption(optionIndex);
    });
    this.renderer.listen(row, 'keydown', (event: KeyboardEvent) => this.handleKeydown(event));

    return row;
  }

  private selectOption(option: HTMLOptionElement): void {
    const select = this.select;
    if (select.multiple) {
      option.selected = !option.selected;
    } else {
      Array.from(select.options).forEach((candidate) => (candidate.selected = candidate === option));
      this.setOpen(false, true);
    }

    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    this.refresh();
    if (select.multiple) queueMicrotask(() => this.button?.focus());
  }

  private setOpen(next: boolean, restoreFocus = false): void {
    if (!this.wrapper || !this.button || !this.menu || this.open === next) return;

    if (next && activeSelect && activeSelect !== this) activeSelect.setOpen(false);

    this.open = next;
    activeSelect = next ? this : activeSelect === this ? undefined : activeSelect;
    this.wrapper.classList.toggle('cpbx-select-menu--open', this.open);
    this.button.setAttribute('aria-expanded', String(this.open));

    if (this.open) {
      this.ensureActiveOption();
      document.body.appendChild(this.menu);
      this.menu.classList.add('cpbx-select-menu__panel--open');
      this.syncActiveDescendant();
      this.positionMenu();
      queueMicrotask(() => this.scrollActiveOptionIntoView());
      return;
    }

    this.menu.classList.remove('cpbx-select-menu__panel--open');
    this.menu.removeAttribute('style');
    this.wrapper.appendChild(this.menu);
    this.button.removeAttribute('aria-activedescendant');
    if (restoreFocus) this.button.focus();
  }

  private handleKeydown(event: KeyboardEvent): void {
    if (this.select.disabled) return;

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (!this.open) {
          this.setOpen(true);
        } else {
          this.moveActiveOption(event.key === 'ArrowDown' ? 1 : -1);
        }
        break;
      case 'Home':
      case 'End':
        event.preventDefault();
        if (!this.open) this.setOpen(true);
        this.moveActiveOption(event.key === 'Home' ? 'first' : 'last');
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (!this.open) {
          this.setOpen(true);
        } else {
          const option = this.select.options.item(this.activeOptionIndex);
          if (option && !this.isOptionDisabled(option) && !option.hidden) this.selectOption(option);
        }
        break;
      case 'Escape':
        if (!this.open) return;
        event.preventDefault();
        event.stopPropagation();
        this.setOpen(false, true);
        break;
      case 'Tab':
        this.setOpen(false);
        break;
    }
  }

  private ensureActiveOption(): void {
    const options = this.enabledOptions();
    if (!options.length) {
      this.activeOptionIndex = -1;
      return;
    }

    const current = this.select.options.item(this.activeOptionIndex);
    if (current && !this.isOptionDisabled(current) && !current.hidden) return;
    const selected = options.find((option) => option.selected);
    this.activeOptionIndex = Array.from(this.select.options).indexOf(selected ?? options[0]);
  }

  private moveActiveOption(direction: 1 | -1 | 'first' | 'last'): void {
    const options = this.enabledOptions();
    if (!options.length) return;
    let next: HTMLOptionElement;
    if (direction === 'first' || direction === 'last') {
      next = direction === 'first' ? options[0] : options[options.length - 1];
    } else {
      const current = this.select.options.item(this.activeOptionIndex);
      const currentIndex = current ? options.indexOf(current) : -1;
      const nextIndex = currentIndex < 0
        ? direction > 0 ? 0 : options.length - 1
        : (currentIndex + direction + options.length) % options.length;
      next = options[nextIndex];
    }
    this.setActiveOption(Array.from(this.select.options).indexOf(next));
  }

  private setActiveOption(index: number): void {
    if (this.activeOptionIndex === index) return;
    this.activeOptionIndex = index;
    this.renderOptions();
    this.syncActiveDescendant();
    queueMicrotask(() => this.scrollActiveOptionIntoView());
  }

  private enabledOptions(): HTMLOptionElement[] {
    return Array.from(this.select.options).filter(
      (option) => !option.hidden && !this.isOptionDisabled(option),
    );
  }

  private isOptionDisabled(option: HTMLOptionElement): boolean {
    return option.disabled || (option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled);
  }

  private syncActiveDescendant(): void {
    if (!this.button) return;
    if (!this.open || this.activeOptionIndex < 0) {
      this.button.removeAttribute('aria-activedescendant');
      return;
    }
    this.button.setAttribute('aria-activedescendant', `${this.menuId}-option-${this.activeOptionIndex}`);
  }

  private scrollActiveOptionIntoView(): void {
    if (!this.open || !this.menu || this.activeOptionIndex < 0) return;
    const active = this.menu.querySelector<HTMLElement>(`#${this.menuId}-option-${this.activeOptionIndex}`);
    active?.scrollIntoView?.({block: 'nearest'});
  }

  private syncAccessibleName(): void {
    if (!this.button) return;
    this.button.removeAttribute('aria-label');
    this.button.removeAttribute('aria-labelledby');
    const ariaLabel = this.select.getAttribute('aria-label');
    if (ariaLabel) {
      this.button.setAttribute('aria-label', ariaLabel);
      return;
    }

    const labelIds = Array.from(this.select.labels ?? []).map((label, index) => {
      if (!label.id) label.id = `${this.menuId}-label-${index}`;
      return label.id;
    });
    if (labelIds.length) this.button.setAttribute('aria-labelledby', [...labelIds, this.buttonId].join(' '));
  }

  private restoreAttribute(name: string, value: string | null): void {
    if (value === null) {
      this.renderer.removeAttribute(this.select, name);
    } else {
      this.renderer.setAttribute(this.select, name, value);
    }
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
