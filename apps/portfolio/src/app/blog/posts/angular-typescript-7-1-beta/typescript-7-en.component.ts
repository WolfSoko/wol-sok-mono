import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BlogFigureComponent } from '../../blog-figure.component';
import { TYPESCRIPT_7_FIGURES } from './figures';
import { TYPESCRIPT_7_SNIPPETS } from './snippets';

/** The text of the TypeScript 7.1 beta article in English. */
@Component({
  selector: 'wolsok-typescript-7-en',
  imports: [BlogFigureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './typescript-7-en.component.html',
  styleUrl: '../../blog-prose.scss',
})
export class Typescript7EnComponent {
  protected readonly figures = TYPESCRIPT_7_FIGURES;
  protected readonly code = TYPESCRIPT_7_SNIPPETS;
}
