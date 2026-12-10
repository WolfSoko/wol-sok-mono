import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeService } from './shader-code.service';
import { ShaderExamplesUIQuery } from './shader-examples.query';
import { ShaderExamplesService } from './shader-examples.service';

describe('ShaderExamplesService', () => {
  const shader: ShaderCode = {
    id: 'a',
    code: 'void main() {}',
    description: 'First',
  };
  const EDIT_DEBOUNCE_MS = 2500;

  function setup() {
    const shaderCodeService = { get: jest.fn(), update: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ShaderCodeService, useValue: shaderCodeService },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: false, breakpoints: {} }) },
        },
      ],
    });
    return {
      service: TestBed.inject(ShaderExamplesService),
      query: TestBed.inject(ShaderExamplesUIQuery),
      shaderCodeService,
    };
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('loads the shaders when created', () => {
    const { shaderCodeService } = setup();

    expect(shaderCodeService.get).toHaveBeenCalledTimes(1);
  });

  it('applies an edit once the typing pauses', () => {
    const { service, shaderCodeService } = setup();

    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS - 1);
    expect(shaderCodeService.update).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(shaderCodeService.update).toHaveBeenCalledWith(
      shader,
      'void main() { }'
    );
  });

  it('applies only the last code of a burst of edits', () => {
    const { service, shaderCodeService } = setup();

    service.updateShaderCode(shader, 'void main() { 1 }');
    service.updateShaderCode(shader, 'void main() { 12 }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    expect(shaderCodeService.update.mock.calls).toEqual([
      [shader, 'void main() { 12 }'],
    ]);
  });

  it('applies the same code of the same shader only once', () => {
    const { service, shaderCodeService } = setup();

    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);
    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    expect(shaderCodeService.update).toHaveBeenCalledTimes(1);
  });

  it('keeps no saving state, since nothing is saved', () => {
    const { service, query } = setup();

    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    expect('savingShader' in query.getValue()).toBe(false);
  });
});
