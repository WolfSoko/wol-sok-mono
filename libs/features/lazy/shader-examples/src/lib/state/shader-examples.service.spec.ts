import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeService } from './shader-code.service';
import {
  EDIT_DEBOUNCE_MS,
  ShaderExamplesService,
} from './shader-examples.service';
import { ShaderExamplesUIStore } from './shader-examples.store';

describe('ShaderExamplesService', () => {
  const shader: ShaderCode = {
    id: 'a',
    code: 'void main() {}',
    description: 'First',
  };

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
      uiStore: TestBed.inject(ShaderExamplesUIStore),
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

  it('touches only the shader store on an edit, no UI state such as "saving"', () => {
    const { service, uiStore, shaderCodeService } = setup();
    jest.runOnlyPendingTimers();
    const uiUpdate = jest.spyOn(uiStore, 'update');
    const loads = shaderCodeService.get.mock.calls.length;

    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    expect(shaderCodeService.update).toHaveBeenCalledTimes(1);
    expect(shaderCodeService.get).toHaveBeenCalledTimes(loads);
    expect(uiUpdate).not.toHaveBeenCalled();
  });
});
