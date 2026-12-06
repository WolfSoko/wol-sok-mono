import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AskForNumberDialogData } from './ask-for-number-dialog-data';
import { AskForNumberDialogComponent } from './ask-for-number-dialog.component';

async function dialogWithEntry(entry: string): Promise<HTMLElement> {
  const data: AskForNumberDialogData = { prediction: 3, drawn: null };
  TestBed.configureTestingModule({
    imports: [AskForNumberDialogComponent],
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: jest.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(AskForNumberDialogComponent);
  await fixture.whenStable();
  const element: HTMLElement = fixture.nativeElement;
  const input = element.querySelector<HTMLInputElement>('#numberDrawn');
  if (!input) {
    throw new Error('The dialog has no number input.');
  }
  input.value = entry;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('blur'));
  await fixture.whenStable();
  return element;
}

function okButton(element: HTMLElement): HTMLButtonElement {
  const ok = Array.from(element.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === 'Ok'
  );
  if (!ok) {
    throw new Error('The dialog has no Ok button.');
  }
  return ok;
}

describe('AskForNumberDialogComponent', () => {
  it.each(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'])(
    'accepts the digit %s',
    async (digit) => {
      const element = await dialogWithEntry(digit);

      expect(okButton(element).disabled).toBe(false);
      expect(element.querySelector('mat-error')).toBeNull();
      expect(
        element.querySelector('#numberDrawn')?.classList.contains('ng-invalid')
      ).toBe(false);
    }
  );

  it.each(['-1', '10', '4.5'])('flags %s as no digit', async (entry) => {
    const element = await dialogWithEntry(entry);

    expect(okButton(element).disabled).toBe(true);
    expect(element.querySelector('mat-error')?.textContent).toContain(
      'Enter a digit from 0 to 9.'
    );
  });

  it('keeps Ok disabled while nothing is entered', async () => {
    const element = await dialogWithEntry('');

    expect(okButton(element).disabled).toBe(true);
  });
});
