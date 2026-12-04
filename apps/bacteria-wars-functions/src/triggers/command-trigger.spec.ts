import type { CommandResult } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { logger } from 'firebase-functions/logger';
import { commandTrigger } from './command-trigger';

jest.mock('firebase-functions/logger', () => ({
  logger: { info: jest.fn(), error: jest.fn() },
}));

/** The part of a created command document's event `commandTrigger` reads. */
interface CommandEvent {
  params: { id: string };
  authType: string;
  authId?: string;
  data?: { data: () => Record<string, unknown> | undefined };
}

const command = { uid: 'ada', type: 'feature' };

function event(overrides: Partial<CommandEvent> = {}): CommandEvent {
  return {
    params: { id: 'c1' },
    authType: 'unknown',
    authId: 'ada',
    data: { data: () => command },
    ...overrides,
  };
}

/** A command trigger on `tests/{id}`, run with `answer` (or its throw). */
function triggerOf(
  answer: CommandResult | null | Error,
  logEvery?: boolean
): {
  run: jest.Mock;
  fire: (event: CommandEvent) => Promise<unknown>;
  retry: boolean | undefined;
} {
  const run = jest.fn(async () => {
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });
  const trigger = commandTrigger(
    { document: 'tests/{id}' },
    { label: 'Test command', logEvery },
    run
  ) as unknown as {
    run: (event: CommandEvent) => Promise<unknown>;
    __endpoint: { eventTrigger?: { retry?: boolean } };
  };
  return {
    run,
    fire: (e) => trigger.run(e),
    retry: trigger.__endpoint.eventTrigger?.retry,
  };
}

describe('commandTrigger', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs the command with its id, data and writer', async () => {
    const { run, fire } = triggerOf({ ok: true });
    await fire(event());
    expect(run).toHaveBeenCalledWith('c1', command, 'ada');
  });

  it('runs without a writer for an unauthenticated write', async () => {
    const { run, fire } = triggerOf({ ok: true });
    await fire(event({ authType: 'unauthenticated', authId: 'ada' }));
    expect(run).toHaveBeenCalledWith('c1', command, undefined);
  });

  it('runs nothing for a document without data', async () => {
    const { run, fire } = triggerOf({ ok: true });
    await fire(event({ data: undefined }));
    await fire(event({ data: { data: () => undefined } }));
    expect(run).not.toHaveBeenCalled();
  });

  it('logs a refused command, and nothing for an accepted or unanswered one', async () => {
    const refused: CommandResult = { ok: false, error: 'not-writer' };
    await triggerOf(refused).fire(event());
    expect(logger.info).toHaveBeenCalledWith('Test command refused', {
      id: 'c1',
      result: refused,
    });
    jest.clearAllMocks();
    await triggerOf({ ok: true }).fire(event());
    await triggerOf(null).fire(event());
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('logs every result with logEvery', async () => {
    for (const result of [{ ok: true }, { ok: false, error: 'x' }, null]) {
      jest.clearAllMocks();
      await triggerOf(result, true).fire(event());
      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Test command', {
        id: 'c1',
        result,
      });
    }
  });

  it('throws a failed command on', async () => {
    const failure = new Error('boom');
    await expect(triggerOf(failure).fire(event())).rejects.toBe(failure);
  });

  it('never retries', () => {
    expect(triggerOf(null).retry).toBe(false);
  });
});
