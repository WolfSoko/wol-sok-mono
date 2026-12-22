import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  CommandResult,
  FoundAccounts,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import { AdminCommandsService } from '../commands/admin-commands.service';
import { AdminActionsService } from '../moderation/admin-actions.service';
import { FoundAccountsComponent } from './found-accounts.component';

const FOUND: FoundAccounts = {
  accounts: [
    { uid: 'u1', name: 'Ada', createdAt: Date.UTC(2026, 4, 9), activeAt: null },
    { uid: 'u2', name: 'Adam', createdAt: null, activeAt: null },
  ],
  total: 2,
};

async function render(
  found: FoundAccounts | Error = FOUND,
  result: CommandResult | null = { ok: true }
) {
  const findAccounts = jest.fn(async (_prefix: string) => {
    if (found instanceof Error) {
      throw found;
    }
    return found;
  });
  const deleteAccount = jest.fn(async () => result);
  const deleting = signal<ReadonlySet<string>>(new Set());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AdminCommandsService, useValue: { findAccounts } },
      { provide: AdminActionsService, useValue: { deleteAccount, deleting } },
    ],
  });
  const fixture = TestBed.createComponent(FoundAccountsComponent);
  fixture.componentRef.setInput('search', { prefix: 'Ad' });
  const element: HTMLElement = fixture.nativeElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const deleteFirst = async () => {
    (
      [...element.querySelectorAll('button')].find((button) =>
        button.textContent?.includes('Delete account')
      ) as HTMLButtonElement
    ).click();
    await settle();
  };
  return {
    fixture,
    element,
    findAccounts,
    deleteAccount,
    deleting,
    settle,
    deleteFirst,
  };
}

describe('FoundAccountsComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => jest.restoreAllMocks());

  it('lists the accounts by name and uid, linking to the player', async () => {
    const { element, findAccounts } = await render();
    expect(findAccounts).toHaveBeenCalledWith('Ad');
    expect(element.textContent).toContain('Adam');
    expect(element.textContent).toContain('u2');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/player/u1');
    expect(element.textContent).toMatch(/\/(20)?26/);
    expect(element.textContent).not.toContain('longer start');
  });

  it('tells when there are more than it shows', async () => {
    const { element } = await render({ ...FOUND, total: 70 });
    expect(element.textContent).toContain('2 of 70');
    expect(element.textContent).toContain('longer start');
  });

  it('deletes an account by uid and name, and takes it off the list', async () => {
    const { element, deleteAccount, deleteFirst } = await render();
    await deleteFirst();
    expect(deleteAccount).toHaveBeenCalledWith('u1', 'Ada');
    expect(element.textContent).not.toContain('u1');
    expect(element.textContent).toContain('u2');
  });

  it.each([null, { ok: false, error: 'is-admin' }])(
    'keeps the account on the list when it stays (%j)',
    async (result) => {
      const { element, deleteFirst } = await render(FOUND, result);
      await deleteFirst();
      expect(element.textContent).toContain('u1');
    }
  );

  it('offers no second deletion of an account while one runs', async () => {
    const { element, deleting, settle } = await render();
    deleting.set(new Set(['u1']));
    await settle();
    expect(
      [...element.querySelectorAll('button')].map((button) => button.disabled)
    ).toEqual([true, false]);
  });

  it('searches again when asked for the same name', async () => {
    const { fixture, findAccounts, settle } = await render();
    fixture.componentRef.setInput('search', { prefix: 'Ad' });
    await settle();
    expect(findAccounts).toHaveBeenCalledTimes(2);
  });

  it('says when the search failed', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { element } = await render(new Error('timeout'));
    expect(element.textContent).toContain('Could not load the list.');
  });
});
