# Plan: remove the dead red `router-outlet + *` rule

Spec: [docs/specs/3268-angular-examples-remove-the-dead-red-router-outlet-rule-in-app-component-scss.md](../specs/3268-angular-examples-remove-the-dead-red-router-outlet-rule-in-app-component-scss.md)

1. **Baseline measurement.** Build `angular-examples` (development), serve the shell, and record with a Playwright script (scratch, not committed) the bounding box and background of the routed host on every `APP_ROUTES` path at 375 px and 1280 px width.
2. **Remove the rule.** In `apps/angular-examples/src/app/app.component.scss` delete `router-outlet + * { … }` and `grid-template-areas: 'content'` of `.content-section`. No unit test: the change is a stylesheet with no behaviour a spec can hold; the measurement of step 3 is the check.
3. **Compare.** Rebuild, measure again with the same script, diff against the baseline: the boxes must be equal.
4. **Checks and commit.** `npx nx format:write`, `npx nx run-many -t lint,lint-templates,test -p angular-examples`, `npx nx build angular-examples -c production`. Commit `fix(angular-examples): remove the dead red router-outlet rule` with spec and plan, open the PR (`Closes #3268`).
