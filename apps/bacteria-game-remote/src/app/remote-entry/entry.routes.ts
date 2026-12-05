import { Routes } from '@angular/router';
import {
  FEAT_LAZY_BACTERIA_GAME_ROUTES,
  provideGameCloud,
  provideGameTexts,
} from '@wolsok/feat-lazy-bac-game';
import { GAME_DICTIONARIES } from '@wolsok/feat-lazy-bac-game/texts';
import { environment } from '../../environments/environment';

export const entryRoutes: Routes = [
  {
    path: '',
    // On the route, not in the app config: inside the shell only these
    // routes are loaded.
    providers: [
      provideGameCloud(environment.gameCloud),
      provideGameTexts(GAME_DICTIONARIES),
    ],
    children: FEAT_LAZY_BACTERIA_GAME_ROUTES,
  },
];
