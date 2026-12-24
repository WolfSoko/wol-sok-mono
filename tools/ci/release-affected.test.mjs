// Keeps the release from deploying apps whose deploy task reads none of the
// changed files (#2888): Nx counts every target's inputs as affecting, so a
// lint-only root config (`.oxlintrc.json`, `eslint.config.mjs`) made every
// app affected, and so did a change to the root `.gitignore` (#3321).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  gitignoreChanges,
  isVersionBumpOnly,
  filesReadBy,
  keepsNxVerdict,
  nxJson,
  ownerRoot,
  readInputs,
  selectReleaseAffected,
  tsconfigBaseChanges,
  withWorktree,
} from './release-affected.mjs';
import { commitChanging, commitRemoving, textAt } from './test-commits.mjs';
import { assertToolsTestReads } from './workspace-projects.mjs';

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
    headProjects: PROJECTS,
  }).selected;
}

/** `PROJECTS` at a head that no longer holds `removed` under its root. */
function headWithout(removed) {
  const { [removed]: _removed, ...rest } = PROJECTS;
  return rest;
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
      headProjects: {
        ...PROJECTS,
        'shared-legal': { root: 'libs/infra/legal', dependencies: [] },
      },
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
      headProjects: headWithout('shared-legal'),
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
      headProjects: headWithout('tools-federation'),
    });
    assert.deepEqual(reasons, {
      pacetrainer:
        'depends on tools-federation, where tools/federation/project.json was deleted',
      portfolio: 'reads none of the changed files',
    });
  });

  // Nx's own globs name it (#3087): neither the owner nor its dependents
  // count by themselves, so a deleted spec deploys nothing.
  void it('counts a file deleted in a project only for the candidates whose globs match it', () => {
    const source = 'libs/shared/legal/src/old.ts';
    const spec = 'libs/shared/legal/src/old.spec.ts';
    const reading = (deletedFiles) =>
      selectReleaseAffected({
        candidates: ['pacetrainer', 'portfolio', 'shared-legal'],
        changedFiles: [],
        deletedFiles,
        inputsOf: (project) => new Set(project === 'portfolio' ? [source] : []),
        baseProjects: PROJECTS,
        headProjects: PROJECTS,
      }).reasons;
    const none = 'reads none of the changed files';
    assert.deepEqual(reading([spec, source]), {
      pacetrainer: none,
      portfolio: `reads ${source}, which was deleted`,
      'shared-legal': none,
    });
    assert.deepEqual(reading([spec]), {
      pacetrainer: none,
      portfolio: none,
      'shared-legal': none,
    });
  });

  void it('keeps a candidate whose glob matched only deleted files of a project it does not depend on', () => {
    const { selected } = selectReleaseAffected({
      candidates: ['portfolio', 'rollapolla-analog'],
      changedFiles: [],
      deletedFiles: ['tools/version-handling/write.ts'],
      inputsOf: (project) =>
        new Set(
          project === 'portfolio' ? ['tools/version-handling/write.ts'] : []
        ),
      baseProjects: PROJECTS,
      headProjects: PROJECTS,
    });
    assert.deepEqual(selected, ['portfolio']);
  });

  // Nx gives the path to the deeper project, so no glob of the outer matches.
  void it('counts a file deleted from a folder that became a project for its former owner', () => {
    const { reasons } = selectReleaseAffected({
      candidates: ['pacetrainer', 'portfolio', 'shared-legal'],
      changedFiles: [],
      deletedFiles: ['libs/shared/legal/texts/old.ts'],
      inputsOf: () => new Set(),
      baseProjects: PROJECTS,
      headProjects: {
        ...PROJECTS,
        'legal-texts': { root: 'libs/shared/legal/texts', dependencies: [] },
      },
    });
    assert.deepEqual(reasons, {
      pacetrainer: 'reads none of the changed files',
      portfolio:
        'depends on shared-legal, where libs/shared/legal/texts/old.ts was deleted',
      'shared-legal': 'libs/shared/legal/texts/old.ts was deleted from it',
    });
  });

  void it('counts a deletion by the base graph where the graph at the head could not be read', () => {
    const { selected } = selectReleaseAffected({
      candidates: Object.keys(INPUTS),
      changedFiles: [],
      deletedFiles: ['libs/shared/legal/src/old.ts'],
      inputsOf: (project) => new Set(INPUTS[project]),
      baseProjects: PROJECTS,
      headProjects: undefined,
    });
    assert.deepEqual(selected, ['rollapolla-analog', 'portfolio']);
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
        new Set(
          project === 'new-app'
            ? ['apps/new-app/src/generated.json']
            : INPUTS[project]
        ),
      baseProjects: PROJECTS,
      headProjects: head,
    });
    assert.deepEqual(reasons, {
      pacetrainer: 'reads none of the changed files',
      'new-app': 'reads apps/new-app/src/generated.json, which was deleted',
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

void describe('filesReadBy', () => {
  const task = (project, target) => ({ target: { project, target } });
  const TASK_GRAPH = {
    tasks: {
      'app:deploy': task('app', 'deploy'),
      'app:build:production': task('app', 'build'),
      'app:version': task('app', 'version'),
      'other:deploy': task('other', 'deploy'),
    },
    dependencies: {
      'app:deploy': ['app:build:production'],
      'app:build:production': ['app:version'],
      'app:version': [],
      'other:deploy': [],
    },
    continuousDependencies: {},
  };
  const reads = (file) => ({ kind: 'input-file', file, pattern: file });
  const filesOf = (affected, upstream = {}, graph = TASK_GRAPH) => {
    const files = filesReadBy(graph, 'deploy', { affected, upstream });
    return { app: [...files('app')], other: [...files('other')] };
  };

  void it('collects the files of a task and of every task it depends on', () => {
    assert.deepEqual(
      filesOf(
        {
          'app:deploy': [reads('firebase.json')],
          'app:version': [reads('version.ts')],
          'stranger:build': [reads('stranger.ts')],
        },
        { 'app:build:production': [reads('main.ts')] }
      ),
      { app: ['firebase.json', 'main.ts', 'version.ts'], other: [] }
    );
  });

  void it('follows continuous dependencies', () => {
    const graph = {
      ...TASK_GRAPH,
      continuousDependencies: { 'other:deploy': ['app:version'] },
    };
    assert.deepEqual(filesOf({ 'app:version': [reads('v.ts')] }, {}, graph), {
      app: ['v.ts'],
      other: ['v.ts'],
    });
  });

  void it('reads the dependencies as Nx 24 writes them', () => {
    const dependencies = Object.fromEntries(
      Object.entries(TASK_GRAPH.dependencies).map(([id, ids]) => [
        id,
        ids.map((dependency) => ({ id: dependency })),
      ])
    );
    const graph = { ...TASK_GRAPH, dependencies };
    assert.deepEqual(filesOf({ 'app:version': [reads('v.ts')] }, {}, graph), {
      app: ['v.ts'],
      other: [],
    });
  });

  // It throws at once, where `readInputs` turns it into Nx's verdict.
  void it('refuses a task graph it does not know', () => {
    const dependencies = {
      ...TASK_GRAPH.dependencies,
      'app:deploy': [{ task: 'app:build:production' }],
    };
    assert.throws(
      () =>
        filesReadBy({ ...TASK_GRAPH, dependencies }, 'deploy', {
          affected: {},
          upstream: {},
        }),
      /unexpected dependencies of app:deploy/
    );
  });

  void it('matches a task whatever its configuration', () => {
    assert.deepEqual(filesOf({ 'app:build': [reads('main.ts')] }).app, [
      'main.ts',
    ]);
  });

  // The script has rules of its own for a deleted project.json and for npm.
  void it('counts no reason but a matched input', () => {
    assert.deepEqual(
      filesOf({
        'app:deploy': [
          { kind: 'deleted-project-configuration', file: 'a/project.json' },
          { kind: 'project-configuration', file: 'b/project.json' },
          { kind: 'npm-package', package: 'x', file: 'package-lock.json' },
          { kind: 'dependent-output', producer: 'app:build' },
        ],
      }),
      { app: [], other: [] }
    );
  });

  void it('refuses an explanation it does not know', () => {
    for (const affected of [
      undefined,
      { 'app:deploy': 'input-file' },
      { 'app:deploy': [{ kind: 'input-files', files: ['a'] }] },
      { 'app:deploy': [{ kind: 'input-file' }] },
    ]) {
      assert.throws(() => filesOf(affected), /unexpected explanation/);
    }
  });

  void it('refuses a task graph without the task of a project', () => {
    const files = filesReadBy(TASK_GRAPH, 'deploy', {
      affected: {},
      upstream: {},
    });
    assert.equal(files('missing'), undefined);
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

/**
 * A commit on top of HEAD whose tree differs only in the root `.gitignore`,
 * which gains `pattern`.
 */
function commitAddingToGitignore(pattern) {
  return commitChanging(
    { '.gitignore': `${textAt('HEAD', '.gitignore')}${pattern}\n` },
    'test: change the root .gitignore only'
  );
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

/** The selection among `candidates` for one file the range deletes. */
async function selectForDeleted(file, candidates) {
  const projects = {
    tools: { root: 'tools', dependencies: [] },
  };
  return selectReleaseAffected({
    candidates,
    changedFiles: [],
    deletedFiles: [file],
    inputsOf: await readInputs(candidates, 'deploy', [file]),
    baseProjects: projects,
    headProjects: projects,
  });
}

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

  // Nx leaves an ignored path out before it matches any glob (#3087).
  void it('publishes the package that loses a file the same range ignores', async () => {
    const readme = 'libs/public/spa-cdk-stack/README.md';
    const head = commitChanging(
      {
        '.gitignore': `${textAt('HEAD', '.gitignore')}/${readme}\n`,
        [readme]: null,
      },
      'test: stop tracking a file'
    );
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

  // Nx's selection of `deploy` alone misses a change only a dependency task
  // reads: `angular-examples:generate-version`, which the builds of the CDK
  // stacks run, is the only reader of `tools/version-handling/**`. Deleted as
  // a whole, the folder leaves no file an input could name (#3087).
  void it('deploys the readers of a folder outside their dependencies that a range deletes', async () => {
    const { selected, reasons } = await selectForDeleted(
      'tools/version-handling/write-version-tag.ts',
      ['angular-examples-cdk', 'portfolio-cdk', 'pacetrainer']
    );
    assert.deepEqual(selected, ['angular-examples-cdk', 'portfolio-cdk']);
    assert.equal(reasons.pacetrainer, 'reads none of the changed files');
  });

  void it('deploys and publishes nothing for a deleted spec', () => {
    for (const args of [
      ['--files=libs/shared/legal/src/deleted-by-3087.spec.ts'],
      ['--files=libs/public/ws-thanos/src/deleted-by-3087.spec.ts'],
    ]) {
      assert.deepEqual(runScript(...args, '--target=deploy'), []);
      assert.deepEqual(
        runScript(...args, '--target=build', '--projects=tag:published'),
        []
      );
    }
  });

  // The format of `nx affected --explain` is Nx's: an update changing it
  // fails here, before a release falls back to Nx's verdict.
  void it('reads the files of a deploy and the tasks it depends on from Nx', async () => {
    const files = [
      'apps/bacteria-game-remote/src/main.ts',
      'libs/features/bacteria-engine/src/deleted-by-3087.ts',
      'libs/features/bacteria-engine/src/deleted-by-3087.spec.ts',
      'firebase.bacteria-game-remote.json',
      '.oxlintrc.json',
    ];
    const inputsOf = await readInputs(
      ['bacteria-game-remote'],
      'deploy',
      files
    );
    assert.deepEqual(
      inputsOf('bacteria-game-remote'),
      new Set([
        'apps/bacteria-game-remote/src/main.ts',
        'firebase.bacteria-game-remote.json',
        'libs/features/bacteria-engine/src/deleted-by-3087.ts',
      ])
    );
  });

  // So a Renovate update of Nx runs the test above (`nx affected -t test`).
  void it('is tested on every change of the npm packages', () => {
    assertToolsTestReads(['package.json', 'package-lock.json']);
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
// the npm leg published, every package on a lint-only commit (#3020); and it
// took each bump from every commit since the package's own tag, a feat or fix
// on a root file included (#3421).
void describe('release.yml', () => {
  const version = stepsOf('release.yml').find((step) =>
    step.includes('name: Version')
  );

  void it('selects and bumps over the range of the release', () => {
    assert.match(
      version,
      /range_base="v\$\(node -p "require\('\.\/version\.json'\)\.version"\)"/
    );
    assert.match(
      version,
      /release-affected\.mjs --base="\$range_base" --head=HEAD --target=build --projects='tag:published'/
    );
    assert.match(
      version,
      /release-bumps\.mjs --base="\$range_base" --head=HEAD --projects="\$packages"/
    );
  });

  // A specifier-less nx release version derives each bump from the
  // package's own tag; a specifier applies to every package of the call.
  void it('versions through the bumps only, never nx release version itself', () => {
    assert.doesNotMatch(version, /nx release version/);
    assert.match(
      version,
      /node tools\/release\/version-packages\.mjs "\$\{bump_args\[@\]\}"/
    );
  });

  // Up to the substitution's end, so a pipe on a continuation line counts.
  void it('never pipes the selection or the bumps, which would hide a failure', () => {
    assert.doesNotMatch(version, /release-affected\.mjs[^)]*\|/);
    assert.doesNotMatch(version, /release-bumps\.mjs[^)]*\|/);
    assert.match(version, /packages=\$\(paste -sd, - <<< "\$selected"\)/);
  });

  // nx release reads each commit's files; for a package without a release
  // tag it walks the whole history, which a treeless clone fetches tree by
  // tree until the job times out (#3265). The bumps read each commit's
  // files too.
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
  void it('skips the bumps without packages and the versioning without bumps', () => {
    assert.match(
      version,
      /if \[\[ -n "\$packages" \]\]; then\s+bumps=\$\(node tools\/ci\/release-bumps\.mjs/
    );
    assert.match(
      version,
      /if \[\[ -n "\$bumps" \]\]; then[^]*?node tools\/release\/version-packages\.mjs[^]*?else\s+echo "No npm package to version\."/
    );
  });
});
