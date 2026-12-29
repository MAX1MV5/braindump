# Implementation Plan: braindump-knowledge-base

## Overview

The app is written in TypeScript, as the design specifies. Work starts with the project skeleton and the unverified risks (better-sqlite3 install, the TypeScript 7.1.2 build check, hot reload through the custom server). Domain rules and storage follow. Backup and restore come before item editing, so that a restore larger than 10 MB can be checked through `npm start` early. Then come the item API, seed script, search, export, and finally the interface.

File names, module names, and behavior come from `design.md`.

## Tasks

- [x] 1. Set up the project and confirm the early risks
  - [x] 1.1 Create the project skeleton and confirm the better-sqlite3 install
    - Create `package.json` with the design's `type`, `engines`, and npm scripts, and install the design's runtime and development dependencies at the pinned versions
    - Create `tsconfig.json`, `next.config.ts`, the PostCSS config for Tailwind, `vitest.config.ts`, `.gitignore` (including `data/`), and a minimal `src/app/layout.tsx`, `page.tsx`, and `globals.css` using system fonts
    - Create `tests/setup.ts`, which sets `BRAINDUMP_DATA_DIR` to a fresh temporary directory and fails if it resolves to `./data`
    - Write a test that loads the prebuilt better-sqlite3, creates an FTS5 `trigram` table, and finds a Thai substring; run `npm test`. If the install needs a compiler or the load fails, stop and report
    - _Requirements: 17.1, 17.2, 17.5, 17.6, 17.7, 19.1, 19.5, 19.6, 21.1, 21.5_

  - [x] 1.2 Confirm the TypeScript 7.1.2 check in `next build`
    - Run `npm run build`, then add a temporary file with a type error, confirm that the build fails on it, remove the file, and confirm that the build passes
    - Confirm that the tsconfig includes the test files
    - If the check is skipped or does not work, pin `typescript@~6.0`, repeat the steps, and report the change
    - _Requirements: 19.1, 19.6_

  - [x] 1.3 Implement the request guard and the custom server
    - Create `src/server/http/request-guard.ts` (`checkRequest`, `guarded`, the design's security headers, removal of `Access-Control-Allow-Origin`), the outbound `fetch` block, and `server.ts` listening on `127.0.0.1:3000` with the Host check on upgrade requests
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.6, 16.13, 17.2, 17.3, 17.9, 17.10, 19.7_

  - [x] 1.4 Confirm hot reload through the custom server
    - Write `scripts/smoke/dev-hot-reload.ts`: start `npm run dev`, request `/`, open the HMR WebSocket of the installed Next.js version through `localhost:3000` and `127.0.0.1:3000`, change a marker in `src/app/page.tsx`, and assert that each socket receives an update and `/` serves the new marker
    - Also assert that a connection to each non-loopback IPv4 address of the machine on port 3000 is refused
    - Restore the edited file and stop the whole process tree, including on failure. Run the script and report a failure before continuing
    - _Requirements: 16.1, 17.10, 19.6, 19.7_

  - [x] 1.5 Write tests for the server guard over real sockets
    - Run `guarded` on an ephemeral port; check Host and Origin handling, response headers, and upgrade rejection
    - Check that the outbound `fetch` block rejects a non-loopback URL without needing a network
    - _Requirements: 16.2, 16.3, 16.4, 16.6, 16.13, 17.3_

  - [ ]* 1.6 Write property test for the request guard
    - **Property 32: Request guard**
    - **Validates: Requirements 16.2, 16.3, 16.4, 16.6**

- [ ] 2. Implement the shared item rules in `src/domain`
  - [ ] 2.1 Implement item types, name order, title rules, and shared test generators
    - Create `types.ts` (design Data Models), `filters.ts` (`compareNames`, `compareCodePoints`), and `title.ts` (`titleKey`, `validateTitle`)
    - Create `tests/support/arbitraries.ts` with fast-check generators for the hard cases listed in the design's Testing Strategy
    - _Requirements: 1.4, 1.5, 1.7, 6.1, 6.6_

  - [ ] 2.2 Implement tag and language rules
    - Create `tags.ts` (`normalizeTag`, `splitTagInput`, `buildTagTree`, `suggestTags`) and `languages.ts` (list, aliases, `resolveLanguage`, `suggestLanguages`)
    - _Requirements: 2.2, 2.5, 2.6, 8.7, 8.10, 11.1, 11.2, 11.3, 11.4, 11.7, 11.8_

  - [ ] 2.3 Implement input normalization and validation
    - Create `validation.ts` with the normalization step shared by save and restore (trim title, convert line endings, normalize and deduplicate tags) and `validateItem` with all limits, including rejection of unpaired surrogates
    - Create `errors.ts` with the error codes; export the lists of error, field, and rule codes so the translation test can enumerate them
    - _Requirements: 1.4, 1.5, 1.8, 1.13, 11.5, 11.6, 16.7, 16.12_

  - [ ] 2.4 Implement the wiki-link parser, formatter, and resolver
    - Create `wiki-links.ts` with `parseWikiLinks`, `formatWikiLink`, `rewriteWikiLinks`, and a resolve function that matches link text against titles by `titleKey`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 6.1_

  - [ ] 2.5 Write unit tests for the Link_Parser and Link_Formatter
    - At least one test for each of criteria 5.1 to 5.10
    - _Requirements: 21.2, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10_

  - [ ] 2.6 Write property test for the link format round trip
    - **Property 9: Link format round trip**
    - **Validates: Requirements 5.5, 5.6, 5.10, 21.6**

  - [ ] 2.7 Write property test for link rewrite locality
    - **Property 10: Link rewrite is local**
    - **Validates: Requirements 5.7, 5.8, 21.6**

  - [ ]* 2.8 Write property test for the link parser
    - **Property 8: Link parser agrees with construction**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.9**

  - [ ]* 2.9 Write property test for tag normalization
    - **Property 19: Tag normalization**
    - **Validates: Requirements 11.2, 11.3, 11.4**

  - [ ]* 2.10 Write property test for tag field splitting
    - **Property 20: Tag field splitting**
    - **Validates: Requirements 11.1**

- [ ] 3. Implement storage
  - [ ] 3.1 Implement the database module
    - Create `src/server/db.ts` with `openDatabase` and `getDb`: the design's schema, view, and triggers, index rebuild when a part is missing, WAL, busy timeout, the `BRAINDUMP_DATA_DIR` override, and `database_unavailable` with the path
    - _Requirements: 7.1, 7.2, 19.3, 19.4, 19.8, 19.9_

  - [ ] 3.2 Implement the repository
    - Create `src/server/repository.ts`: a single write function that also writes `title_key`, `languages`, and `link_keys`; reads of one item, all items, and item metadata; delete
    - _Requirements: 1.3, 2.11, 11.6_

  - [ ]* 3.3 Write tests for database creation and failures
    - Missing directory, file, table, or trigger is created and the index rebuilt; data survives reopening; an unreadable file is reported and left unchanged; writes from a second connection update the index
    - _Requirements: 7.2, 19.4, 19.8, 19.9_

- [ ] 4. Implement backup and restore, and confirm the large-request risk
  - [ ] 4.1 Implement the shared Route Handler wrapper
    - Create `src/server/http/route.ts`: repeat `checkRequest`, enforce body caps (8 MB item requests, 100 MB restore), set `Cache-Control: no-store`, and map errors to `{ error: { code, message, details } }` with English messages
    - _Requirements: 1.11, 16.5, 16.7, 16.12, 19.2_

  - [ ] 4.2 Implement the backup format, Backup_Service, and `GET /api/backup`
    - Create `src/domain/backup-format.ts` (`serializeBackup`, `parseBackup` collecting the first 20 violations), `src/server/backup-service.ts`, and the route
    - _Requirements: 14.1, 14.2, 14.3, 14.5, 15.3, 15.4, 15.5, 22.5_

  - [ ] 4.3 Implement the Restore_Service and `POST /api/restore`
    - Create `src/server/restore-service.ts` and the route following the design's four restore steps, with the Safety_Backup under the active data directory
    - _Requirements: 14.3, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.11, 15.12, 15.13, 16.7, 16.12_

  - [ ] 4.4 Confirm a restore larger than 10 MB through `npm start`
    - Write `scripts/smoke/large-restore.ts`: run `npm run build`, start `npm run start` with a temporary `BRAINDUMP_DATA_DIR`, send a valid backup of about 12 MB to `POST /api/restore`, then assert the restored count and that `GET /api/backup` returns identical items
    - Also assert that a connection to each non-loopback IPv4 address on port 3000 is refused, and stop the whole process tree, including on failure
    - Run the script and report a failure before continuing
    - _Requirements: 15.11, 15.12, 16.1, 19.7_

  - [ ] 4.5 Write integration tests for backup and restore
    - At least one test for each of criteria 14.1, 14.2, 15.2 to 15.9, 15.11 (include restoring a Safety_Backup), and 15.12
    - Cross-origin `POST /api/restore` returns 403 and leaves the Knowledge_Base unchanged
    - _Requirements: 21.3, 21.4, 14.1, 14.2, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.11, 15.12, 16.3_

  - [ ] 4.6 Write property test for the backup and restore round trip
    - **Property 29: Backup and restore round trip**
    - **Validates: Requirements 14.1, 14.2, 15.8, 15.11, 15.12, 21.6**

  - [ ]* 4.7 Write property test for rejected restores
    - **Property 30: Invalid restore is rejected whole**
    - **Validates: Requirements 15.2, 15.3, 15.4, 15.5, 15.9**

  - [ ]* 4.8 Write property test for the safety backup
    - **Property 31: Safety backup**
    - **Validates: Requirements 15.6**

- [ ] 5. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run build`. Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Implement the Item_Service and item API
  - [ ] 6.1 Implement create, update, pin, and delete
    - Create `src/server/item-service.ts` with immediate transactions, content revision, stale-save conflict, duplicate title, no-op save, and typed failures naming the operation
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.11, 1.13, 1.14, 2.11, 4.6, 4.8, 4.11, 6.11, 11.5, 11.6, 16.12_

  - [ ] 6.2 Add rename rewriting and backlinks to the Item_Service
    - Rewrite links in the renamed item and in every linking item within the same transaction, reject the whole rename if a rewritten item breaks a limit, and return backlinks in Name_Order of Title_Key
    - _Requirements: 1.13, 6.1, 6.6, 6.7, 6.8, 6.9, 6.10_

  - [ ] 6.3 Implement the item, pin, nav, and titles Route Handlers
    - Add `matchesFilters` and the list orderings to `filters.ts`
    - Create `/api/items`, `/api/items/[id]`, `/api/items/[id]/pin`, `/api/nav`, and `/api/titles` as in the design's HTTP API, using the shared wrapper
    - _Requirements: 1.9, 1.10, 8.4, 8.5, 11.7, 11.8, 12.1, 12.2, 12.5, 12.7, 19.2_

  - [ ] 6.4 Write integration tests for create, update, and delete
    - At least one test for each of criteria 1.1, 1.2, 1.4, 1.5, 1.6, 1.13, 4.6, 4.11, 6.8, 6.9, 6.10, and 6.11
    - _Requirements: 21.3, 1.1, 1.2, 1.4, 1.5, 1.6, 1.13, 4.6, 4.11, 6.8, 6.9, 6.10, 6.11_

  - [ ] 6.5 Write cross-origin integration tests for the item routes
    - One test each for `POST /api/items`, `PUT /api/items/:id`, `PUT /api/items/:id/pin`, and `DELETE /api/items/:id`, asserting 403 and an unchanged Knowledge_Base
    - _Requirements: 21.4, 16.3_

  - [ ] 6.6 Write unit tests for link resolution and backlinks
    - At least one test for each of criteria 6.1, 6.6, and 6.7
    - _Requirements: 21.2, 6.1, 6.6, 6.7_

  - [ ]* 6.7 Write property test for title validation and storage
    - **Property 1: Title validation and storage**
    - **Validates: Requirements 1.4, 1.5, 1.6, 1.7**

  - [ ]* 6.8 Write property test for write invariants
    - **Property 2: Write invariants**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.8, 1.14, 2.11, 11.6**

  - [ ]* 6.9 Write property test for the pin toggle
    - **Property 4: Pin toggle**
    - **Validates: Requirements 1.9**

  - [ ]* 6.10 Write property test for stale saves
    - **Property 5: Stale saves conflict**
    - **Validates: Requirements 4.6**

  - [ ]* 6.11 Write property test for links and backlinks
    - **Property 11: Links and backlinks match a model**
    - **Validates: Requirements 6.1, 6.5, 6.6, 6.7, 6.11**

  - [ ]* 6.12 Write property test for rename
    - **Property 12: Rename rewrites exactly the matching links**
    - **Validates: Requirements 6.8, 6.9**

  - [ ]* 6.13 Write property test for browse views
    - **Property 25: Browse views match a model**
    - **Validates: Requirements 11.7, 11.8, 11.10, 12.1, 12.2, 12.5, 12.7**

  - [ ]* 6.14 Write tests for not-found and database write failures
    - Unknown and malformed identifiers; injected write failures for each operation
    - _Requirements: 1.10, 1.11_

- [ ] 7. Implement the seed script
  - [ ] 7.1 Implement `scripts/seed.ts`
    - Follow the design's Seed_Script: six items through Item_Service in one transaction, including the two items with Thai titles and Thai bodies, the pinned item, a nested tag, a resolved link, and an unresolved link; skip when not empty; English terminal output
    - _Requirements: 17.6, 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8, 22.6_

  - [ ]* 7.2 Write tests for the seed script
    - Empty, non-empty, missing schema, injected failure, and the Thai items
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8_

- [ ] 8. Implement search
  - [ ] 8.1 Implement matching
    - Create `src/domain/matching.ts` (`contains`, `findRanges`, `canUseIndex`)
    - In `canUseIndex`, also return false for unpaired surrogates: SQLite would receive them as U+FFFD and could return false matches
    - _Requirements: 7.5, 7.6_

  - [ ] 8.2 Implement query parsing and formatting
    - Create `src/domain/query.ts` (`parseQuery`, `formatQuery`, `applySuggestion`, `clampQuery`)
    - _Requirements: 7.10, 8.1, 8.2, 8.3, 8.8, 8.9, 8.11, 8.12_

  - [ ] 8.3 Implement the search corpus and Search_Engine
    - Create `src/server/search-corpus.ts` and `search-engine.ts` following the design's steps, and make the repository mark changed rows for the corpus (including restore)
    - _Requirements: 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 8.4, 8.5, 8.6, 9.8, 9.9_

  - [ ] 8.4 Implement highlighting, excerpts, and `GET /api/search`
    - Create `src/domain/highlight.ts` (`highlight`, `pickExcerpt`, `toCells`), add segments and excerpts to results, and add the route
    - _Requirements: 9.5, 10.2, 10.3, 10.4, 10.5, 19.2_

  - [ ] 8.5 Write unit tests for FTS5 search and the Query_Parser
    - At least one test for each of criteria 7.1, 7.4 to 7.9, 8.1 to 8.6, and 8.9
    - Every example in criterion 7.5, through both the index path and the corpus path where term length allows; `=>` matches; `foo.bar` does not match `foo_bar`
    - A Thai term found in the middle of a Thai sentence, and a term shorter than 3 Characters that matches an item
    - _Requirements: 21.2, 21.7, 21.8, 7.1, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.9_

  - [ ] 8.6 Write integration tests for search through the Route Handlers
    - Search reflects create, update, delete, and restore
    - _Requirements: 21.3, 7.3_

  - [ ] 8.7 Write property test that search is total
    - **Property 15: Search is total**
    - **Validates: Requirements 7.7, 7.9, 21.6**

  - [ ] 8.8 Write property test for the query round trip
    - **Property 18: Query round trip**
    - **Validates: Requirements 8.8, 8.9, 21.6**

  - [ ]* 8.9 Write property test that failed writes change nothing
    - **Property 3: Rejected and failed writes change nothing**
    - **Validates: Requirements 1.11, 1.13, 6.10, 11.5, 16.12**

  - [ ]* 8.10 Write property test against the reference matcher
    - **Property 13: Search matches the reference matcher**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.4, 8.5**

  - [ ]* 8.11 Write property test for result order and cap
    - **Property 14: Result order and cap**
    - **Validates: Requirements 7.8, 8.6, 9.9**

  - [ ]* 8.12 Write property test for query parsing
    - **Property 17: Query parsing**
    - **Validates: Requirements 8.1, 8.2, 8.3**

  - [ ]* 8.13 Write property test for suggestions
    - **Property 21: Suggestions**
    - **Validates: Requirements 8.7, 8.10, 8.11**

  - [ ]* 8.14 Write property test for highlighting
    - **Property 23: Highlighting is exact and literal**
    - **Validates: Requirements 10.2, 10.4**

  - [ ]* 8.15 Write property test for excerpt selection
    - **Property 24: Excerpt selection**
    - **Validates: Requirements 10.3, 10.5**

  - [ ]* 8.16 Write property test for highlight cells
    - **Property 37: Highlight cells follow grapheme clusters**
    - **Validates: Requirements 10.2, 10.4**

  - [ ]* 8.17 Write the index routing test
    - For every code point that `canUseIndex` allows, the trigram tokenizer folds it as `contains` does
    - _Requirements: 7.5_

- [ ] 9. Implement Markdown export
  - [ ] 9.1 Implement the export format
    - Create `src/domain/export-format.ts` (`toExportFile`, `parseExportFile`, `exportFileNames`) following the design's Exported_File section
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 13.12, 13.13, 13.14_

  - [ ] 9.2 Implement the Export_Service and `GET /api/export`
    - Create `src/server/export-service.ts` (one read transaction, ZIP built with `fflate`, response only when complete) and the route
    - _Requirements: 13.1, 13.15, 19.2, 22.5_

  - [ ] 9.3 Write unit tests for Markdown export
    - At least one test for each of criteria 13.1 to 13.15, reading output with a YAML 1.2 parser and a CommonMark parser
    - For 13.13, a NUL in a filename appears as U+FFFD in the paragraph (design), while the Export_Parser still recovers it
    - _Requirements: 21.2, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 13.12, 13.13, 13.14, 13.15_

  - [ ] 9.4 Write property test for the export round trip
    - **Property 27: Export round trip**
    - **Validates: Requirements 13.2, 13.11, 13.12, 21.6**

  - [ ]* 9.5 Write property test for export filenames
    - **Property 26: Export filenames**
    - **Validates: Requirements 13.1, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10**

  - [ ]* 9.6 Write property test for exported Markdown structure
    - **Property 28: Exported Markdown structure**
    - **Validates: Requirements 13.3, 13.4, 13.13, 13.14**

- [ ] 10. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run build`. Ensure all tests pass, ask the user if questions arise.

- [ ] 11. Implement the interface language
  - [ ] 11.1 Implement the message catalog and language resolution
    - Create `src/i18n` (`messages`, `translate`, `resolveUiLanguage`) with a message for every error, field, and rule code, enforced by `Record<ErrorCode, MessageKey>` types; add client codes for lost connection and timeout
    - _Requirements: 22.2, 22.4, 22.10, 22.11_

  - [ ] 11.2 Add the provider, language switcher, Sidebar shell, and error pages
    - Resolve the language from the `bd_lang` cookie in the root layout, set `<html lang>`, add `I18nProvider`, `LanguageSwitcher` in a Sidebar shell, and translated `not-found.tsx`, `error.tsx`, and `global-error.tsx`
    - _Requirements: 22.1, 22.3, 22.7, 22.8, 22.9, 22.10, 22.11, 22.13, 22.14_

  - [ ] 11.3 Write the translation completeness test
    - Catalog entries have both versions with matching placeholders; Thai versions contain a Thai letter except for the allowed words; every code has a key; `@babel/parser` finds no literal UI text in any `.tsx` file
    - _Requirements: 21.9, 22.2_

  - [ ]* 11.4 Write property test for interface language resolution
    - **Property 38: Interface language resolution**
    - **Validates: Requirements 22.10, 22.11**

- [ ] 12. Implement the app shell: theme, data loading, navigation, dialogs
  - [ ] 12.1 Implement themes and typography
    - Create `src/domain/theme.ts`, color tokens for both themes, the head script, the Lucide toggle in the Sidebar, scrollbar `color-scheme`, the `:focus-visible` outline, and Thai-safe line heights
    - _Requirements: 9.12, 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 22.12_

  - [ ] 12.2 Write contrast and line-height checks and fix failing colors
    - Test every theme token pair and Shiki high-contrast token color (4.5:1 text, 3:1 icons and focus); add `colorReplacements` or adjust tokens until it passes
    - Fail on `leading-none`, `leading-tight`, `tracking-` classes, or a text line height below 1.5
    - _Requirements: 9.12, 18.7, 22.12_

  - [ ] 12.3 Implement the client data layer
    - Create `src/client/data`: `useKbQuery` with abort and a knowledge-base version counter (mutations, focus, back/forward cache), and an API client with timeouts that returns error codes
    - _Requirements: 4.5, 6.5, 11.10, 12.8_

  - [ ] 12.4 Implement the navigation guard and ConfirmDialog
    - Create `src/client/navigation` (History API guard taking `history` as a parameter, loaded before the router; `AppLink`; `useAppNavigate`; `beforeunload`) and `ConfirmDialog` with focus on Cancel and `Escape` cancelling
    - _Requirements: 4.2, 4.3, 4.4, 4.10_

  - [ ]* 12.5 Write property test for guarded history traversal
    - **Property 7: Guarded history traversal**
    - **Validates: Requirements 4.2, 4.4**

  - [ ]* 12.6 Write property test for theme resolution
    - **Property 36: Theme resolution**
    - **Validates: Requirements 18.2, 18.5, 18.6**

- [ ] 13. Implement rendering and the Item_View
  - [ ] 13.1 Implement URL classification and CodeView
    - Create `src/domain/urls.ts` (`classifyUrl`) and `CodeView` with the lazy Shiki highlighter, literal tokens, and the "Copy Code" button with its success and failure states
    - _Requirements: 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 16.9, 16.10_

  - [ ] 13.2 Implement MarkdownView
    - Follow the design's five steps: link placeholders, GFM extensions, sanitizing allowlist, resolved and unresolved links, safe external links, and remote images as links. Per the design, a wiki-link inside another Markdown link shows as plain Link_Text
    - _Requirements: 3.4, 3.7, 6.1, 6.2, 6.3, 6.4, 6.5, 16.8, 16.9, 16.10, 16.11, 17.4, 17.8, 17.9_

  - [ ] 13.3 Implement the Item_View page
    - Create `src/app/items/[id]/page.tsx` with title, body, code blocks, tags, pin, edit, delete with confirmation, backlinks or the empty message, and the not-found state
    - _Requirements: 1.10, 1.11, 1.12, 2.3, 4.4, 4.5, 4.9, 4.10, 4.11, 6.6, 6.7, 6.12_

  - [ ]* 13.4 Write property test for safe rendered output
    - **Property 33: Rendered output is safe**
    - **Validates: Requirements 2.4, 16.8, 16.9, 16.10**

  - [ ]* 13.5 Write property test for external references
    - **Property 34: External references**
    - **Validates: Requirements 16.11, 17.4, 17.8**

  - [ ]* 13.6 Write property test for fenced code language and copy text
    - **Property 35: Fenced code language and copy text**
    - **Validates: Requirements 2.5, 2.6, 2.8**

  - [ ]* 13.7 Write component tests for MarkdownView, CodeView, and Item_View
    - Copy states, link styles, backlinks, delete dialog focus
    - _Requirements: 1.12, 2.7, 2.9, 2.10, 4.10, 6.3, 6.12_

- [ ] 14. Implement the Editor
  - [ ] 14.1 Implement editor state and shortcut rules
    - Create `src/domain/editor-state.ts` (`isDirty`, `reconcileAfterSave`) and `shortcuts.ts` (`isShortcut`)
    - _Requirements: 4.1, 4.12, 4.13, 6.13, 9.13_

  - [ ] 14.2 Implement the Editor page and fields
    - Create `src/app/editor/page.tsx`: title, body, code blocks, tag field with chips, edit, preview, and split views, 150 ms preview throttle, and the preview error boundary
    - _Requirements: 2.1, 2.2, 2.11, 3.1, 3.2, 3.3, 3.5, 3.6, 3.7, 3.8, 11.1, 11.11_

  - [ ] 14.3 Implement saving and leaving in the Editor
    - Save control and `Ctrl/Cmd+S`, single save in flight, 10 s timeout, saved confirmation, reconciliation, `replaceState` for new items, conflict dialog, save as new after deletion, translated errors with the duplicate-item link, and the navigation guard
    - _Requirements: 1.4, 1.5, 1.6, 1.11, 1.13, 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8, 4.10, 4.13, 4.14, 6.4, 6.13, 9.13, 11.5_

  - [ ]* 14.4 Write property test for editor dirtiness and reconciliation
    - **Property 6: Editor dirtiness and reconciliation**
    - **Validates: Requirements 4.12, 4.13, 6.13**

  - [ ]* 14.5 Write Editor component tests
    - Views, tag entry, save shortcut, dialogs and focus, timeouts, preview failure
    - _Requirements: 3.1, 3.8, 4.1, 4.5, 4.7, 4.8, 4.10, 4.14, 11.1_

- [ ] 15. Implement browsing and data controls
  - [ ] 15.1 Fill in the Sidebar and add the filter state
    - Pinned list, expandable tag tree with counts, languages with counts, load-failure message, and the root-layout context for filters and expanded nodes
    - _Requirements: 11.7, 11.8, 11.9, 11.10, 12.1, 12.2, 12.3, 12.4, 12.8, 12.9, 12.11_

  - [ ] 15.2 Implement the Item_List page
    - Replace `src/app/page.tsx` with the filtered list, filter chips with clear controls (also when empty), and the load-failure message
    - _Requirements: 12.5, 12.6, 12.7, 12.9, 12.10, 12.11_

  - [ ] 15.3 Add the export, backup, and restore controls to the Sidebar
    - Download only on a 2xx response; translated hidden file input; client size check; restore dialog with the item count; success message with the count and Safety_Backup path; translated failures
    - _Requirements: 13.1, 13.15, 14.3, 14.4, 14.6, 15.1, 15.9, 15.10, 15.13, 15.14, 22.1_

  - [ ]* 15.4 Write component tests for the Sidebar and Item_List
    - Filters, chips, error states, failed downloads, restore dialog
    - _Requirements: 12.6, 12.10, 12.11, 13.15, 14.6, 15.1, 15.10, 15.14_

- [ ] 16. Implement the Command_Palette
  - [ ] 16.1 Implement the palette and its keyboard behavior
    - Modal `<dialog>` mounted in the root layout, `Ctrl/Cmd+K`, reducer for query, cursor, entries, and selection, suggestions, abortable search with a 5 s timeout, "New item" with title focus in the Editor, and focus restore
    - _Requirements: 8.7, 8.10, 8.11, 8.12, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.13_

  - [ ] 16.2 Render highlighted search results
    - Show the full title, all tags, and the excerpt using `toCells`, as literal text with the shared `.hit` and `mark` style in both themes
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

  - [ ]* 16.3 Write property test for the query length limit
    - **Property 16: Query length limit**
    - **Validates: Requirements 7.10, 8.12**

  - [ ]* 16.4 Write property test for palette selection and entries
    - **Property 22: Palette selection and entries**
    - **Validates: Requirements 9.3, 9.5, 9.6, 9.7**

  - [ ]* 16.5 Write CommandPalette component tests
    - Open, close, focus, keyboard, highlight markup, error state
    - _Requirements: 9.1, 9.2, 9.4, 9.11, 10.2, 10.4_

- [ ] 17. Final integration
  - [ ] 17.1 Extend the translation completeness test to rendered screens
    - Render the main screens and dialogs in Thai with Thai sample content and fail on Latin words outside the allowed list; route any string found through the catalog
    - _Requirements: 21.9, 22.1, 22.2, 22.4_

  - [ ]* 17.2 Write language switching tests
    - Messages and `lang` change while draft, view, filters, and address stay; another tab's cookie; blocked cookies; export and backup bytes do not depend on the cookie
    - _Requirements: 22.3, 22.5, 22.7, 22.8, 22.9, 22.13, 22.14_

  - [ ]* 17.3 Write scale checks
    - 1,000 items of 20,000 characters (all-Thai and mixed): search within 300 ms, list filtering within 300 ms, export within 10 s; restore a file near 100 MB
    - Report, without failing, the time of the first short-term search after an outside write on all-Thai data (the design says it can exceed 300 ms)
    - _Requirements: 9.8, 12.5, 13.1, 15.11_

- [ ] 18. Final checkpoint - Ensure all tests pass
  - Run `npm test`, `npm run build`, and both scripts in `scripts/smoke/`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. All tests that Requirement 21 demands are required.
- Tasks 1.5 and 12.2 are also required, although Requirement 21 does not demand them: 1.5 checks the Host rule for read requests, and 12.2 is how the colors are made to meet criterion 18.7.
- Each property test uses fast-check with at least 100 runs, lives in its own file under `tests/property/`, and carries the design's comment tag. Shared generators are in `tests/support/arbitraries.ts`; generators for one property stay in its file.
- Unit and integration test titles start with the criterion id.
- Tests use temporary directories, never `./data`. Test files must type-check, because `next build` checks them.
- The smoke scripts need port 3000 free and are not part of `npm test`.

### Manual browser checks (for you, not coding tasks)

- Theme on first paint and after an OS theme change
- Interface language on first paint, with and without a saved choice
- Split layout at 1,024 px
- Back and forward guard in Chrome, Edge, and Firefox
- Keyboard-only walkthrough and focus visibility
- `Ctrl+K` and `Ctrl+S` with the Thai layout active
- Stacked Thai marks in every view and both themes
- Highlighting inside Thai clusters in Chrome, Edge, and Firefox
- Hot reload updates an open page under `npm run dev` with no CSP errors in the console
- "Copy Code" in a real browser
- Preview, language switch, and Sidebar updates feel immediate (criteria 3.3, 22.8, 12.8)
- Connection refusal from another device
- `dev`, `start`, `build`, `test`, and `seed` with the network off

Full WCAG conformance also needs testing with assistive technology and expert review.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5", "1.6", "2.1"] },
    { "id": 5, "tasks": ["2.2", "2.4"] },
    { "id": 6, "tasks": ["2.3", "2.5", "2.6", "2.7", "2.8", "2.9", "2.10"] },
    { "id": 7, "tasks": ["3.1"] },
    { "id": 8, "tasks": ["3.2"] },
    { "id": 9, "tasks": ["3.3", "4.1"] },
    { "id": 10, "tasks": ["4.2"] },
    { "id": 11, "tasks": ["4.3"] },
    { "id": 12, "tasks": ["4.4"] },
    { "id": 13, "tasks": ["4.5", "4.6", "4.7", "4.8"] },
    { "id": 14, "tasks": ["6.1"] },
    { "id": 15, "tasks": ["6.2"] },
    { "id": 16, "tasks": ["6.3"] },
    { "id": 17, "tasks": ["6.4", "6.5", "6.6", "6.7", "6.8", "6.9", "6.10", "6.11", "6.12", "6.13", "6.14", "7.1"] },
    { "id": 18, "tasks": ["7.2", "8.1", "8.2"] },
    { "id": 19, "tasks": ["8.3"] },
    { "id": 20, "tasks": ["8.4"] },
    { "id": 21, "tasks": ["8.5", "8.6", "8.7", "8.8", "8.9", "8.10", "8.11", "8.12", "8.13", "8.14", "8.15", "8.16", "8.17", "9.1"] },
    { "id": 22, "tasks": ["9.2"] },
    { "id": 23, "tasks": ["9.3", "9.4", "9.5", "9.6", "11.1"] },
    { "id": 24, "tasks": ["11.2"] },
    { "id": 25, "tasks": ["11.3", "11.4"] },
    { "id": 26, "tasks": ["12.1"] },
    { "id": 27, "tasks": ["12.2", "12.3"] },
    { "id": 28, "tasks": ["12.4"] },
    { "id": 29, "tasks": ["12.5", "12.6", "13.1"] },
    { "id": 30, "tasks": ["13.2"] },
    { "id": 31, "tasks": ["13.3"] },
    { "id": 32, "tasks": ["13.4", "13.5", "13.6", "13.7", "14.1"] },
    { "id": 33, "tasks": ["14.2"] },
    { "id": 34, "tasks": ["14.3"] },
    { "id": 35, "tasks": ["14.4", "14.5", "15.1"] },
    { "id": 36, "tasks": ["15.2"] },
    { "id": 37, "tasks": ["15.3"] },
    { "id": 38, "tasks": ["15.4", "16.1"] },
    { "id": 39, "tasks": ["16.2"] },
    { "id": 40, "tasks": ["16.3", "16.4", "16.5"] },
    { "id": 41, "tasks": ["17.1"] },
    { "id": 42, "tasks": ["17.2", "17.3"] }
  ]
}
```
