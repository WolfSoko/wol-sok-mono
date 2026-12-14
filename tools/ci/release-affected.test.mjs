// Keeps the release from deploying apps whose deploy task reads none of the
// changed files (#2888): Nx counts every target's inputs as affecting, so a
// lint-only root config (`.oxlintrc.json`, `eslint.config.mjs`) made every
// app affected, and so did a change to the root `.gitignore` (#3321).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  gitignoreChanges,
  isVersionBumpOnly,
  keepsNxVerdict,
  nxJson,
  ownerRoot,
  selectReleaseAffected,
  tasksOf,
  tsconfigBaseChanges,
  withWorktree,
} from './release-affected.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT_PATH = 'tools/ci/release-affected.mjs';
const SCRIPT = join(ROOT, SCRIPT_PATH);

const INPUTS = {
  pacetrainer: ['apps/pacetrainer/src/main.ts', 'firebase.pacetrainer.json'],
  'rollapolla-analog': [
    'apps/rollapolla-analog/src/main.ts',
    'libs/shared/legal/index.ts',
  ],
  portfolio: ['apps/portfolio/src/main.ts', 'libs/shared/legal/index.ts'],
};

/** The project graph at the base, where the selection places deletions. */
const PROJECTS = {
  wolsok: { root: '.', dependencies: [] },
  pacetrainer: { root: 'apps/pacetrainer', dependencies: ['tools-federation'] },
  'rollapolla-analog': {
    root: 'apps/rollapolla-analog',
    dependencies: ['shared-legal'],
  },
  portfolio: { root: 'apps/portfolio', dependencies: ['shared-legal'] },
  'shared-legal': { root: 'libs/shared/legal', dependencies: [] },
  tools: { root: 'tools', dependencies: [] },
  'tools-federation': { root: 'tools/federation', dependencies: [] },
};

function select(changedFiles, deletedFiles = []) {
  return selectReleaseAffected({
    candidates: Object.keys(INPUTS),
    changedFiles,
    deletedFiles,
    inputsOf: (project) => new Set(INPUTS[project]),
    baseProjects: PROJECTS,
  }).selected;
}

