# utils-i18n

The runtime language helpers every bilingual app of the workspace shares:
pure TypeScript, no Angular, DOM or game import.

- `language.ts`: `Language` (`'en' | 'de'`), `LANGUAGES` (each under its own
  name, for a language picker), `LOCALES` (the locale each formats numbers
  and dates in), `Localized<T>` (a value in every language),
  `isLanguage(value)` and `detectLanguage(navigator.languages)` (German if
  the browser's first preferred language is, else English).
- `translation.ts`: `Entry` (a text with `{name}` placeholders, or a
  `Plural`), `Dictionary`, `Translation<T>` (the shape another language owes
  the English texts: a missing or extra key fails to compile),
  `EntryPath<T>` (every dotted path to a text), `TranslationParams`,
  `lookUp(dictionary, path)`, `translate(dictionary, fallback, path, locale,
  params?)` and `format(entry, locale, params?)` (picks the plural form,
  fills the placeholders, numbers formatted for the locale).

Each app keeps its own `I18nService`, since each keeps the visitor's choice
its own way.
