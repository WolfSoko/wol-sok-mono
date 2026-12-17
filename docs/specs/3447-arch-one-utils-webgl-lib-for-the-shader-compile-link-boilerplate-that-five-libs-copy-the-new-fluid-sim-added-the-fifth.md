# Spec #3447: one `utils-webgl` lib for the shader compile/link boilerplate

Issue: [#3447](https://github.com/WolfSoko/wol-sok-mono/issues/3447), tracked in [#2370](https://github.com/WolfSoko/wol-sok-mono/issues/2370).

## Goal

One framework-free lib, `@wolsok/utils-webgl` (`libs/utils/webgl`, tag `utils`), owns compiling shaders and linking programs for WebGL1 and WebGL2, with one error type per failure and one rule for freeing shader objects. `ws-gl`, `feat-bacteria-rendering` and `feat-shared-fluid-sim` drop their own copies and call it.

## Non-goals

- `ui-kit`'s copy in `render-shader-2/`: the folder is dead and goes with [#3448](https://github.com/WolfSoko/wol-sok-mono/issues/3448).
- The published `ws-thanos` and `loading-wave/core` keep their copies (published packages depend on nothing unpublished).
- `bacterium-renderer.ts` in the game keeps calling `feat-bacteria-rendering`'s `createProgram` and mapping a throw to `null`; it has no copy of its own.
- No lint rule against `gl.compileShader(` outside the lib (the issue's optional item 4): while `ui-kit`'s dead copy and the published packages' copies exist, the rule would need three exemptions for one call; worth reconsidering after #3448.
- No change to shader sources, uniforms, textures or what any pass computes.

## Decisions

- **API** (`libs/utils/webgl/src/lib/`):
  - `type GlContext = WebGLRenderingContext | WebGL2RenderingContext`.
  - `compileShader(gl, type, source, name?): WebGLShader`: throws `ShaderCompileError` (with `log` and `shaderName`) and deletes the shader on failure; throws `ShaderCompileError` too when `createShader` returns `null` (lost context).
  - `linkProgram(gl, vertexShader, fragmentShader, name?): WebGLProgram`: links two compiled shaders, detaches them on success, and on failure deletes the program and throws `ShaderLinkError` (with `log`). It does **not** delete the shaders: they are the caller's.
  - `compileProgram(gl, vertexSource, fragmentSource, name?): WebGLProgram`: compiles both, links, and deletes both shaders on every path (success, compile failure of the second, link failure).
  - Both errors extend `ShaderError extends Error`, with `name` set, so callers can catch one type.
- **Why `linkProgram` takes compiled shaders, not sources** (the issue proposed sources): `fluid-sim` compiles one full-screen vertex shader and links it into nine programs; compiling it nine times would cost startup time, which on SwiftShader is seconds per compile. `compileProgram` is the source-based form the issue described, named so it does not clash with `feat-bacteria-rendering`'s `createProgram`, which adds the uniform lookup on top.
- **Link error carries the program log only**: when linking runs, both shaders compiled, so their info logs hold at most warnings; the driver's link log names the mismatch.
- **No `console` output**: the thrown error holds the log; `ws-gl`'s `console.error`/`console.log` calls go. Callers that want to log (`bacterium-renderer.ts`) already do.
- **Messages**: `WebGL vertex shader <name> does not compile: <log>` and `WebGL program <name> does not link: <log>`; without a name the label is just `vertex shader` or `program`. No spec or golden asserts the old messages (checked with grep); the GPU cross-check compares pixels and hashes, not error texts.
- **Specs** run on a small fake GL in the lib's `src/lib/testing/fake-gl.mock.ts` (a `.mock.ts` file, a test file for `wolsok/no-testing-import`), Jest in a `node` environment, as `utils-time`.
- **Federation**: the lib is a workspace lib like `utils-time`; Native Federation shares it in the shell (through `fluid-sim` and `ws-gl`) as it does the others. No `skip` entry: it holds no state, so a second copy would be harmless anyway. The production builds' import-map and singleton checks confirm it.
- **Architecture report**: regenerated with `npm run arch:diagrams` in the same PR, so it shows the new lib.

## Acceptance

1. `@wolsok/utils-webgl` exists (`libs/utils/webgl`, tag `utils`, path alias in `tsconfig.base.json`) with specs for every path above: success, compile failure (shader deleted, log in the error), `createShader` returning `null`, link failure (program deleted, shaders kept for `linkProgram`), `compileProgram` deleting both shaders on success and on every failure, WebGL1 and WebGL2 contexts accepted by the types.
2. `grep -rn "compileShader(\|getShaderInfoLog\|getProgramInfoLog" libs apps --include=*.ts` outside `libs/public` and `libs/ui-kit/src/lib/render-shader-2` lists only `libs/utils/webgl` and calls of its `compileShader`.
3. `ws-gl`'s `glsl-helper/compile-shader.ts` and `create-program.ts` are gone; `Material` calls `compileProgram`.
4. `feat-bacteria-rendering`'s `createProgram` keeps its signature and `Program` result, built on `compileProgram`.
5. `fluid-sim`'s `WebGl2Backend` compiles the vertex shader once and links each program with `linkProgram`; its specs stay green.
6. `npx nx graph` shows no cycle; lint (`lint`, `lint-templates`), `typecheck-specs`, tests of the touched projects and the production build of `angular-examples` pass; CI's GPU cross-check (`feat-bacteria-rendering:e2e-ci`) stays green.
7. `docs/architecture/README.md` lists `utils-webgl` with fan-in 3 (`ws-gl`, `feat-bacteria-rendering`, `feat-shared-fluid-sim`).

## Open questions

- A real-device smoke test (CLAUDE.md: CI has no GPU) cannot run in this cloud session; the PR notes it as open for the owner. The change touches only program creation, which SwiftShader runs in the GPU cross-check and in the fluid-sim and loading e2e specs.