void describe('selectReleaseAffected', () => {
  void it('drops every candidate when no changed file is an input', () => {
    assert.deepEqual(select(['.oxlintrc.json', 'eslint.config.mjs']), []);
  });

  void it('keeps only the candidates reading a changed file', () => {
    assert.deepEqual(select(['firebase.pacetrainer.json']), ['pacetrainer']);
    assert.deepEqual(select(['libs/shared/legal/index.ts']), [
      'rollapolla-analog',
      'portfolio',
    ]);
  });

  // No candidate's inputs list these files: the rule, not Nx's hashing,
  // keeps them.
  void it("keeps Nx's verdict for the root files it cannot judge", () => {
    for (const file of [
      'package.json',
      'package-lock.json',
      'nx.json',
      'tsconfig.cdk.json',
      'tsconfig.base.json',
    ]) {
      assert.deepEqual(select([file]), Object.keys(INPUTS), file);
    }
  });

  void it("keeps a candidate whose inputs could not be read, with Nx's verdict", () => {
    const { selected, reasons } = selectReleaseAffected({
      candidates: ['pacetrainer', 'rollapolla-analog'],
      changedFiles: ['firebase.pacetrainer.json'],
      deletedFiles: [],
      inputsOf: (project) =>
        project === 'rollapolla-analog' ? undefined : new Set(INPUTS[project]),
    });
    assert.deepEqual(selected, ['pacetrainer', 'rollapolla-analog']);
    assert.deepEqual(reasons, {
      pacetrainer: 'reads firebase.pacetrainer.json',
      'rollapolla-analog': "Nx's verdict: its inputs could not be read",
    });
  });

  void it("keeps Nx's verdict for a file deleted outside every project", () => {
    for (const file of ['firebase.old.json', 'docs/old.md']) {
      assert.deepEqual(select([], [file]), Object.keys(INPUTS), file);
    }
  });

  // At the base it lay in its own project, as every other file of it.
  void it('counts a deleted project.json for its own project', () => {
    assert.deepEqual(select([], ['apps/pacetrainer/project.json']), [
      'pacetrainer',
    ]);
  });

  // #3420 moved a lib to another root: at the head nothing lies under the old
  // one, at the base the lib did.
  void it('counts a moved project for itself and its dependents at the base', () => {
    const moved = {
      ...INPUTS,
      'rollapolla-analog': [
        'apps/rollapolla-analog/src/main.ts',
        'libs/infra/legal/index.ts',
      ],
      portfolio: ['apps/portfolio/src/main.ts', 'libs/infra/legal/index.ts'],
      'shared-legal': ['libs/infra/legal/index.ts'],
    };
    const move = {
      candidates: Object.keys(moved),
      deletedFiles: [
        'libs/shared/legal/project.json',
        'libs/shared/legal/index.ts',
      ],
      inputsOf: (project) => new Set(moved[project]),
      baseProjects: PROJECTS,
    };
    assert.deepEqual(
      selectReleaseAffected({ ...move, changedFiles: [] }).reasons,
      {
        pacetrainer: 'reads none of the changed files',
        'rollapolla-analog':
          'depends on shared-legal, where libs/shared/legal/project.json was deleted',
        portfolio:
          'depends on shared-legal, where libs/shared/legal/project.json was deleted',
        'shared-legal': 'libs/shared/legal/project.json was deleted from it',
      }
    );
    const { selected, reasons } = selectReleaseAffected({
      ...move,
      changedFiles: [
        'libs/infra/legal/project.json',
        'libs/infra/legal/index.ts',
      ],
    });
    assert.deepEqual(selected, [
      'rollapolla-analog',
      'portfolio',
      'shared-legal',
    ]);
    for (const reason of Object.values(reasons)) {
      assert.doesNotMatch(reason, /Nx's verdict/);
    }
  });

  void it('counts a removed project only for its dependents at the base', () => {
    const withoutLegal = {
      pacetrainer: INPUTS.pacetrainer,
      'rollapolla-analog': ['apps/rollapolla-analog/src/main.ts'],
      portfolio: ['apps/portfolio/src/main.ts'],
    };
    const { reasons } = selectReleaseAffected({
      candidates: Object.keys(withoutLegal),
      changedFiles: [],
      deletedFiles: [
        'libs/shared/legal/index.ts',
        'libs/shared/legal/project.json',
      ],
      inputsOf: (project) => new Set(withoutLegal[project]),
      baseProjects: PROJECTS,
    });
    assert.deepEqual(reasons, {
      pacetrainer: 'reads none of the changed files',
      'rollapolla-analog':
        'depends on shared-legal, where libs/shared/legal/index.ts was deleted',
      portfolio:
        'depends on shared-legal, where libs/shared/legal/index.ts was deleted',
    });
  });

  // At the head its files would fall to the enclosing `tools`, whose readers
  // never read them.
  void it('counts a removed nested project for its own dependents, not the enclosing project', () => {
    const { reasons } = selectReleaseAffected({
      candidates: ['pacetrainer', 'portfolio'],
      changedFiles: [],
      deletedFiles: [
        'tools/federation/project.json',
        'tools/federation/workspace-federation.js',
      ],
      inputsOf: (project) =>
        new Set([
          ...INPUTS[project],
          ...(project === 'portfolio' ? ['tools/x.mjs'] : []),
        ]),
      baseProjects: PROJECTS,
    });
    assert.deepEqual(reasons, {
      pacetrainer:
        'depends on tools-federation, where tools/federation/project.json was deleted',
      portfolio: 'reads none of the changed files',
    });
  });

  void it('counts a file deleted in a project only for the candidates reading its files', () => {
    assert.deepEqual(select([], ['apps/pacetrainer/src/old.ts']), [
      'pacetrainer',
    ]);
    // No dependency on tools: only the read file under its root keeps one.
    assert.deepEqual(
      selectReleaseAffected({
        candidates: ['pacetrainer', 'portfolio'],
        changedFiles: [],
        deletedFiles: ['tools/old.mjs'],
        inputsOf: (project) =>
          new Set([
            ...INPUTS[project],
            ...(project === 'portfolio' ? ['tools/x.mjs'] : []),
          ]),
        baseProjects: PROJECTS,
      }).reasons,
      {
        pacetrainer: 'reads none of the changed files',
        portfolio: 'reads tools/, where tools/old.mjs was deleted',
      }
    );
    assert.deepEqual(
      select(['firebase.pacetrainer.json'], ['apps/portfolio/src/old.ts']),
      ['pacetrainer', 'portfolio']
    );
  });

  // The filter only drops a candidate reading nothing of the owner: one
  // importing from it reads the owner's files, so it stays.
  void it("keeps every dependent of the deleted file's project", () => {
    assert.deepEqual(select([], ['libs/shared/legal/src/old.ts']), [
      'rollapolla-analog',
      'portfolio',
    ]);
  });

  // Its only file it read is gone, so it reads nothing there any more; its
  // dependency on the owner keeps it, as Nx's own affected does.
  void it('keeps a dependent of the owner that read only the deleted file', () => {
    assert.deepEqual(select([], ['tools/federation/workspace-federation.js']), [
      'pacetrainer',
    ]);
  });

  // `gitignoreChanges` lists them from the head's tree: a project added in
  // the range owns them, which the base lacks.
  void it('places files a .gitignore change ignores in the graph at the head', () => {
    const head = {
      ...PROJECTS,
      'new-app': { root: 'apps/new-app', dependencies: [] },
    };
    const { reasons } = selectReleaseAffected({
      candidates: ['pacetrainer', 'new-app'],
      changedFiles: [],
      deletedFiles: [],
      ignoredFiles: ['apps/new-app/src/generated.json'],
      inputsOf: (project) =>
        new Set(project === 'new-app' ? [] : INPUTS[project]),
      baseProjects: PROJECTS,
      headProjects: head,
    });
    assert.deepEqual(reasons, {
      pacetrainer: 'reads none of the changed files',
      'new-app': 'apps/new-app/src/generated.json was deleted from it',
    });
  });

  void it("keeps Nx's verdict where the base's project graph could not be read", () => {
    const { selected } = selectReleaseAffected({
      candidates: Object.keys(INPUTS),
      changedFiles: [],
      deletedFiles: ['apps/pacetrainer/src/old.ts'],
      inputsOf: (project) => new Set(INPUTS[project]),
      baseProjects: undefined,
    });
    assert.deepEqual(selected, Object.keys(INPUTS));
  });

  void it('says which deletion a candidate was kept for', () => {
    const { reasons } = selectReleaseAffected({
      candidates: ['rollapolla-analog', 'pacetrainer'],
      changedFiles: [],
      deletedFiles: ['libs/shared/legal/src/old.ts'],
      inputsOf: (project) => new Set(INPUTS[project]),
      baseProjects: PROJECTS,
    });
    assert.deepEqual(reasons, {
      'rollapolla-analog':
        'depends on shared-legal, where libs/shared/legal/src/old.ts was deleted',
      pacetrainer: 'reads none of the changed files',
    });
  });

  void it('selects nothing without candidates', () => {
    const { selected } = selectReleaseAffected({
      candidates: [],
      changedFiles: ['apps/pacetrainer/src/main.ts'],
      deletedFiles: [],
      inputsOf: () => {
        throw new Error('no candidate to read');
      },
    });
    assert.deepEqual(selected, []);
  });

  void it('says why each candidate was kept or dropped', () => {
    const { reasons } = selectReleaseAffected({
      candidates: ['pacetrainer', 'rollapolla-analog'],
      changedFiles: ['firebase.pacetrainer.json', '.oxlintrc.json'],
      deletedFiles: [],
      inputsOf: (project) => new Set(INPUTS[project]),
    });
    assert.deepEqual(reasons, {
      pacetrainer: 'reads firebase.pacetrainer.json',
      'rollapolla-analog': 'reads none of the changed files',
    });
  });
});

void describe('ownerRoot', () => {
  const roots = ['.', 'tools', 'tools/federation', 'libs/a'];

  void it('takes the longest root holding the file', () => {
    assert.equal(ownerRoot('tools/federation/x.js', roots), 'tools/federation');
    assert.equal(ownerRoot('tools/ci/x.mjs', roots), 'tools');
    assert.equal(ownerRoot('libs/a/src/x.ts', roots), 'libs/a');
  });

  // The root project would own every file.
  void it('finds none for a file outside every project but the root one', () => {
    assert.equal(ownerRoot('package.json', roots), undefined);
    assert.equal(ownerRoot('docs/x.md', roots), undefined);
  });

  void it('matches a root only up to a slash', () => {
    assert.equal(ownerRoot('libs/ab/x.ts', roots), undefined);
    assert.equal(ownerRoot('libs/a', roots), undefined);
  });
});

const TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    paths: { '@wolsok/a': ['./libs/a/src/index.ts'] },
  },
};

