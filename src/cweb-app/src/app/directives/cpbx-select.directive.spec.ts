import {Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {FormsModule} from '@angular/forms';
import {CpbxSelectDirective} from './cpbx-select.directive';

@Component({
  standalone: true,
  imports: [CpbxSelectDirective, FormsModule],
  template: `
    <div class="clipped-container">
      <select class="cpbx-select" [(ngModel)]="value">
        <option value="one">One</option>
        <option value="two">Two</option>
      </select>
    </div>
  `,
})
class SelectHostComponent {
  value = 'one';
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
      left: 240,
      right: 540,
      top: 100,
      width: 300,
      x: 240,
      y: 100,
      toJSON: () => ({}),
    });
    button.click();
    fixture.detectChanges();

    const panel = document.body.querySelector('.cpbx-select-menu__panel--open') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.width).toBe('300px');
    expect(panel.style.transform).toContain('translate3d(240px,');
  });

  it('updates the native select and closes after choosing a single option', () => {
    const button = fixture.nativeElement.querySelector('.cpbx-select-menu__button') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    const options = Array.from(document.body.querySelectorAll('.cpbx-select-menu__option')) as HTMLButtonElement[];
    options[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('two');
    expect(document.body.querySelector('.cpbx-select-menu__panel--open')).toBeNull();
  });
});
