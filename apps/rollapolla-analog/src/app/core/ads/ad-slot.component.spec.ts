import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AD_PLACEMENTS } from './ad-placements';
import { AdSlotComponent } from './ad-slot.component';
import { AD_SLOTS } from './ad-slots';
import { RecordingAdSlots } from './ad-slots.mock';

@Component({
  imports: [AdSlotComponent],
  template: `@if (shown()) {
    <rap-ad-slot placement="browse" />
  }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  public readonly shown = signal(true);
}

describe('AdSlotComponent', () => {
  let slots: RecordingAdSlots;

  function render(enabled = true): ComponentFixture<HostComponent> {
    slots = new RecordingAdSlots(enabled);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: AD_SLOTS, useValue: slots },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  }

  function slot(fixture: ComponentFixture<HostComponent>): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="ad-slot"]');
  }

  function complete(placeholderId: number, filled: boolean): void {
    document.dispatchEvent(
      new CustomEvent('ezSlotComplete', { detail: { placeholderId, filled } })
    );
  }

  it('names the three places of the ads', () => {
    expect(AD_PLACEMENTS).toEqual({ home: 101, browse: 102, poll: 103 });
  });

  it("renders Ezoic's empty placeholder in a wrapper that reserves its space", () => {
    const fixture = render();

    const wrapper = slot(fixture);
    const placeholder = wrapper?.querySelector('#ezoic-pub-ad-placeholder-102');
    expect(wrapper?.tagName).toBe('ASIDE');
    expect(wrapper?.getAttribute('aria-label')).toBe('Advertisement');
    expect(placeholder?.outerHTML).toBe(
      '<div id="ezoic-pub-ad-placeholder-102"></div>'
    );
  });

  it('registers its placeholder and unregisters it when it leaves', () => {
    const fixture = render();
    expect(slots.registered).toEqual([102]);

    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();

    expect(slots.unregistered).toEqual([102]);
  });

  it('renders nothing where no ads run (development, e2e)', () => {
    const fixture = render(false);

    expect(slot(fixture)).toBeNull();
    expect(slots.registered).toEqual([]);
  });

  it('hides itself once Ezoic gives up on its placeholder', () => {
    const fixture = render();

    complete(102, false);
    fixture.detectChanges();

    expect(slot(fixture)?.hidden).toBe(true);
  });

  it('reserves its space again for the next page view, before Ezoic is asked again', () => {
    const fixture = render();
    complete(102, false);
    fixture.detectChanges();

    slots.pageViews.update((count) => count + 1);
    fixture.detectChanges();

    expect(slot(fixture)?.hidden).toBe(false);
  });

  it("stays when Ezoic fills it, and ignores other placeholders' reports", () => {
    const fixture = render();

    complete(101, false);
    complete(102, true);
    fixture.detectChanges();

    expect(slot(fixture)?.hidden).toBe(false);
  });
});
