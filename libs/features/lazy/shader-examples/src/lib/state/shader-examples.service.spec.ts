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
    steps: ['void main() {}'],
    step: 0,
    defaultId: 'a',
    changed: false,
    createdAt: 0,
  };

  function setup() {
    const shaderCodeService = {
      get: jest.fn(),
      edit: jest.fn(),
      create: jest.fn(async () => true),
    };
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
    expect(shaderCodeService.edit).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(shaderCodeService.edit).toHaveBeenCalledWith(
      shader,
      'void main() { }'
    );
  });

  it('applies only the last code of a burst of edits', () => {
    const { service, shaderCodeService } = setup();

    service.updateShaderCode(shader, 'void main() { 1 }');
    service.updateShaderCode(shader, 'void main() { 12 }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    expect(shaderCodeService.edit.mock.calls).toEqual([
      [shader, 'void main() { 12 }'],
    ]);
  });

  it('applies an edit again after a step went back, even with the same code', () => {
    const { service, shaderCodeService } = setup();

    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);
    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    // The service ignores the code already shown; after a step back it is not.
    expect(shaderCodeService.edit).toHaveBeenCalledTimes(2);
  });

  it('applies an edit without setting any UI state of its own (no "saving")', () => {
    const { service, uiStore, shaderCodeService } = setup();
    jest.runOnlyPendingTimers();
    const uiUpdate = jest.spyOn(uiStore, 'update');
    const loads = shaderCodeService.get.mock.calls.length;

    service.updateShaderCode(shader, 'void main() { }');
    jest.advanceTimersByTime(EDIT_DEBOUNCE_MS);

    expect(shaderCodeService.edit).toHaveBeenCalledTimes(1);
    expect(shaderCodeService.get).toHaveBeenCalledTimes(loads);
    expect(uiUpdate).not.toHaveBeenCalled();
  });

  it('pages to the last page once a new shader is created', async () => {
    const { service, uiStore, shaderCodeService } = setup();
    uiStore.update({
      currentPage: { length: 5, pageIndex: 0, pageSize: 2 },
    });

    await service.createShader();

    expect(shaderCodeService.create).toHaveBeenCalledTimes(1);
    expect(uiStore.getValue().currentPage.pageIndex).toBe(2);
  });

  it('stays on the page when no shader was created', async () => {
    const { service, uiStore, shaderCodeService } = setup();
    uiStore.update({
      currentPage: { length: 5, pageIndex: 0, pageSize: 2 },
    });
    shaderCodeService.create.mockResolvedValueOnce(false);

    await service.createShader();

    expect(uiStore.getValue().currentPage.pageIndex).toBe(0);
  });
});
