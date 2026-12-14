import { BlogFigure, figureSources } from '../../blog-figure';

const SLUG = 'angular-typescript-7-1-beta';

/** The pictures of the TypeScript 7.1 beta article, in the order it shows them. */
export const TYPESCRIPT_7_FIGURES = {
  times: {
    src: figureSources(SLUG, 'typecheck-times'),
    width: 960,
    height: 470,
    alt: {
      en: 'Bar chart of type-check times. tsc --noEmit over all 131 tsconfigs: 208.9 seconds on TypeScript 6.0.3, 38.0 seconds on 7.1 beta. nx run-many typecheck-specs over 65 projects: 61.8 against 17.7 seconds. The largest single config, the game’s specs: 7.7 against 1.2 seconds.',
      de: 'Balkendiagramm der Typprüfzeiten. tsc --noEmit über alle 131 tsconfigs: 208,9 Sekunden mit TypeScript 6.0.3, 38,0 Sekunden mit 7.1 Beta. nx run-many typecheck-specs über 65 Projekte: 61,8 gegen 17,7 Sekunden. Die größte einzelne Konfiguration, die Specs des Spiels: 7,7 gegen 1,2 Sekunden.',
    },
    caption: {
      en: 'The hybrid at work: every type check runs on TypeScript 7.1’s native tsc, everything else on the 6.0 API.',
      de: 'Der Hybrid im Einsatz: Jede Typprüfung läuft auf dem nativen tsc von TypeScript 7.1, alles andere auf der 6.0-API.',
    },
  },
} satisfies Record<string, BlogFigure>;
