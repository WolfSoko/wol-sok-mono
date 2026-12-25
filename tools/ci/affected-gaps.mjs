// Finds the tasks CI would skip although a task they depend on reads the
// changed file (#3523). Nx's task selection picks a task by its own inputs: a
// change that reaches it only through a dependency counts where the task
// declares that dependency's output (`dependentTasksOutputFiles`).
import {
  matchedFiles,
  taskDependencies,
  withoutConfiguration,
} from './release-affected.mjs';

/**
 * The gaps of a task graph: per task and dependency, the files the dependency
 * reads that neither select the task nor reach it through a declared output.
 *
 * @param {object} taskGraph the task graph, as `nx --graph` writes it
 * @param {object} explanation what `nx affected --explain` writes for every
 *   tracked file
 * @param {(target: string) => boolean} isChecked whether tasks of the target
 *   may have no gap
 * @returns {{ task: string, producer: string, files: string[] }[]}
 */
export function affectedGaps(taskGraph, explanation, isChecked) {
  const dependenciesOf = taskDependencies(taskGraph);
  const filesByTask = matchedFiles(explanation);
  const producersOf = declaredProducers(explanation);
  const filesOf = (task) => filesByTask.get(withoutConfiguration(task)) ?? [];

  return Object.keys(taskGraph.tasks)
    .filter((task) => isChecked(taskGraph.tasks[task].target.target))
    .flatMap((task) => {
      const producers = producersOf.get(withoutConfiguration(task)) ?? [];
      const selecting = new Set([
        ...filesOf(task),
        ...withDependencies(producers, dependenciesOf).flatMap((producer) => [
          ...filesOf(producer),
        ]),
      ]);
      return withDependencies(dependenciesOf.get(task), dependenciesOf)
        .map((producer) => ({
          task: withoutConfiguration(task),
          producer: withoutConfiguration(producer),
          files: [...filesOf(producer)].filter((file) => !selecting.has(file)),
        }))
        .filter(({ files }) => files.length > 0);
    });
}

/** The tasks and everything they depend on, each once. */
function withDependencies(tasks, dependenciesOf) {
  const closure = new Set(tasks);
  for (const task of closure) {
    for (const next of dependenciesOf.get(task) ?? []) closure.add(next);
  }
  return [...closure];
}

/** Per task the tasks whose output it declares as an input. */
function declaredProducers({ affected, upstream }) {
  return new Map(
    [...Object.entries(affected), ...Object.entries(upstream)].map(
      ([task, reasons]) => [
        withoutConfiguration(task),
        reasons
          .filter(({ kind }) => kind === 'dependent-output')
          .map(({ producer }) => producer),
      ]
    )
  );
}
