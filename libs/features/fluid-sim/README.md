# feat-shared-fluid-sim

A real-time fluid simulation on the GPU, without any framework: WebGPU
compute shaders where the browser has them, WebGL2 fragment shaders
elsewhere. The Angular example `feat-lazy-fluid-sim` wraps it; an Android
WebView page (live background, visual effects) can embed it the same way.

```ts
import {
  attachPointerInput,
  createFluidSimulation,
  FLUID_PRESETS,
} from '@wolsok/feat-shared-fluid-sim';

const canvas = document.querySelector('canvas')!;
const simulation = await createFluidSimulation(canvas, {
  backend: 'auto', // or 'webgpu' / 'webgl2'
  config: FLUID_PRESETS[1].look, // any partial FluidConfig, normalised
  onError: (error) => console.error(error), // device or context lost
});
const detach = attachPointerInput(canvas, simulation); // mouse, pen, touch
simulation.start();
simulation.updateConfig({ vorticity: 40, background: '#000000' }); // live
// later: detach(); simulation.destroy();
```

- `normalizeFluidConfig` turns any value into a valid `FluidConfig`;
  `FLUID_RANGES` holds every number setting's range.
- One step is `planStep(config)`; `KernelGraph` wires each pass to its grids
  for both backends, which only run kernels.
- A canvas keeps its first kind of context: a simulation on another backend
  needs a new canvas.

Spec: `docs/specs/3442-angular-examples-configurable-real-time-fluid-simulation-webgl2-webgpu.md`.

Run `npx nx test feat-shared-fluid-sim` for the unit tests.
