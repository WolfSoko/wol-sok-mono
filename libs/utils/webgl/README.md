# utils-webgl

Compiling shaders and linking programs for WebGL1 and WebGL2, in one place for every lib that draws with WebGL (#3447). No Angular, no DOM beyond the GL types.

```ts
import { compileProgram, ShaderError } from '@wolsok/utils-webgl';

const program = compileProgram(gl, vertexSource, fragmentSource, 'display');
```

- `compileShader(gl, type, source, name?)` deletes the shader and throws a `ShaderCompileError` with the driver's log when it does not compile.
- `linkProgram(gl, vertexShader, fragmentShader, name?)` links two compiled shaders and detaches them; they stay the caller's, so one vertex shader can serve several programs. On failure it deletes the program and throws a `ShaderLinkError`.
- `compileProgram(gl, vertexSource, fragmentSource, name?)` does both and deletes the shaders on every path.

Both errors extend `ShaderError`, which carries the `log`. Nothing is written to the console.

The published packages (`ws-thanos`, `loading-wave/core`) keep their own copies: they depend on nothing unpublished.

Run `npx nx test utils-webgl` for the unit tests (Jest).