function withPaths(paths, target = 'ES2022') {
  return { compilerOptions: { target, paths } };
}

/** The files at the base or the head, as the CLI reads them from git. */
const FILES = new Set([
  'libs/a/src/index.ts',
  'libs/a/src/main.ts',
  'libs/b/src/index.ts',
]);
const isFile = (path) => FILES.has(path);

void describe('tsconfigBaseChanges', () => {
  void it('counts a new alias as the files it points to', () => {
    const after = withPaths({
      '@wolsok/a': ['./libs/a/src/index.ts'],
      '@wolsok/b': ['./libs/b/src/index.ts'],
    });
    assert.deepEqual(tsconfigBaseChanges(TSCONFIG, after, isFile), [
      'libs/b/src/index.ts',
    ]);
  });

  void it('counts a retargeted or removed alias by its old and new files', () => {
    const retargeted = withPaths({ '@wolsok/a': ['./libs/a/src/main.ts'] });
    assert.deepEqual(tsconfigBaseChanges(TSCONFIG, retargeted, isFile), [
      'libs/a/src/index.ts',
      'libs/a/src/main.ts',
    ]);
    assert.deepEqual(tsconfigBaseChanges(TSCONFIG, withPaths({}), isFile), [
      'libs/a/src/index.ts',
    ]);
  });

  // A wildcard target matches no input file literally, so the change counts
  // as the base itself, which keeps Nx's verdict.
  void it('counts a changed wildcard alias or target as the file itself', () => {
    const withWildcard = withPaths({
      ...TSCONFIG.compilerOptions.paths,
      '@wolsok/*': ['./libs/*/src/index.ts'],
    });
    const cases = {
      'wildcard alias added': [TSCONFIG, withWildcard],
      'wildcard alias removed': [withWildcard, TSCONFIG],
      'wildcard alias retargeted': [
        withWildcard,
        withPaths({
          ...TSCONFIG.compilerOptions.paths,
          '@wolsok/*': ['./libs/*/index.ts'],
        }),
      ],
      'literal alias retargeted to a wildcard': [
        TSCONFIG,
        withPaths({ '@wolsok/a': ['./libs/a/src/*'] }),
      ],
    };
    for (const [name, [before, after]] of Object.entries(cases)) {
      assert.deepEqual(
        tsconfigBaseChanges(before, after, isFile),
        ['tsconfig.base.json'],
        name
      );
    }
  });

  void it('counts a non-normalised target as the file it names', () => {
    const after = withPaths({
      '@wolsok/a': ['./libs/a/src/index.ts'],
      '@wolsok/b': ['./libs/a/../b/src/./index.ts'],
    });
    assert.deepEqual(tsconfigBaseChanges(TSCONFIG, after, isFile), [
      'libs/b/src/index.ts',
    ]);
  });

  // A target naming a directory (TypeScript resolves it to its `index.ts`),
  // a path outside the workspace or one that exists nowhere matches no input
  // file, so the change counts as the base itself, which keeps Nx's verdict.
  void it('counts a target that names no file as the file itself', () => {
    const cases = {
      directory: './libs/b/src',
      'directory with a trailing slash': './libs/b/src/',
      'outside the workspace': '../elsewhere/src/index.ts',
      'missing on both sides': './libs/c/src/index.ts',
    };
    for (const [name, target] of Object.entries(cases)) {
      const after = withPaths({
        '@wolsok/a': ['./libs/a/src/index.ts'],
        '@wolsok/b': [target],
      });
      assert.deepEqual(
        tsconfigBaseChanges(TSCONFIG, after, isFile),
        ['tsconfig.base.json'],
        name
      );
    }
  });

  void it('counts any other change as the file itself', () => {
    const retarget = withPaths(TSCONFIG.compilerOptions.paths, 'ES2024');
    assert.deepEqual(tsconfigBaseChanges(TSCONFIG, retarget, isFile), [
      'tsconfig.base.json',
    ]);
  });
});

