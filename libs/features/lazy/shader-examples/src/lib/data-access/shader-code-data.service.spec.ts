import { TestBed } from '@angular/core/testing';
import { DatabaseService, Repo } from '@wolsok/shared-data-access';
import { firstValueFrom, Observable, Subject } from 'rxjs';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeDataService } from './shader-code-data.service';

describe('ShaderCodeDataService', () => {
  const defaults: ShaderCode[] = [
    { id: 'a', code: 'void main() {}', description: 'First' },
    { id: 'b', code: 'void main() { }', description: 'Second' },
  ];

  let shaders$: Subject<ShaderCode[]>;
  let subscriptions: number;
  let createRepo: jest.Mock<Repo<ShaderCode>, [string]>;

  function setup(): ShaderCodeDataService {
    shaders$ = new Subject<ShaderCode[]>();
    subscriptions = 0;
    const data$ = new Observable<ShaderCode[]>((subscriber) => {
      subscriptions++;
      return shaders$.subscribe(subscriber);
    });
    createRepo = jest.fn(
      (_path: string) => ({ data$: () => data$ }) as unknown as Repo<ShaderCode>
    );
    TestBed.configureTestingModule({
      providers: [{ provide: DatabaseService, useValue: { createRepo } }],
    });
    return TestBed.inject(ShaderCodeDataService);
  }

  it('streams the default shaders', async () => {
    const service = setup();

    const first = firstValueFrom(service.streamShaders());
    shaders$.next(defaults);

    expect(await first).toEqual(defaults);
  });

  it('reads only the default shaders collection, never a per-user one', () => {
    const service = setup();
    service.streamShaders().subscribe();

    expect(createRepo.mock.calls).toEqual([
      ['/angularExamples/shaderExamples/defaultShaders'],
    ]);
  });

  it('shares one subscription to the database among its subscribers', () => {
    const service = setup();

    service.streamShaders().subscribe();
    service.streamShaders().subscribe();

    expect(subscriptions).toBe(1);
  });

  it('replays the last shaders to a late subscriber', async () => {
    const service = setup();
    service.streamShaders().subscribe();
    shaders$.next(defaults);

    expect(await firstValueFrom(service.streamShaders())).toEqual(defaults);
  });

  it('offers no way to write shaders', () => {
    const service = setup();

    expect('updateShader' in service).toBe(false);
  });
});
