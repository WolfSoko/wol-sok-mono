import { inject, Injectable, Pipe, PipeTransform } from '@angular/core';
import { type HideReason } from '@wolsok/feat-shared-bacteria-engine/cloud';
import { GameLanguage } from '@wolsok/feat-bacteria-game-kit';
import {
  type Dictionary,
  type EntryPath,
  type Language,
  translate,
  type TranslationParams,
} from '@wolsok/utils-i18n';
import { DE } from './de';
import { EN } from './en';

/** A simulation resolution the admin's texts name (`grids`). */
function isGrid(grid: string): grid is keyof typeof EN.grids {
  return Object.hasOwn(EN.grids, grid);
}

/** The dotted path of an admin text, such as `'overview.refresh'`. */
export type AdminTextKey = EntryPath<typeof EN>;

const DICTIONARIES: Readonly<Record<Language, Dictionary>> = { en: EN, de: DE };

/**
 * The admin area's texts, in the language the game speaks (the one
 * `GameLanguage` of the game kit, #3218), from the admin's own
 * dictionaries - so none of them lands in the game's chunk, and the admin
 * needs none of the game's.
 */
@Injectable({ providedIn: 'root' })
export class AdminI18n {
  private readonly spoken = inject(GameLanguage);

  /** The locale for dates and numbers, such as `'de-DE'`. */
  public readonly locale = this.spoken.locale;

  /** A count, grouped for the locale. */
  public number(value: number): string {
    return value.toLocaleString(this.locale());
  }

  /** A moment, as date and time for the locale - in UTC with `utc`. */
  public dateTime(millis: number, { utc = false } = {}): string {
    return new Intl.DateTimeFormat(this.locale(), {
      dateStyle: 'short',
      timeStyle: 'short',
      ...(utc ? { timeZone: 'UTC' } : {}),
    }).format(millis);
  }

  /** A day, as date for the locale - in UTC with `utc`. */
  public date(millis: number, { utc = false } = {}): string {
    return new Intl.DateTimeFormat(this.locale(), {
      dateStyle: 'short',
      ...(utc ? { timeZone: 'UTC' } : {}),
    }).format(millis);
  }

  /** A moment on a chart's time axis, in UTC: day and month, with `hours` the time. */
  public axisTime(millis: number, { hours }: { hours: boolean }): string {
    return new Intl.DateTimeFormat(this.locale(), {
      day: 'numeric',
      month: 'numeric',
      ...(hours ? { hour: '2-digit', minute: '2-digit' } : {}),
      timeZone: 'UTC',
    }).format(millis);
  }

  /** Why an entry is hidden, such as "owner, ban". */
  public hideReasons(reasons: readonly HideReason[]): string {
    return reasons.map((reason) => this.t(`hidden.${reason}`)).join(', ');
  }

  /**
   * A simulation resolution as the game's settings name it, such as
   * "Ultra" - its id for one the game does not name.
   */
  public gridName(grid: string): string {
    return isGrid(grid) ? this.t(`grids.${grid}`) : grid;
  }

  public t(key: AdminTextKey, params?: TranslationParams): string {
    return translate(
      DICTIONARIES[this.spoken.language()],
      EN,
      key,
      this.locale(),
      params
    );
  }
}

/** `{{ 'overview.refresh' | adminT }}` - follows a language switch. */
@Pipe({ name: 'adminT', pure: false })
export class AdminTextPipe implements PipeTransform {
  private readonly i18n = inject(AdminI18n);

  public transform(key: AdminTextKey, params?: TranslationParams): string {
    return this.i18n.t(key, params);
  }
}
