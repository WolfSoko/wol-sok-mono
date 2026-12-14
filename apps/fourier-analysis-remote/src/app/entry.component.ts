import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LegalLinksComponent } from '@wolsok/shared-legal';

@Component({
  selector: 'wolsok-fourier-analysis-root',
  template: '<router-outlet /><wolsok-legal-links />',
  styleUrl: 'entry.component.scss',
  imports: [RouterOutlet, LegalLinksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoteEntryComponent {}
