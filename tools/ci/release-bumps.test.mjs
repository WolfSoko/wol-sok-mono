// Keeps a published package's version bump to the commits of the release
// range that change a file its build reads (#3421): Nx alone takes every
// commit since the package's own tag, and counts a `fix` or `feat` touching a
// root file as a patch of every package.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  TYPE_LEVELS,
  commitLevel,
  packageBumps,
  pathsAtHead,
  readersOf,
} from './release-bumps.mjs';
import { withWorktree } from './release-affected.mjs';
import {
  commitChanging,
  commitRemoving,
  git,
  textAt,
} from './test-commits.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');
const PACKAGES = 'ws-loading-wave,nx-aws-cdk-v2,spa-cdk-stack,ws-thanos';

void describe('commitLevel', () => {
  void it('takes the level of the conventional type', () => {
    assert.equal(commitLevel('feat(ws-thanos): snap faster'), 'minor');
    assert.equal(commitLevel('fix: keep the dust'), 'patch');
    assert.equal(commitLevel('fix(ws-thanos): keep the dust (#12)'), 'patch');
  });

  // Nx 23 maps perf to `none`, as every type but feat and fix.
  void it('gives no level to any other type', () => {
    for (const message of [
      'perf(ws-thanos): snap faster',
      'chore(release): publish',
      'refactor(tools): split the selection',
      'docs: explain the release',
      'revert: feat(x): y',
    ]) {
      assert.equal(commitLevel(message), undefined, message);
    }
  });

  void it('makes a breaking change major, whatever its type', () => {
    assert.equal(
      commitLevel('refactor(ws-thanos)!: drop the old API'),
      'major'
    );
    assert.equal(
      commitLevel(
        'fix(ws-thanos): rename\n\nBREAKING CHANGE: snap() is vaporize()'
      ),
      'major'
    );
  });

  // As Nx's parser: no conventional header, no type; the footer still counts.
  void it('gives no level to a message that is no Conventional Commit', () => {
    assert.equal(
      commitLevel('Merge pull request #12 from a/b\n\nfeat: x'),
      undefined
    );
    assert.equal(commitLevel('snap faster'), undefined);
    assert.equal(commitLevel('feat snap faster'), undefined);
    assert.equal(
      commitLevel('Snap faster\n\nBREAKING CHANGE: snap() is gone'),
      'major'
    );
  });

  // Nx makes a commit whose body names the reverted commit a `revert`.
  void it('gives no level to a revert, unless it breaks', () => {
    const reverts = `This reverts commit ${'a1'.repeat(20)}.`;
    assert.equal(commitLevel(`fix(ws-thanos): undo\n\n${reverts}`), undefined);
    assert.equal(
      commitLevel(`fix(ws-thanos): undo\n\n${reverts}\n\nBREAKING CHANGE: x`),
      'major'
    );
  });

  // An Nx upgrade that changes a default level fails here, not in a release.
  void it("matches Nx's default conventional commit types", () => {
    const {
      DEFAULT_CONVENTIONAL_COMMITS_CONFIG,
    } = require('nx/src/command-line/release/config/conventional-commits');
    const nxLevels = Object.fromEntries(
      Object.entries(DEFAULT_CONVENTIONAL_COMMITS_CONFIG.types)
        .filter(([, { semverBump }]) => semverBump !== 'none')
        .map(([type, { semverBump }]) => [type, semverBump])
    );
    assert.deepEqual(TYPE_LEVELS, nxLevels);
  });
});

void describe('packageBumps', () => {
  void it('takes the highest level among the commits a package reads', () => {
    assert.deepEqual(
      packageBumps([
        { level: 'patch', readers: ['ws-thanos', 'spa-cdk-stack'] },
        { level: 'minor', readers: ['ws-thanos'] },
        { level: 'patch', readers: ['ws-thanos'] },
        { level: 'major', readers: ['spa-cdk-stack'] },
        { level: 'patch', readers: ['spa-cdk-stack'] },
      ]),
      { 'spa-cdk-stack': 'major', 'ws-thanos': 'minor' }
    );
  });

  void it('leaves out a package no commit bumps', () => {
    assert.deepEqual(
      packageBumps([
        { level: undefined, readers: ['ws-thanos'] },
        { level: 'patch', readers: [] },
      ]),
      {}
    );
  });
});

