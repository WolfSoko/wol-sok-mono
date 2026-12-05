import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import {
  arenaLockText,
  levelNameText,
  LEVELS,
} from '@wolsok/feat-shared-bacteria-engine';
import { GameTextPipe } from '../../i18n/game-text.pipe';
import { TranslatePipe } from '../../i18n/translate.pipe';

/** The select's value for the level's own arena - Material reads null as none chosen. */
const OWN_ARENA = 'own';

/**
 * The arena the next match is drawn in (#3361): the level's own, or the
 * arena of a level the player earned with a gold medallion - a locked one
 * shown with what opens it. A dumb component: it shows the pick it is
 * given and reports the player's.
 */
@Component({
  selector: 'feat-lazy-bac-game-arena-select',
  imports: [GameTextPipe, MatFormFieldModule, MatSelectModule, TranslatePipe],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>{{ 'newGame.arena' | t }}</mat-label>
      <mat-select
        panelWidth=""
        [disabled]="disabled()"
        [value]="value() ?? ownArena"
        (selectionChange)="choose($event.value)"
      >
        <mat-option [value]="ownArena">{{ 'newGame.ownArena' | t }}</mat-option>
        @for (level of levels; track level.id) {
          <mat-option [value]="level.id" [disabled]="!!locks()[level.id]">
            {{ level.name | gameText }}
            @if (locks()[level.id]) {
              <small class="arena-lock">- {{ level.lock | gameText }}</small>
            }
          </mat-option>
        }
      </mat-select>
    </mat-form-field>
  `,
  styles: `
    :host {
      display: block;
    }

    mat-form-field {
      width: 100%;
    }

    .arena-lock {
      opacity: 0.75;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArenaSelectComponent {
  /** The arena picked, null for the level's own. */
  public readonly value = input<string | null>(null);
  /** Why each level's arena is still locked, by level id. */
  public readonly locks = input<Readonly<Record<string, string>>>({});
  public readonly disabled = input(false, { transform: booleanAttribute });
  /** The player picked an arena - null for the level's own. */
  public readonly pick = output<string | null>();

  protected readonly ownArena = OWN_ARENA;
  /** Every level's arena, each with why it is locked. */
  protected readonly levels = LEVELS.map((level) => ({
    id: level.id,
    name: levelNameText(level),
    lock: arenaLockText(level.id),
  }));

  protected choose(value: string): void {
    this.pick.emit(value === OWN_ARENA ? null : value);
  }
}