void describe('gitignoreChanges', () => {
  const NOTHING = { changedFiles: [], deletedFiles: [] };

  void it('counts nothing when the ignored files stay the same', () => {
    assert.deepEqual(gitignoreChanges([], []), NOTHING);
    assert.deepEqual(
      gitignoreChanges(['.cursor/rules/a.mdc'], ['.cursor/rules/a.mdc']),
      NOTHING
    );
  });

  // At the head, where Nx reads the inputs, a newly ignored file is gone from
  // every input set, as a deleted file is.
  void it('counts a newly ignored file as deleted', () => {
    assert.deepEqual(
      gitignoreChanges(
        ['.cursor/rules/a.mdc'],
        ['.cursor/rules/a.mdc', 'libs/a/README.md']
      ),
      { changedFiles: [], deletedFiles: ['libs/a/README.md'] }
    );
  });

  void it('counts a file no longer ignored as changed', () => {
    assert.deepEqual(gitignoreChanges(['libs/b/LICENSE'], []), {
      changedFiles: ['libs/b/LICENSE'],
      deletedFiles: [],
    });
  });

  void it('lists each file once, sorted', () => {
    assert.deepEqual(
      gitignoreChanges(
        ['libs/b/x.md', 'libs/a/x.md', 'libs/b/x.md'],
        ['libs/d/y.md', 'libs/c/y.md', 'libs/d/y.md']
      ),
      {
        changedFiles: ['libs/a/x.md', 'libs/b/x.md'],
        deletedFiles: ['libs/c/y.md', 'libs/d/y.md'],
      }
    );
  });
});

