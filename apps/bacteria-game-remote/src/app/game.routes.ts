import { Routes } from '@angular/router';
import {
  FEAT_LAZY_BACTERIA_GAME_ROUTES,
  provideGameCloud,
} from '@wolsok/feat-lazy-bac-game';
import { environment } from '../environments/environment';

export const gameRoutes: Routes = [
  {
    path: '',
    // On the route, not in the app config: the app's other pages (privacy,
    // legal notice, /watch) load no game cloud: no project, no sign-in.
    providers: [provideGameCloud(environment.gameCloud)],
    children: FEAT_LAZY_BACTERIA_GAME_ROUTES,
  },
];
