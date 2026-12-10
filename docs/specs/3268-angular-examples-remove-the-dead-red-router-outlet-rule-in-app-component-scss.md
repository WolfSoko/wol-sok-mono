# Spec: remove the dead red `router-outlet + *` rule (angular-examples)

Issue: [#3268](https://github.com/WolfSoko/wol-sok-mono/issues/3268)

## Goal

`apps/angular-examples/src/app/app.component.scss` holds a rule that never applies and paints red if it ever did:

```scss
.content-section {
  grid-template-areas: 'content';
  router-outlet + * {
    grid-area: content;
    background-color: red;
  }
}
```

Remove it without changing the layout of any routed page.

## Analysis

- Emulated encapsulation compiles the selector to `router-outlet[_ngcontent-app] + *[_ngcontent-app]`. The routed component's host carries `_nghost-<its own>` and no `_ngcontent-app` attribute, so the rule matches nothing (confirmed in the production build in the issue: the routed host's background is transparent).
- `grid-area: content` is not needed: `.content-section` is a grid with one row (`1fr`) and one column (`minmax(0, 1fr)`). Its children are the `router-outlet` (`display: none`, no grid item), the routed host and, while navigating, the loading wave's canvas, which is `position: absolute` and so no grid item either. Auto-placement puts the routed host into the only cell, which is the area the rule named. Since the rule never matched, today's layout already is that auto-placement.
- With the rule gone, `grid-template-areas: 'content'` names an area nothing uses.

## Decisions

1. Remove the whole `router-outlet + *` rule (scope option 1 of the issue): the placement it asked for is what auto-placement does already.
2. Also remove `grid-template-areas: 'content'`, which only that rule used (cleanup of the touched code). The grid's rows and columns stay, so the cell size is unchanged.
3. Keep the `router-outlet { display: none; … }` rule: it matches (the outlet is in the component's own template) and keeps the outlet out of the grid.

## Non-goals

- No redesign of the shell layout.
- No change to the loading wave or to other stylesheets.

## Acceptance

1. No `background-color: red` remains in `app.component.scss`.
2. Every routed page shows the same layout as before (content in the content area, header, navigation and footer unchanged), on a narrow (375 px) and a wide (1280 px) viewport: checked by comparing the routed host's bounding box on the main routes before and after.
3. `angular-examples` lint, lint-templates, test and the production build (with its budgets) pass.

## Open questions

None.
