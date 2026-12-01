import { expect, Locator, Page } from '@playwright/test';

/**
 * a whole start of the development build plus the loading screen's fade:
 * Firefox on a busy CI worker takes longer than the 5 s default
 */
export const APP_START_TIMEOUT_MS = 15_000;

/** Where the shell's parts sit and what scrolls, measured in the page. */
export interface ShellLayout {
  viewportHeight: number;
  /** the document's scroll height: above the viewport height it scrolls */
  documentHeight: number;
  versionTop: number;
  versionBottom: number;
  /** the bottom of the shell's content area (`.page-content`) */
  contentBottom: number;
  /** the bottom of the routed page inside the content area */
  routedPageBottom: number;
  /** whether the content area or the sidenav content scrolls on its own */
  innerScroller: boolean;
}

export class AngularExamplesPage {
  experimentsTitle: Locator;
  mainTitle: Locator;
  /** the routed page inside the shell's content area */
  routedPage: Locator;
  constructor(private readonly page: Page) {
    this.experimentsTitle = page.locator('mat-card-title');
    this.mainTitle = page.locator('#main-toolbar');
    this.routedPage = page.locator(
      '.page-grid .content-section > router-outlet + *'
    );
  }

  /** waits until the loading screen has gone and the app is usable */
  public async waitForAppStart(): Promise<void> {
    await expect(this.page.locator('#app-splash')).toHaveCount(0, {
      timeout: APP_START_TIMEOUT_MS,
    });
  }

  public shellLayout(): Promise<ShellLayout> {
    return this.page.evaluate(() => {
      // only the shell's own parts: a page may use the same class names
      const shellPart = (selector: string): Element => {
        const element = document.querySelector(`.page-grid > ${selector}`);
        if (element === null) {
          throw new Error(`${selector} not found in the shell`);
        }
        return element;
      };
      const bottomOf = (element: Element | null): number =>
        (element?.getBoundingClientRect().bottom ?? 0) + window.scrollY;
      const scrollsOnItsOwn = (element: Element | null): boolean =>
        element !== null && element.scrollHeight > element.clientHeight;
      const version = shellPart('.app-version').getBoundingClientRect();
      const content = shellPart('.page-content');
      return {
        viewportHeight: window.innerHeight,
        documentHeight: document.documentElement.scrollHeight,
        versionTop: version.top + window.scrollY,
        versionBottom: version.bottom + window.scrollY,
        contentBottom: bottomOf(content),
        routedPageBottom: bottomOf(
          content.querySelector('.content-section > router-outlet + *')
        ),
        innerScroller:
          scrollsOnItsOwn(content) ||
          scrollsOnItsOwn(content.querySelector('.mat-sidenav-content')),
      };
    });
  }
}
