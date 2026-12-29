# Design Document: braindump-knowledge-base

## Overview

braindump is a single-user web app that runs on the developer's machine. A small Node server hosts a Next.js App Router application. Route Handlers call a TypeScript service layer that stores items in one SQLite table and searches them by substring with an FTS5 trigram index. The browser fetches all data from those handlers. The interface is in Thai or English.

Several parts of the app must agree on what a search match is, what a wiki-link is, how titles compare, how names sort, and how tags normalize. Each of these rules lives in one pure module under `src/domain`, used by both server and browser.

### Key decisions

| Area | Choice | Rejected | Reason |
|---|---|---|---|
| Data access | `better-sqlite3` with hand-written SQL | Drizzle ORM | FTS5 and triggers need raw SQL anyway, and the schema is one table. |
| Code highlighting | Shiki with its JavaScript regex engine | Prism | VS Code grammars, high-contrast light and dark themes applied in one pass, and theme colors that a test can read and check against 4.5:1. The engine needs no WASM. |
| Server API | Route Handlers only | Server Actions | Explicit 403 status, abortable 10 s timeouts, in-process tests of cross-origin rejection, and no action body limit. |
| Host and Origin checks, binding | Custom server `server.ts` in front of Next | `next dev -H` with `proxy.ts` | `proxy.ts` misses some dev requests and buffers only 10 MB of a body. See research items 3 and 4. |
| Item storage | One `items` table, code blocks and tags as JSON columns | Child tables | An item is always read and written whole. Triggers on one table cannot miss a change. |
| Search index | FTS5 `trigram` tokenizer, fed by triggers that use built-in SQL only | A JavaScript word tokenizer behind app-defined SQL functions; `unicode61` | Thai has no spaces between words, so search matches substrings. Other SQLite tools can write to the database. |
| Matching rule | One case-insensitive `u`-mode regular expression | `LIKE`, `toLowerCase` | It applies Unicode simple case folding and keeps accents, which is criterion 7.5 exactly. |
| Terms the index cannot answer (mainly 1 or 2 Characters) | Scan an in-memory copy of the indexed text | `LIKE`; an SQL function per query; prefix lookup in `fts5vocab` | `LIKE` folds ASCII only. The SQL function took up to 310 ms on all-Thai data, the copy 40 ms. The lookup needs padded text and case rules of its own. See research item 11. |
| Name order | `Intl.Collator('th')`, applied on the server only | Sorting in the browser too; SQL collations | One implementation. `better-sqlite3` cannot register a collation. |
| Interface language | Cookie read by the root layout, small typed catalog | `localStorage` with an inline script; an i18n library with locale routes | The server can render the right language at first paint, and the page address never changes (22.9). |
| Data freshness | Client components fetch from Route Handlers | Server Components reading SQLite | There is no router cache to invalidate, so a view opened after a change always refetches. |
| Export boundary | Body length and block offsets in frontmatter | Delimiter comments, Markdown parsing | Exact for any content, including unclosed fences and text that looks like a delimiter. |
| Command palette | Own combobox in a native `<dialog>` | `cmdk` | The selection, suggestion, and cursor rules in Requirements 8 and 9 are specific. |

### Research findings

Items 1 to 8 were checked on 2026-12-29 against documentation, published package contents, and Next.js v16.5.3 source, without running anything. Items 9 to 15 cover the search and language changes and were checked on 2026-12-30. "Measured" means run on this machine (Node 22.22.0, `better-sqlite3@13.2.0` with SQLite 3.54.1, Edge 159) in a temporary folder outside the project. Content was rephrased for compliance with licensing restrictions.

