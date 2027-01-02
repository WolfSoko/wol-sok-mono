# Plan: #3563 BVH playground: report a fault of the camera jobs

Spec: [`docs/specs/3563-nightshift-bvh-lab-look-ray-swallows-errors.md`](../specs/3563-nightshift-bvh-lab-look-ray-swallows-errors.md)

One PR, `fix(feat-shared-bvh-lab)`, that replaces the draft
[#3566](https://github.com/WolfSoko/wol-sok-mono/pull/3566).

1. **Specs first** in `libs/features/bvh-lab/src/lib/bvh-lab.spec.ts`
   (`following a ray`): the five acceptance points, starting from the two specs
   of #3566. The fault specs fail on `main`.
2. **Fix** in `libs/features/bvh-lab/src/lib/bvh-lab.ts`: a `fault` field,
   `reportFault(worker, error)` which sets it and wakes the loop, `nextJob`
   throwing it first, `replaceWorker` clearing it, both methods calling it.
   Commit together with its specs.
3. **Clean up** in the same file: `messageOf(error)` for the repeated
   expression.
4. **Check:** `nx format:write`, `test`, `lint` and `typecheck-specs` of the
   lib and of the page's lib, and the production build through CI.
5. Once the PR is open, close #3566 as superseded.
