/**
 * @jest-environment node
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import * as ts from 'typescript';

/**
 * The guard of `menu/`'s folders (#3301, spec Decisions 20 to 24): every
 * relative specifier of the lib's sources is resolved, and where it lands
 * in `menu/` is checked against the direction the folders keep. Screens
 * take `menu/kit/` and the lib's domain folders, never another screen
 * group; the rest of the lib takes `menu/kit/` and the entries below.
 *
 * TypeScript imports come from the compiler's own scanner; the rest is
 * read by pattern, after dropping whole-line `//` comments: `jest.mock`
 * (and `doMock`, `requireActual`, `requireMock`),
 * quoted `templateUrl`/`styleUrl(s)` and Sass `@use`/`@forward`/`@import`
 * (each URL of an `@import` list). A `/* … *\/` comment holding one of
 * those still counts as a reach: it can add a breach or keep a stale
 * importer of `ENTRIES` alive, but never hide a breach.
 */

const SRC = join(__dirname, '..');
const MENU = join(__dirname, 'menu');

/** The widgets and styles several screens share; every other folder of `menu/` is a screen group. */
const KIT = 'kit';

/** Folders of the lib that take nothing from `menu/`: they decide or play a match, and show no menu. */
const MENU_FREE_FOLDERS: readonly string[] = [
  'flow',
  'state',
  'net',
  'storage',
  'weapon-pad',
];

const SHELL = 'lib/bacteria-game.component.ts';

/** Files of the screen groups (relative to `menu/`) with the files that may import them (relative to `src/`). */
type Entries = Readonly<Record<string, readonly string[]>>;

/**
 * The files of the screen groups that production code outside `menu/`
 * may import (relative to `menu/`, without extension), each with the
 * files allowed to (relative to `src/`). A new outside import of a screen
 * group is a new row here.
 */
const ENTRIES: Entries = {
  // The screens the shell mounts.
  'main/main-menu.component': [SHELL],
  'new-game/new-game.component': [SHELL],
  'colony/my-colony.component': [SHELL],
  'colony/evolution.component': [SHELL],
  'profile/profile.component': [SHELL],
  'friends/friends-screen.component': [SHELL],
  'achievements/achievements.component': [SHELL],
  'help/help.component': [SHELL],
  'settings/settings.component': [SHELL],
  // The curtain the shell mounts around the screens, and the gate it
  // injects to hold the menu back until the player has a profile.
  'profile/profile-curtain.component': [SHELL],
  'profile/profile-gate': [SHELL],
  // The rematch room after an online match; it shows the new-game group's
  // level widgets, so it stays in that group.
  'new-game/online/online-room.component': [
    'lib/winner-info/winner.component.ts',
  ],
};

/** One relative specifier that lands in `menu/`. */
interface Reach {
  /** The importing file, relative to `src/` (`lib/menu/main/main-menu.component.ts`). */
  from: string;
  specifier: string;
  /** The file it reaches, relative to `menu/` and without extension (`kit/screen-header.component`). */
  to: string;
}

const SASS_LOAD = /@(?:use|forward|import)\s+((?:['"][^'"]+['"]\s*,?\s*)+)/g;
const LINE_COMMENT = /^\s*\/\/.*$/gm;
const JEST_MOCK =
  /\bjest\.(?:mock|doMock|requireActual|requireMock)\(\s*['"]([^'"]+)['"]/g;
const RESOURCE_URL = /\b(?:templateUrl|styleUrl)\s*:\s*['"]([^'"]+)['"]/g;
const STYLE_URLS = /\bstyleUrls\s*:\s*\[([^\]]*)\]/g;
const QUOTED = /['"]([^'"]+)['"]/g;
const EXTENSION = /\.(ts|html|scss|css)$/;

function captures(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map((match) => match[1]);
}

function posix(path: string): string {
  return path.split(sep).join('/');
}

/** Sass resolves a URL against its file first; this build gives it no load paths. */
function sassTarget(file: string, url: string): string | null {
  return /^([a-z]+:|@|~)/.test(url) ? null : resolve(dirname(file), url);
}

function relativeTarget(file: string, specifier: string): string | null {
  return specifier.startsWith('.') ? resolve(dirname(file), specifier) : null;
}

/** A specifier with the absolute path it resolves to (null: a package). */
interface Target {
  specifier: string;
  target: string | null;
}

