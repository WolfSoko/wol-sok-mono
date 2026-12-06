import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OWNER_LEGAL_PAGES } from '@wolsok/shared-legal';
import { RemoteEntryComponent } from './entry.component';

describe('RemoteEntryComponent', () => {
  it("links wolsok.de's privacy policy and legal notice below the page", async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(RemoteEntryComponent);
    await fixture.whenStable();
    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'wolsok-legal-links a'
      )
    ).map((link) => link.getAttribute('href'));

    expect(links).toEqual([
      OWNER_LEGAL_PAGES.privacy,
      OWNER_LEGAL_PAGES.impressum,
    ]);
  });
});
