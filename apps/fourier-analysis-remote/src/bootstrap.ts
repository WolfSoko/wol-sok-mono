import { enableProdMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { devTools } from '@ngneat/elf-devtools';
import { deviceStorage } from '@wolsok/utils-browser-storage';
import { skipP5TranslationDownload } from '@wolsok/utils-p5-translations';
import { appConfig } from './app/app.config';
import { RemoteEntryComponent } from './app/entry.component';
import { environment } from './environments/environment';

if (environment.production) {
  enableProdMode();
}

// Before any p5 code runs, which every app loads only with a lazy route: p5
// would download its translations from cdn.jsdelivr.net otherwise (#3306).
skipP5TranslationDownload(navigator.language, deviceStorage());

bootstrapApplication(RemoteEntryComponent, appConfig)
  .then((appRef) =>
    devTools({
      postTimelineUpdate: () => appRef.tick(),
    })
  )
  .catch((err) => console.error(err));
