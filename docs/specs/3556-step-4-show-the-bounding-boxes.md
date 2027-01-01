# Spec #3556, step 4: show the bounding boxes

Issue: [#3556](https://github.com/WolfSoko/wol-sok-mono/issues/3556). Builds on [step 3](3556-step-3-follow-one-ray.md). Asked for by the user: "also add a visaulisation option to show the bounding boxes", and confirmed with "go on with the bounding boxes and better raytracing".

## Goal

See the boxes themselves, not only their effect: a switch draws the boxes of one level of the tree over the picture, and a slider goes from the root down to the leaves.

![Trial: boxes at four levels](3556-step-4-boxes.jpg)

_Trial over the real tree. It draws hidden lines as bright as visible ones, which becomes a tangle from about 100 boxes on; see D3._

## Non-goals

- Several levels at once.
- Picking or naming single boxes: following a ray does that.

## Decisions

### D1: An option over every layer

"Show bounding boxes" is a switch beside the image layers, not a layer of its own, so the boxes can stand over the final image, the steps or any other layer. It shares the level with the layer "BVH level", and every box has a light tone of the colour its triangles have there. With Compare each side draws the boxes of its own tree. It works while a ray is followed, too.

### D2: The boxes the rays test

They come from the layout that is walked, so with 4 and 8 boxes per node they are the slightly larger, rounded boxes the rays really meet. A leaf that ends further up is drawn with its own box, as in the level layer.

### D3: What is hidden is faint

Where the scene stands before a line, the line is drawn much fainter. The depth comes from the picture that was traced anyway. While the camera moves there is no full picture, and all lines are drawn alike until it rests.

### D4: Not more than can be seen

Up to 4,096 boxes are drawn. With more on a level none is drawn: the page says how many there are and asks for a lower level. The slider ends at the depth of the deepest tree on show, so with Compare the shallower tree shows its leaves from its own depth on.

## Acceptance

1. The switch shows boxes over every layer, and the slider changes the level; the page says how many boxes there are.
2. The boxes are the ones the walk tests, compared with the recording of step 3 for 2, 4 and 8 boxes per node. For every builder they hold the triangles of their label. Where spatial splits cut triangles, a box holds only a part of some, so there the test asks that they overlap. Their colours are tones of the level layer's.
3. Lines behind the scene are fainter than those before it.
4. The cost of drawing 4,096 boxes, with hidden lines, is measured and named in the PR.
5. Compare, fullscreen, phone size, keyboard, WebGPU and CPU work.
6. Budgets pass; WASM and production build are checked as before.
