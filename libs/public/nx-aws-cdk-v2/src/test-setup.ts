import type { ProjectGraph } from '@nx/devkit';

/**
 * The specs run the generators on an empty virtual workspace. From Nx 24,
 * `@nx/jest`'s init generator always computes a project graph, and it takes
 * this repository's, not the tree's: the wrong graph, and seconds of work for
 * each generated app (#3523). They get the empty workspace's graph instead.
 */
jest.mock('@nx/devkit', () => ({
  ...jest.requireActual<typeof import('@nx/devkit')>('@nx/devkit'),
  createProjectGraphAsync: (): Promise<ProjectGraph> =>
    Promise.resolve({ nodes: {}, dependencies: {} }),
}));
