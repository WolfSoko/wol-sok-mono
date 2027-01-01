import { InjectionToken } from '@angular/core';
import {
  BvhLab,
  createBvhLab,
  CreateBvhLabOptions,
} from '@wolsok/feat-shared-bvh-lab';

/** The part of the running playground the page drives. */
export type BvhLabHandle = Pick<
  BvhLab,
  | 'updateSettings'
  | 'moveCamera'
  | 'resize'
  | 'inspect'
  | 'depthOf'
  | 'followRay'
  | 'stopRay'
  | 'lookAtRay'
  | 'leaveTheWall'
  | 'restart'
  | 'destroy'
>;

export type BvhLabFactory = (options: CreateBvhLabOptions) => BvhLabHandle;

/** Starts the playground; the core's by default, a fake in specs. */
export const BVH_LAB_FACTORY = new InjectionToken<BvhLabFactory>(
  'BVH_LAB_FACTORY',
  { factory: () => createBvhLab }
);
