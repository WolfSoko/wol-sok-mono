import { TestBed } from '@angular/core/testing';
import type { Avatar } from '@wolsok/feat-shared-bacteria-engine';
import { AvatarComponent } from './avatar.component';
import { GameLanguage } from './game-language';

describe('AvatarComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  async function render(avatar: Avatar, label?: string) {
    const fixture = TestBed.createComponent(AvatarComponent);
    fixture.componentRef.setInput('avatar', avatar);
    if (label !== undefined) {
      fixture.componentRef.setInput('label', label);
    }
    await fixture.whenStable();
    return fixture;
  }

  function named(element: HTMLElement): string | null {
    const picture = element.querySelector('svg, img');
    return (
      picture?.getAttribute('aria-label') ??
      picture?.getAttribute('alt') ??
      null
    );
  }

  it('draws a preset as a bacterium, read as "Avatar" in English and German', async () => {
    const fixture = await render({ kind: 'preset', id: 3 });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('svg path')).not.toBeNull();
    expect(named(element)).toBe('Avatar');

    TestBed.inject(GameLanguage).setLanguage('de');
    await fixture.whenStable();
    expect(named(element)).toBe('Avatar');
  });

  it('reads as the label it is given', async () => {
    const fixture = await render({ kind: 'preset', id: 1 }, 'Ada');

    expect(named(fixture.nativeElement)).toBe('Ada');
  });

  it('shows an upload, and the bacterium in its place once it fails to load', async () => {
    const fixture = await render({
      kind: 'image',
      data: 'data:image/webp;base64,AAAA',
    });
    const element = fixture.nativeElement as HTMLElement;
    const image = element.querySelector('img');
    expect(image?.getAttribute('alt')).toBe('Avatar');

    image?.dispatchEvent(new Event('error'));
    await fixture.whenStable();

    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('svg')).not.toBeNull();
  });
});
