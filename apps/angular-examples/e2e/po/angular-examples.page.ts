import { Locator, Page } from '@playwright/test';

/** Where the shell's parts sit and what scrolls, measured in the page. */
export interface ShellLayout {
  viewportHeight: number;
  /** the document's scroll height: above the viewport height it scrolls */
  documentHeight: number;
  versionTop: number;
  versionBottom: number;
  /** the bottom of the content area (`.page-content`) */
  contentBottom: number;
  /** whether the content area or the sidenav content scrolls on its own */
  innerScroller: boolean;
}

export class AngularExamplesPage {
  experimentsTitle: Locator;
  mainTitle: Locator;
  /** the shell's footer: the version number */
  appVersion: Locator;
  /** the routed page inside the shell's content area */
  routedPage: Locator;
  constructor(private readonly page: Page) {
    this.experimentsTitle = page.locator('mat-card-title');
    this.mainTitle = page.locator('#main-toolbar');
    this.appVersion = page.locator('.app-version');
    this.routedPage = page.locator('.content-section router-outlet + *');
  }

  public shellLayout(): Promise<ShellLayout> {
    return this.page.evaluate(() => {
      const box = (selector: string): DOMRect => {
        const element = document.querySelector(selector);
        if (element === null) {
          throw new Error(`${selector} not found`);
        }
        return element.getBoundingClientRect();
      };
      const scrollsOnItsOwn = (selector: string): boolean => {
        const element = document.querySelector(selector);
        return element !== null && element.scrollHeight > element.clientHeight;
      };
      const version = box('.app-version');
      return {
        viewportHeight: window.innerHeight,
        documentHeight: document.documentElement.scrollHeight,
        versionTop: version.top + window.scrollY,
        versionBottom: version.bottom + window.scrollY,
        contentBottom: box('.page-content').bottom + window.scrollY,
        innerScroller:
          scrollsOnItsOwn('.page-content') ||
          scrollsOnItsOwn('.mat-sidenav-content'),
      };
    });
  }
}
