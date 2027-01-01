# Spec #3556, step 3: follow one ray

Issue: [#3556](https://github.com/WolfSoko/wol-sok-mono/issues/3556). Builds on [step 1](3556-angular-examples-bvh-playground-with-visualised-ray-tracing-tinybvh-cpu-and-webgpu.md) and [step 2](3556-step-2-wide-bvhs-and-split-view.md).

## Goal

The heatmap shows how many steps a pixel took. This step shows which ones. The visitor clicks a pixel, looks at its ray from the side and goes through the walk step by step: the box the ray is in, the boxes it hits and misses, the ones waiting, the triangles it tests.

![One pixel's ray in two trees: SBVH needs 46 steps, H-PLOC 268](3556-step-3-ray.jpg)

_Trial with real data: the same pixel on the golden knot. White is the node being read, green its boxes the ray hits, red those it misses, blue the boxes waiting, orange the triangles tested, yellow the ray._

## Non-goals

- Better light and materials (glass, glossy surfaces, several lights): asked for while this step was built, and planned as step 4.
- Shadow rays, and more than one ray at a time.
- Changing the ray by dragging its ends.
- A diagram of the whole tree: with a quarter of a million nodes it shows nothing.
- Hiding box edges behind the scene: the boxes are drawn over the picture.

## Trial (2027-01-01)

The binary walk was recorded in a script over step 2's trees and drawn over the real picture. It showed:

- From the camera a ray is a single point. It has to be seen from the side.
- The first boxes are larger than the picture, the last ones a few pixels wide. Without coming closer, the deep steps cannot be seen.
- The same pixel differs as much as the heatmap says: 46 steps and 8 triangle tests with SBVH, 268 and 216 with H-PLOC.

### Confirmed while building

- Recordings of all 21 variants, at two leaf limits, have exactly the steps, triangle tests and nearest hit the picture counts, rays that hit nothing included.
- The longest ray found in the heaviest case, binned SAH at 1 million triangles, has 2,585 steps and 9,315 triangle tests. It records in about 4 ms to 0.6 MB, so nothing is cut off.
- Tracing did not get slower: 219 ms against 212 ms per frame with 2 boxes, 307 against 304 with 4, 374 against 447 with 8 (one machine, median of 9).
- The side camera was tried from every view in three picture shapes, with rays across the whole picture: start and end are always in the picture, and it never stands inside anything. The same was tried close to the last boxes and after turns by hand all the way around.

## Decisions

### D1: A click picks the ray

A click or tap that moves at most 5 pixels, 12 with a finger, picks the pixel; for the keyboard a button "Follow the middle ray" takes the pixel in the middle. The ray stays fixed in the scene while the camera moves, until the visitor picks another or closes it. A drag still turns the camera.

### D2: The walk records itself

The recording comes from the same C++ walks that trace the picture, through a recorder they call at each node, box and triangle. It is not a second implementation, so it cannot tell another story than the heatmap. It runs in the worker and works the same with WebGPU and on the CPU. The walk is counted first and then written, so that none is ever cut off.

### D3: Seen from the side

On a click the camera swings to the side of the ray, so that start and hit are both in the picture. Of several angles it takes the first with little in the way, judged by small pictures the worker traces, so it does not end up inside a column. A turn by hand can still lead into something, since the camera now stands close to surfaces. All of the ray before its hit is open space, so once the hand rests, a camera that is enclosed moves to where it sees a point of the ray. Something thin before the ray does not count, and a view chosen by button stays as it is. Closing the ray returns to the camera from before. The swing is a short movement. Where the system asks for reduced motion it is a jump, and staying close to the boxes is off at first.

### D4: Boxes over the picture

A second, transparent canvas lies over the picture and draws the ray, boxes and triangles with the same camera. The picture below is dimmed. The colours are those of the sketch. Each kind also has its own line (solid, dashed, thick), so the picture works without telling colours apart, and there is a legend.

### D5: Going through the steps

- A slider, buttons for one step back and forward, to the start and the end, and play with three speeds. Arrow keys work on the slider.
- One line says what happens: "Step 17 of 46: reads a node with 2 boxes, hits 1, 5 waiting. Nearest hit so far: none."
- **Stay close to the box**: a switch, on at first, that brings the camera closer as the boxes get smaller. Turning the camera by hand switches it off until the next ray.

### D6: With Compare, a race

With two variants on show the ray is recorded through both trees, and each side draws its own walk at the same step number. The shorter walk finishes first and says so, while the other goes on.

### D7: What ends it

A change of scene size or harp closes the ray, since the scene is another one. A change of builder, boxes or leaf limit records the same ray again. Closing it brings back the full brightness and the camera from before.

### D8: Left over from step 2

- **Long GPU submissions.** The 1.9 s named in step 2 were measured with the parts as released. Parts are now cut across as well as down, to 2,048 pixels at any width: the longest took 0.3 to 0.4 s in the same case on SwiftShader, the whole frame 16 s instead of 13.
- **A race in the fullscreen test** on a phone: it now waits until the drawer is laid out.

## Acceptance

1. A click on a pixel shows its ray from the side; a drag does not.
2. For every builder and width the recording has as many steps and triangle tests as the heatmap counts for that pixel, and ends at the same hit.
3. Each step shows the node read, the boxes hit, missed and waiting, and the triangles tested, with a legend and a line of text.
4. Slider, buttons, play and arrow keys go through the steps in both directions.
5. With Compare both walks run at the same step number, and the shorter one says that it is done.
6. Everything is usable on a phone and in fullscreen, where the step controls stay reachable: a drawer that would hide them closes when a ray is picked.
7. It works with WebGPU and on the CPU.
8. Budgets pass; the WASM is rebuilt from source with the comparison in the PR; the production build is checked before the merge request.
9. The PR names what nobody has seen on a real graphics card.

## Open questions

- None blocking.
