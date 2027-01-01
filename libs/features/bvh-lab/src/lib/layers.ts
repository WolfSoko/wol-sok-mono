/** The ways to look at the traced image. */
export const LAYER_IDS = [
  'final',
  'steps',
  'allSteps',
  'tests',
  'level',
  'depth',
  'normals',
  'triangles',
] as const;
export type LayerId = (typeof LAYER_IDS)[number];

export interface ImageLayer {
  readonly id: LayerId;
  readonly label: string;
  readonly explanation: string;
}

export const LAYERS: readonly ImageLayer[] = [
  {
    id: 'final',
    label: 'Final image',
    explanation:
      'What the light makes of the scene. “Simple” is sunlight, sky light and hard shadows; “Full” follows the light through mirrors and glass.',
  },
  {
    id: 'steps',
    label: 'Steps',
    explanation:
      'How many nodes of the tree each pixel’s ray had to visit. One step reads one node and tests the boxes in it, up to 2, 4 or 8.',
  },
  {
    id: 'allSteps',
    label: 'All steps',
    explanation:
      'The steps of all rays of a pixel together: the one ahead, those that are mirrored or bent, and those to the lights. Averaged over the passes.',
  },
  {
    id: 'tests',
    label: 'Triangle tests',
    explanation: 'How many triangles each pixel’s ray was tested against.',
  },
  {
    id: 'level',
    label: 'BVH level',
    explanation:
      'The tree’s boxes at one level: triangles of the same box share a colour. Slide down from the root to the leaves.',
  },
  {
    id: 'depth',
    label: 'Depth',
    explanation: 'How far away the hit is: near is bright.',
  },
  {
    id: 'normals',
    label: 'Normals',
    explanation: 'The direction the surface faces, as a colour.',
  },
  {
    id: 'triangles',
    label: 'Triangles',
    explanation: 'Every triangle in a colour of its own.',
  },
];

/** What the shaders call the layer. */
export const layerCode = (id: LayerId): number => LAYER_IDS.indexOf(id);
