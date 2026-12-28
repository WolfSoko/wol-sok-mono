import type { FakeGl } from './fake-gl';

/** The values a uniform was set to on a fake context, in order. */
export function uniformCalls(
  fake: FakeGl,
  setter: string,
  uniform: string
): unknown[][] {
  return (fake.calls.get(setter) ?? [])
    .filter(([location]) => (location as { name: string }).name === uniform)
    .map(([, ...values]) => values);
}
