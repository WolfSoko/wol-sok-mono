import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LegalPageComponent } from './legal-page.component';

@Component({
  imports: [LegalPageComponent],
  template: `
    <wolsok-legal-page>
      <article><h1>Title</h1></article>
    </wolsok-legal-page>
  `,
})
class HostComponent {}

describe('LegalPageComponent', () => {
  it('puts the page content into the column', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    expect(
      page.querySelector('wolsok-legal-page article h1')?.textContent
    ).toBe('Title');
  });

  it('carries the class its stylesheet is scoped to', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    expect(
      page
        .querySelector('wolsok-legal-page')
        ?.classList.contains('wolsok-legal-page')
    ).toBe(true);
  });
});