function targetsOf(file: string, source: string): Target[] {
  const text = source.replace(LINE_COMMENT, '');
  const sass = captures(text, SASS_LOAD)
    .flatMap((list) => captures(list, QUOTED))
    .map((specifier) => ({
      specifier,
      target: sassTarget(file, specifier),
    }));
  if (file.endsWith('.scss')) {
    return sass;
  }
  const scripts = [
    ...ts
      .preProcessFile(source, true, true)
      .importedFiles.map((imported) => imported.fileName),
    ...captures(text, JEST_MOCK),
    ...captures(text, RESOURCE_URL),
    ...captures(text, STYLE_URLS).flatMap((list) => captures(list, QUOTED)),
  ].map((specifier) => ({
    specifier,
    target: relativeTarget(file, specifier),
  }));
  return [...scripts, ...sass];
}

function reachesOf(file: string, text: string): Reach[] {
  const from = posix(relative(SRC, file));
  return targetsOf(file, text).flatMap(({ specifier, target }) => {
    const to = target === null ? null : posix(relative(MENU, target));
    return to === null || to.startsWith('..')
      ? []
      : [{ from, specifier, to: to.replace(EXTENSION, '') }];
  });
}

/** The lib's scripts and stylesheets, without this spec, whose samples are no imports. */
function sourceFiles(): string[] {
  return (readdirSync(SRC, { recursive: true }) as string[])
    .filter((path) => /\.(ts|scss)$/.test(path))
    .sort()
    .map((path) => join(SRC, path))
    .filter((file) => file !== __filename);
}

function reachesOfFile(file: string): Reach[] {
  return reachesOf(file, readFileSync(file, 'utf8'));
}

function menuGroupOf(from: string): string | null {
  return from.startsWith('lib/menu/') ? from.split('/')[2] : null;
}

function libFolderOf(from: string): string | null {
  return from.startsWith('lib/') ? from.split('/')[1] : null;
}

/** Specs and the fakes of `src/testing/` reach the file they test or stand in for; none of it ships. */
function isTestCode(from: string): boolean {
  return (
    from.endsWith('.spec.ts') ||
    from.startsWith('testing/') ||
    from === 'testing.ts' ||
    from === 'test-setup.ts'
  );
}

/** Why a reach breaks the direction, or null when it keeps it. */
function breachOf(reach: Reach, entries: Entries): string | null {
  const target = reach.to.split('/')[0];
  const source = menuGroupOf(reach.from);
  const libFolder = libFolderOf(reach.from);
  if (libFolder !== null && MENU_FREE_FOLDERS.includes(libFolder)) {
    return `${libFolder}/ takes nothing from menu/`;
  }
  if (source === KIT) {
    return target === KIT ? null : 'menu/kit/ reaches no screen group';
  }
  if (source !== null) {
    return target === source || target === KIT
      ? null
      : `the screen group ${source}/ reaches only its own folder and menu/kit/`;
  }
  if (target === KIT || isTestCode(reach.from)) {
    return null;
  }
  return entries[reach.to]?.includes(reach.from)
    ? null
    : 'outside menu/ only menu/kit/ and the ENTRIES of this spec, from their listed importers';
}

function breaches(
  reaches: readonly Reach[],
  entries: Entries = ENTRIES
): string[] {
  return reaches.flatMap((reach) => {
    const why = breachOf(reach, entries);
    return why === null
      ? []
      : [
          `${reach.from}: '${reach.specifier}' reaches menu/${reach.to}: ${why}`,
        ];
  });
}

/** Importers the entries list that no longer import their entry. */
function staleImporters(
  reaches: readonly Reach[],
  entries: Entries = ENTRIES
): string[] {
  return Object.entries(entries).flatMap(([entry, importers]) =>
    importers
      .filter(
        (importer) =>
          !reaches.some(
            (reach) => reach.from === importer && reach.to === entry
          )
      )
      .map(
        (importer) =>
          `${importer} no longer imports menu/${entry}: drop it from ENTRIES`
      )
  );
}

