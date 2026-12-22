# feat-bacteria-game-kit

What the screens of Bacteria Wars and of its admin area share (#3218), so
the admin needs nothing of the game lib:

- [`GameLanguage`](./src/lib/game-language.ts): the language both speak,
  the browser's or the player's choice, with its locale. The game's
  `I18nService` speaks the game's texts in it, the admin its own.
- [`AvatarComponent`](./src/lib/avatar.component.ts): a player's picture,
  one of twelve drawn bacteria ([`avatar-art.ts`](./src/lib/avatar-art.ts)),
  a photo or an upload.

Imported as `@wolsok/feat-bacteria-game-kit`, and as
`@wolsok/feat-bacteria-game-kit/language` (the language alone) by files the
game's start loads. Tests: `npx nx test feat-bacteria-game-kit`.
