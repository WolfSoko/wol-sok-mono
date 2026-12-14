// The shaders load through @wolsok/shared-data-access, whose @angular/fire
// pulls in Firebase Auth's Node build, which needs fetch; jsdom lacks it.
import 'cross-fetch/polyfill';
import { setupZonelessTestEnv } from 'jest-preset-angular/setup-env/zoneless';

setupZonelessTestEnv();
