import { TestBed } from '@angular/core/testing';
import { LegalLinksComponent } from './legal-links.component';
import { OWNER_LEGAL_PAGES } from './owner-legal-pages';

describe('LegalLinksComponent', () => {
  it("links the owner's privacy policy and legal notice on wolsok.de", async () => {
    const fixture = TestBed.createComponent(LegalLinksComponent);
    await fixture.whenStable();
    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('nav a')
    ).map((link) => [link.textContent?.trim(), link.getAttribute('href')]);

    expect(links).toEqual([
      ['Privacy policy', 'https://wolsok.de/privacy'],
      ['Legal notice', 'https://wolsok.de/impressum'],
    ]);
  });

  it('points at the pages of wolsok.de', () => {
    expect(OWNER_LEGAL_PAGES).toEqual({
      privacy: 'https://wolsok.de/privacy',
      impressum: 'https://wolsok.de/impressum',
    });
  });
});
