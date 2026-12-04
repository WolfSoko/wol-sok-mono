import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NavItemComponent } from './nav-item.component';

@Component({
  imports: [NavItemComponent],
  template: `
    <app-nav-item class="route" linkText="Home" path="/home" />
    <app-nav-item
      class="external"
      linkText="Elsewhere"
      subTitle="Its own site"
      href="https://example.org"
    />
  `,
})
class HostComponent {}

describe('NavItemComponent', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('links a route of the shell in the same tab', () => {
    const link = render().querySelector<HTMLAnchorElement>('.route a');

    expect(link?.getAttribute('href')).toBe('/home');
    expect(link?.hasAttribute('target')).toBe(false);
    expect(link?.textContent).toContain('play_arrow');
  });

  it('opens an external site in a new tab, marked as leaving the shell', () => {
    const link = render().querySelector<HTMLAnchorElement>('.external a');

    expect(link?.getAttribute('href')).toBe('https://example.org');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener');
    expect(link?.textContent).toContain('open_in_new');
    expect(link?.textContent).toContain('Elsewhere');
    expect(link?.textContent).toContain('Its own site');
    expect(link?.querySelector('.cdk-visually-hidden')?.textContent).toContain(
      'opens in a new tab'
    );
  });
});
