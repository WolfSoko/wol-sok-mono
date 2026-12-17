# Plan #3447: `utils-webgl`

Spec: [`docs/specs/3447-…`](../specs/3447-arch-one-utils-webgl-lib-for-the-shader-compile-link-boilerplate-that-five-libs-copy-the-new-fluid-sim-added-the-fifth.md).

1. **Lib skeleton** — `libs/utils/webgl/` copied from `libs/utils/time` (`project.json` with tag `utils` and `@nx/js:tsc` build, `package.json`, `tsconfig*.json`, `jest.config.ts`, `README.md`), alias `@wolsok/utils-webgl` in `tsconfig.base.json`. Check `npx nx show project utils-webgl` infers `test`, `lint`, `typecheck-specs`.
2. **Fake GL + specs first** — `src/lib/testing/fake-gl.mock.ts` (records created/deleted/attached/detached objects, configurable compile/link failure and `createShader` → `null`), `src/lib/shader-program.spec.ts` covering acceptance 1. Red.
3. **Implementation** — `src/lib/shader-errors.ts` (`ShaderError`, `ShaderCompileError`, `ShaderLinkError`), `src/lib/shader-program.ts` (`GlContext`, `compileShader`, `linkProgram`, `compileProgram`), `src/index.ts`. Green. Commit `feat(utils-webgl): compile shaders and link programs in one place`.
4. **ws-gl** — delete `glsl-helper/compile-shader.ts` and `create-program.ts`, `Material.initProgram` calls `compileProgram`. Commit `refactor(ws-gl): …`.
5. **feat-bacteria-rendering** — `gl-utils.ts` `createProgram` on `compileProgram`, private `createShader` gone; a spec in `gl-utils.spec.ts` that `createProgram` looks up the requested uniforms. Commit `refactor(feat-bacteria-rendering): …`.
6. **feat-shared-fluid-sim** — `webgl2-backend.ts`: local `compileShader` gone, `GlProgram` takes the shared vertex shader and links with `linkProgram`. Run its specs. Commit `refactor(feat-shared-fluid-sim): …`.
7. **Checks** — `npx nx format:write`; `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p utils-webgl ws-gl feat-bacteria-rendering feat-shared-fluid-sim feat-lazy-bacteria-game ui-kit`; `npx nx build angular-examples` (production, with the import-map check); acceptance-2 grep.
8. **Docs** — `npm run arch:diagrams`; commit `docs(tools): …`. Open the PR with `Closes #3447`.