void describe('keepsNxVerdict', () => {
  void it('holds for the npm files, nx.json and the root tsconfigs', () => {
    for (const file of [
      'package.json',
      'package-lock.json',
      'nx.json',
      'tsconfig.base.json',
      'tsconfig.cdk.json',
    ]) {
      assert.equal(keepsNxVerdict(file), true, file);
    }
    for (const file of [
      'apps/x/tsconfig.json',
      'apps/x/nx.json',
      'apps/x/package.json',
      '.oxlintrc.json',
    ]) {
      assert.equal(keepsNxVerdict(file), false, file);
    }
  });
});

void describe('isVersionBumpOnly', () => {
  const before = { name: '@wolsok/thanos', version: '1.0.0', dependencies: {} };

  void it('holds for a change of the version alone', () => {
    assert.equal(
      isVersionBumpOnly(before, { ...before, version: '1.0.1' }),
      true
    );
  });

  void it('fails for any other change', () => {
    const withDependency = {
      ...before,
      version: '1.0.1',
      dependencies: { tslib: '^2.3.0' },
    };
    assert.equal(isVersionBumpOnly(before, withDependency), false);
    assert.equal(isVersionBumpOnly(before, { ...before }), false);
  });
});

function runScript(...args) {
  return runScriptIn(ROOT, ...args);
}

