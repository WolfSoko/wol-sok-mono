import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SITE_OWNER } from '@wolsok/shared-legal';
import PrivacyPageComponent from './privacy.page';

describe('PrivacyPageComponent', () => {
  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'privacy', component: PrivacyPageComponent }]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/privacy');
    return harness.routeNativeElement as HTMLElement;
  }

  function text(element: Element | null): string {
    return (element?.textContent ?? '').replace(/\s+/g, ' ');
  }

  it('names who runs the site, with the address to write to', async () => {
    const page = await render();

    const controller = page.querySelector('[data-testid="privacy-controller"]');
    for (const part of [SITE_OWNER.name, ...SITE_OWNER.addressLines]) {
      expect(controller?.textContent).toContain(part);
    }
    expect(controller?.querySelector('a')?.getAttribute('href')).toBe(
      `mailto:${SITE_OWNER.email}`
    );
  });

  it('names the forwarding of emails', async () => {
    const page = await render();

    expect(text(page.querySelector('[data-testid="privacy-email"]'))).toContain(
      'forwards the message to our Gmail inbox'
    );
  });

  it('numbers its sections in order', async () => {
    const page = await render();

    const numbers = [...page.querySelectorAll('h2')].map(
      (h2) => h2.textContent?.trim().split('.')[0]
    );
    expect(numbers).toEqual(
      Array.from({ length: numbers.length }, (_, i) => `${i + 1}`)
    );
  });

  it('says what runs only with consent, and how to withdraw it', async () => {
    const policy = text(await render());

    expect(policy).toContain(
      'RollaPolla starts Google Analytics only once you have agreed there to Google as a vendor and to the purposes “Store and/or access information on a device” and “Measure content performance”'
    );
    expect(policy).toContain(
      'wherever the consent window does not ask (outside the EU, the EEA and the UK), the site loads nothing from Google Analytics'
    );
    expect(policy).toContain('“Privacy settings” at the bottom of every page');
    expect(policy).toContain(
      'deletes the cookies of Google Analytics on rollapolla.com'
    );
    expect(policy).not.toContain('fonts.googleapis.com');
  });

  it('says what to do when a blocker stops the consent window', async () => {
    const policy = text(await render());

    expect(policy).toContain(
      "If the consent window cannot open, for example because a blocker stops it, allow gatekeeperconsent.com in the blocker and reload the page. To start over with your choices, clear the stored data of rollapolla.com in your browser's site settings: the window then asks again on your next visit."
    );
  });

  it('names Ezoic, its consent window and the transfer to the USA', async () => {
    const page = await render();
    const policy = text(page);

    expect(text(page.querySelector('#ads'))).toBe('6. Ads (Ezoic)');
    expect(policy).toContain(
      'Ezoic Inc., 6023 Innovation Way, Carlsbad, CA 92009, USA'
    );
    expect(policy).toContain('Gatekeeper, from gatekeeperconsent.com');
    expect(policy).toContain(
      'Ezoic Inc. is certified under the EU-US Data Privacy Framework'
    );
    expect(policy).not.toMatch(/AdSense|__gads/);
  });

  it("quotes Ezoic's required wording on its services verbatim", async () => {
    const page = await render();
    const wording = text(page.querySelector('[data-testid="ezoic-services"]'));

    for (const sentence of [
      'This website uses the services of Ezoic Inc. (“Ezoic”), including to manage third-party interest-based advertising.',
      "First-party cookies are created by the site you are visiting, while third-party cookies are set by domains other than the one you're visiting.",
      'rejecting cookies does not eliminate advertisements but will result in non-personalized advertising.',
      'The following information may be collected, used, and stored in a cookie when serving personalized ads:',
      'Email (in a hashed or encrypted form)',
      'Ezoic’s partners may also gather additional data, such as unique IDs, advertising IDs, geolocation data, usage data, device information, traffic data, referral sources, and interactions between users and websites or advertisements, to create audience segments for targeted advertising across different devices, browsers, and apps.',
      'You can view Ezoic’s privacy policy here, or for additional information about Ezoic’s advertising and other partners, you can view Ezoic’s advertising partners here.',
    ]) {
      expect(wording).toContain(sentence);
    }
    expect(
      [...page.querySelectorAll('[data-testid="ezoic-services"] a')].map((a) =>
        a.getAttribute('href')
      )
    ).toEqual([
      'https://allaboutcookies.org/',
      'https://youradchoices.com/',
      'https://ezoic.com/privacy/',
      'https://www.ezoic.com/privacy-policy/advertising-partners/',
    ]);
  });

  it('offers the privacy settings link in the section on choices', async () => {
    const page = await render();

    expect(
      page.querySelector('[data-testid="privacy-settings-link"]')
    ).not.toBeNull();
  });

  it('says how long polls, votes and chats are kept', async () => {
    const policy = text(await render());

    expect(policy).toContain(
      'deleted automatically 30 days after it was created'
    );
    expect(policy).toContain('messages in the lobby after 7 days');
  });

  it('has its own title and description', async () => {
    await render();

    expect(TestBed.inject(Title).getTitle()).toBe(
      'Privacy policy | RollaPolla'
    );
    expect(
      TestBed.inject(Meta).getTag('name="description"')?.content
    ).toContain('How RollaPolla handles your data');
    // its own canonical URL, not the home page's
    expect(TestBed.inject(Meta).getTag('property="og:url"')?.content).toBe(
      'https://rollapolla.com/privacy'
    );
  });
});
