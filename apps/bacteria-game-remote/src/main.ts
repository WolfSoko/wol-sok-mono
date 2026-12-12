import { bootstrapApplication } from '@angular/platform-browser';
import { reportError, startErrorReports } from '@wolsok/shared-error-reports';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { environment } from './environments/environment';

// Before Angular, so a failing start is reported too; the SDK loads beside
// the start, not before it.
startErrorReports('bacteria-wars', environment.sentry);

bootstrapApplication(AppComponent, appConfig).catch((err) => {
  console.error(err);
  reportError(err);
});
