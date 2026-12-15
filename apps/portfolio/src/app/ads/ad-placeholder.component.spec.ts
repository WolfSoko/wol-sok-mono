import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AdPlaceholderComponent,
  EMPTY_SLOT_TIMEOUT_MS,
} from './ad-placeholder.component';
import { SLOT_COMPLETE_EVENT } from './ezoic';

@Component({
  imports: [AdPlaceholderComponent],
  template: `@if (shown()) {
    <wolsok-ad-placeholder [placeholderId]="101" />
  }`,
})
class HostComponent {
  public readonly shown = signal(true);
}

interface FakeEzoic {
  cmd: Array<() => void>;
  showAds: jest.Mock;
  destroyPlaceholders: jest.Mock;
}

describe('AdPlaceholderComponent', () => {
  let ezoic: FakeEzoic;

  beforeEach(() => {
    jest.useFakeTimers();
    ezoic = { cmd: [], showAds: jest.fn(), destroyPlaceholders: jest.fn() };
    window.ezstandalone = ezoic;
  });

  afterEach(() => {
    delete window.ezstandalone;
    jest.useRealTimers();
  });

  /** Runs what is queued, as sa.min.js does once it has loaded. */
  function drainQueue(): void {
    for (const command of ezoic.cmd.splice(0)) {
      command();
    }
  }

  /** Renders and runs the render hooks; fake timers would stall whenStable. */
  function settle(): void {
    TestBed.tick();
  }

  function render(platform = 'browser'): ComponentFixture<HostComponent> {
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: platform }],
    });
    const fixture = TestBed.createComponent(HostComponent);
    settle();
    return fixture;
  }

  function host(fixture: ComponentFixture<HostComponent>): HTMLElement {
    return fixture.nativeElement.querySelector('wolsok-ad-placeholder');
  }

  function complete(placeholderId: number, filled: boolean): void {
    document.dispatchEvent(
      new CustomEvent(SLOT_COMPLETE_EVENT, {
        detail: { placeholderId, filled },
      })
    );
  }

  it("renders Ezoic's placeholder div for its id", () => {
    const fixture = render();

    const placeholder = host(fixture).querySelector(
      '#ezoic-pub-ad-placeholder-101'
    );
    expect(placeholder).not.toBeNull();
    expect(placeholder?.childElementCount).toBe(0);
    expect(placeholder?.getAttribute('style')).toBeNull();
  });

  it('asks Ezoic once for its placeholder after rendering in the browser', () => {
    render();
    drainQueue();

    expect(ezoic.showAds).toHaveBeenCalledTimes(1);
    expect(ezoic.showAds).toHaveBeenCalledWith(101);
  });

  it('runs against the ezstandalone sa.min.js puts in place of the stub', () => {
    render();
    const loaded = { ...ezoic, showAds: jest.fn() };
    window.ezstandalone = loaded;
    drainQueue();

    expect(loaded.showAds).toHaveBeenCalledWith(101);
    expect(ezoic.showAds).not.toHaveBeenCalled();
  });

  it('asks nothing while prerendering', () => {
    render('server');

    expect(ezoic.cmd).toHaveLength(0);
  });

  it('destroys its placeholder once its view is gone', () => {
    const fixture = render();
    drainQueue();

    fixture.componentInstance.shown.set(false);
    settle();
    drainQueue();

    expect(host(fixture)).toBeNull();
    expect(ezoic.destroyPlaceholders).toHaveBeenCalledWith(101);
  });

  it('reserves its height until Ezoic reports, and collapses when Ezoic leaves it empty', () => {
    const fixture = render();
    expect(host(fixture).classList).not.toContain('empty');

    complete(102, false);
    settle();
    expect(host(fixture).classList).not.toContain('empty');

    complete(101, false);
    settle();
    expect(host(fixture).classList).toContain('empty');

    complete(101, true);
    settle();
    expect(host(fixture).classList).not.toContain('empty');
  });

  it('collapses when Ezoic does not report in time, and regains its height on a later fill', () => {
    const fixture = render();

    jest.advanceTimersByTime(EMPTY_SLOT_TIMEOUT_MS - 1);
    settle();
    expect(host(fixture).classList).not.toContain('empty');

    jest.advanceTimersByTime(1);
    settle();
    expect(host(fixture).classList).toContain('empty');

    complete(101, true);
    settle();
    expect(host(fixture).classList).not.toContain('empty');
  });

  it('keeps an ad Ezoic filled without telling', () => {
    const fixture = render();
    host(fixture)
      .querySelector('#ezoic-pub-ad-placeholder-101')
      ?.appendChild(document.createElement('iframe'));

    jest.advanceTimersByTime(EMPTY_SLOT_TIMEOUT_MS);
    settle();

    expect(host(fixture).classList).not.toContain('empty');
  });

  it('stops listening once destroyed', () => {
    const fixture = render();
    const placeholder = host(fixture);
    fixture.componentInstance.shown.set(false);
    settle();

    complete(101, false);
    jest.advanceTimersByTime(EMPTY_SLOT_TIMEOUT_MS);

    expect(placeholder.classList).not.toContain('empty');
  });
});
