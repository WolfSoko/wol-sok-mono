/** How TinyBVH builds the tree. */
export const BUILDER_IDS = [
  'midpoint',
  'binned',
  'sweep',
  'hploc',
  'bonsai',
  'optimized',
  'sbvh',
] as const;
export type BuilderId = (typeof BUILDER_IDS)[number];

export interface BvhBuilder {
  readonly id: BuilderId;
  readonly label: string;
  /** one sentence on how it works, shown on the page */
  readonly explanation: string;
}

export const BUILDERS: readonly BvhBuilder[] = [
  {
    id: 'midpoint',
    label: 'Midpoint split',
    explanation:
      'Cuts every box in the middle of its longest side without asking what it costs: simple, and the baseline to beat.',
  },
  {
    id: 'binned',
    label: 'Binned SAH',
    explanation:
      'Estimates the cost of a few cuts per axis with the surface area heuristic (SAH) and takes the cheapest. Its 8 bins are too coarse to part the harp’s strings, so those end up in a few huge leaves; without the harp it keeps up with the best.',
  },
  {
    id: 'sweep',
    label: 'Full-sweep SAH',
    explanation:
      'Tries every possible cut between two triangles instead of a few bins: slower to build, better where triangles crowd.',
  },
  {
    id: 'hploc',
    label: 'H-PLOC',
    explanation:
      'Starts from single triangles along a space-filling curve and merges close neighbours, bottom up. Made to build fast on GPUs.',
  },
  {
    id: 'bonsai',
    label: 'Bonsai',
    explanation:
      'Builds many small trees, prunes them and plants them into one top tree. TinyBVH’s default.',
  },
  {
    id: 'optimized',
    label: 'Bonsai, optimised',
    explanation:
      'The Bonsai tree, afterwards improved by taking branches out and putting them back where they cost less.',
  },
  {
    id: 'sbvh',
    label: 'SBVH (spatial splits)',
    explanation:
      'May cut a triangle in two and list it in both halves, so long diagonal strings get small tight boxes. Wins clearly as long as the harp is there; without it most of the others are as good.',
  },
];

/** The most triangles a leaf keeps; TinyBVH's GPU layout can count to 127. */
export const LEAF_LIMITS = [4, 16, 127] as const;
export type LeafLimit = (typeof LEAF_LIMITS)[number];

/** Child boxes per node: TinyBVH's `BVH_GPU`, `BVH4_GPU` and `BVH8_CWBVH`. */
export const NODE_WIDTHS = [2, 4, 8] as const;
export type NodeWidth = (typeof NODE_WIDTHS)[number];

/** A leaf of `BVH8_CWBVH` holds no more, whatever the limit says. */
export const WIDEST_LEAF_LIMIT = 3;

/** One way to build the tree and lay it out. */
export interface Variant {
  readonly builder: BuilderId;
  readonly width: NodeWidth;
  readonly leafLimit: LeafLimit;
}

/** Two variants can stand side by side. */
export const SIDE_IDS = ['a', 'b'] as const;
export type SideId = (typeof SIDE_IDS)[number];

/** The leaf limit that counts for this width. */
export const leafLimitOf = ({ width, leafLimit }: Variant): number =>
  width === 8 ? WIDEST_LEAF_LIMIT : leafLimit;

/** Names a variant; two that build the same tree share the name. */
export const variantKey = (variant: Variant): string =>
  `${variant.builder}-${variant.width}-${leafLimitOf(variant)}`;
