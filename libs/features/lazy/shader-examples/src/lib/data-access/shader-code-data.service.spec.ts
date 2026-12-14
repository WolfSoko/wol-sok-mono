import { TestBed } from '@angular/core/testing';
import { DatabaseService, Repo } from '@wolsok/shared-data-access';
import { firstValueFrom, Observable, of, Subject } from 'rxjs';
import { DefaultShader, SavedShader } from '../model/shader-code.model';
import {
  DEFAULT_SHADERS_PATH,
  savedShadersPath,
  ShaderCodeDataService,
} from './shader-code-data.service';

describe('ShaderCodeDataService', () => {
  const defaults: DefaultShader[] = [
    { id: 'a', code: 'void main() {}', description: 'First' },
    { id: 'b', code: 'void main() { }', description: 'Second' },
  ];
  const saved: SavedShader = {
    id: 'own',
    description: 'Mine',
    steps: ['void main() {}'],
    step: 0,
    defaultId: null,
    createdAt: 1,
    updatedAt: 1,
  };

  let defaults$: Subject<DefaultShader[]>;
  let subscriptions: number;
  let repos: Map<string, Partial<Repo<unknown>>>;

  function setup(): ShaderCodeDataService {
    defaults$ = new Subject<DefaultShader[]>();
    subscriptions = 0;
    repos = new Map();
    const shared$ = new Observable<DefaultShader[]>((subscriber) => {
      subscriptions++;
      return defaults$.subscribe(subscriber);
    });
    const createRepo = (path: string) => {
      const repo = {
        data$: jest.fn(() =>
          path === DEFAULT_SHADERS_PATH ? shared$ : of([saved])
        ),
        setDoc: jest.fn(async () => undefined),
        updateDocById: jest.fn(async () => undefined),
        deleteDoc: jest.fn(async () => undefined),
      };
      repos.set(path, repo as Partial<Repo<unknown>>);
      return repo;
    };
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: { createRepo } }],
    });
    return TestBed.inject(ShaderCodeDataService);
  }

  it('streams the default shaders', async () => {
    const service = setup();

    const first = firstValueFrom(service.streamDefaults());
    defaults$.next(defaults);

    expect(await first).toEqual(defaults);
  });

  it('shares one subscription to the defaults among its subscribers', () => {
    const service = setup();

    service.streamDefaults().subscribe();
    service.streamDefaults().subscribe();

    expect(subscriptions).toBe(1);
  });

  it('replays the last defaults to a late subscriber', async () => {
    const service = setup();
    service.streamDefaults().subscribe();
    defaults$.next(defaults);

    expect(await firstValueFrom(service.streamDefaults())).toEqual(defaults);
  });

  it("reads a user's shaders from their own collection", async () => {
    const service = setup();

    expect(await firstValueFrom(service.streamSaved('u1'))).toEqual([saved]);
    expect([...repos.keys()]).toEqual([
      '/angularExamples/shaderExamples/users/u1/shaders',
    ]);
  });

  it('saves a shader as the document of its id', async () => {
    const service = setup();

    await service.save('u1', saved);

    expect(repos.get(savedShadersPath('u1'))?.setDoc).toHaveBeenCalledWith(
      'own',
      saved
    );
  });

  it('moves only the shown step of a saved shader', async () => {
    const service = setup();
    jest.spyOn(Date, 'now').mockReturnValue(7);

    await service.saveStep('u1', 'own', 2);

    expect(
      repos.get(savedShadersPath('u1'))?.updateDocById
    ).toHaveBeenCalledWith('own', { step: 2, updatedAt: 7 });
  });

  it('deletes a shader by its id', async () => {
    const service = setup();

    await service.remove('u1', 'own');

    expect(repos.get(savedShadersPath('u1'))?.deleteDoc).toHaveBeenCalledWith(
      'own'
    );
  });
});
