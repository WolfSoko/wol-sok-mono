import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  BUILDERS,
  LEAF_LIMITS,
  LeafLimit,
  NODE_WIDTHS,
  RendererPreference,
  SceneSize,
  SIDE_IDS,
  WIDEST_LEAF_LIMIT,
} from '@wolsok/feat-shared-bvh-lab';
import { BvhSettingsStore } from './bvh-settings.store';

const SIZES: readonly { readonly id: SceneSize; readonly label: string }[] = [
  { id: 'small', label: '110 k' },
  { id: 'medium', label: '530 k' },
  { id: 'large', label: '1 M' },
];

const RENDERERS: readonly {
  readonly id: RendererPreference;
  readonly label: string;
}[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'webgpu', label: 'WebGPU' },
  { id: 'cpu', label: 'CPU' },
];

/** TinyBVH's layout can count no further, so 127 means "as built". */
const leafLabel = (limit: LeafLimit): string =>
  limit === LEAF_LIMITS[LEAF_LIMITS.length - 1] ? 'As built' : String(limit);

/** How the tree is built, what it is built for and what traces it. */
@Component({
  selector: 'feat-lazy-bvh-lab-controls',
  imports: [MatButtonToggleModule, MatRadioModule, MatSlideToggleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bvh-controls.component.html',
  styleUrl: './bvh-controls.component.scss',
})
export class BvhControlsComponent {
  protected readonly store = inject(BvhSettingsStore);
  protected readonly builders = BUILDERS;
  protected readonly sizes = SIZES;
  protected readonly renderers = RENDERERS;
  protected readonly widths = NODE_WIDTHS;
  protected readonly sides = SIDE_IDS;
  protected readonly widestLeaf = WIDEST_LEAF_LIMIT;
  protected readonly leafLimits = LEAF_LIMITS.map((limit) => ({
    limit,
    label: leafLabel(limit),
  }));
}
