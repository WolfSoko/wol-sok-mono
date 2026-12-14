import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { I18nService } from '../../../i18n/i18n.service';
import { BlogArticleComponent } from '../../blog-article.component';
import { BlogPostRouteData } from '../../blog.routes';
import { Typescript7DeComponent } from './typescript-7-de.component';
import { Typescript7EnComponent } from './typescript-7-en.component';

/** The article on Angular and the TypeScript 7.1 beta, in the language the site speaks. */
@Component({
  selector: 'wolsok-typescript-7-post',
  imports: [
    BlogArticleComponent,
    Typescript7EnComponent,
    Typescript7DeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wolsok-blog-article [post]="post">
      @switch (i18n.language()) {
        @case ('de') {
          <wolsok-typescript-7-de />
        }
        @default {
          <wolsok-typescript-7-en />
        }
      }
    </wolsok-blog-article>
  `,
})
export class Typescript7PostComponent {
  protected readonly i18n = inject(I18nService);
  protected readonly post = (
    inject(ActivatedRoute).snapshot.data as BlogPostRouteData
  ).post;
}
