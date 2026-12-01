import type { MainNavRoutes } from '../app-routing';

/**
 * The legal pages: routes of the shell, but not experiments, so they stay
 * out of the side navigation (`APP_ROUTES`) and are linked from the footer.
 * Each is a lazy chunk; `SeoService` takes its title and description.
 */
export const LEGAL_ROUTES: MainNavRoutes = [
  {
    path: 'privacy',
    loadComponent: () =>
      import('./privacy/privacy.component').then((m) => m.PrivacyComponent),
    data: {
      linkText: 'Privacy policy',
      description:
        'Privacy policy of angularexamples.wolsok.de: hosting, Google sign-in, Cloud Firestore, Google Analytics and Sentry error reports.',
    },
  },
  {
    path: 'impressum',
    loadComponent: () =>
      import('./impressum/impressum.component').then(
        (m) => m.ImpressumComponent
      ),
    data: {
      linkText: 'Legal notice',
      description:
        'Legal notice (Impressum) of angularexamples.wolsok.de: provider, contact and VAT ID.',
    },
  },
];
