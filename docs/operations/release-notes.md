# Web release notes

Open **Settings > What’s new** on desktop or **Settings > Preferences > What’s new** on mobile web. The Spanish label is **Novedades**. Both views render [ReleaseNotes](../../src/components/settings/releases/ReleaseNotes.tsx) from bundled data. Opening the page does not contact GitHub or a relay, request a signature, mark messages read or send an analytics event.

## Source of truth

- [WEB_RELEASES](../../src/constants/settings/releases.ts) sets display order, identifiers, status and translation keys. The first published entry is the latest published version. A single optional draft goes above it.
- `src/i18n/messages/{en,es,pt}/settings.json` contains `releases` (headings, status, version format and bullets) and `section.releases` (navigation). The same keys and ICU arguments must exist in each locale.
- Published identifiers are the first eight hexadecimal characters of the Git revision containing the shipped changes. For a release that ends with a notes-only commit, use its parent on `main`. For example, `c998f31f` contains the channel changes. Keep the full deployed revision in the deployment record. `next` is reserved for the draft. Android uses its own `versionCode` and release list in the native repository.

## Record a change

1. Add a short title and one bullet per user-facing improvement. Say what changed and where to find it. Include prerequisites or platform limits. Keep credentials, account data and internal ticket text out of the copy.
2. Add the English, Spanish and Portuguese strings together. Reuse a key only if its meaning is unchanged for every release that uses it.
3. Add the change key to the existing `planned` entry or prepend one. For example:

   ```ts
   { version: 'next', status: 'planned', title: 'channels', changes: ['names', 'badges', 'speed', 'searchJump'] },
   ```

4. When cutting the production release on `main`, verify the feature revision and move **only the shipped bullets** to an `available` entry in a final notes-only commit. Leave unfinished work in `next`; remove an empty draft. Check the parent with `git rev-parse HEAD^` and check that `git diff --name-only HEAD^ HEAD` contains only notes, their tests and documentation. Never promote a staging-only change. Verify the deployed `main` revision and the bundled notes together.
5. Preserve older entries in newest-first order. On rollback, correct the availability claim and move any withdrawn feature back to the draft. Keep published identifiers attached to their original changes. Updating these files does not deploy anything.

## Check before publishing

Run from the web repository:

```sh
npx vitest run ReleaseNotes.test UserSettingsModal.test SettingsPrefsScreen.test tests/i18n/locales.test.ts
npm run typecheck
```

Check all three languages at desktop and phone widths. Verify that every entry has one title, one status and a nonempty list, that the status remains visible when text wraps, and that Back returns to preferences on the phone. A release is complete only when its notes match the deployed feature set.
