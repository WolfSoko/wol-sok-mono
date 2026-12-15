# Spec #3448: delete the dead `ui-kit/render-shader-2` folder

Issue: [#3448](https://github.com/WolfSoko/wol-sok-mono/issues/3448), tracked in [#2370](https://github.com/WolfSoko/wol-sok-mono/issues/2370).

## Goal

Remove `libs/ui-kit/src/lib/render-shader-2/` (465 lines: `RenderShader2Component` with its template, styles and spec, `WebglService` in `render-shader.service.ts`, the texture vertex and vaporizing fragment shaders, and `testing-assets/how-to-be-funny.png.ts`). No entry of `@wolsok/ui-kit` exports it and nothing in `apps/`, `libs/` or `tools/` imports it, so it only costs maintenance, test time (its spec runs in every `ui-kit:test` and `typecheck-specs`) and a misleading second shader component next to the live `render-shader`.

## Non-goals

- Deduplicating the WebGL compile/link boilerplate that stays (`render-shader/`, `ws-gl`'s helpers): that is the companion WebGL helper proposal.
- Any change to the live `RenderShaderComponent`, `ws-gl` or `@wolsok/thanos`.

## Decisions

- **Delete the whole folder, keep nothing.** The vaporize effect lives in `@wolsok/thanos`; the service duplicates `ws-gl`'s helpers. Nothing is worth moving.
- **`@wolsok/ws-gl` stays a peer dependency of `ui-kit`.** `render-shader/render-shader.component.ts` and `render-shader/default-vertex-shader.vert.ts` still import it.
- **No config changes.** The PNG test asset is a `.png.ts` module inside the folder; `ui-kit`'s Jest config and tsconfigs have no entry for it, so nothing else needs cleaning up.
- **Commit type `refactor(ui-kit)`.** The folder's files are production inputs of `ui-kit`, so the release deploys `ui-kit`'s dependents again although their bundles do not change (the folder is in no entry's module graph). That costs one redeploy and is accepted; no budget moves.

## Acceptance

1. `libs/ui-kit/src/lib/render-shader-2/` is gone.
2. `grep -rn "render-shader-2\|RenderShader2" apps libs` finds nothing.
3. `ui-kit:test`, `ui-kit:lint`, `ui-kit:typecheck-specs` pass.
4. `angular-examples:build` and the remotes' builds (`fourier-analysis-remote`, `shader-examples-remote`) pass with no budget change (CI's affected builds).

## Open questions

None.