1. **TypeScript 7 works with `next build`.** TypeScript 7 has no JavaScript compiler API, and Next.js type-checks with the project's `tsc` CLI by default ([Next.js TypeScript docs](https://nextjs.org/docs/app/api-reference/config/typescript)). Use `typescript@7.1.2`. The CLI checks every file the tsconfig includes, so test files must type-check. If the build check fails, pin `typescript@~6.0`.
2. **`better-sqlite3@13.2.0` needs no compiler on Windows.** The package ships `prebuilds/win32-x64.node` ([file list](https://unpkg.com/better-sqlite3@13.2.0/?meta)), sets `"gypfile": false` ([package.json](https://unpkg.com/better-sqlite3@13.2.0/package.json)), and has used N-API since version 13 ([releases](https://github.com/WiseLibs/better-sqlite3/releases)). The bundled SQLite 3.54.1 includes FTS5 ([compile options](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/compilation.md)). Types come from `@types/better-sqlite3`.
3. **Body limits.** Server Actions default to 1 MB ([serverActions](https://nextjs.org/docs/15/app/api-reference/config/next-config-js/serverActions)). With a proxy file, Next buffers the first 10 MB of a body and passes the truncated body on without failing the request ([proxyClientMaxBodySize](https://nextjs.org/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize)). This design uses neither. The restore handler reads the raw stream and enforces the 100 MB limit itself.
4. **Proxy does not see every request in development.** The dev server runs its own handlers before route resolution, which is where the proxy runs ([router-server.ts](https://github.com/vercel/next.js/blob/v16.5.3/packages/next/src/server/lib/router-server.ts)). Criterion 16.2 applies to every request, so the check has to sit in front of Next, in a [custom server](https://nextjs.org/docs/app/guides/custom-server). Next advises a custom server only when the built-in one cannot meet a requirement, which is the case here.
5. **The dev server calls the npm registry.** To show a "newer version" notice it fetches `dist-tags` for `next`, with no telemetry check ([source](https://github.com/vercel/next.js/blob/v16.5.3/packages/next/src/server/dev/hot-reloader-shared-utils.ts)). That breaks criterion 17.3, so `server.ts` rejects non-loopback `fetch` calls. Next treats the failure as "version unknown".
6. **Binding.** `next dev` and `next start` listen on `0.0.0.0` by default ([CLI](https://nextjs.org/docs/app/api-reference/cli/next)). The custom server calls `listen(3000, '127.0.0.1')`.
7. **Upgrade requests.** A Next custom server attaches its own `upgrade` listener on the first request ([next.ts](https://github.com/vercel/next.js/blob/v16.5.3/packages/next/src/server/next.ts)). `server.ts` only prepends a Host check and does not call `getUpgradeHandler()`.
8. **Other tools.** Shiki's JavaScript engine supports all built-in languages ([regex engines](https://shiki.style/guide/regex-engines)). Vitest 5 needs Node 22.12 or later ([migration guide](https://raw.githubusercontent.com/vitest-dev/vitest/main/docs/guide/migration/index.md)); this machine has 22.22.0.
9. **Trigram tokenizer.** A quoted phrase matches any substring of 3 or more characters. Shorter full-text queries match nothing ([FTS5 docs](https://sqlite.org/fts5.html#the_trigram_tokenizer)). Measured: a Thai word is found mid-sentence, and `LIKE` does not match `É` with `é`. Triggers built from `json_each` and `group_concat` work with `trusted_schema` off, and writes from a second SQLite build (`node:sqlite`, 3.50.4) update the index.
10. **Case folding.** A `u`-mode case-insensitive regular expression uses Unicode simple case folding ([ECMAScript](https://tc39.es/ecma262/multipage/text-processing.html#sec-runtime-semantics-canonicalize-ch)). Measured over every code point: the tokenizer agrees with it for all ASCII and all caseless characters, except that it merges U+FFFD, U+FFFE, and U+FFFF. It misses some newer case pairs among other characters (865 code points are affected, for example `в` and its historic form U+1C80). A NUL inside a `MATCH` string is a syntax error.
11. **Speed.** Measured with 1,000 items of 20,000 characters: trigram `MATCH` with `bm25` took under 30 ms. For short terms on all-Thai text, a scan through an SQL function took 235 to 310 ms, `instr` 150 ms, and a scan of strings already in JavaScript 7 to 40 ms after a load of 290 ms.
12. **Thai collation.** Measured: `Intl.Collator('th')` ignores spaces and punctuation and sorts Thai before Latin script, as Name_Order requires.
13. **Painting inside a Thai cluster.** Measured in Edge: element boundaries do not disturb shaping, but a consonant and its marks are painted as one unit. A `<mark>` around only the consonant colors the marks too, and a `<mark>` around only a vowel or tone mark shows nothing.
14. **Line height.** Measured: Thai marks in the Windows fallback fonts reach 1.0 em above and 0.2 em below the baseline. With Consolas as the first font, a line height of 1.25 clips them.
15. **Platform features.** `KeyboardEvent.code` names the physical key under any layout ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code)). Reading `cookies()` in the root layout makes pages render per request ([Next.js](https://nextjs.org/docs/app/api-reference/functions/cookies)). React 19 moves a `<title>` rendered by any component into `<head>` ([React](https://react.dev/reference/react-dom/components/title)).

To confirm in the first implementation tasks, because they were not run: the TypeScript 7.1.2 build check, hot reload through the custom server, and a restore larger than 10 MB through `npm start`. Highlighting inside Thai clusters was not checked in Firefox.

### Dependencies

Runtime: `next@16.5.3`, `react@19.3.1`, `react-dom@19.3.1`, `better-sqlite3@13.2.0`, `shiki@4.8.3`, `lucide-react@1.96.0`, `react-markdown@10.1.0`, `yaml@2.9.1`, `fflate@0.8.4`, `zod@4.6.7`, `tsx`, `cross-env`, `mdast-util-from-markdown`, `rehype-sanitize`, and the four GFM `micromark-extension-gfm-*` packages (table, task-list-item, strikethrough, autolink-literal) with their `mdast-util-gfm-*` counterparts.

Development: `typescript@7.1.2`, `tailwindcss@4.3.5`, `@tailwindcss/postcss`, `vitest@5.1.2`, `fast-check@5.0.1`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@babel/parser@8.1.9` (reads `.tsx` files in the translation test), and `@types/*`.

Translation, collation, and text segmentation need no library: the catalog is a TypeScript object, and `Intl.Collator` and `Intl.Segmenter` are built in.

`remark-gfm` is not used because it also enables footnotes, which criterion 3.4 does not include. `tsx` and `cross-env` are runtime dependencies because `npm start` needs them.

## Architecture

```mermaid
flowchart LR
  subgraph B["Browser"]
    UI["Client components<br/>Editor, ItemView, Sidebar,<br/>ItemList, CommandPalette"]
  end
  subgraph P["Node process (server.ts) on 127.0.0.1:3000"]
    G["Request guard and<br/>security headers"]
    N["Next.js pages and<br/>Route Handlers"]
    S["Services: items, search,<br/>export, backup, restore"]
    C["Search corpus<br/>(in memory)"]
  end
  DB[("data/kb.sqlite<br/>items + search_index")]
  F["data/backups"]
  D["src/domain<br/>pure shared rules"]
  M["src/i18n<br/>Thai and English catalog"]
  UI -->|fetch| G --> N --> S --> DB
  S --> C
  C -.->|reads| DB
  S --> F
  D -.-> UI
  D -.-> S
  M -.-> UI
  M -.->|first paint language| N
```

### Server process

```ts
// server.ts (outline)
process.env.NEXT_TELEMETRY_DISABLED = '1'
blockOutboundFetch()                       // globalThis.fetch allows loopback URLs only
const { default: next } = await import('next')
const app = next({ dev: process.env.NODE_ENV !== 'production', hostname: '127.0.0.1', port: 3000 })
await app.prepare()
const server = createServer(guarded(app.getRequestHandler(), 3000))
server.prependListener('upgrade', (req, socket) => {
  if (checkRequest(req, 3000) !== 'ok') socket.destroy()
})
server.listen(3000, '127.0.0.1')
```

`guarded` does three things in order:

1. Reject with 403 and an empty body (so there is no text to translate) when `Host` is not `localhost:3000`, `127.0.0.1:3000`, or `[::1]:3000`, or when the method is not GET, HEAD, or OPTIONS and an `Origin` header is present and differs from `http://<Host>`.
2. Set the security headers below, and drop any `Access-Control-Allow-Origin` header that Next tries to set.
3. Pass the request to Next.

Mutating Route Handlers call the same `checkRequest` again. This is a second layer, and it lets tests exercise rejection by calling a handler directly.

| Header | Value | Purpose |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'` (development adds `'unsafe-eval'` to `script-src`) | 16.13, 17.2, 17.3 |
| `X-DNS-Prefetch-Control` | `off` | 17.9 |
| `Referrer-Policy` | `same-origin` | 16.11 |
| `X-Content-Type-Options` | `nosniff` | Content safety |
| `Cross-Origin-Resource-Policy` | `same-origin` | Other sites cannot embed API responses |

`'unsafe-inline'` is needed for Next's inline scripts, the theme script, and Shiki's style attributes. Script injection is prevented by the Renderer (no raw HTML, sanitized output), and the CSP's main job is keeping requests on this origin.

### npm scripts

```json
{
  "type": "module",
  "engines": { "node": ">=22.12" },
  "scripts": {
    "dev": "cross-env NODE_ENV=development NEXT_TELEMETRY_DISABLED=1 tsx server.ts",
    "build": "cross-env NEXT_TELEMETRY_DISABLED=1 next build",
    "start": "cross-env NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 tsx server.ts",
    "seed": "tsx scripts/seed.ts",
    "test": "vitest run"
  }
}
```

Fonts are system fonts (the stacks name Leelawadee UI, Thonburi, and Noto Sans Thai for Thai) and icons are bundled, so build and run need no network. `data/` is listed in `.gitignore`. Script and server log output is English (22.6).

### Project layout

```
server.ts
next.config.ts
src/
  app/            layout.tsx, page.tsx (Item_List), items/[id]/page.tsx, editor/page.tsx,
                  not-found.tsx, error.tsx, global-error.tsx, api/**/route.ts
  domain/         pure modules, no I/O
  i18n/           messages (catalog), translate, language (resolution)
  server/         db, repository, item-service, search-engine, search-corpus,
                  export-service, backup-service, restore-service, http/
  client/         data, navigation, theme, i18n, components
scripts/seed.ts
tests/
data/             kb.sqlite, backups/   (created at run time, git-ignored)
```

### Save flow

```mermaid
sequenceDiagram
  participant E as Editor
  participant H as PUT /api/items/:id
  participant S as Item_Service
  participant DB as SQLite
  E->>H: input and baseRevision (abort after 10 s)
  H->>S: update
  S->>DB: BEGIN IMMEDIATE and read stored item
  alt item missing
    S-->>E: 404, offer to save as new item
  else revision differs
    S-->>E: 409 conflict with stored item
  else invalid input or duplicate title
    S-->>E: 400 or 409, nothing written
  else accepted
    S->>DB: if renamed, rewrite links in other items
    S->>DB: update item (triggers reindex)
    S->>DB: COMMIT
    S-->>E: stored item and new revision
  end
```

## Components and Interfaces

### Domain modules (`src/domain`)

| Module | Exports | Requirements |
|---|---|---|
| `matching.ts` | `contains`, `findRanges`, `canUseIndex` | 7.5, 7.6, 10.2 |
| `shortcuts.ts` | `isShortcut` | 4.1, 9.1, 9.13 |
| `wiki-links.ts` | `parseWikiLinks`, `formatWikiLink`, `rewriteWikiLinks` | 5, 6.8 |
| `title.ts` | `titleKey`, `validateTitle` | 1.4–1.7, 6.1 |
| `tags.ts` | `normalizeTag`, `splitTagInput`, `buildTagTree`, `suggestTags` | 8.7, 11 |
| `languages.ts` | language list, aliases, `resolveLanguage`, `suggestLanguages` | 2, 8.10 |
| `query.ts` | `parseQuery`, `formatQuery`, `applySuggestion`, `clampQuery` | 7.10, 8 |
| `filters.ts` | `matchesFilters`, `compareNames`, `compareCodePoints`, list orderings | 6.6, 7.8, 8.4–8.6, 11.7, 12 |
| `validation.ts` | `validateItem` (create, update, restore, seed) | Validation_Rules, 16.7 |
| `highlight.ts` | `highlight`, `pickExcerpt`, `toCells` | 10 |
| `export-format.ts` | `toExportFile`, `parseExportFile`, `exportFileNames` | 13 |
| `backup-format.ts` | `serializeBackup`, `parseBackup` | 14, 15 |
| `editor-state.ts` | `isDirty`, `reconcileAfterSave` | 4.12, 4.13, 6.13 |
| `urls.ts`, `theme.ts` | `classifyUrl`, `resolveTheme` | 16.10, 16.11, 17.4, 18 |

#### Name order

`compareNames(a, b)` is `new Intl.Collator('th').compare(a, b)`, with `compareCodePoints` breaking ties. It orders titles (by Title_Key), tags, and languages. Only the server sorts names: lists arrive at the browser in order, and filtering them keeps that order. `compareCodePoints` alone orders export identifiers, because JavaScript's default comparison uses UTF-16 units. Title_Key equality never uses the collator, which treats `a-b` and `ab` as equal.

#### Matching

```ts
function contains(text: string, term: string): boolean
function findRanges(text: string, terms: string[]): Array<[start: number, end: number]>  // UTF-16 offsets
function canUseIndex(term: string): boolean
```

- `contains` builds a regular expression from the term with flags `iu`, escaping only the syntax characters `^ $ \ . * + ? ( ) [ ] { } |` (the `u` flag rejects other escapes). This is criterion 7.5: simple case folding, no accent removal, and no normalization. A precomposed `é` and `e` followed by U+0301 are therefore different, and `cafe` does match a `café` stored in the two-Character form.
- `findRanges` finds every occurrence of every term, including overlapping ones (a lookahead pattern), and merges the ranges. `aa` in `aaa` marks all three characters.
- `canUseIndex` is true when the term has 3 or more Characters, each one is ASCII or caseless (`toLowerCase` and `toUpperCase` both return it unchanged), and none is U+0000, U+FFFD, U+FFFE, or U+FFFF (research item 10). Thai, digits, symbols, and English terms of that length use the index; `été` does not.

#### Wiki-links

```ts
interface WikiLink { text: string; start: number; end: number }
function parseWikiLinks(body: string): WikiLink[]
function formatWikiLink(text: string): Result<string>
function rewriteWikiLinks(body: string, newText: (l: WikiLink) => string | null): Result<string>
```

`parseWikiLinks`:

1. Parse the body with `mdast-util-from-markdown` (CommonMark only) and collect the offset ranges of `code` and `inlineCode` nodes. micromark skips a leading U+FEFF, so shift these ranges by one when the body starts with it.
2. Scan the raw body for `[[`, Link_Text, `]]`. After each candidate, resume one character after its start, so `[[[A]]]` yields `[[A]]`.
3. Drop candidates that start inside a code range or follow an odd number of backslashes.

`rewriteWikiLinks` replaces only the characters between the brackets, working from the last link to the first so offsets stay valid.

### Server components

#### Database (`db.ts`)

`openDatabase(dataDir)`:

1. Create `dataDir` if missing and open `kb.sqlite`.
2. Set `journal_mode = WAL` and `busy_timeout = 5000`.
3. In one immediate transaction, create every missing table, view, and trigger. If the search table or any trigger was missing, rebuild the index from `search_source`.

No SQL functions are registered.

`getDb()` caches the connection on `globalThis` (so hot reload reuses it) only after success. A failure raises `database_unavailable` with the path, leaves the file as it was, and the next request tries again. The data directory is `./data`, overridden by `BRAINDUMP_DATA_DIR` in tests. The database opens on the first request, so `next build` never touches it.

#### Item_Service (`item-service.ts`)

```ts
create(input: ItemInput): Result<Item>
update(id: string, input: ItemInput, baseRevision: string): Result<{ item: Item; renamedFrom?: string }>
setPinned(id: string, pinned: boolean): Result<Item>
remove(id: string): Result<void>
```

Each call runs in one immediate transaction.

- **Normalize, then validate.** Trim the title, convert CRLF and CR to LF, normalize and deduplicate tags, then apply `validateItem`. Text with unpaired surrogates is rejected because SQLite cannot store it unchanged.
- **Identifiers** are `crypto.randomUUID()`.
- **Revision** is the SHA-256 of `JSON.stringify([title, body, codeBlocks, sortedTags])`, with each code block as `[language, filename, content]`. A content hash means pinning, or a change that was later reverted, causes no conflict (4.6).
- **No-op save:** if the normalized input equals the stored content, keep `updatedAt`.
- **Duplicate title:** look up `title_key` among other items and return the other item's id and title.
- **Rename:** when the stored title changes, rewrite links whose `titleKey` equals the old key, first in the submitted body, then in every other item whose `link_keys` contains the old key. Changed items get the renamed item's `updatedAt`. If any rewritten item breaks the size limit, reject the whole rename and name that item.

**Backlinks** are the other items whose `link_keys` contains this item's `title_key`, in Name_Order of `title_key`.

#### Search_Engine (`search-engine.ts`)

All reads of one search run in one read transaction.

1. Keep the first 500 code points of the query.
2. A blank query returns the 10 most recently updated items (9.5).
3. `parseQuery`: split at whitespace into filters and terms. Terms stay as typed. With no term and no filter, return nothing.
4. **Indexed terms** (`canUseIndex`) select candidates with `search_index MATCH '"t1" AND "t2"'`. Each term is a quoted phrase with `"` doubled, so every character in it is literal. Without indexed terms, every item is a candidate.
5. **Other terms:** a candidate stays only if `contains` finds each of them in some column of the search corpus.
6. **Scores:** if any term has 3 or more Characters, query `bm25(search_index)` with those terms (NUL-containing ones excepted) joined by `OR`; rows it does not return score 0. `bm25` adds up one value per phrase, so a row holding all terms scores the same as with `AND`. All columns have equal weight.
7. Apply `tag:` and `lang:` filters with `matchesFilters` on item metadata.
8. Sort by "title contains every term" (`contains`), `bm25` ascending (lower is better), `updatedAt` descending, then Name_Order of `titleKey`. Filter-only queries use the last two keys.
9. Take 50, load those items, and add highlight segments and an excerpt.

Terms contain no whitespace, and the corpus joins code blocks, filenames, and tags with line feeds, so a match never spans two of them.

**Search corpus (`search-corpus.ts`).** A map from `rid` to the five `search_index` columns, held in memory (about 40 MB for 1,000 items of 20,000 Thai characters). Before each search it checks `PRAGMA data_version`, which changes when another connection commits, and reloads everything if it did. The app's own writes go through the repository, which marks the affected rows so that only those are read again. A full load took 290 ms in the worst case, so after answering a blank query (the palette opening) the server refreshes the corpus, ahead of the first keystroke. A first short-term search right after an outside write can still exceed 300 ms at that worst-case size.

**Excerpt selection:** prefer the first term with no match in the title or tags, otherwise any term. Search the body, then each code block's content, then each filename. Cut a window of at most 160 code points centered on the match (or the first 160 of a longer match). Move the window edges to grapheme cluster boundaries (`Intl.Segmenter`), inward when the match stays whole, otherwise outward if the window stays within 160, so an excerpt does not start with a vowel or tone mark that lost its consonant. Highlight ranges are found in the whole field and clipped to the window. Ellipses, if any, are CSS only.

#### Export_Service, Backup_Service, Restore_Service

Downloads are named `braindump-export-<time>.zip` and `braindump-backup-<time>.json`. These services never read the interface language, so names and contents are the same in both (22.5).

- **Export** reads all items in one transaction, builds the ZIP in memory with `fflate`, and responds only when it is complete (13.15). ZIP entry times are the export time, because ZIP cannot hold dates outside 1980–2099.
- **Backup** reads all items in one transaction and encodes them one item at a time into buffers before responding, so a read failure sends no data and no single huge string is built.
- **Restore**:
  1. Read the body stream and stop with 413 once it passes 104,857,600 bytes.
  2. Decode as strict UTF-8 (a BOM is removed) and parse JSON.
  3. Check format, version, and `items`. Apply the same title trimming and line-ending conversion as a save (app-made files are unchanged by it), then validate every item and in-file uniqueness of `id` and `title_key`. Collect the first 20 violations in item order.
  4. In one immediate transaction: write the Safety_Backup synchronously to `data/backups/safety-<time>-<random>.json` (open with `wx`, then `fsync`), delete all items, insert the new ones.

  Writing the Safety_Backup while holding the write lock guarantees that it holds exactly the data being replaced. Any failure rolls back.

#### HTTP API

| Method and path | Result | Errors |
|---|---|---|
| `GET /api/items?tag&lang` | Item_List entries | |
| `POST /api/items` | 201, item | 400, 409 `duplicate_title`, 413 |
| `GET /api/items/:id` | item, revision, backlinks | 404 |
| `PUT /api/items/:id` | item, revision, `renamedFrom` | 400, 404, 409 `conflict` or `duplicate_title`, 413 |
| `PUT /api/items/:id/pin` | item | 404 |
| `DELETE /api/items/:id` | 204 | 404 |
| `GET /api/nav` | pinned list, tag tree, flat tag list, languages, item count; all in Name_Order | |
| `GET /api/titles` | `id` and `titleKey` for link resolution | |
| `GET /api/search?q` | Search_Results | |
| `GET /api/export` | `.zip` attachment | 500 |
| `GET /api/backup` | `.json` attachment | 500 |
| `POST /api/restore` | `restored`, `safetyBackupPath` | 400 `invalid_backup`, 413 |

A shared wrapper applies the request check, a body size cap (8 MB for item requests, 100 MB for restore), `Cache-Control: no-store`, `force-dynamic`, and error mapping. A malformed id gets 404. Only POST, PUT, and DELETE handlers write (16.5).

Errors are `{ error: { code, message, details } }`. `code` and `details` hold everything the UI needs to write its own message in either language: field and rule codes, limits, item titles and positions. `message` is English for command-line clients (15.9), and the UI never shows it.

### Client components (`src/client`)

**Data layer.** `useKbQuery(url)` fetches on mount, when the URL changes, and when a knowledge-base version counter changes. It aborts superseded requests. The counter increases after every successful mutation, on window focus, and when the browser brings a page back from its back/forward cache. This covers 6.5, 11.10, and 12.8.

**Navigation guard (4.2).** The design assumes the App Router offers no way to cancel back or forward, so the guard works on the History API:

- A module loaded before the router wraps `history.pushState` and `replaceState` to stamp each entry with an index.
- A capture-phase `popstate` listener runs before Next's listener. If the editor is dirty, it calls `stopImmediatePropagation()`, returns to the editor's entry with `history.go(-delta)`, and opens the discard dialog. On confirm it repeats `history.go(delta)` and lets Next handle it.
- In-app links use `AppLink` (`next/link` with `onNavigate`) and code uses `useAppNavigate()`. Both ask the guard first. All in-page anchors also go through `AppLink`.
- `beforeunload` covers reload, tab close, and leaving the site (4.3).

The guard takes `history` as a parameter so tests can drive it with a fake.

**Editor** (`/editor?draft=<nonce>&title=…` for new items, `/editor?id=<id>` for existing ones).

- Fields: title, Markdown body, a list of code blocks (add at the end, remove; language selector defaulting to `plaintext`, filename, content), and a tag field with one removable chip per normalized tag.
- Holds `draft` and `baseline`. `isDirty` is true when the tag field has text or the draft differs from the baseline (tags compared as a set).
- The save button and `Ctrl/Cmd+S` commit the tag field and save (the shortcut is matched by `isShortcut` and calls `preventDefault`). Further saves are ignored while one is in flight. Success shows a confirmation for 2 s.
- After a save, `reconcileAfterSave(submitted, stored, current)` adopts stored values for fields the user did not touch during the save and keeps the rest. After a rename it also rewrites links in a body the user kept typing in. The baseline becomes `stored`.
- After the first save of a new item, `history.replaceState` adds `id` to the URL. The component is keyed on `draft ?? id`, so it does not remount and lose input.
- Views: edit, preview, split (default). Split is two columns from 1,024 px. The preview is throttled at 150 ms, so it updates while typing, and an error boundary shows the failure message without touching the draft.
- A save that times out may still have reached the server. The next save then opens the conflict dialog.

**MarkdownView** renders both Item_View and preview, which makes them identical (3.7).

1. Run `parseWikiLinks`, and replace each link with a placeholder built from private-use characters that the body does not contain. This keeps `[[__init__]]` from being formatted and makes the parser the only judge of what is a link.
2. Render with `react-markdown`, the four GFM extensions, a plugin that turns placeholders into links, and `rehype-sanitize` with an explicit allowlist. Raw HTML is shown as text.
3. A placeholder that lands inside code or a URL is restored to its original text. One inside another link shows as plain Link_Text, because HTML cannot nest links.
4. Resolved links go to `/items/<id>`. Unresolved links are dashed and go to the editor with the trimmed text as title.
5. `classifyUrl` handles other links and images: unsupported schemes become plain text, external `http(s)` links get `target="_blank" rel="noopener noreferrer"`, and remote images become links (plain label when already inside a link). Loopback host names on the server port count as App_Origin.

**Item_View** (`/items/<id>`) shows the title, rendered body, code blocks with language and filename, tags, and edit, delete, and pin controls. The pin control shows the current state. A "Backlinks" section lists linking items or says that none exist. A 404 shows the not-found message.

**CodeView** renders Code_Blocks and Fenced_Code. It tokenizes with a lazily created Shiki highlighter and renders tokens as React spans, so code is always literal text. Plain text shows until the highlighter is ready. The "Copy Code" button is always visible and writes the exact content (Fenced_Code without its final newline) through `navigator.clipboard`. It reads "Copied" for 2 s after success.

**CommandPalette.** `Ctrl/Cmd+K` opens a modal `<dialog>` with a blank query and focus in the input. A reducer owns query, cursor, entries, and selection: suggestions first, then items, then "New item". Arrows wrap, the selected entry scrolls into view, and selection resets to the first entry when the query or suggestions change. `Enter` accepts a suggestion, opens an item, or opens a new draft with focus in the title field. `Escape` closes and restores the previous focus. Suggestions filter the `/api/nav` lists: tags that `contains` the typed value (leading `#` removed), languages whose name or alias starts with it. Each keystroke sends a search and aborts the previous one, with a 5 s timeout.

**Highlighted text.** `highlight` returns segments that mark exactly the matched Characters. Edge paints a Thai grapheme cluster as one unit (research item 13), so a highlight cannot visibly stop between a consonant and its mark. `toCells` groups the segments by cluster, and the component renders:

- a fully matched cluster inside `<mark>`;
- a partly matched cluster as `<span class="hit">` holding the whole cluster, with `<mark>` around just the matched Characters inside it.

`.hit` and `mark` share one style, which changes only the background. The DOM marks exactly the matched Characters, and the screen shows the whole cluster highlighted, including when only a vowel or tone mark matched. Keeping the text color means base and marks never differ. The style adds no padding, border, font weight, or letter spacing, which would break shaping.

**Keyboard shortcuts.** `isShortcut(event, letter)` requires `Ctrl` or `Cmd` without `Alt` (AltGr) or `Shift`, and then either `event.key` is that letter, or `event.code` is `KeyK` or `KeyS` and `event.key` is not a Latin letter. Under a Thai layout the physical key matches (9.13). Under Dvorak or AZERTY the key labeled with the letter still works.

**Sidebar and ItemList.** The Sidebar shows pinned items, the tag tree, languages with counts, and controls for theme, export, backup, and restore. Selecting a tag or language replaces that one filter and opens the Item_List, which shows each active filter as a chip with a clear button, even when the list is empty. Active filters and expanded tree nodes live in a context in the root layout, so opening an item keeps them and a reload resets them.

**ConfirmDialog** serves discard, conflict, delete, restore, and "save as new item". Focus starts on Cancel and `Escape` cancels. The delete dialog names the item and says deletion is permanent, and a confirmed delete returns to the Item_List. The restore dialog states the current item count, and success shows the restored count and the Safety_Backup path.

All controls are native buttons, links, and form fields, so they are reachable by keyboard.

**Theme.** An inline script in `<head>` sets `data-theme` only when `localStorage` holds `dark` or `light` (inside `try`). Without the attribute, CSS `prefers-color-scheme` applies, so the first paint is right and OS changes apply at once. A toggle button with Lucide icons sets the attribute and saves the choice. Colors are CSS variables, including the search highlight background, which must keep 4.5:1 against the text color. Each theme sets `color-scheme`, and Shiki uses `github-light-high-contrast` and `github-dark-high-contrast` through CSS variables. A global `:focus-visible` rule draws a 2 px outline.

**Thai typography (22.12).** Body text and code use line height 1.6, and every Tailwind text size is overridden in `@theme` to at least 1.5 (several defaults are 1.2 to 1.43). UI and Item text use no `leading-none`, `leading-tight`, letter spacing, or fixed heights that would clip, so stacked marks fit inside their line.

### Interface language (`src/i18n`, `src/client/i18n`)

**Catalog.** `messages.ts` maps each key to both versions, `{ en: 'Save', th: 'บันทึก' }`, so TypeScript rejects an entry that lacks one. `translate(language, key, params)` fills `{name}` placeholders. Messages are worded to need no plural forms ("Restored items: {count}"). The switcher labels `ไทย` and `English` are entries with identical versions. Titles, bodies, code, filenames, tags, language names, `tag:`, and `lang:` never pass through the catalog.

**First paint.** The root layout resolves the language on the server, renders `<html lang>` and all text in it, and passes it to `I18nProvider`, so there is no flash.

```ts
type UiLanguage = 'th' | 'en'
function resolveUiLanguage(saved: string | undefined, acceptLanguage: string | null): UiLanguage
```

`saved` is the `bd_lang` cookie. A value of `th` or `en` wins. Otherwise the result is `th` when the highest-weighted `Accept-Language` entry (the first among equals) has the primary subtag `th`, else `en`.

**Switching.** `LanguageSwitcher` is two buttons, `ไทย` and `English`, beside the theme toggle in the Sidebar, which the root layout shows on every page. Choosing one updates provider state, writes `bd_lang=<code>; Path=/; Max-Age=31536000; SameSite=Lax` to `document.cookie`, and sets `document.documentElement.lang`. Nothing reloads, navigates, or remounts (the language is never a React `key`), so the address, filters, Editor view, and drafts stay (22.9). If cookies are blocked, the write does nothing and the choice lasts until the next page load (22.14).

**Rules that make this work:**

- State holds message keys and parameters, never translated strings, so messages already on screen change too (22.8). Markdown parsing and highlighting are memoized on content and are not redone on a switch.
- API errors are translated from `code` and `details`. A typed `Record<ErrorCode, MessageKey>` fails the build when a code has no message. Lost connections and timeouts have client codes.
- Server components render no UI_Text, including `metadata` titles. Client components render `<title>`. A tab therefore takes its language from the server only at page load, and another tab's choice cannot mix in during navigation (22.13).
- The provider reapplies the `lang` attribute after each render, in case a server refresh of the root layout carries the other tab's language.
- No browser-supplied text: the restore file input is hidden behind a translated button, forms use `noValidate` with our own messages, and `not-found.tsx`, `error.tsx`, and `global-error.tsx` replace Next's English pages. `global-error.tsx` replaces the root layout, so it resolves the language from the cookie itself and includes its own switcher.

### Seed_Script (`scripts/seed.ts`)

Opens the database with `openDatabase`, and in one immediate transaction: stops with a "skipped" message if any item exists, otherwise creates six items through Item_Service (TypeScript, React, Git, SQL, Python, PowerShell; one pinned; nested tags; one resolved and one unresolved link). The Git and SQL items have Thai titles and Thai bodies (20.8). Errors roll back, print the reason, and set a non-zero exit code. Terminal messages are English.

## Data Models

```ts
type Language = 'plaintext' | 'typescript' | /* … the Supported_Language list */ 'dockerfile'
interface CodeBlock { language: Language; filename: string; content: string }
interface ItemInput { title: string; body: string; codeBlocks: CodeBlock[]; tags: string[] }
interface Item extends ItemInput {
  id: string            // UUID
  pinned: boolean
  createdAt: string     // YYYY-MM-DDTHH:mm:ss.sssZ
  updatedAt: string
}
```

### SQLite schema

```sql
CREATE TABLE IF NOT EXISTS items (
  rid         INTEGER PRIMARY KEY,       -- stable rowid shared with search_index
  id          TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  title_key   TEXT NOT NULL UNIQUE,
  body        TEXT NOT NULL,
  code_blocks TEXT NOT NULL,             -- JSON array of {language, filename, content}
  tags        TEXT NOT NULL,             -- JSON array
  languages   TEXT NOT NULL,             -- JSON array, derived from code_blocks
  link_keys   TEXT NOT NULL,             -- JSON array, derived from body
  pinned      INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS search_index
  USING fts5(title, body, code, filenames, tags, tokenize = 'trigram');

-- What gets indexed, defined once for the triggers and for a rebuild.
CREATE VIEW IF NOT EXISTS search_source AS
SELECT rid, title, body,
  (SELECT group_concat(json_extract(value, '$.content'), char(10))
     FROM json_each(code_blocks)) AS code,
  (SELECT group_concat(json_extract(value, '$.filename'), char(10))
     FROM json_each(code_blocks)) AS filenames,
  (SELECT group_concat(value, char(10)) FROM json_each(tags)) AS tags
FROM items;

CREATE TRIGGER IF NOT EXISTS items_search_insert AFTER INSERT ON items BEGIN
  DELETE FROM search_index WHERE rowid = new.rid;
  INSERT INTO search_index (rowid, title, body, code, filenames, tags)
  SELECT * FROM search_source WHERE rid = new.rid;
END;

CREATE TRIGGER IF NOT EXISTS items_search_update
AFTER UPDATE OF rid, title, body, code_blocks, tags ON items BEGIN
  DELETE FROM search_index WHERE rowid = old.rid;
  INSERT INTO search_index (rowid, title, body, code, filenames, tags)
  SELECT * FROM search_source WHERE rid = new.rid;
END;

CREATE TRIGGER IF NOT EXISTS items_search_delete AFTER DELETE ON items BEGIN
  DELETE FROM search_index WHERE rowid = old.rid;
END;
```

`title_key`, `languages`, and `link_keys` are written by the repository's single write function in the same statement as their sources.

The triggers and the view use only built-in SQLite functions, so any SQLite 3.38 or later with FTS5 can write to the database and the index follows. Such a tool must also fill `title_key`, `languages`, and `link_keys`, which need the app's JavaScript rules. They are not recomputed until the item is next saved in the app, so after an outside edit, link resolution can be stale.

Tag and language filtering, counts, and suggestions run in TypeScript over item metadata (no bodies or code). This is fast enough for the 1,000-item target and keeps one implementation of each rule.

### Backup_File

```json
{
  "format": "braindump-backup",
  "version": 1,
  "createdAt": "2026-12-29T10:00:00.000Z",
  "items": [
    { "id": "…", "title": "…", "body": "…", "codeBlocks": [], "tags": [], "pinned": false,
      "createdAt": "…", "updatedAt": "…" }
  ]
}
```

Restore requires every field except `filename`. `id` must be a lowercase UUID, times must be in the format above, and tags must already be normalized.

### Exported_File

````markdown
---
id: "0b6f…"
title: "Debounce hook"
tags: ["react/hooks"]
pinned: false
created: "2026-12-29T09:00:00.000Z"
updated: "2026-12-29T09:30:00.000Z"
braindump: {"version":1,"bodyLength":15,"codeBlocks":[{"language":"typescript","filename":"useDebounce.ts","offset":47,"length":26}]}
---
See [[React]].

useDebounce\.ts

```typescript
export const delay = 300;

```
````

Here the body and the code content each end with a newline.

- Strings are written with `JSON.stringify`, which is valid YAML 1.2, with DEL, C1 controls, U+2028, U+2029, U+FEFF, U+FFFE, and U+FFFF also escaped.
- `bodyLength`, `offset`, and `length` count UTF-16 code units from the first character after the closing `---` line. `parseExportFile` only slices by these numbers.
- If the item has code blocks and the body leaves a fence or HTML block open, a closing line follows the body. The exporter tries candidates (none, a backtick or tilde fence longer than any in the body, `-->`, `?>`, `]]>`, `>`, `</script>`) and takes the first after which a CommonMark parse reads a probe fence as its own block.
- A filename is written as its own paragraph with all ASCII punctuation backslash-escaped, and control characters and leading or trailing spaces and tabs as numeric entities. CommonMark turns U+0000 into U+FFFD, so a NUL in a filename shows that way in the paragraph. The round trip is still exact because the parser reads the frontmatter.
- The fence is backticks, at least 3 and longer than any run in the content.

Filenames follow criteria 13.6–13.10 in that order. "Ignoring case" compares names by per-character uppercase, which approximates NTFS.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Title validation and storage

*For any* title string and existing knowledge base, a save is accepted exactly when the trimmed title is 1 to 200 characters, has no forbidden character, and has a Title_Key no other item uses. An accepted title is stored trimmed, and a duplicate rejection identifies the other item.

**Validates: Requirements 1.4, 1.5, 1.6, 1.7**

### Property 2: Write invariants

*For any* valid item input, create followed by read returns the input after line-ending, title, and tag normalization, with code blocks in order, unique tags, `pinned` false, equal timestamps, and a new id. *For any* later valid update, id, `createdAt`, and `pinned` are unchanged, and `updatedAt` changes exactly when the content changes.

**Validates: Requirements 1.1, 1.2, 1.3, 1.8, 1.14, 2.11, 11.6**

### Property 3: Rejected and failed writes change nothing

*For any* knowledge base and any write that is invalid, over a limit, or fails at an injected point (including part way through a rename), the stored items and search results are the same as before, and an error names the invalid input or failed operation.

**Validates: Requirements 1.11, 1.13, 6.10, 11.5, 16.12**

### Property 4: Pin toggle

*For any* item, toggling the pin changes only the pinned state, and toggling twice restores the original item.

**Validates: Requirements 1.9**

### Property 5: Stale saves conflict

*For any* item and any change made after it was loaded, a save with the old revision is rejected and stores nothing when title, body, code blocks, or tags differ, and is accepted when only the pinned state differs.

**Validates: Requirements 4.6**

### Property 6: Editor dirtiness and reconciliation

*For any* draft and baseline, the editor is dirty exactly when the tag field has text or their contents differ. *For any* submitted, stored, and current drafts, reconciliation keeps every field edited during the save, adopts stored values for the others, applies rename rewrites without creating a difference of their own, and leaves the editor clean when nothing was edited.

**Validates: Requirements 4.12, 4.13, 6.13**

### Property 7: Guarded history traversal

*For any* history stack, position, and traversal while dirty, cancelling leaves the position unchanged and the router uninformed, and confirming arrives at the requested entry.

**Validates: Requirements 4.2, 4.4**

### Property 8: Link parser agrees with construction

*For any* body assembled from segments of known kind (text, link, link with extra brackets, escaped link, link in inline, fenced, or indented code, malformed brackets), the parser returns exactly the links expected from the segments, in order, with correct text and offsets.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.9**

### Property 9: Link format round trip

*For any* valid title, parsing the formatter's output yields exactly one link whose text is the title. *For any* text outside the Link_Text definition, the formatter returns an error and no Markdown.

**Validates: Requirements 5.5, 5.6, 5.10**

### Property 10: Link rewrite is local

*For any* Markdown body, rewriting every link with its own text returns the identical body, and rewriting any selection with new text changes only the characters between the brackets of the selected links.

**Validates: Requirements 5.7, 5.8**

### Property 11: Links and backlinks match a model

*For any* sequence of creates, updates, deletes, and restores, link resolution and every backlinks list equal those computed by a simple model from the current items: resolved by Title_Key, each source once, self excluded, in Name_Order of Title_Key. A delete changes no other item.

**Validates: Requirements 6.1, 6.5, 6.6, 6.7, 6.11**

### Property 12: Rename rewrites exactly the matching links

*For any* knowledge base and rename, every link with the old Title_Key in every item gets the new title, nothing else in any body changes, and each other changed item has the renamed item's `updatedAt`.

**Validates: Requirements 6.8, 6.9**

### Property 13: Search matches the reference matcher

*For any* sequence of operations, including writes through a plain second connection with no app code, and *for any* query made at any point in it (terms of 1 Character and longer, Thai, accents, case pairs, operator characters, NUL, `tag:`, and `lang:`), the returned set equals that of a direct scan which looks for each term under simple case folding within one title, body, code block, filename, or tag, and then applies the filters.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.4, 8.5**

### Property 14: Result order and cap

*For any* knowledge base and query, results are ordered by the required keys (with terms: every term in the title, then `bm25` over the terms of 3 or more Characters, newest update, Name_Order of Title_Key; without terms: the last two), and at most the first 50 are returned.

**Validates: Requirements 7.8, 8.6, 9.9**

### Property 15: Search is total

*For any* string, search completes without error, and a non-blank query with no term and no filter returns nothing.

**Validates: Requirements 7.7, 7.9**

### Property 16: Query length limit

*For any* string, searching it gives the same results as searching its first 500 characters, and the palette never holds a longer query.

**Validates: Requirements 7.10, 8.12**

### Property 17: Query parsing

*For any* list of generated parts, each part is classified as tag filter, language filter, term, or discarded according to the rules, with values normalized and aliases replaced.

**Validates: Requirements 8.1, 8.2, 8.3**

### Property 18: Query round trip

*For any* string, parsing the formatted form of its parse yields the same filters and terms in the same order.

**Validates: Requirements 8.8, 8.9**

### Property 19: Tag normalization

*For any* entry, the normalizer returns either nothing or a tag with no empty segment, whitespace, leading `#`, or uppercase mapping left to apply, and normalizing that tag again returns it unchanged.

**Validates: Requirements 11.2, 11.3, 11.4**

### Property 20: Tag field splitting

*For any* text and commit action, the added entries and the remaining field text are exactly the comma-separated pieces the rule describes.

**Validates: Requirements 11.1**

### Property 21: Suggestions

*For any* set of items and typed value, tag suggestions are the first 10 used tags in Name_Order that contain the value (ignoring case and leading `#`), language suggestions are the first 10 used languages in Name_Order whose name or alias starts with it, and accepting one replaces the value, adds one space, and puts the cursor after it.

**Validates: Requirements 8.7, 8.10, 8.11**

### Property 22: Palette selection and entries

*For any* results, suggestions, and arrow key sequence, entries are suggestions, then items (the 10 newest for a blank query), then "New item", the selection moves with wrap-around, and the "New item" title is the query's terms joined by single spaces.

**Validates: Requirements 9.3, 9.5, 9.6, 9.7**

### Property 23: Highlighting is exact and literal

*For any* text and terms, the highlight segments concatenate to the original text, and the highlighted Characters are exactly those that belong to some occurrence of some term, overlapping occurrences included.

**Validates: Requirements 10.2, 10.4**

### Property 24: Excerpt selection

*For any* item matching a query with a term hit in body, code, or filename, the excerpt is at most 160 consecutive Characters of one such field, contains a whole match (or the first 160 Characters of a longer one), and shows a term missing from title and tags when there is one. Its edges fall on grapheme cluster boundaries whenever that is possible within those limits.

**Validates: Requirements 10.3, 10.5**

### Property 25: Browse views match a model

*For any* knowledge base (Thai and Latin names mixed) and active filters, the tag tree and its counts, language counts, pinned list, and Item_List (members and order, using Name_Order) equal those computed by a direct model.

**Validates: Requirements 11.7, 11.8, 11.10, 12.1, 12.2, 12.5, 12.7**

### Property 26: Export filenames

*For any* set of items, there is exactly one entry per item, every name is at the root, valid on Windows, not reserved, and unique ignoring case, and the same items always get the same names.

**Validates: Requirements 13.1, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10**

### Property 27: Export round trip

*For any* valid item, its exported file is UTF-8 with LF and no BOM, its frontmatter reads in a YAML 1.2 parser with the required types and values, and the Export_Parser recovers every field exactly.

**Validates: Requirements 13.2, 13.11, 13.12**

### Property 28: Exported Markdown structure

*For any* valid item, including bodies with unclosed fences or HTML blocks and content with backtick runs, a CommonMark parser finds the unchanged body followed by one separate fenced block per code block with the right language and content, each preceded by its filename as literal text when present.

**Validates: Requirements 13.3, 13.4, 13.13, 13.14**

### Property 29: Backup and restore round trip

*For any* valid knowledge base, backing it up and restoring the file reproduces an identical set of items, including ids, times, and pinned states, and the file is always accepted.

**Validates: Requirements 14.1, 14.2, 15.8, 15.11, 15.12**

### Property 30: Invalid restore is rejected whole

*For any* Backup_File with one or more injected defects, restore changes nothing and reports the cause: the failed header condition, or the first 20 item violations in item order with position, field, and reason.

**Validates: Requirements 15.2, 15.3, 15.4, 15.5, 15.9**

### Property 31: Safety backup

*For any* current knowledge base and valid Backup_File, a successful restore leaves a new safety file that restores to the previous knowledge base, and earlier safety files are unchanged.

**Validates: Requirements 15.6**

### Property 32: Request guard

*For any* method, `Host`, and `Origin`, a request passes exactly when the host is one of the three loopback forms with the server port, and it is either read-only, has no `Origin`, or has `Origin` equal to `http://` plus the host. No response carries `Access-Control-Allow-Origin`.

**Validates: Requirements 16.2, 16.3, 16.4, 16.6**

### Property 33: Rendered output is safe

*For any* Markdown body (including raw HTML and hostile URLs) and code content, the rendered DOM holds only allowlisted elements and attributes, no link or image with a disallowed scheme, raw HTML as text, and code text equal to the content.

**Validates: Requirements 2.4, 16.8, 16.9, 16.10**

### Property 34: External references

*For any* URL, an external `http(s)` link opens in a new tab without opener or referrer, and a remote image renders no `img` element, only a link labeled by alt text or URL (or just the label inside a link).

**Validates: Requirements 16.11, 17.4, 17.8**

### Property 35: Fenced code language and copy text

*For any* info string and content, the language is the Supported_Language or alias named by the first word in any letter case, otherwise plain text, and the copied text is the content without the final line break.

**Validates: Requirements 2.5, 2.6, 2.8**

### Property 36: Theme resolution

*For any* stored value, storage failure, and OS scheme, the effective theme is the stored value when it is `dark` or `light`, otherwise the OS scheme.

**Validates: Requirements 18.2, 18.5, 18.6**

### Property 37: Highlight cells follow grapheme clusters

*For any* text and highlight ranges, the cells concatenate to the original text, every cell boundary is a grapheme cluster boundary, a cell is highlighted exactly when it holds a matched Character, and the `<mark>` parts are exactly the matched Characters.

**Validates: Requirements 10.2, 10.4**

### Property 38: Interface language resolution

*For any* cookie value and `Accept-Language` header, the language is the cookie value when it is `th` or `en`, otherwise `th` exactly when the most preferred entry's primary subtag is `th`, otherwise `en`.

**Validates: Requirements 22.10, 22.11**

## Error Handling

Services return typed results. The HTTP wrapper maps them to `{ error: { code, message, details } }`. Stack traces and SQL stay in the server log. Every message in the table's last column is written by the UI in the interface language, from the code and details.

| Condition | Status, code | What the user sees |
|---|---|---|
| Invalid item input | 400 `invalid_input` | Messages naming field and rule; draft kept |
| Duplicate title | 409 `duplicate_title` | Message with a link to the other item |
| Stale save | 409 `conflict` | Conflict dialog: overwrite (resend with the new revision), reload stored, or cancel |
| Item deleted while editing | 404 `not_found` | Offer to save as a new item |
| Unknown or malformed id | 404 `not_found` | Not-found message with a link to the Item_List |
| Database write fails | 500 `write_failed` | Message naming create, update, pin, unpin, or delete |
| Database unavailable | 503 `database_unavailable` | Message naming `./data/kb.sqlite` |
| Read for Sidebar, list, or palette fails or times out | 500 `read_failed` | "Items could not be loaded" in place of the content; query kept |
| Save or delete gets no reply in 10 s | client abort | Reason shown; draft kept |
| Export or backup fails | 500 | Failure message; no download (the client downloads only a 2xx response) |
| Invalid restore file | 400 `invalid_backup` | Cause and up to 20 violations |
| File or request too large | 413 `too_large` | Size limit stated; the client also checks the file size first |
| Safety backup cannot be written | 500 `safety_backup_failed` | Restore aborted, data unchanged |
| Wrong Host or Origin | 403 | Empty body; the browser shows its own error page |
| Clipboard unavailable or fails | client | "Copy failed" for 5 s |
| Theme storage fails | client | Silently follow the OS |
| Language choice cannot be saved | client | Nothing; the choice holds until the next page load |
| Preview render throws | client | "Preview failed"; draft still editable |
| Unexpected page error or unknown page | client, 404 | Translated error or not-found page |

## Testing Strategy

`npm test` runs `vitest run`. Tests default to the Node environment; component tests use jsdom. Every test that touches disk sets `BRAINDUMP_DATA_DIR` to a fresh temporary directory, and the shared setup fails if the directory resolves to `./data` (21.5).

### Property tests

Each property above is one fast-check test with at least 100 runs (21.6), tagged:

```ts
// Feature: braindump-knowledge-base, Property 9: Link format round trip
```

Generators deliberately produce the hard cases: astral characters, combining marks, Thai text with stacked marks and no spaces, 1 and 2 Character search terms, case pairs inside and outside ASCII, NUL, CRLF, backtick and tilde runs, brackets and backslashes, FTS operators, Windows reserved names, U+FEFF, and values at and just past each limit. Properties that touch SQLite use a real database in a temporary directory.

### Unit and integration tests

Test titles start with the criterion id (for example `5.3 odd backslashes escape a link`), which makes the coverage required by 21.2 and 21.3 searchable.

- **Unit:** the lists in 21.2 (search and Query_Parser, Link_Parser and Formatter, resolution and backlinks, export) with concrete examples.
- **Search examples:** every example in 7.5, through both the index and the corpus path where the term length allows; `=>` matches; `foo.bar` does not match `foo_bar`. One test finds a Thai term in the middle of a Thai sentence (21.7), and one matches an item with a term shorter than 3 Characters (21.8).
- **Index routing:** for every code point where `canUseIndex` would allow it, the trigram tokenizer of the bundled SQLite folds it the same way `contains` does. This fails if an upgrade changes the folding.
- **Name order and shortcuts:** Thai before Latin, punctuation only as a tie-break; `isShortcut` with Thai, Latin, and Dvorak key events (9.13).
- **Route Handler integration:** create, update, delete, search, backup, and restore per 21.3, database error cases, schema creation with index rebuild (19.4), and search after writes from a connection that is not the app's.
- **Cross-origin (21.4):** one test for each of `POST /api/items`, `PUT /api/items/:id`, `PUT …/pin`, `DELETE`, and `POST /api/restore`, asserting 403 and an unchanged knowledge base.
- **Server guard:** run the `guarded` listener on an ephemeral port and check Host, Origin, headers, and upgrade rejection over real sockets; check that the outbound fetch block rejects a non-loopback URL.
- **Scale:** with 1,000 items of 20,000 characters, in all-Thai and mixed text, check search (300 ms) for 1, 2, and many-character terms, including the first search after an outside write (reported, since it may exceed the limit in the all-Thai case), list filtering (300 ms), and export (10 s); restore one file near 100 MB.
- **Seed:** empty, non-empty, missing schema, injected failure, and at least 2 items with Thai titles and bodies (20.8).

### Translation completeness test (21.9, 22.2)

- Every catalog entry has a non-blank English and Thai version with the same placeholders.
- Every Thai version contains a Thai letter (`[\p{Script=Thai}&&\p{L}]`), unless nothing with letters remains after removing placeholders, `braindump`, `Markdown`, `JSON`, `ZIP`, `English`, Language names, key names, `tag:`, and `lang:`.
- Every error, field, and rule code has a catalog key.
- No UI_Text bypasses the catalog: every `.tsx` file is parsed with `@babel/parser`, and the test fails on letters in JSX text or in literal `aria-label`, `title`, `placeholder`, or `alt` values.
- The main screens and dialogs, rendered in Thai with Thai sample content, show no Latin words outside the list above. This catches strings passed through variables.

### Component tests

Editor (views, tag entry, save shortcut, dialogs and focus, timeouts), CommandPalette (open, close, focus, keyboard, highlight markup), Sidebar and ItemList (filters, chips, errors), MarkdownView and CodeView (copy states, link styles, preview failure).

Interface language: the switcher changes on-screen messages and `lang` while the draft, view, filters, and address stay (22.3, 22.7 to 22.9); a changed cookie plus a root re-render leaves the tab in one language (22.13); blocked cookies (22.14); export and backup bytes do not depend on the cookie (22.5).

### Accessibility and design checks

A test computes WCAG contrast for every theme token pair, including text on the search highlight background, and every Shiki theme token color in both themes (4.5:1 text, 3:1 icons and focus). If a Shiki color fails, override it with `colorReplacements`. A second check fails on `leading-none`, `leading-tight`, `tracking-` classes, or a text line height below 1.5.

### Manual browser checks

These depend on a real browser or network: theme on first paint and on OS change, interface language on first paint with and without a saved choice, split layout at 1,024 px, back and forward guard in Chrome, Edge, and Firefox, keyboard-only walkthrough and focus visibility, `Ctrl+K` and `Ctrl+S` with the Thai layout active, stacked Thai marks in every view and both themes, highlighting inside Thai clusters in Chrome, Edge, and Firefox, refusal of connections from another device, and dev, start, build, test, and seed with the network off. Full WCAG conformance also needs testing with assistive technology and expert review.
