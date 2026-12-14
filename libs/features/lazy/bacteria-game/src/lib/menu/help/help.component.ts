import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { rgba, ZONE_COLORS } from '@wolsok/feat-bacteria-rendering';
import { FilmListComponent } from '../../films/film-list.component';
import { ZONE_EFFECTS, ZoneKind } from '@wolsok/feat-shared-bacteria-engine';
import { PRIVACY_POLICY_URL } from '@wolsok/feat-shared-bacteria-engine/site';
import { TranslationParams } from '@wolsok/utils-i18n';
import {
  playerNameText,
  renderGameText,
  zoneKey,
  TranslationKey,
} from '../../i18n/game-texts';
import { SEATS } from '../../controls/control-bindings';
import { ControlBindings } from '../../controls/control-bindings.service';
import { inputText, steeringText } from '../../controls/input-label';
import { I18nService } from '../../i18n/i18n.service';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { AdSlotComponent } from '../../support/ads/ad-slot.component';
import { GameAds } from '../../support/ads/game-ads.service';
import { GameSupport } from '../../support/game-support.service';
import { SupportCardComponent } from '../../support/support-card.component';
import { ScreenHeaderComponent } from '../kit/screen-header.component';

const { agarDivideFactor, iceStayChance } = ZONE_EFFECTS;

/**
 * The values each kind of ground's rule is filled with - every kind has
 * one. Agar's "twice" is a word of the active language, filled in below.
 */
const ZONE_PARAMS: Readonly<Record<ZoneKind, TranslationParams>> = {
  agar: {},
  antibiotic: {},
  ice: { percent: Math.round((1 - iceStayChance) * 100) },
  heat: {},
  hill: {},
};

/**
 * How to play: the rules in three steps, the game's films to watch
 * again, the ground some levels lay out, the keys in force and the touch
 * layout - where the privacy policy is, and how to support the game.
 */
@Component({
  selector: 'feat-lazy-bac-game-help',
  imports: [
    AdSlotComponent,
    FilmListComponent,
    MatButtonModule,
    ScreenHeaderComponent,
    SupportCardComponent,
    TranslatePipe,
  ],
  templateUrl: './help.component.html',
  styleUrl: './help.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpComponent {
  private readonly i18n = inject(I18nService);
  private readonly bindings = inject(ControlBindings);

  /** The names of the left and the right colour, for the keys. */
  public readonly colorNames = input.required<readonly string[]>();

  public readonly back = output<void>();

  protected readonly privacyPolicyUrl = PRIVACY_POLICY_URL;
  protected readonly ads = inject(GameAds);
  protected readonly support = inject(GameSupport);

  /** The colours' names in the active language. */
  protected readonly names = computed(() =>
    this.colorNames().map((name) => {
      const text = playerNameText(name);
      return text === null
        ? name
        : renderGameText(text, (key, params) => this.i18n.t(key, params));
    })
  );

  /** Each seat's keys in force, under the name of its colour. */
  protected readonly seatKeys = computed(() => {
    const table = this.bindings.table();
    const layout = this.bindings.layout();
    const t = (key: TranslationKey) => this.i18n.t(key);
    return SEATS.map((seat, index) => ({
      seat,
      name: this.names()[index] ?? '',
      steer: steeringText(table[seat], layout, t, 'help.keyboard.arrows'),
      boost: inputText(table[seat].boost, layout, t),
      weapon: inputText(table[seat].weapon, layout, t),
    }));
  });

  public constructor() {
    this.bindings.loadLayout();
  }

  /** What each kind of ground does, for the rules - every kind has one. */
  protected readonly zones = computed(() => {
    // "twice", "3 times".
    const times =
      agarDivideFactor === 2
        ? this.i18n.t('help.ground.twice')
        : this.i18n.t('help.ground.times', { count: agarDivideFactor });
    return (Object.keys(ZONE_PARAMS) as ZoneKind[]).map((kind) => ({
      kind,
      name: zoneKey(kind),
      rule: `help.ground.rules.${kind}` satisfies TranslationKey,
      params: kind === 'agar' ? { times } : ZONE_PARAMS[kind],
      css: rgba(ZONE_COLORS[kind]),
    }));
  });
}
