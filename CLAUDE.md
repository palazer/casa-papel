# Casa Papel

All UI work follows `DESIGN.md` (the design system shared with nfl-fantasy); extend it in the same commit as any UI change.
A change someone using the app would notice adds its release in the same commit (DESIGN.md §14): `src/app/releases.ts`, the notes in `src/i18n/en/releases.ts` and `src/i18n/tr/releases.ts`, and the version in `package.json` and `package-lock.json`; a feature raises the middle number, a smaller change or fix the last.
Before a commit run each check with its own guard: `npx tsc -b`, `npm run lint`, `npx vitest run`, `npm run build`, `npm run e2e`.
Never commit anything from `private/` or `tests/private/`; the pre-commit hook in `.githooks/` enforces it.
Stored records can lack fields added in later schema versions (rows are not rewritten on upgrade): read such fields with `??` or `!= null`, never `=== null` or `=== false`.
