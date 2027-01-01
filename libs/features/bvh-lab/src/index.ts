export {
  BUILDER_IDS,
  BUILDERS,
  LEAF_LIMITS,
  leafLimitOf,
  NODE_WIDTHS,
  SIDE_IDS,
  variantKey,
  WIDEST_LEAF_LIMIT,
} from './lib/builders';
export type {
  BuilderId,
  BvhBuilder,
  LeafLimit,
  NodeWidth,
  SideId,
  Variant,
} from './lib/builders';
export { drawBoxes } from './lib/boxes/box-overlay';
export type { BoxScene } from './lib/boxes/box-overlay';
export type {
  BvhLab,
  LabState,
  LightKind,
  RayState,
  LabStatus,
  ShownBoxes,
  SideState,
  TreeStats,
} from './lib/bvh-lab';
export { CAMERA_VIEWS, cameraFloats, orbit, zoom } from './lib/camera';
export type { CameraView, OrbitCamera } from './lib/camera';
export { createBvhLab, LICENSES_URL } from './lib/create-bvh-lab';
export type { CreateBvhLabOptions } from './lib/create-bvh-lab';
export { heatmapGradient } from './lib/heatmap';
export type { FrameStats, PixelHit } from './lib/hits';
export { LAYER_IDS, LAYERS } from './lib/layers';
export type { ImageLayer, LayerId } from './lib/layers';
export type { LightStats } from './lib/light/lit-image';
export { attachOrbitInput } from './lib/orbit-input';
export type { OrbitTarget } from './lib/orbit-input';
export { describeEnd, describeStep } from './lib/ray/describe-step';
export { drawRays, RAY_MARKS } from './lib/ray/ray-overlay';
export type { RayMark, RayScene } from './lib/ray/ray-overlay';
export type { Ray } from './lib/ray/ray-view';
export type { Box, RayPick, WalkStep } from './lib/ray/ray-walk';
export type { RendererKind } from './lib/renderer';
export { SCENE_SIZES } from './lib/scene/temple-scene';
export type { SceneSize } from './lib/scene/temple-scene';
export {
  defaultSettings,
  isLowPowerDevice,
  LAB_RANGES,
  LIGHT_PREFERENCES,
  normalizeSettings,
  RENDERER_PREFERENCES,
} from './lib/settings';
export type {
  LabNumberKey,
  LabSettings,
  LightPreference,
  RendererPreference,
} from './lib/settings';
