import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeService } from '../state/shader-code.service';
import { ShaderToolbarComponent } from './shader-toolbar.component';

describe('ShaderToolbarComponent', () => {
  const example: ShaderCode = {
    id: '0',
    description: 'Zero',
    code: 'b',
    steps: ['a', 'b'],
    step: 1,
    defaultId: '0',
    changed: true,
    createdAt: 1,
  };
  const own: ShaderCode = { ...example, id: 'own', defaultId: null };

  function setup(
    shader: ShaderCode,
    { canSave = true, confirmed = true } = {}
  ) {
    const shaders = {
      canSave,
      stepBack: jest.fn(),
      stepForward: jest.fn(),
      reset: jest.fn(),
      copy: jest.fn(),
      remove: jest.fn(),
    };
    const dialog = {
      open: jest.fn(() => ({ afterClosed: () => of(confirmed) })),
    };
    TestBed.configureTestingModule({
      imports: [ShaderToolbarComponent],
      providers: [
        { provide: ShaderCodeService, useValue: shaders },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    const fixture = TestBed.createComponent(ShaderToolbarComponent);
    fixture.componentRef.setInput('shader', shader);
    fixture.detectChanges();
    const button = (label: string) =>
      fixture.nativeElement.querySelector(
        `button[aria-label="${label}"]`
      ) as HTMLButtonElement | null;
    return { fixture, shaders, dialog, button };
  }

  it('shows the step and enables only the steps that exist', () => {
    const { fixture, button } = setup(example);

    expect(fixture.nativeElement.textContent).toContain('Step 2 of 2');
    expect(button('Previous step')?.disabled).toBe(false);
    expect(button('Next step')?.disabled).toBe(true);
  });

  it('steps back through the service', () => {
    const { button, shaders } = setup(example);

    button('Previous step')?.click();

    expect(shaders.stepBack).toHaveBeenCalledWith(example);
  });

  it('offers a reset for a changed example, never a delete', () => {
    const { button } = setup(example);

    expect(button('Reset to the example')).not.toBeNull();
    expect(button('Delete')).toBeNull();
  });

  it('offers no reset for an unchanged example', () => {
    const { button } = setup({ ...example, changed: false });

    expect(button('Reset to the example')).toBeNull();
  });

  it('deletes an own shader once the visitor confirms', async () => {
    const { button, shaders, dialog } = setup(own);

    button('Delete')?.click();
    await Promise.resolve();

    expect(dialog.open).toHaveBeenCalled();
    expect(shaders.remove).toHaveBeenCalledWith(own);
  });

  it('keeps an own shader when the visitor cancels', async () => {
    const { button, shaders } = setup(own, { confirmed: false });

    button('Delete')?.click();
    await Promise.resolve();

    expect(shaders.remove).not.toHaveBeenCalled();
  });

  it('offers no copy or delete where the app has no sign-in', () => {
    const { button } = setup(own, { canSave: false });

    expect(button('Copy')).toBeNull();
    expect(button('Delete')).toBeNull();
    expect(button('Previous step')).not.toBeNull();
  });
});
