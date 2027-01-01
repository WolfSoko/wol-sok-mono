import { WalkStep } from './ray-walk';

const counted = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

/** What happens in step `index` of `steps`, in one sentence or two. */
export function describeStep(
  steps: readonly WalkStep[],
  index: number
): string {
  const { hit, missed, waiting, triangles, nearest } = steps[index];
  const boxes = counted(hit.length + missed.length, 'box', 'boxes');
  const tested =
    triangles.length > 0
      ? `, tests ${counted(triangles.length, 'triangle', 'triangles')}`
      : '';
  const found =
    nearest === null
      ? 'No hit so far'
      : `Nearest hit ${nearest.toFixed(2)} away`;
  return (
    `Reads a node with ${boxes}, hits ${hit.length}${tested}. ` +
    `${waiting.length} waiting. ${found}.`
  );
}

/** How a walk ended. */
export function describeEnd(steps: readonly WalkStep[]): string {
  const nearest = steps[steps.length - 1]?.nearest ?? null;
  const tests = steps.reduce((sum, step) => sum + step.triangles.length, 0);
  const result =
    nearest === null ? 'hit nothing' : `hit ${nearest.toFixed(2)} away`;
  return (
    `Done after ${counted(steps.length, 'step', 'steps')} and ` +
    `${counted(tests, 'triangle test', 'triangle tests')}: ${result}.`
  );
}
