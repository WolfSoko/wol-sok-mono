import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { StatsConsent } from '../analytics/stats-consent.service';
import { ControlsSettingsComponent } from '../controls/controls-settings.component';
import type { SettingsPage } from '../flow/stage-screens';
import { Size } from '../fullscreen';
import { TranslatePipe } from '../i18n/translate.pipe';
import { GameAccount } from '../storage/game-account';
import { ScreenHeaderComponent } from './kit/screen-header.component';
import { AccountSettingsComponent } from './settings/account-settings.component';
import { DisplaySettingsComponent } from './settings/display-settings.component';
import { LanguageSettingsComponent } from './settings/language-settings.component';
import { MatchesSettingsComponent } from './settings/matches-settings.component';
import { PrivacySettingsComponent } from './settings/privacy-settings.component';
import { ScreenSettingsComponent } from './settings/screen-settings.component';
import { offeredPages } from './settings/settings-pages';
import { SoundSettingsComponent } from './settings/sound-settings.component';

/**
 * The settings screen (#3360): an overview of the settings' pages - Display,
 * Sound, Controls, Screen, Matches, Privacy where the game measures,
 * Language, and Account where there is a cloud account to delete - and
 * the page open, one component each under `settings/`. The colony's
 * colours and skin have the My Colony screen. Which page is open is the
 * play flow's (`PlayFlow.settingsPage`), so the way back and Escape lead
 * from a page to the overview; this screen only shows it and asks for
 * another. The inputs and outputs it passes on to the pages are theirs.
 */
@Component({
  selector: 'feat-lazy-bac-game-settings',
  imports: [
    AccountSettingsComponent,
    ControlsSettingsComponent,
    DisplaySettingsComponent,
    LanguageSettingsComponent,
    MatchesSettingsComponent,
    MatIconModule,
    PrivacySettingsComponent,
    ScreenHeaderComponent,
    ScreenSettingsComponent,
    SoundSettingsComponent,
    TranslatePipe,
  ],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  /** The page open, null for the overview. */
  public readonly page = input<SettingsPage | null>(null);
  /** True while a match is on: the resolutions wait for the next. */
  public readonly locked = input(false);
  /** The arena in cells at the chosen simulation resolution. */
  public readonly arenaSize = input.required<Size>();
  public readonly nativeFullscreenSupported = input(false);
  public readonly nativeFullscreen = input(false);
  /** False where the device cannot vibrate: the switch is left out then. */
  public readonly vibrationSupported = input(false);
  /** Names where the way back leads - the menu unless told otherwise. */
  public readonly backLabel = input<string | null>(null);
  /** Why each level's arena is still locked, by level id. */
  public readonly arenaLocks = input<Readonly<Record<string, string>>>({});
  /** The arena every level is drawn in, null for each its own. */
  public readonly activeArena = input<string | null>(null);

  /** A tile of the overview was picked: the page it opens. */
  public readonly openPage = output<SettingsPage>();
  public readonly soundChange = output<boolean>();
  public readonly effectsChange = output<boolean>();
  /** The effects slider moved - for a tick at the new volume. */
  public readonly effectsVolumePreview = output<void>();
  public readonly vibrationChange = output<boolean>();
  public readonly nativeFullscreenChange = output<boolean>();
  public readonly back = output<void>();

  /** The overview's tiles. */
  protected readonly pages = offeredPages({
    statsAvailable: inject(StatsConsent).available,
    cloud: inject(GameAccount).cloud,
  });

  /** The header's title: the open page's name, or the settings'. */
  protected readonly title = computed(() => {
    const page = this.page();
    return page === null
      ? 'settings.title'
      : (`settings.${page}.title` as const);
  });

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  /** The page shown at the last render, to tell a switch from a render. */
  private shownPage: SettingsPage | null = null;

  public constructor() {
    afterRenderEffect(() => {
      const page = this.page();
      if (page !== this.shownPage) {
        this.afterSwitch(page, this.shownPage);
        this.shownPage = page;
      }
    });
  }

  /**
   * A switched page starts at its top, and the focus, which the tile or the
   * page took with them, goes on: to the way back on a page, to the tile
   * of the page just left on the overview.
   */
  private afterSwitch(
    page: SettingsPage | null,
    left: SettingsPage | null
  ): void {
    this.host.scrollTop = 0;
    const target =
      page === null
        ? this.host.querySelector<HTMLElement>(
            `button.tile[data-page="${left}"]`
          )
        : this.host.querySelector<HTMLElement>('.back');
    target?.focus();
  }
}
