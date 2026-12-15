# Plan #3418 step 2

1. **Plural wording** in `libs/shared/legal/src/lib/legal-notice.component.html`
   (spec first in `legal-notice.component.spec.ts`: singular for one site,
   plural for several, in both languages). Commit
   `fix(shared-legal): word multi-site legal notices in the plural`.
2. **Column rules and tokens** in `legal-page.component.scss` (h3, ul,
   `p.legal-page-note`, the tokens of decision 2), doc comment and README;
   `legal-page.styles.spec.ts` checks the scoping and the defaults.
   Commit `feat(shared-legal): cover h3, lists and the date line in the legal page column`.
3. **bacteria-game-remote**: wrap the articles of `impressum` and `privacy`
   in `<wolsok-legal-page>`, `.stand` → `legal-page-note`,
   `_legal-page.scss` keeps chrome and sets tokens. Specs stay green.
   Commit `refactor(bacteria-game-remote): put the legal pages into the shared column`.
4. **rollapolla-analog**: the same for `impressum.page` and `privacy.page`
   (`.legal-page` → `<wolsok-legal-page>` inside `.rap-container`,
   `.updated` → `legal-page-note`), `legal-page.scss` sets tokens only.
   Commit `refactor(rollapolla-analog): put the legal pages into the shared column`.
5. **Verify**: before/after text of every legal page of the four apps from
   the production builds (RollaPolla through its server-rendered HTML),
   screenshots desktop and phone of the game and RollaPolla, the game's
   `build` checks; `nx format:write`, `nx affected -t lint,lint-templates,test,typecheck-specs`.
