import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterModule } from '@angular/router';

@Component({
  imports: [RouterModule, MatListModule, MatIconModule],
  selector: 'app-nav-item',
  templateUrl: './nav-item.component.html',
  styleUrls: ['./nav-item.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavItemComponent {
  @Input() public linkText?: string;
  @Input() public subTitle?: string;
  /** A route of the shell. */
  @Input() public path?: string;
  /** Another site instead of a route: opens in a new tab, and wins over `path`. */
  @Input() public href?: string;
}
