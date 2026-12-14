import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LegalLinksComponent } from '@wolsok/shared-legal';

@Component({
  imports: [RouterOutlet, LegalLinksComponent],
  selector: 'app-shader-examples-remote-entry',
  template: `<router-outlet /><wolsok-legal-links />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoteEntryComponent {}
