import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME_SITE_URL } from '@wolsok/feat-lazy-bac-game';
import { SITE_OWNER } from '@wolsok/shared-legal';

const html = readFileSync(join(__dirname, 'delete-account.html'), 'utf8');
const firebase = JSON.parse(
  readFileSync(
    join(__dirname, '../../../firebase.bacteria-game-remote.json'),
    'utf8'
  )
) as { hosting: { rewrites: Record<string, unknown>[] } };
const project = JSON.parse(
  readFileSync(join(__dirname, '../project.json'), 'utf8')
) as { targets: { esbuild: { options: { assets: unknown[] } } } };

/** The text of an article, without tags and runs of white space. */
function article(lang: 'de' | 'en'): string {
  const match = html.match(
    new RegExp(`<article id="${lang}" lang="${lang}">([\\s\\S]*?)</article>`)
  );
  return (match?.[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

describe('the static account deletion page (#3386)', () => {
  it('needs no script: Play checks it, and nobody needs the game to read it', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
  });

  it('is served at /delete-account by Hosting, before the SPA, and shipped with the build', () => {
    const rewrites = firebase.hosting.rewrites;
    const own = rewrites.findIndex(
      (rule) => rule['source'] === '/delete-account'
    );
    expect(rewrites[own]).toEqual({
      source: '/delete-account',
      destination: '/delete-account.html',
    });
    expect(own).toBeLessThan(
      rewrites.findIndex((rule) => rule['source'] === '**/!(*.*)')
    );
    expect(project.targets.esbuild.options.assets).toContain(
      'apps/bacteria-game-remote/src/delete-account.html'
    );
  });

  it('names its canonical URL', () => {
    expect(html).toMatch(
      new RegExp(`rel="canonical"\\s+href="${GAME_SITE_URL}/delete-account"`)
    );
  });

  it("names the developer and the owner's address for the email way", () => {
    expect(html).toContain(SITE_OWNER.name);
    const addresses = new Set(
      Array.from(html.matchAll(/mailto:([^?"]+)/g)).map((match) => match[1])
    );
    expect([...addresses]).toEqual([SITE_OWNER.email]);
  });

  it.each([
    [
      'de',
      [
        'Einstellungen',
        'Konto',
        'Konto löschen',
        'Endgültig löschen',
        'Per E-Mail',
        'Play-Spiele-Namen',
        'Bildschirmfoto deines Profils',
        'dass die Anfrage vom Inhaber des Kontos kommt',
        'innerhalb von 30 Tagen',
        'Was gelöscht wird',
        'höchstens 2 Jahre',
        '90 Tagen',
      ],
      '/privacy#de-loeschen',
    ],
    [
      'en',
      [
        'Settings',
        'Account',
        'Delete account',
        'Delete for good',
        'By email',
        'Play Games name',
        'a screenshot of your profile in the game',
        "the request comes from the account's owner",
        'within 30 days',
        'What is deleted',
        '2 years at most',
        '90 days',
      ],
      '/privacy#en-delete',
    ],
  ] as const)(
    'explains, in %s, the steps in the game, the email way and what stays',
    (lang, phrases, privacy) => {
      const text = article(lang);
      for (const phrase of phrases) {
        expect(text).toContain(phrase);
      }
      expect(html).toContain(`href="${privacy}"`);
    }
  );
});
