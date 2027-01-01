import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SITE_OWNER } from '@wolsok/shared-legal';
import { PrivacyComponent } from './privacy.component';

describe('PrivacyComponent', () => {
  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'privacy', component: PrivacyComponent }]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/privacy');
    return harness.routeNativeElement as HTMLElement;
  }

  /** The text of a section (its heading's id), whitespace collapsed. */
  function section(page: HTMLElement, id: string): string {
    const parts: string[] = [];
    let node = page.querySelector(`#${id}`)?.nextElementSibling;
    while (node && node.tagName !== 'H2') {
      parts.push(node.textContent ?? '');
      node = node.nextElementSibling;
    }
    return parts.join(' ').replace(/\s+/g, ' ');
  }

  function text(element: Element | null): string {
    return (element?.textContent ?? '').replace(/\s+/g, ' ');
  }

  it('names the controller from SITE_OWNER and the forwarding of emails, in German and English', async () => {
    const page = await render();

    const controller = section(page, 'de-controller');
    for (const part of [SITE_OWNER.name, ...SITE_OWNER.addressLines]) {
      expect(controller).toContain(part);
    }
    expect(controller).toContain('leitet der Dienst ImprovMX');
    expect(text(page.querySelector('[lang="en"]'))).toContain(
      'forwards the message to our Gmail inbox'
    );
  });

  it('names the hosting at AWS and the two hosts every visit loads the experiments from', async () => {
    const hosting = section(await render(), 'de-hosting');

    expect(hosting).toContain('Bei jedem Aufruf der Seite');
    expect(hosting).toContain('remoteEntry.json');
    expect(hosting).toContain('Amazon Web Services');
    expect(hosting).toContain('Zwei Experimente');
    expect(hosting).toContain('fourier-analysis.wolsok.de');
    expect(hosting).toContain('shader-examples.wolsok.de');
    // Bacteria Wars left the shell for its own site (#3368).
    expect(hosting).not.toContain('bacteria-wars.wolsok.de');
    expect(hosting).not.toContain('Firebase Hosting');
  });

  it('names what the browser keeps, and what of it leaves the device', async () => {
    const storage = section(await render(), 'de-storage');

    expect(storage).toContain('Service Worker');
    expect(storage).toContain('Sitzungsspeicher');
    expect(storage).toContain(
      'Eine leere Übersetzung der Fehlermeldungen von p5'
    );
    expect(storage).toContain('dabei erhält jsDelivr deine IP-Adresse');
    expect(storage).toContain('Die Einstellungen der Fluidsimulation');
    expect(storage).toContain('Die Einstellungen der BVH-Spielwiese');
    expect(storage).toContain('Nach einer Anmeldung deinen Anmeldestatus');
    expect(storage).toContain('Bis auf den Anmeldestatus');
    // Firebase's own IndexedDB databases, written whenever a service starts.
    expect(storage).toContain('firebase-heartbeat-database');
    expect(storage).toContain('einmal am Tag');
    expect(storage).toContain('Firebase Authentication schickt sie mit');
    expect(storage).toContain('§ 25 Abs. 2 Nr. 2 TDDDG');
    expect(storage).toContain('Abschnitt 6');
  });

  it('names the Google sign-in, its start on every visit and the shaders it saves', async () => {
    const page = await render();

    const signIn = section(page, 'de-sign-in');
    expect(signIn).toContain('Firebase Authentication');
    expect(signIn).toContain('Google-Konto');
    expect(signIn).toContain('Profilbild');
    expect(signIn).toContain('Art. 6 Abs. 1 lit. b DSGVO');
    expect(signIn).toContain('startet bei jedem Aufruf der Seite');
    expect(signIn).toContain('angularexamples-b69f4.firebaseapp.com');
    // Saving shaders is the sign-in's purpose again (#3422).
    expect(signIn).toContain('damit die Seite deine Shader speichern kann');
    const database = section(page, 'de-database');
    expect(database).toContain('Cloud Firestore');
    expect(database).toContain('Bist du angemeldet, speichert die Seite');
    expect(database).toContain('bis zu 50 Schritte');
    expect(database).toContain('Art. 6 Abs. 1 lit. b DSGVO');
    expect(database).toContain(
      'Ohne Anmeldung bleibt eine Änderung nur in deinem Browser-Tab und ist spätestens weg, wenn du ihn schließt oder neu lädst'
    );
    expect(database).not.toContain('schreibt nichts in die Datenbank');
  });

  it('names error reports to Sentry as the shell sends them: errors only, no IP address stored', async () => {
    const errors = section(await render(), 'de-errors');

    expect(errors).toContain('Sentry');
    expect(errors).toContain('Functional Software, Inc.');
    expect(errors).toContain('speichert sie aber nicht');
    expect(errors).toContain('Sitzungsaufzeichnung');
    expect(errors).toContain('90 Tagen');
    expect(errors).not.toContain('Bacteria Wars');
  });

  it('names Google Tag Manager and Universal Analytics with their cookies, the account id and how to object', async () => {
    const page = await render();
    const analytics = section(page, 'de-analytics');

    expect(analytics).toContain('Google Tag Manager');
    expect(analytics).toContain('Universal Analytics');
    expect(analytics).toContain('_ga');
    expect(analytics).toContain('Kennung deines Kontos');
    expect(analytics).toContain('nicht nach deiner Einwilligung');
    expect(
      page.querySelector(
        '#de-analytics ~ p a[href="https://tools.google.com/dlpage/gaoptout"]'
      )
    ).not.toBeNull();
  });

  it("sends Bacteria Wars players to the game's own site and privacy policy", async () => {
    const page = await render();

    const experiments = section(page, 'de-experiments');
    expect(experiments).toContain('Bacteria Wars');
    expect(experiments).toContain('neuen Tab');
    expect(experiments).not.toContain('eingebettet');
    // what the game saved while it ran inside the shell stays (request 2237)
    expect(experiments).toContain('bleibt dort, bis du es in deinem Browser');
    expect(experiments).toContain('liest es nicht mehr und sendet es');
    expect(section(page, 'de-storage')).toContain(
      'Bacteria Wars früher auf dieser Seite gespielt'
    );
    expect(
      page.querySelector(
        '#de-experiments ~ p a[href="https://bacteria-wars.wolsok.de/privacy"]'
      )
    ).not.toBeNull();
  });

  it("names the visitor's rights and the supervisory authority", async () => {
    const rights = section(await render(), 'de-rights');

    expect(rights).toContain('Art. 15–21 DSGVO');
    expect(rights).toContain('Aufsichtsbehörde');
  });

  it('sums every service up in English', async () => {
    const english = text((await render()).querySelector('[lang="en"]'));

    for (const service of [
      'Amazon Web Services',
      'Firebase',
      'Sentry',
      'Google Tag Manager',
      'Universal Analytics',
      'Bacteria Wars',
    ]) {
      expect(english).toContain(service);
    }
    expect(english).toContain('two experiments come from their own hosts');
    expect(english).not.toContain('shows no ads');
    expect(english).toContain('stays in your browser until you delete it');
    expect(english).toContain('no longer reads or sends it');
    expect(english).toContain('firebase-heartbeat-database');
    expect(english).toContain(
      'Signed in, the site saves your shaders with your account'
    );
    expect(english).toContain('up to 50 steps');
    expect(english).toContain(
      'Signed out, your edits stay only in the tab and are gone at the latest when you close or reload it'
    );
    expect(english).not.toContain('nothing is written to the database');
    expect(english).not.toContain('today');
  });
});
