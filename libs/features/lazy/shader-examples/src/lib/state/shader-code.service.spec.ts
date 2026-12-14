import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Account, ACCOUNT } from '@wolsok/feat-api-account';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { ShaderCodeDataService } from '../data-access/shader-code-data.service';
import { NEW_SHADER_CODE } from '../domain/new-shader';
import { MAX_DESCRIPTION_LENGTH } from '../model/shader-code.model';
import { DefaultShader, SavedShader } from '../model/shader-code.model';
import { ShaderCodeQuery } from './shader-code.query';
import { ShaderCodeService } from './shader-code.service';
import { ShaderCodeStore } from './shader-code.store';

describe('ShaderCodeService', () => {
  const defaults: DefaultShader[] = [
    { id: '1', code: 'one', description: 'One' },
    { id: '0', code: 'zero', description: 'Zero' },
  ];
  const ownShader: SavedShader = {
    id: 'own',
    description: 'Mine',
    steps: ['mine'],
    step: 0,
    defaultId: null,
    createdAt: 1,
    updatedAt: 1,
  };

  interface Setup {
    service: ShaderCodeService;
    query: ShaderCodeQuery;
    data: {
      streamDefaults: jest.Mock;
      streamSaved: jest.Mock;
      save: jest.Mock;
      saveStep: jest.Mock;
      remove: jest.Mock;
    };
    saved: BehaviorSubject<SavedShader[]>;
    uid: WritableSignal<string | null>;
    account: Account;
    snackBar: { open: jest.Mock };
  }

  function setup({
    withAccount = true,
    uid: initialUid = 'u1' as string | null,
  } = {}): Setup {
    const saved = new BehaviorSubject<SavedShader[]>([]);
    const data = {
      streamDefaults: jest.fn(() => of(defaults)),
      streamSaved: jest.fn(() => saved),
      save: jest.fn(async () => undefined),
      saveStep: jest.fn(async () => undefined),
      remove: jest.fn(async () => undefined),
    };
    const uid = signal<string | null>(initialUid);
    const account: Account = { uid, signIn: jest.fn(async () => undefined) };
    const snackBar = { open: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ShaderCodeDataService, useValue: data },
        { provide: MatSnackBar, useValue: snackBar },
        ...(withAccount ? [{ provide: ACCOUNT, useValue: account }] : []),
      ],
    });
    TestBed.inject(ShaderCodeStore).reset();
    const service = TestBed.inject(ShaderCodeService);
    service.get();
    TestBed.tick();
    return {
      service,
      query: TestBed.inject(ShaderCodeQuery),
      data,
      saved,
      uid,
      account,
      snackBar,
    };
  }

  const shown = (query: ShaderCodeQuery) =>
    query.getAll().map(({ id, code }) => `${id}:${code}`);

  describe('signed in', () => {
    it("shows the defaults in order and the user's own shaders after them", () => {
      const { query, saved } = setup();

      saved.next([ownShader]);

      expect(shown(query)).toEqual(['0:zero', '1:one', 'own:mine']);
    });

    it('saves an edit of a default as a step of its change', async () => {
      const { service, query, data } = setup();

      await service.edit(query.getEntity('0')!, 'zero!');

      expect(query.getEntity('0')?.code).toBe('zero!');
      expect(data.save).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({
          id: 'default-0',
          defaultId: '0',
          description: 'Zero',
          steps: ['zero', 'zero!'],
          step: 1,
        })
      );
    });

    it('saves nothing for the code already shown', async () => {
      const { service, query, data } = setup();

      await service.edit(query.getEntity('0')!, 'zero');

      expect(data.save).not.toHaveBeenCalled();
    });

    it('steps back and forward and saves only the shown step', async () => {
      const { service, query, data } = setup();
      await service.edit(query.getEntity('0')!, 'zero!');

      await service.stepBack(query.getEntity('0')!);
      expect(query.getEntity('0')?.code).toBe('zero');
      expect(data.saveStep).toHaveBeenLastCalledWith('u1', 'default-0', 0);

      await service.stepForward(query.getEntity('0')!);
      expect(query.getEntity('0')?.code).toBe('zero!');
      expect(data.saveStep).toHaveBeenLastCalledWith('u1', 'default-0', 1);
      expect(data.save).toHaveBeenCalledTimes(1);
    });

    it('keeps the first save time of a shader on later saves', async () => {
      const { service, query, data, saved } = setup();
      saved.next([ownShader]);

      await service.edit(query.getEntity('own')!, 'mine!');

      expect(data.save).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({ id: 'own', createdAt: 1 })
      );
    });

    it('resets a changed default and deletes its saved change', async () => {
      const { service, query, data } = setup();
      await service.edit(query.getEntity('0')!, 'zero!');

      await service.reset(query.getEntity('0')!);

      expect(query.getEntity('0')).toEqual(
        expect.objectContaining({
          code: 'zero',
          steps: ['zero'],
          changed: false,
        })
      );
      expect(data.remove).toHaveBeenCalledWith('u1', 'default-0');
    });

    it('creates a new shader and a copy as own shaders', async () => {
      const { service, query, data } = setup();
      await service.edit(query.getEntity('1')!, 'one!');

      await service.create();
      await service.copy(query.getEntity('1')!);

      const [, created, copied] = data.save.mock.calls.map(([, s]) => s);
      expect(created).toEqual(
        expect.objectContaining({
          description: 'New shader 1',
          steps: [NEW_SHADER_CODE],
          defaultId: null,
        })
      );
      expect(copied).toEqual(
        expect.objectContaining({
          description: 'Copy of One',
          steps: ['one!'],
          defaultId: null,
        })
      );
      expect(created.id).not.toEqual(copied.id);
    });

    it('clamps the description of a copy to what the rules allow', async () => {
      const { service, query, data, saved } = setup();
      saved.next([
        { ...ownShader, description: 'x'.repeat(MAX_DESCRIPTION_LENGTH) },
      ]);

      await service.copy(query.getEntity('own')!);

      const [, copied] = data.save.mock.calls[0];
      expect(copied.description).toHaveLength(MAX_DESCRIPTION_LENGTH);
      expect(copied.description.startsWith('Copy of ')).toBe(true);
    });

    it('says whether a new shader was saved', async () => {
      const { service, data } = setup();
      jest.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(await service.create()).toBe(true);
      data.save.mockRejectedValueOnce(new Error('offline'));
      expect(await service.create()).toBe(false);
    });

    it("keeps showing the shaders when the user's listener fails, and the defaults after sign-out", () => {
      const { query, uid, data, snackBar } = setup({ uid: null });
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      data.streamSaved.mockReturnValueOnce(
        throwError(() => new Error('permission-denied'))
      );

      uid.set('u1');
      TestBed.tick();
      expect(shown(query)).toEqual(['0:zero', '1:one']);
      expect(snackBar.open).toHaveBeenCalled();

      uid.set(null);
      TestBed.tick();
      expect(shown(query)).toEqual(['0:zero', '1:one']);
    });

    it('deletes an own shader but never a default', async () => {
      const { service, query, data, saved } = setup();
      saved.next([ownShader]);

      await service.remove(query.getEntity('0')!);
      await service.remove(query.getEntity('own')!);

      expect(data.remove.mock.calls).toEqual([['u1', 'own']]);
    });

    it('tells the visitor when a save fails', async () => {
      const { service, query, data, snackBar } = setup();
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      data.save.mockRejectedValueOnce(new Error('permission-denied'));

      await service.edit(query.getEntity('0')!, 'zero!');

      expect(snackBar.open).toHaveBeenCalledWith(
        'Could not save the shader. Please try again.',
        undefined,
        { duration: 6000 }
      );
    });
  });

  describe('signed out', () => {
    it('keeps edits, steps and resets in the tab and writes nothing', async () => {
      const { service, query, data } = setup({ uid: null });

      await service.edit(query.getEntity('0')!, 'zero!');
      await service.stepBack(query.getEntity('0')!);
      expect(query.getEntity('0')?.code).toBe('zero');
      await service.stepForward(query.getEntity('0')!);
      await service.reset(query.getEntity('0')!);

      expect(query.getEntity('0')?.code).toBe('zero');
      expect(data.streamSaved).not.toHaveBeenCalled();
      expect(data.save).not.toHaveBeenCalled();
      expect(data.remove).not.toHaveBeenCalled();
    });

    it('asks to sign in to create or copy a shader', async () => {
      const { service, query, data, account } = setup({ uid: null });

      expect(await service.create()).toBe(false);
      await service.copy(query.getEntity('0')!);

      expect(account.signIn).toHaveBeenCalledTimes(2);
      expect(data.save).not.toHaveBeenCalled();
    });

    it("shows the user's shaders once they sign in after the page loaded", () => {
      const { query, uid, saved, data } = setup({ uid: null });
      saved.next([ownShader]);
      expect(shown(query)).toEqual(['0:zero', '1:one']);

      uid.set('u1');
      TestBed.tick();

      expect(data.streamSaved).toHaveBeenCalledWith('u1');
      expect(shown(query)).toEqual(['0:zero', '1:one', 'own:mine']);
    });

    it('shows the defaults again on sign-out', () => {
      const { query, uid, saved } = setup();
      saved.next([ownShader]);

      uid.set(null);
      TestBed.tick();

      expect(shown(query)).toEqual(['0:zero', '1:one']);
    });
  });

  describe('without a sign-in in the app', () => {
    it('offers no saving and still keeps edits in the tab', async () => {
      const { service, query, data } = setup({ withAccount: false });

      await service.edit(query.getEntity('0')!, 'zero!');
      await service.create();

      expect(service.canSave).toBe(false);
      expect(query.getEntity('0')?.code).toBe('zero!');
      expect(data.save).not.toHaveBeenCalled();
    });
  });
});
