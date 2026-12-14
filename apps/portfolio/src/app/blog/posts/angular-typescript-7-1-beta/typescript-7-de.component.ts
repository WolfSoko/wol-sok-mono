import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BlogFigureComponent } from '../../blog-figure.component';
import { TYPESCRIPT_7_FIGURES } from './figures';
import { TYPESCRIPT_7_SNIPPETS } from './snippets';

/** The text of the TypeScript 7.1 beta article in German. */
@Component({
  selector: 'wolsok-typescript-7-de',
  imports: [BlogFigureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './typescript-7-de.component.html',
  styleUrl: '../../blog-prose.scss',
})
export class Typescript7DeComponent {
  protected readonly figures = TYPESCRIPT_7_FIGURES;
  protected readonly code = TYPESCRIPT_7_SNIPPETS;
}
