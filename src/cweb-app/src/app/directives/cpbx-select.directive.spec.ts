import {Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {FormsModule} from '@angular/forms';
import {CpbxSelectDirective} from './cpbx-select.directive';

@Component({
  standalone: true,
  imports: [CpbxSelectDirective, FormsModule],
  template: `
    <div class="clipped-container">
      <label for="primary-select">Primary choice</label>
      <select id="primary-select" class="cpbx-select" [(ngModel)]="value">
        <option value="one">One</option>
        <option value="disabled" disabled>Disabled</option>
        <option value="two">Two</option>
      </select>
      <select class="cpbx-select secondary-select" [(ngModel)]="secondaryValue">
        <option value="alpha">Alpha</option>
        <option value="beta">Beta</option>
      </select>
    </div>
  `,
})
class SelectHostComponent {
  value = 'one';
  secondaryValue = 'alpha';
}

describe('CpbxSelectDirective', () => {
  let fixture: ComponentFixture<SelectHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [SelectHostComponent]}).compileComponents();
    fixture = TestBed.createComponent(SelectHostComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('renders an open menu in the document body so clipped containers do not hide it', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    spyOn(button, 'getBoundingClientRect').and.returnValue({
      bottom: 150,
      height: 50,
      left: 8,
      right: 168,
      top: 100,
      width: 160,
      x: 8,
      y: 100,
      toJSON: () => ({}),
    });
    button.click();
    fixture.detectChanges();

    const panel = document.body.querySelector('.cpbx-select-menu__panel--open') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.width).toBe('160px');
    expect(panel.style.transform).toContain('translate3d(8px,');
  });

  it('updates the native select and closes after choosing a single option', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    const panel = document.body.querySelector('.cpbx-select-menu__panel--open') as HTMLElement;
    const options = Array.from(panel.querySelectorAll('.cpbx-select-menu__option')) as HTMLButtonElement[];
    options[2].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('two');
    expect(document.body.querySelector('.cpbx-select-menu__panel--open')).toBeNull();
  });

  it('exposes combobox and listbox semantics through the visible control', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    const select = fixture.nativeElement.querySelector('#primary-select') as HTMLSelectElement;
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;
    button.click();
    fixture.detectChanges();

    const panel = document.body.querySelector('.cpbx-select-menu__panel--open') as HTMLElement;
    expect(button.getAttribute('role')).toBe('combobox');
    expect(button.getAttribute('aria-controls')).toBe(panel.id);
    expect(button.getAttribute('aria-labelledby')).toContain(label.id);
    expect(panel.getAttribute('role')).toBe('listbox');
    expect(select.tabIndex).toBe(-1);
    expect(select.getAttribute('aria-hidden')).toBe('true');
  });

  it('moves focus from an associated label to the visible control', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;

    label.click();

    expect(document.activeElement).toBe(button);
  });

  it('supports keyboard navigation, skips disabled options, and selects with Enter', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    button.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}));
    fixture.detectChanges();
    button.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}));
    fixture.detectChanges();

    const activeId = button.getAttribute('aria-activedescendant');
    expect(activeId).toContain('option-2');

    button.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
    fixture.detectChanges();
    expect(fixture.componentInstance.value).toBe('two');
    expect(document.body.querySelector('.cpbx-select-menu__panel--open')).toBeNull();
  });

  it('closes the previous menu when another select opens', () => {
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('.cpbx-select-menu__button'),
    ) as HTMLButtonElement[];
    buttons[0].click();
    buttons[1].click();
    fixture.detectChanges();

    const openPanels = document.body.querySelectorAll('.cpbx-select-menu__panel--open');
    expect(openPanels.length).toBe(1);
    expect(buttons[0].getAttribute('aria-expanded')).toBe('false');
    expect(buttons[1].getAttribute('aria-expanded')).toBe('true');
  });

  it('closes on Escape and restores focus to the trigger', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    button.click();
    button.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    fixture.detectChanges();

    expect(document.body.querySelector('.cpbx-select-menu__panel--open')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