/** Each package's `build` inputs as Nx lists them: root files included. */
const ROOT_INPUTS = [
  '.gitignore',
  '.nxignore',
  'nx.json',
  'tsconfig.base.json',
];
const INPUTS = {
  'ws-thanos': [
    ...ROOT_INPUTS,
    'libs/public/ws-thanos/package.json',
    'libs/public/ws-thanos/src/index.ts',
  ],
  'spa-cdk-stack': [
    ...ROOT_INPUTS,
    'libs/public/spa-cdk-stack/package.json',
    'libs/public/spa-cdk-stack/src/index.ts',
  ],
};

/** The project graph at a commit's parent. */
const PROJECTS = {
  wolsok: { root: '.', dependencies: [] },
  'ws-thanos': { root: 'libs/public/ws-thanos', dependencies: [] },
  'spa-cdk-stack': {
    root: 'libs/public/spa-cdk-stack',
    dependencies: ['infra-shared-util'],
  },
  'infra-shared-util': { root: 'libs/infra/util', dependencies: [] },
};

function readers(changedFiles, deletedFiles = [], inputsOf) {
  return readersOf({
    packages: Object.keys(INPUTS),
    changedFiles,
    deletedFiles,
    inputsOf: inputsOf ?? ((project) => new Set(INPUTS[project])),
    parentProjects: PROJECTS,
    headProjects: PROJECTS,
  }).readers;
}

void describe('pathsAtHead', () => {
  const head = new Set(['libs/public/b/src/u.ts', 'libs/public/a/src/v.ts']);

  void it('keeps a file still at the head, follows a moved one and loses a deleted one', () => {
    assert.deepEqual(
      pathsAtHead(
        [
          'libs/public/a/src/v.ts',
          'libs/public/a/src/u.ts',
          'libs/public/a/src/w.ts',
        ],
        [new Map([['libs/public/a/src/u.ts', 'libs/public/b/src/u.ts']])],
        head
      ),
      {
        atHead: ['libs/public/a/src/v.ts', 'libs/public/b/src/u.ts'],
        lost: ['libs/public/a/src/w.ts'],
      }
    );
  });

  // Each later commit's renames in turn, so a move followed by a rewrite or
  // a second move is still found.
  void it('follows a file through the renames of every later commit', () => {
    assert.deepEqual(
      pathsAtHead(
        ['libs/public/a/src/t.ts'],
        [
          new Map([['libs/public/a/src/t.ts', 'libs/public/a/src/x.ts']]),
          new Map(),
          new Map([['libs/public/a/src/x.ts', 'libs/public/b/src/u.ts']]),
        ],
        head
      ),
      { atHead: ['libs/public/b/src/u.ts'], lost: [] }
    );
  });

  void it('follows a file a later commit moved, though its old path is at the head again', () => {
    assert.deepEqual(
      pathsAtHead(
        ['libs/public/a/src/v.ts'],
        [new Map([['libs/public/a/src/v.ts', 'libs/public/b/src/u.ts']])],
        head
      ),
      { atHead: ['libs/public/b/src/u.ts'], lost: [] }
    );
  });

  void it('loses a file whose last rename target is not at the head', () => {
    assert.deepEqual(
      pathsAtHead(
        ['libs/public/a/src/u.ts'],
        [new Map([['libs/public/a/src/u.ts', 'libs/public/c/src/u.ts']])],
        head
      ),
      { atHead: [], lost: ['libs/public/a/src/u.ts'] }
    );
  });
});