describe("the menu's folders", () => {
  const files = sourceFiles();
  const reaches = files.flatMap(reachesOfFile);

  it('keep no file at the top of menu/', () => {
    const topLevelFiles = readdirSync(MENU, { withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => entry.name);

    expect(topLevelFiles).toEqual([]);
  });

  it('are reached only in the direction they keep', () => {
    expect(breaches(reaches)).toEqual([]);
  });

  it('are reached by every importer the entries list', () => {
    expect(staleImporters(reaches)).toEqual([]);
  });

  it('are found by the resolver', () => {
    // Without this a broken resolver would find no reach and pass the rules.
    expect(files).toContain(
      join(__dirname, 'weapon-pad/weapon-pad.component.scss')
    );
    expect(reaches).toContainEqual({
      from: SHELL,
      specifier: './menu/profile/profile-gate',
      to: 'profile/profile-gate',
    });
    expect(reaches).toContainEqual({
      from: 'lib/menu/settings/screen-settings.component.ts',
      specifier: './settings-page.scss',
      to: 'settings/settings-page',
    });
  });
});

describe('the menu boundary rules', () => {
  const reach = (from: string, to: string): Reach => ({
    from,
    specifier: `<${to}>`,
    to,
  });

  it.each([
    [
      'a screen group',
      'lib/menu/main/main-menu.component.ts',
      'colony/evolution.component',
    ],
    ['the kit', 'lib/menu/kit/swarm.component.ts', 'main/main-menu.component'],
    [
      'an outside folder',
      'lib/hud/hud.component.ts',
      'profile/profile-card.component',
    ],
    [
      'an entry from an unlisted importer',
      'lib/boards/leaderboards.component.ts',
      'main/main-menu.component',
    ],
    [
      'a menu-free folder',
      'lib/weapon-pad/weapon-pad.component.scss',
      'kit/screen-header.component',
    ],
    [
      'a menu-free folder, even from a spec',
      'lib/flow/play-flow.spec.ts',
      'kit/screen-header.component',
    ],
  ])('refuse %s reaching another place', (_, from, to) => {
    expect(breaches([reach(from, to)])).toEqual([
      expect.stringContaining(`${from}: '<${to}>' reaches menu/${to}`),
    ]);
  });

  it.each([
    [
      'its own group',
      'lib/menu/new-game/online/online-room.component.ts',
      'new-game/level-card.component',
    ],
    [
      'the kit from a screen',
      'lib/menu/help/help.component.ts',
      'kit/screen-header.component',
    ],
    [
      'the kit from outside',
      'lib/boards/leaderboards.component.ts',
      'kit/screen-header.component',
    ],
    ['an entry from its importer', SHELL, 'profile/profile-gate'],
    [
      'a screen from outside test code',
      'testing/fake-preview-renderer.ts',
      'new-game/level-preview.service',
    ],
  ])('let a file reach %s', (_, from, to) => {
    expect(breaches([reach(from, to)])).toEqual([]);
  });

  it('name an importer that no longer imports its entry', () => {
    expect(staleImporters([], { 'profile/profile-gate': [SHELL] })).toEqual([
      `${SHELL} no longer imports menu/profile/profile-gate: drop it from ENTRIES`,
    ]);
  });
});

describe('the specifier resolver', () => {
  const tos = (file: string, text: string): string[] =>
    reachesOf(join(__dirname, file), text).map((reach) => reach.to);

  it('reads Sass loads in a stylesheet, relative to it', () => {
    expect(
      tos(
        'weapon-pad/pad.scss',
        "@use 'sass:math';\n@use '../menu/kit/look' as look;\n@forward '../screen';"
      )
    ).toEqual(['kit/look']);
  });

  it('reads every URL of an @import list, and no commented-out load', () => {
    expect(
      tos(
        'hud/hud.scss',
        "@import 'a', '../menu/main/b';\n  // @use '../menu/help/c';"
      )
    ).toEqual(['main/b']);
  });

  it('reads Sass loads in inline styles', () => {
    expect(tos('menu/kit/badge.ts', "styles: `@use 'palette';`")).toEqual([
      'kit/palette',
    ]);
  });

  it('reads imports, re-exports, dynamic imports and mocks, not comments', () => {
    expect(
      tos(
        'hud/hud.ts',
        [
          "import { A } from '../menu/kit/a';",
          "export { B } from '../menu/main/b';",
          "const c = () => import('../menu/help/c');",
          "jest.mock('../menu/colony/d');",
          "jest.requireActual('../menu/settings/g');",
          "// import { E } from '../menu/friends/e';",
          "import { F } from '@wolsok/feat-shared-bacteria-engine';",
        ].join('\n')
      )
    ).toEqual(['kit/a', 'main/b', 'help/c', 'colony/d', 'settings/g']);
  });

  it("reads a component's template and style URLs", () => {
    expect(
      tos(
        'menu/help/help.component.ts',
        "templateUrl: './help.component.html', styleUrls: ['./a.scss', '../kit/b.scss']"
      )
    ).toEqual(['help/help.component', 'help/a', 'kit/b']);
  });
});
