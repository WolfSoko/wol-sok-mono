import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ShaderCodeDataService } from '../data-access/shader-code-data.service';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeQuery } from './shader-code.query';
import { ShaderCodeService } from './shader-code.service';

describe('ShaderCodeService', () => {
  const shader: ShaderCode = {
    id: 'a',
    code: 'void main() {}',
    description: 'First',
  };

  function setup() {
    const dataService = { streamShaders: jest.fn(() => of([shader])) };
    TestBed.configureTestingModule({
      providers: [{ provide: ShaderCodeDataService, useValue: dataService }],
    });
    return {
      service: TestBed.inject(ShaderCodeService),
      query: TestBed.inject(ShaderCodeQuery),
      dataService,
    };
  }

  it('fills the store with the streamed shaders', () => {
    const { service, query } = setup();

    service.get();

    expect(query.getAll()).toEqual([shader]);
  });

  it('keeps an edit in the store only', () => {
    const { service, query, dataService } = setup();
    service.get();

    service.update(shader, 'void main() { gl_FragColor = vec4(1.0); }');

    expect(query.getEntity('a')?.code).toBe(
      'void main() { gl_FragColor = vec4(1.0); }'
    );
    // The fake offers no write method: an attempt to save would throw.
    expect(dataService.streamShaders).toHaveBeenCalledTimes(1);
  });

  it('applies an edit at once, with nothing to wait for', () => {
    const { service } = setup();
    service.get();

    expect(service.update(shader, 'void main() { }')).toBeUndefined();
  });
});
