// Fails when CI would skip a task that a change reaches only through a task
// it depends on (#3523). Two ways to close a gap: name the files as an input
// of the task, or declare the dependency's output (`dependentTasksOutputFiles`).
// A file that no target names as an input stays unseen here.
//
// A gap comes from a target's inputs and `dependsOn`, from the servers a
// Playwright config names, or from an import that makes one project depend on
// another. No input of `tools:test` matches all of these files, so CI runs
// this test on every run, outside Nx.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { affectedGaps } from './affected-gaps.mjs';
import { explainTasks } from './release-affected.mjs';
import {
  assertRunsOnEveryCiRun,
  ciTargets,
  trackedFilesOfNx,
} from './workspace-projects.mjs';

/**
 * What writes the version file of `angular-examples`. Only the app's builds
 * need to run for a change here (`cdk-deployed-version` of nx.json): they fail
 * on a broken file, and no other task checks its content.
 */
const VERSION_SOURCE = /^(tools\/version-handling\/|version\.json$)/;
const VERSION_CHECKING_TASK = /^angular-examples:build/;

const E2E_SPEC_TASK = /^e2e-ci--/;

/** Whether the gap is kept on purpose. */
function isAccepted({ task, files }) {
  return (
    !VERSION_CHECKING_TASK.test(task) &&
    files.every((file) => VERSION_SOURCE.test(file))
  );
}

function runsInCi(targets) {
  return (target) => targets.includes(target) || E2E_SPEC_TASK.test(target);
}

/** A graph of `app:test`, which depends on `lib:build`. */
const TASK_GRAPH = {
  tasks: {
    'app:test:ci': { target: { project: 'app', target: 'test' } },
    'lib:build': { target: { project: 'lib', target: 'build' } },
  },
  dependencies: { 'app:test:ci': [{ id: 'lib:build' }], 'lib:build': [] },
};

const reads = (file) => ({ kind: 'input-file', file });

function gapsOf(testReasons) {
  return affectedGaps(
    TASK_GRAPH,
    {
      affected: {
        'app:test:ci': testReasons,
        'lib:build': [reads('lib/a.ts'), reads('lib/b.ts')],
      },
      upstream: {},
    },
    (target) => target === 'test'
  );
}

void describe('affectedGaps', () => {
  void it('names the files only the dependency reads', () => {
    assert.deepEqual(gapsOf([reads('app/a.ts'), reads('lib/a.ts')]), [
      { task: 'app:test', producer: 'lib:build', files: ['lib/b.ts'] },
    ]);
  });

  void it('finds none where the task reads them itself', () => {
    assert.deepEqual(gapsOf([reads('lib/a.ts'), reads('lib/b.ts')]), []);
  });

  void it("finds none where the task declares the dependency's output", () => {
    assert.deepEqual(
      gapsOf([{ kind: 'dependent-output', producer: 'lib:build' }]),
      []
    );
  });
});

void describe('affectedGaps through a declared output', () => {
  // app:test declares the output of lib:build, which declares no output of
  // gen:write: a change to what gen:write reads selects neither of them.
  const chain = {
    tasks: {
      ...TASK_GRAPH.tasks,
      'gen:write': { target: { project: 'gen', target: 'write' } },
    },
    dependencies: {
      ...TASK_GRAPH.dependencies,
      'lib:build': [{ id: 'gen:write' }],
      'gen:write': [],
    },
  };
  const gapsWith = (buildReasons) =>
    affectedGaps(
      chain,
      {
        affected: {
          'app:test:ci': [{ kind: 'dependent-output', producer: 'lib:build' }],
          'lib:build': buildReasons,
          'gen:write': [reads('gen/template.ts')],
        },
        upstream: {},
      },
      (target) => target === 'test'
    );

  void it('names the files a producer does not declare in turn', () => {
    assert.deepEqual(gapsWith([]), [
      { task: 'app:test', producer: 'gen:write', files: ['gen/template.ts'] },
    ]);
  });

  void it('finds none where every step declares the output', () => {
    assert.deepEqual(
      gapsWith([{ kind: 'dependent-output', producer: 'gen:write' }]),
      []
    );
  });
});

void describe('the tasks of CI', () => {
  void it('are selected for every file their dependencies read', async () => {
    const targets = ciTargets();
    const { taskGraph, explanation } = await explainTasks(
      [`--targets=${targets.join(',')}`, '--configuration=ci'],
      trackedFilesOfNx()
    );
    const gaps = affectedGaps(taskGraph, explanation, runsInCi(targets));

    assert.ok(
      gaps.some(isAccepted),
      'found no gap at all, not even the accepted one: does the check still read anything?'
    );
    assert.deepEqual(
      gaps
        .filter((gap) => !isAccepted(gap))
        .map(
          ({ task, producer, files }) =>
            `${task} misses ${files.length} file(s) of ${producer}, such as ${files[0]}`
        ),
      []
    );
  });

  void it('are checked on every CI run', () => {
    assertRunsOnEveryCiRun(
      '- name: No task is skipped for a change that reaches it',
      'node --test tools/ci/affected-gaps.test.mjs'
    );
  });
});