function runScriptIn(root, ...args) {
  return execFileSync('node', [join(root, SCRIPT_PATH), ...args], {
    cwd: root,
    encoding: 'utf8',
    // No Nx daemon outlives a throwaway worktree.
    env: { ...process.env, NX_DAEMON: 'false' },
    stdio: ['ignore', 'pipe', 'ignore'],
  })
    .split('\n')
    .filter((line) => line !== '');
}

function git(args, input, env = {}) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    input,
    env: {
      ...process.env,
      ...env,
      GIT_AUTHOR_NAME: 'release-affected test',
      GIT_AUTHOR_EMAIL: 'release-affected@localhost',
      GIT_COMMITTER_NAME: 'release-affected test',
      GIT_COMMITTER_EMAIL: 'release-affected@localhost',
      // A worktree needs the paths only: never fetch Git LFS content.
      GIT_LFS_SKIP_SMUDGE: '1',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

/**
 * A commit on top of HEAD whose tree differs only in the root `.gitignore`,
 * which gains `pattern`: written to the object store, never checked out.
 */
function commitAddingToGitignore(pattern) {
  const gitignore = `${git(['show', 'HEAD:.gitignore'])}${pattern}\n`;
  const blob = git(['hash-object', '-w', '--stdin'], gitignore).trim();
  const entries = git(['ls-tree', 'HEAD']);
  const changed = entries.replace(
    /^(100644 blob )[0-9a-f]+(\t\.gitignore)$/m,
    `$1${blob}$2`
  );
  assert.notEqual(changed, entries, 'HEAD has no root .gitignore to change');
  const tree = git(['mktree'], changed).trim();
  return git([
    'commit-tree',
    '--no-gpg-sign',
    tree,
    '-p',
    'HEAD',
    '-m',
    'test: change the root .gitignore only',
  ]).trim();
}

/**
 * A commit on top of HEAD whose tree lacks the folder `dir`, and differs in
 * nothing else: built in an index of its own, never checked out.
 */
function commitRemoving(dir) {
  const scratch = mkdtempSync(join(tmpdir(), 'release-affected-index-'));
  const env = { GIT_INDEX_FILE: join(scratch, 'index') };
  try {
    git(['read-tree', 'HEAD'], undefined, env);
    git(['rm', '-r', '-q', '--cached', dir], undefined, env);
    const tree = git(['write-tree'], undefined, env).trim();
    return git([
      'commit-tree',
      '--no-gpg-sign',
      tree,
      '-p',
      'HEAD',
      '-m',
      `test: remove ${dir}`,
    ]).trim();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Hands `run` the script on `HEAD..commit`, run in a worktree of the commit:
 * CI reads the inputs at the head, where Nx leaves out what it ignores. The
 * worktree runs the script under test.
 */
function atCommit(commit, run) {
  return withWorktree(commit, async (worktree) => {
    copyFileSync(SCRIPT, join(worktree, SCRIPT_PATH));
    return run((...args) =>
      runScriptIn(worktree, `--base=${commit}~1`, `--head=${commit}`, ...args)
    );
  });
}

async function taskInputFiles(task) {
  return (await nxJson(['show', 'target', 'inputs', task])).files;
}

const NON_CDK = '--exclude=tag:cdk,tag:published,tag:type:android';

void describe('release-affected on the workspace', () => {
  // The workspace's oxlint rules reach every project through the implicit edge
  // @nx/oxlint adds to their project; they ship in nothing (#3015). The
  // selection is a union over the changed files, so one case covers them all.
  const LINT_ONLY_CHANGES = [
    '.oxlintrc.json',
    'eslint.config.mjs',
    [
      'tools/oxlint/workspace-rules.mjs',
      'tools/oxlint/workspace-rules.spec.mjs',
      'tools/oxlint/project.json',
    ].join(','),
  ];
  for (const file of LINT_ONLY_CHANGES) {
    void it(`deploys and publishes nothing for ${file}`, () => {
      assert.deepEqual(runScript(`--files=${file}`, '--target=deploy'), []);
      assert.deepEqual(
        runScript(
          `--files=${file}`,
          '--target=build',
          '--projects=tag:published'
        ),
        []
      );
    });
  }

  // Kept out of releases, the rules still rerun every project's lint. Their
  // project's empty named inputs feed none of its own targets either, so each
  // of them must name its files.
  void it('still lints every project with the workspace rules', async () => {
    const rules = 'tools/oxlint/workspace-rules.mjs';
    for (const task of ['pacetrainer:lint', 'bacteria-game-remote-cdk:lint']) {
      assert.ok(
        (await taskInputFiles(task)).includes(rules),
        `${task} misses ${rules}`
      );
    }
    const ownTargets = Object.keys(
      JSON.parse(
        execFileSync(
          'npx',
          ['nx', 'show', 'project', 'oxlint-workspace-rules', '--json'],
          { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
        )
      ).targets
    );
    assert.ok(ownTargets.length > 0);
    for (const target of ownTargets) {
      const task = `oxlint-workspace-rules:${target}`;
      const inputs = await taskInputFiles(task);
      for (const file of [rules, 'tools/oxlint/workspace-rules.spec.mjs']) {
        assert.ok(inputs.includes(file), `${task} misses ${file}`);
      }
    }
  });

  // See `gitignoreChanges` (#3321).
  void it('deploys and publishes nothing for a .gitignore pattern ignoring no tracked file', async () => {
    await atCommit(commitAddingToGitignore('graphify-out/'), (runAtHead) => {
      assert.deepEqual(runAtHead('--target=deploy'), []);
      assert.deepEqual(
        runAtHead('--target=build', '--projects=tag:published'),
        []
      );
    });
  });

  void it('publishes the package whose files a .gitignore change ignores', async () => {
    const head = commitAddingToGitignore('/libs/public/spa-cdk-stack/*.md');
    await atCommit(head, (runAtHead) => {
      assert.deepEqual(
        runAtHead('--target=build', '--projects=tag:published'),
        ['spa-cdk-stack']
      );
    });
  });

  void it('deploys an app whose root Firebase config changed', () => {
    assert.deepEqual(
      runScript(
        '--files=firebase.pacetrainer.json',
        '--target=deploy',
        NON_CDK
      ),
      ['pacetrainer']
    );
  });

  // Nx folds no dependency's inputs into a task's, so the selection reads the
  // inputs of every task a deploy runs: the game's deploy runs its Angular
  // build first, and each of its libraries' builds.
  void it('reads the inputs of the tasks a deploy depends on', async () => {
    const tasks = (await tasksOf('bacteria-game-remote', 'deploy')).map(
      // The configuration suffix follows each project's settings, not the
      // closure: match on project and target only.
      (task) => task.id.split(':').slice(0, 2).join(':')
    );
    for (const task of [
      'bacteria-game-remote:deploy',
      'bacteria-game-remote:esbuild',
      'feat-shared-bacteria-engine:build',
    ]) {
      assert.ok(tasks.includes(task), `misses ${task}`);
    }
  });

  // A path missing at the head counts as deleted.
  void it('deploys only the app a file was deleted from', () => {
    assert.deepEqual(
      runScript(
        '--files=apps/pacetrainer/src/deleted-by-3054.ts',
        '--target=deploy',
        NON_CDK
      ),
      ['pacetrainer']
    );
  });

  // #3029's deletion beside a lint-only change kept all three packages.
  void it('versions only the package a file was deleted from', () => {
    assert.deepEqual(
      runScript(
        '--files=libs/public/nx-aws-cdk-v2/src/utils/testing.ts,.oxlintrc.json',
        '--target=build',
        '--projects=tag:published'
      ),
      ['nx-aws-cdk-v2']
    );
  });

  // At the head no project lies under the removed root: the graph at the base
  // places its files (#3421).
  void it('deploys only the dependents of a removed lib, and publishes nothing', async () => {
    await atCommit(commitRemoving('libs/shared/legal'), (runAtHead) => {
      // angular-examples deploys its Firestore rules (#3422) and imports the
      // lib for its legal pages, so it counts among the dependents.
      assert.deepEqual(runAtHead('--target=deploy', NON_CDK).sort(), [
        'angular-examples',
        'bacteria-game-remote',
        'rollapolla-analog',
      ]);
      assert.deepEqual(
        runAtHead('--target=build', '--projects=tag:published'),
        []
      );
    });
  });

  void it('deploys an app whose own source changed, and only it', () => {
    assert.deepEqual(
      runScript(
        '--files=apps/pacetrainer/src/main.ts',
        '--target=deploy',
        NON_CDK
      ),
      ['pacetrainer']
    );
  });
});

function stepsOf(workflow) {
  return readFileSync(join(ROOT, '.github', 'workflows', workflow), 'utf8')
    .split(/\n(?=\s+- (?:name|uses|run):)/)
    .slice(1);
}

void describe('deploy.yml', () => {
  const steps = stepsOf('deploy.yml');

  void it('releases exactly the selected projects, never through nx affected', () => {
    const releasing = steps.filter((step) =>
      /nx (run-many|release publish)/.test(step)
    );
    assert.equal(releasing.length, 3);
    for (const step of releasing) {
      assert.match(step, /--projects="\$RELEASE_PROJECTS"/);
    }
    assert.ok(steps.every((step) => !/nx affected/.test(step)));
  });

  // Without pipefail, a pipe would turn a failing selection into an empty one.
  void it('never pipes the selection, which would hide its failure', () => {
    const piped = steps.filter((step) =>
      /release-affected\.mjs[^\n]*\|/.test(step)
    );
    assert.deepEqual(piped, []);
  });

  // An empty --projects can mean every project; such a leg skips instead.
  void it('skips every releasing step when the selection is empty', () => {
    const unguarded = steps
      .filter((step) => step.includes('--projects="$RELEASE_PROJECTS"'))
      .filter((step) => !step.includes("env.RELEASE_PROJECTS != ''"));
    assert.deepEqual(unguarded, []);
  });
});

// nx release counts every target's inputs too, so on its own it bumped, and
// the npm leg published, every package on a lint-only commit (#3020).
void describe('release.yml', () => {
  const version = stepsOf('release.yml').find((step) =>
    step.includes('name: Version')
  );

  void it('versions only the packages whose build reads a change of this release', () => {
    assert.match(
      version,
      /release-affected\.mjs --base="v\$\(node -p "require\('\.\/version\.json'\)\.version"\)" --head=HEAD --target=build --projects='tag:published'/
    );
    assert.match(version, /npx nx release version --projects="\$packages"/);
    assert.doesNotMatch(version, /npx nx release version\s*\n/);
  });

  // Up to the substitution's end, so a pipe on a continuation line counts.
  void it('never pipes the selection, which would hide its failure', () => {
    assert.doesNotMatch(version, /release-affected\.mjs[^)]*\|/);
    assert.match(version, /packages=\$\(paste -sd, - <<< "\$selected"\)/);
  });

  // nx release reads each commit's files; for a package without a release
  // tag it walks the whole history, which a treeless clone fetches tree by
  // tree until the job times out (#3265).
  void it('checks out the history with its trees for nx release', () => {
    const checkout = stepsOf('release.yml').find((step) =>
      step.includes("name: 'Checkout the validated commit'")
    );
    assert.ok(checkout, 'no checkout of the validated commit');
    assert.match(checkout, /fetch-depth: 0/);
    assert.match(checkout, /filter: blob:none/);
    assert.doesNotMatch(checkout, /filter: tree:0/);
  });

  // An empty --projects can mean every package.
  void it('skips nx release version when the selection is empty', () => {
    assert.match(
      version,
      /if \[\[ -n "\$packages" \]\]; then\s+npx nx release version --projects="\$packages"/
    );
  });
});
