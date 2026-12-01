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
  /** the shell's footer row: the legal links and the version number */
  footerTop: number;
  footerBottom: number;
  /** the bottom of the shell's content area (`.page-content`) */
  contentBottom: number;
  /** the bottom of the routed page inside the content area */
  routedPageBottom: number;
  /** whether the content area or the sidenav content scrolls on its own */
  innerScroller: boolean;
}

/** a page of the shell and a text it shows once it has rendered its content */
export interface ShellPage {
  path: string;
  ready: string;
}

export class AngularExamplesPage {
  public readonly experimentsTitle: Locator;
  public readonly mainTitle: Locator;
  /** the shell's footer: the legal links and the version number */
  public readonly footer: Locator;
  /** the routed page inside the shell's content area */
  public readonly routedPage: Locator;

  /** opens a page and waits until the app has started and the page rendered */
  public static async open(
    page: Page,
    { path, ready }: ShellPage
  ): Promise<AngularExamplesPage> {
    await page.goto(path);
    const app = new AngularExamplesPage(page);
    await app.waitForAppStart();
    await expect(app.routedPage.getByText(ready).first()).toBeVisible();
    return app;
  }

  public constructor(private readonly page: Page) {
    this.experimentsTitle = page.locator('mat-card-title');
    this.mainTitle = page.locator('#main-toolbar');
    this.footer = page.locator('.page-grid > .app-footer');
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
      const footer = shellPart('.app-footer').getBoundingClientRect();
      const content = shellPart('.page-content');
      return {
        viewportHeight: window.innerHeight,
        documentHeight: document.documentElement.scrollHeight,
        footerTop: footer.top + window.scrollY,
        footerBottom: footer.bottom + window.scrollY,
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