void describe('readersOf', () => {
  void it('counts a commit for the packages whose build reads a file it changes', () => {
    assert.deepEqual(readers(['libs/public/ws-thanos/src/index.ts']), [
      'ws-thanos',
    ]);
  });

  void it('counts a commit changing no build input for no package', () => {
    assert.deepEqual(
      readers(['.oxlintrc.json', 'apps/pacetrainer/src/main.ts']),
      []
    );
  });

  // Nx relates them to every project, a package's output does not change
  // with them (acceptance 5).
  void it("never counts the root files that keep Nx's verdict by themselves", () => {
    for (const file of [
      'package-lock.json',
      'package.json',
      'nx.json',
      'tsconfig.base.json',
      'tsconfig.cdk.json',
    ]) {
      assert.deepEqual(readers([file]), [], file);
    }
    assert.deepEqual(
      readers(['nx.json', 'libs/public/spa-cdk-stack/src/index.ts']),
      ['spa-cdk-stack']
    );
  });

  // Settled in request 2614: a lockfile-only `fix(deps)` bumps nothing, a
  // dependency change in the package's own manifest does.
  void it("counts a change of the package's own package.json", () => {
    assert.deepEqual(readers(['libs/public/ws-thanos/package.json']), [
      'ws-thanos',
    ]);
    assert.deepEqual(
      readers(['package-lock.json', 'libs/public/ws-thanos/package.json']),
      ['ws-thanos']
    );
  });

  void it('counts a deletion for the packages whose globs match it', () => {
    assert.deepEqual(readers([], ['libs/public/ws-thanos/src/index.ts']), [
      'ws-thanos',
    ]);
    assert.deepEqual(
      readers([], ['libs/public/ws-thanos/src/old.spec.ts']),
      []
    );
  });

  // Its project may have moved since, so no glob at the head names it.
  void it('counts a deletion in a project gone at the head for its dependents at the parent', () => {
    const { 'infra-shared-util': _removed, ...headProjects } = PROJECTS;
    const { readers } = readersOf({
      packages: Object.keys(INPUTS),
      changedFiles: [],
      deletedFiles: ['libs/infra/util/src/old.ts'],
      inputsOf: (project) => new Set(INPUTS[project]),
      parentProjects: PROJECTS,
      headProjects,
    });
    assert.deepEqual(readers, ['spa-cdk-stack']);
  });

  void it("never counts a deleted root file that keeps Nx's verdict", () => {
    assert.deepEqual(readers([], ['tsconfig.legacy.json']), []);
  });

  // It may ship folded into another file of the project.
  void it('counts a lost file for the packages whose globs match its old path', () => {
    const lost = (file, readBy = []) =>
      readersOf({
        packages: Object.keys(INPUTS),
        changedFiles: [],
        deletedFiles: [],
        lostFiles: [file],
        inputsOf: (project) => new Set(readBy.includes(project) ? [file] : []),
        headProjects: PROJECTS,
      }).readers;
    const dust = 'libs/public/ws-thanos/src/lib/dust.ts';
    assert.deepEqual(lost(dust, ['ws-thanos']), ['ws-thanos']);
    assert.deepEqual(lost('libs/public/ws-thanos/src/lib/dust.spec.ts'), []);
    assert.deepEqual(lost('docs/old.md'), []);
    assert.deepEqual(lost('tsconfig.legacy.json'), []);
  });

  // A needless patch costs less than a fix that never ships.
  void it('counts a commit it cannot judge for every package', () => {
    assert.deepEqual(readers([], ['docs/old.md']), Object.keys(INPUTS));
    assert.deepEqual(
      readers(['apps/pacetrainer/src/main.ts'], [], () => undefined),
      Object.keys(INPUTS)
    );
  });

  void it('names why a package reads the commit or not', () => {
    const { reasons } = readersOf({
      packages: Object.keys(INPUTS),
      changedFiles: ['nx.json', 'libs/public/ws-thanos/src/index.ts'],
      deletedFiles: [],
      inputsOf: (project) => new Set(INPUTS[project]),
    });
    assert.deepEqual(reasons, {
      'ws-thanos': 'reads libs/public/ws-thanos/src/index.ts',
      'spa-cdk-stack': 'reads none of the changed files',
    });
  });
});

/** The script's bumps for `base..head`, run on the inputs of `root`. */
function bumps(base, head, projects = PACKAGES, root = ROOT) {
  return execFileSync(
    'node',
    [
      join(root, 'tools', 'ci', 'release-bumps.mjs'),
      `--base=${base}`,
      `--head=${head}`,
      `--projects=${projects}`,
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, NX_DAEMON: 'false' },
      stdio: ['ignore', 'pipe', 'ignore'],
    }
  )
    .split('\n')
    .filter((line) => line !== '');
}

/**
 * The script's bumps for `base..head`, run in a worktree of `head`, as CI
 * runs it on a checkout of the range's head: there the inputs list the files
 * a commit of the range moved. The worktree runs the scripts under test.
 */
