import { TestBed } from '@angular/core/testing';
import {
  type FakeDoc,
  FakeFirebase,
  provideFakeGameCloud,
  settleSnapshots,
  timestampAt,
} from '@wolsok/feat-bacteria-cloud/testing';
import type { CommandResult } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { AdminCommandsService } from '../commands/admin-commands.service';
import { OverviewComponent } from './overview.component';

type Send = AdminCommandsService['send'];

/** A fake of `AdminCommandsService.send`, typed as the real one. */
function fakeSend(result: CommandResult) {
  return jest.fn<ReturnType<Send>, Parameters<Send>>(async () => result);
}

const REFUSED: CommandResult = { ok: false, error: 'not-admin' };

const NOON = Date.UTC(2026, 9, 25, 12);

async function render(now: FakeDoc | undefined, send = fakeSend({ ok: true })) {
  const fake = new FakeFirebase({
    docs: now === undefined ? {} : { 'adminStats/now': now },
  });
  TestBed.configureTestingModule({
    providers: [
      provideFakeGameCloud({ firebase: fake.connection() }),
      { provide: AdminCommandsService, useValue: { send } },
    ],
  });
  const fixture = TestBed.createComponent(OverviewComponent);
  fixture.detectChanges();
  await settleSnapshots();
  fixture.detectChanges();
  return {
    fixture,
    send,
    text: () => fixture.nativeElement.textContent,
  };
}

function button(
  fixture: { nativeElement: HTMLElement },
  label: string
): HTMLButtonElement {
  return [...fixture.nativeElement.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label)
  ) as HTMLButtonElement;
}

describe('OverviewComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('shows the figures and the usage history', async () => {
    const { text } = await render({
      accounts: 1234,
      online: 7,
      entries: { xp: 3 },
      at: timestampAt(NOON),
    });
    expect(text()).toContain('Accounts');
    expect(text()).toContain('1,234');
    expect(text()).toContain('Online now');
    expect(text()).toContain('xp');
    expect(text()).toContain('Usage history');
  });

  it('asks for a refresh when there are no statistics yet', async () => {
    const { fixture, send, text } = await render(undefined);
    expect(text()).toContain('No statistics yet');

    button(fixture, 'Refresh').click();
    await fixture.whenStable();

    expect(send).toHaveBeenCalledWith({
      type: 'stats.refresh',
      target: null,
      reason: '',
      args: {},
    });
  });

  it('shows a refused refresh', async () => {
    const { fixture, text } = await render(undefined, fakeSend(REFUSED));
    button(fixture, 'Refresh').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text()).toContain('The server refused: not-admin');
  });

  it('recounts the accounts, then refreshes to show the total', async () => {
    const { fixture, send } = await render(undefined);
    button(fixture, 'Recount accounts').click();
    await fixture.whenStable();

    expect(send.mock.calls.map(([command]) => command.type)).toEqual([
      'stats.recount',
      'stats.refresh',
    ]);
  });

  it('mirrors the friend lists for the online status', async () => {
    const { fixture, send } = await render(undefined);
    button(fixture, 'Mirror friend lists').click();
    await fixture.whenStable();

    expect(send.mock.calls.map(([command]) => command.type)).toEqual([
      'presence.backfill',
    ]);
  });

  it('does not refresh after a refused recount', async () => {
    const send = fakeSend(REFUSED);
    const { fixture, text } = await render(undefined, send);
    button(fixture, 'Recount accounts').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'stats.recount' })
    );
    expect(text()).toContain('The server refused: not-admin');
  });
});