function bumpsAtHead(base, head) {
  // In the worktree, `HEAD` is the range's head.
  const baseCommit = git(['rev-parse', base]).trim();
  return withWorktree(head, async (worktree) => {
    for (const script of ['release-bumps.mjs', 'release-affected.mjs']) {
      copyFileSync(
        join(ROOT, 'tools', 'ci', script),
        join(worktree, 'tools', 'ci', script)
      );
    }
    return bumps(baseCommit, head, PACKAGES, worktree);
  });
}

/** A commit on top of `parent` appending a line to each file. */
function commitAppending(files, message, parent = 'HEAD') {
  return commitChanging(
    Object.fromEntries(
      files.map((file) => [file, `${textAt(parent, file)}// ${message}\n`])
    ),
    message,
    parent
  );
}

function withJson(ref, file, change) {
  const json = JSON.parse(textAt(ref, file));
  change(json);
  return { [file]: `${JSON.stringify(json, null, 2)}\n` };
}

const THANOS_SOURCE = 'libs/public/ws-thanos/src/index.ts';
const THANOS_MANIFEST = 'libs/public/ws-thanos/package.json';

void describe('release-bumps on the workspace', () => {
  // Acceptance 3: Nx took the fix from the package's own tag.
  void it('counts no commit from before the range', () => {
    const fix = commitAppending(
      [THANOS_SOURCE],
      'fix(ws-thanos): keep the dust'
    );
    const chore = commitAppending(
      [THANOS_SOURCE],
      'chore(ws-thanos): tidy the dust',
      fix
    );
    assert.deepEqual(bumps(fix, chore), []);
    assert.deepEqual(bumps('HEAD', chore), ['ws-thanos:patch']);
  });

  // Acceptance 5: #3443's feat touched tsconfig.base.json and patched every
  // package.
  void it('bumps no package for a feat or fix on root files alone', () => {
    const tsconfig = commitChanging(
      withJson('HEAD', 'tsconfig.base.json', (json) => {
        json.compilerOptions.noFallthroughCasesInSwitch =
          !json.compilerOptions.noFallthroughCasesInSwitch;
      }),
      'feat(angular-examples): a root compiler option'
    );
    const nxJson = commitChanging(
      withJson(tsconfig, 'nx.json', (json) => {
        json.parallel += 1;
      }),
      'fix(nx): one more task at once',
      tsconfig
    );
    assert.deepEqual(bumps('HEAD', nxJson), []);
  });

  // Settled in request 2614.
  void it("bumps for a dependency change in the package's own package.json, not in the lockfile alone", () => {
    const lockfile = commitChanging(
      withJson('HEAD', 'package-lock.json', (json) => {
        json.name = `${json.name}-test`;
      }),
      'fix(deps): update a lockfile entry'
    );
    assert.deepEqual(bumps('HEAD', lockfile), []);
    const manifest = commitChanging(
      withJson(lockfile, THANOS_MANIFEST, (json) => {
        json.peerDependencies.rxjs = '^7.8.0';
      }),
      'fix(deps): raise the rxjs peer of thanos',
      lockfile
    );
    assert.deepEqual(bumps(lockfile, manifest), ['ws-thanos:patch']);
  });

  // The head's inputs no longer list the fixed file (#3474 review).
  void it('counts a fix whose file a later commit of the range moves away', async () => {
    const dust = 'libs/public/ws-thanos/src/lib/dust.ts';
    const fix = commitChanging(
      { [dust]: 'export const dust = 1;\n' },
      'fix(ws-thanos): keep the dust'
    );
    const move = commitChanging(
      {
        [dust]: null,
        'libs/public/ws-thanos/src/lib/core/dust.ts':
          'export const dust = 1;\n',
      },
      'refactor(ws-thanos): move the dust',
      fix
    );
    assert.deepEqual(await bumpsAtHead('HEAD', move), ['ws-thanos:patch']);
  });

  // Git pairs neighbouring versions: the move, then the rewrite.
  void it('follows a moved file through a later rewrite', async () => {
    const dust = 'libs/public/ws-thanos/src/lib/dust.ts';
    const sand = 'libs/public/ws-loading-wave/core/src/sand.ts';
    const content = 'export const dust = [1, 2, 3];\nexport const grain = 4;\n';
    const fix = commitChanging(
      { [dust]: content },
      'fix(ws-thanos): keep the dust'
    );
    const move = commitChanging(
      { [dust]: null, [sand]: content },
      'refactor(ws-loading-wave): take over the dust',
      fix
    );
    const rewrite = commitChanging(
      { [sand]: 'export const sand = () => "fine";\n' },
      'refactor(ws-loading-wave): sand, not dust',
      move
    );
    assert.deepEqual(await bumpsAtHead('HEAD', rewrite), [
      'ws-loading-wave:patch',
    ]);
  });

  // The fix travels with the file into the package that ships it now.
  void it('counts a fix for the package its file moved into', async () => {
    const dust = 'libs/public/ws-thanos/src/lib/dust.ts';
    const fix = commitChanging(
      { [dust]: 'export const dust = 1;\n' },
      'fix(ws-thanos): keep the dust'
    );
    const move = commitChanging(
      {
        [dust]: null,
        'libs/public/ws-loading-wave/core/src/dust.ts':
          'export const dust = 1;\n',
      },
      'refactor(ws-loading-wave): take over the dust',
      fix
    );
    assert.deepEqual(await bumpsAtHead('HEAD', move), [
      'ws-loading-wave:patch',
    ]);
  });

  // The new file at the old path is another file: the fix went with the
  // move (CodeRabbit on #3474).
  void it('follows a moved file whose old path a later commit fills again', async () => {
    const dust = 'libs/public/ws-thanos/src/lib/dust.ts';
    const fix = commitChanging(
      { [dust]: 'export const dust = [1, 2, 3];\n' },
      'feat(ws-thanos): more dust'
    );
    const move = commitChanging(
      {
        [dust]: null,
        'libs/public/ws-loading-wave/core/src/dust.ts':
          'export const dust = [1, 2, 3];\n',
      },
      'refactor(ws-loading-wave): take over the dust',
      fix
    );
    const refill = commitChanging(
      { [dust]: 'export const ash = () => "grey";\n' },
      'chore(ws-thanos): ash where the dust was',
      move
    );
    assert.deepEqual(await bumpsAtHead('HEAD', refill), [
      'ws-loading-wave:minor',
    ]);
  });

  // Git cannot tell a deletion from a fold into another file of the
  // project, so the fix counts for the project that held the file.
  void it('counts a fix whose file a later commit of the range deletes for its project', () => {
    const dust = 'libs/public/ws-thanos/src/lib/dust.ts';
    const fix = commitChanging(
      { [dust]: 'export const dust = 1;\n' },
      'fix(ws-thanos): keep the dust'
    );
    const drop = commitChanging(
      { [dust]: null },
      'refactor(ws-thanos): drop the dust',
      fix
    );
    assert.deepEqual(bumps('HEAD', drop), ['ws-thanos:patch']);
  });

  // The deletion is placed in the graph at the commit's parent.
  void it('counts a fix that deletes a file of the package', () => {
    const fix = commitRemoving(
      'libs/public/ws-thanos/src/assets/how-to-be-funny.png.ts',
      'HEAD',
      'fix(ws-thanos): drop the funny asset'
    );
    assert.deepEqual(bumps('HEAD', fix), ['ws-thanos:patch']);
  });

  // Counts as the files its alias points to, old and new.
  void it('counts a paths-only change of tsconfig.base.json for the package its alias points into', () => {
    const fix = commitChanging(
      withJson('HEAD', 'tsconfig.base.json', (json) => {
        json.compilerOptions.paths['@wolsok/thanos'] = [
          'libs/public/ws-thanos/src/lib/animation.state.ts',
        ];
      }),
      'fix(ws-thanos): point the alias elsewhere'
    );
    assert.deepEqual(bumps('HEAD', fix), ['ws-thanos:patch']);
  });

  void it('bumps only the package whose build reads the feat', () => {
    const feat = commitAppending(
      ['libs/public/ws-loading-wave/core/src/dot-color.ts'],
      'feat(ws-loading-wave): brighter dots'
    );
    const fix = commitAppending(
      ['tools/ci/release-affected.mjs'],
      'fix(tools): a tools script',
      feat
    );
    assert.deepEqual(bumps('HEAD', fix), ['ws-loading-wave:minor']);
  });
});
