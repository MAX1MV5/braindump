# Requirements Document

## Introduction

braindump is a local-first web application in which one developer keeps notes and code snippets on their own machine. An item holds a title, a Markdown body, any number of code blocks, and tags. Items link to each other with `[[wiki-links]]`, are searchable from a keyboard-driven command palette, and can be exported as Markdown or backed up as JSON. The interface is available in Thai and English. Search finds any part of the text, so it works for Thai, which is written without spaces between words.

The request fixes the stack: Next.js (App Router), TypeScript, Tailwind CSS, Lucide icons, and SQLite with FTS5. Substring search uses the FTS5 trigram tokenizer. The interface is minimalist, with dark and light modes and a language switcher. The design phase chooses between `better-sqlite3` alone and Drizzle ORM, and between Shiki and Prism.

## Assumptions to Check

The request was silent or ambiguous on these points. Please correct any that are wrong before design starts.

| ID | Topic | Assumption | Criteria |
|----|-------|------------|----------|
| A1 | Duplicate titles | Titles are unique, ignoring case and extra spaces, so each link has at most one target. | 1.6, 15.4 |
| A2 | Link case | `[[react hooks]]` links to "React Hooks". | 6.1 |
| A3 | Missing link targets | The link shows as unresolved. Activating the link starts a new item with that title. The link resolves once the item exists. | 6.3–6.5 |
| A4 | Self-links | A self-link works as a link and is left out of Backlinks. | 6.7 |
| A5 | Links in code | `[[...]]` in inline code, fenced or indented code, or a code block field is plain text. Only the Markdown body is scanned for links. | 5.1, 5.2 |
| A6 | Link syntax and titles | There is no `[[Title\|alias]]` or `[[Title#heading]]` syntax. Titles are at most 200 characters and cannot contain `[`, `]`, backticks, or line breaks. | 1.5 |
| A7 | Rename | Renaming an item rewrites the links in other items to the new title. | 6.8–6.10 |
| A8 | Delete | Deletion is permanent (no trash). Links to the deleted item stay in the text and become unresolved. | 4.9–4.11, 6.11 |
| A9 | Search operators | All search input is literal. Quotes, `*`, `-`, parentheses, `AND`, `OR`, `NOT`, and `NEAR` have no operator meaning, so quotes do not group a phrase. The only syntax is `tag:` and `lang:`. | 7.6, 7.9, 8.1 |
| A10 | Partial matches | Search finds any part of the text. `State` finds `useState`, `cat` also finds `concatenate`, and Thai text is found anywhere in a sentence. Letter case is ignored, but accented letters match exactly (`cafe` does not find `café`, unless the accent is stored as a separate combining mark). Punctuation is matched as typed, so `=>` works and `foo.bar` does not find `foo_bar`. | 7.5, 7.6, 8.1 |
| A11 | Result order | Items whose title contains every term come first, then relevance (from terms of 3 or more characters, if any), then newest update, then name order. Pinning does not affect search order. | 7.8 |
| A12 | Combined filters | All filters combine with AND. | 7.4, 8.4, 8.5, 12.5 |
| A13 | Tag tree | `/` separates levels. Tags are lowercased and spaces become `-`. A parent counts each item once, including items tagged only with a child. | 11.2, 11.7, 11.8 |
| A14 | Saving | Saving is explicit (no autosave). Leaving with unsaved changes asks for confirmation. The Editor stays open after a save. | 4.1–4.4, 4.13 |
| A15 | Two open tabs | A save from an out-of-date copy is stopped, so one tab cannot silently overwrite another. | 4.6–4.8 |
| A16 | Content model | There is one item type. "Note" and "snippet" are not separate types. | 1.3 |
| A17 | Code languages | Code blocks use a fixed language list with plain text as the fallback. Code fences inside the Markdown body are highlighted but do not count toward the language filter. | 2.5, 2.6, 8.5, 12.2 |
| A18 | Raw HTML and remote images | Raw HTML in Markdown shows as text. Remote images show as links, which keeps the app offline. | 16.9, 17.4 |
| A19 | Restore mode | Restore replaces all data. There is no merge. | 15.1, 15.8 |
| A20 | Bad restore files | One invalid record rejects the whole file. A safety backup is written before any data is replaced. | 15.2–15.7, 15.9 |
| A21 | Export names | The ZIP is a flat set of `.md` files named after titles. Characters invalid on Windows become `-`, and name collisions get a numeric suffix. A code block's filename is written as a line above its fence. | 13.5–13.10, 13.13 |
| A22 | Network access | Only this machine can reach the server. Other devices on the network cannot. The server uses port 3000. | 16.1, 16.2, 19.7 |
| A23 | Command-line clients | Requests without an `Origin` header (for example, a PowerShell script calling restore) are accepted. Browser requests from other origins are rejected. | 16.3, 16.4 |
| A24 | Seeding | `npm run seed` writes only into an empty database. | 20.4 |
| A25 | Size limits | Per item: 50 tags of up to 100 characters, 50 code blocks, 200-character filenames, and 500,000 characters of Markdown and code. A search query holds up to 500 characters and a restore file up to 100 MB. | 1.13, 8.12, 11.5, 15.13 |
| A26 | Name order | Names sort by the Thai (`th`) collation in both interface languages. Thai names come before Latin-script names, and spaces and punctuation count only to break ties. | 6.6, 7.8, 8.6, 8.7, 8.10, 11.7, 12.1, 12.2, 12.7 |
| A27 | Interface language | Thai and English. With no saved choice, the app uses Thai if the browser prefers Thai, otherwise English. | 22.7, 22.10, 22.11 |
| A28 | What is translated | Only the app's own text. Notes, code, tags, programming language names, `tag:` and `lang:`, export and backup files, and terminal output are not translated. | 22.4–22.6 |

## Out of Scope

- Accounts, multi-user access, and cloud sync
- File attachments and image uploads
- Importing Markdown or ZIP files
- Version history, trash, and undo of deletion
- Autosave
- A dedicated mobile layout
- Translating note content (titles, bodies, code, filenames, and tags)
- Interface languages other than Thai and English

## Glossary

### General

- **App**: The complete braindump web application, comprising the browser interface and the Server.
- **Server**: The local HTTP server that runs the App.
- **Project**: The source tree of the App, including npm scripts and configuration.
- **App_Origin**: The `http` origin, with a loopback host name and the Server port, from which the Server serves the App.
- **State_Changing_Request**: A request that creates, modifies, or deletes Items.
- **Character**: One Unicode code point. All length limits count Characters.
- **Interface_Language**: The language of UI_Text: Thai (`th`) or English (`en`). Distinct from Language, which refers to code.
- **UI_Text**: All text that the App authors and presents in the browser, including page titles, headings, button and field labels, dialogs, validation and error messages, confirmations, empty states, and accessible names. An English label quoted in this document, such as "Copy Code", "New item", or "Backlinks", is the English form of that UI_Text.
- **Name_Order**: Ascending order under the Unicode collation of the `th` locale, used in both Interface_Languages. The locale defaults apply, so spaces and punctuation are ignored. Names that the collation ranks as equal are ordered by ascending Unicode code point.

### Content

- **Knowledge_Base**: All Items persisted by the App.
- **Item**: One entry in the Knowledge_Base: identifier, Title, Markdown_Body, Code_Blocks, Tags, pinned state, creation time, and last-updated time.
- **Title**: The single-line plain-text name of an Item.
- **Title_Key**: The comparison form of a Title: Unicode NFC normalized, trimmed, each whitespace run collapsed to one space, and lowercased.
- **Markdown_Body**: The Markdown text of an Item.
- **Code_Block**: A structured part of an Item with a Language, an optional Filename, and code content.
- **Filename**: The optional file name or label of a Code_Block.
- **Fenced_Code**: A fenced code block written inside a Markdown_Body.
- **Code_Region**: An inline code span, fenced code block, or indented code block in a Markdown_Body, as defined by CommonMark.
- **Language**: A member of Supported_Language.
- **Supported_Language**: `plaintext`, `typescript`, `tsx`, `javascript`, `jsx`, `python`, `go`, `rust`, `java`, `c`, `cpp`, `csharp`, `ruby`, `php`, `sql`, `html`, `css`, `json`, `yaml`, `toml`, `markdown`, `bash`, `powershell`, `dockerfile`.
- **Language_Alias**: `ts`, `js`, `py`, `golang`, `rs`, `c++`, `cs`, `c#`, `rb`, `yml`, `md`, `sh`, `shell`, `ps1`, `docker`, and `text`, each standing for the corresponding Supported_Language.
- **Tag**: A normalized label of one or more Tag_Segments joined by `/`.
- **Tag_Segment**: One level of a Tag.
- **Descendant_Tag**: A Tag that starts with another Tag followed by `/`.
- **Validation_Rules**: The conditions for storing an Item: correct field types, a Title satisfying criteria 1.4 and 1.5, a Title_Key unique among the Items of the same Knowledge_Base or Backup_File, Tags that the Tag_Normalizer leaves unchanged and that satisfy criterion 11.5, Languages drawn from Supported_Language, and the limits in criterion 1.13.

### Links and Search

- **Wiki_Link**: A sequence in a Markdown_Body that matches the grammar `"[[" Link_Text "]]"`, lies outside every Code_Region, and has an opening `[[` that is not backslash-escaped.
- **Link_Text**: One or more characters other than `[`, `]`, backtick, carriage return, and line feed, including at least one non-whitespace character.
- **Resolved_Link**: A Wiki_Link whose Link_Text has the same Title_Key as the Title of an existing Item.
- **Unresolved_Link**: A Wiki_Link that matches no existing Item.
- **Search_Query**: The text typed into the Command_Palette.
- **Filter_Token**: A whitespace-delimited part of a Search_Query of the form `tag:value` or `lang:value`, with the prefix in any letter case.
- **Search_Term**: A whitespace-delimited part of a Search_Query that does not start with `tag:` or `lang:`, in any letter case.
- **Search_Result**: One matching Item as shown in the Command_Palette.
- **Search_Index**: The SQLite FTS5 virtual table, using the trigram tokenizer, that indexes Item text.

### Files

- **Export_Archive**: A ZIP file holding the Exported_Files.
- **Exported_File**: A Markdown file with YAML frontmatter representing one Item.
- **Reserved_Device_Name**: `CON`, `PRN`, `AUX`, `NUL`, `COM0`–`COM9`, `COM¹`–`COM³`, `LPT0`–`LPT9`, and `LPT¹`–`LPT³`. The list follows [Microsoft's file naming rules](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file), with `COM0` and `LPT0` added as a precaution.
- **Backup_File**: A versioned JSON document containing the whole Knowledge_Base.
- **Safety_Backup**: A Backup_File written under `./data/backups/` before a restore replaces data.

### Components

- **Item_Service**: Validates, stores, updates, and deletes Items.
- **Editor**: The interface for creating and editing an Item.
- **Item_View**: The read-only display of one Item.
- **Renderer**: Turns Markdown_Bodies and Code_Blocks into displayed content.
- **Link_Parser**: Extracts Wiki_Links from a Markdown_Body.
- **Link_Formatter**: Writes Wiki_Links into Markdown text.
- **Search_Engine**: Returns the Items that answer a Search_Query.
- **Query_Parser**: Splits a Search_Query into Search_Terms and Filter_Tokens.
- **Query_Formatter**: Writes Search_Terms and Filter_Tokens back into a Search_Query.
- **Command_Palette**: The keyboard-driven overlay for search and item creation.
- **Language_Switcher**: The control that selects the Interface_Language.
- **Sidebar**: The left navigation panel.
- **Item_List**: The list of Items that satisfy the active Sidebar filters.
- **Tag_Normalizer**: Converts entered tag text into a Tag.
- **Export_Service**: Produces the Export_Archive.
- **Export_Parser**: Reads an Exported_File back into Item fields, to verify export fidelity.
- **Backup_Service**: Produces a Backup_File.
- **Restore_Service**: Validates a Backup_File and replaces the Knowledge_Base with the contents.
- **Seed_Script**: The script run by `npm run seed`.
- **Test_Suite**: The Vitest unit and integration tests.

## Requirements

### Requirement 1: Item Management

**User Story:** As a developer, I want to create, edit, and pin items that combine notes and code, so that related knowledge stays together.

#### Acceptance Criteria

1. WHEN the user saves a new Item that passes the Validation_Rules, THE Item_Service SHALL store the Item as unpinned, with the creation time and last-updated time both set to the time of the save, and with an identifier that no current or deleted Item has used.
2. WHEN the user saves changes that pass the Validation_Rules to an existing Item, THE Item_Service SHALL store the changes, set the last-updated time to the time of the save, and keep the identifier, creation time, and pinned state unchanged.
3. THE Item_Service SHALL store for each Item a Title, a Markdown_Body, an ordered list of Code_Blocks, a set of Tags, and a pinned state.
4. IF a submitted Title is empty after removal of leading and trailing whitespace, THEN THE Item_Service SHALL reject the save with a message identifying the Title field.
5. IF a submitted Title, after removal of leading and trailing whitespace, exceeds 200 characters or contains `[`, `]`, a backtick, a carriage return, or a line feed, THEN THE Item_Service SHALL reject the save with a message stating the violated rule.
6. IF a submitted Title has the same Title_Key as the Title of another Item, THEN THE Item_Service SHALL reject the save with a message that links to the other Item.
7. THE Item_Service SHALL store each Title without leading or trailing whitespace.
8. THE Item_Service SHALL store Markdown_Body and Code_Block content with each CRLF pair and each remaining CR converted to LF, and with all other characters unchanged.
9. WHEN the user activates the pin control of an Item, THE Item_Service SHALL toggle the pinned state and leave the last-updated time unchanged.
10. IF a request to open, pin, unpin, or delete an Item names an identifier that matches no Item, including a malformed identifier, THEN THE App SHALL display a not-found message with a link to the Item_List.
11. IF a database write to create, update, pin, unpin, or delete an Item fails, THEN THE App SHALL leave the Knowledge_Base unchanged and display an error message naming the failed operation.
12. WHEN the user opens an Item, THE Item_View SHALL display the Title, rendered Markdown_Body, Code_Blocks, and Tags, with controls to edit and delete the Item and a pin control that shows whether the Item is pinned.
13. IF an Item would have more than 50 Code_Blocks, a Filename that exceeds 200 characters or contains a carriage return or line feed, or more than 500,000 characters in total across the Markdown_Body, Code_Block content, and Filenames after the conversion in criterion 8, THEN THE Item_Service SHALL reject the save or rename with a message naming the Item and the violated rule.
14. WHEN the user saves an existing Item whose submitted Title, Markdown_Body, Code_Blocks, and Tags equal the stored values after criteria 7 and 8 are applied, THE Item_Service SHALL leave the last-updated time unchanged.

### Requirement 2: Code Blocks and Syntax Highlighting

**User Story:** As a developer, I want several labeled code blocks per item with highlighting and one-click copy, so that I can reuse snippets without selecting text by hand.

#### Acceptance Criteria

1. THE Editor SHALL let the user add, edit, and remove Code_Blocks in an Item, placing each added Code_Block after the last existing Code_Block.
2. THE Editor SHALL provide for each Code_Block a Language selector offering exactly the Supported_Language members, a Filename field, and a content field, with `plaintext` preselected on each added Code_Block.
3. THE Item_View SHALL display Code_Blocks in the stored order, each with the Language and, when the Filename is not empty, the Filename as literal text.
4. THE Renderer SHALL show the content of each Code_Block as literal text, highlighted according to the Language of the Code_Block.
5. WHEN the Renderer displays Fenced_Code in which the first whitespace-delimited part of the info string matches a Supported_Language or a Language_Alias, ignoring letter case, THE Renderer SHALL highlight the Fenced_Code in the corresponding Language.
6. IF the first whitespace-delimited part of the info string of Fenced_Code is missing or matches neither a Supported_Language nor a Language_Alias, ignoring letter case, THEN THE Renderer SHALL display the Fenced_Code as plain text.
7. THE Renderer SHALL display on each Code_Block and on each Fenced_Code block a button labeled "Copy Code" that is visible without pointer hover.
8. WHEN the user activates a "Copy Code" button, THE App SHALL place the code content of the corresponding block on the clipboard, unchanged apart from operating system line endings and the omission of the final line break of Fenced_Code.
9. WHEN the clipboard write succeeds, THE App SHALL show a "Copied" confirmation on the activated button for 2 seconds and then restore the "Copy Code" label.
10. IF the clipboard write fails or the browser provides no clipboard access, THEN THE App SHALL display, for at least 5 seconds, a message stating that the copy failed.
11. WHEN the user saves an Item that passes the Validation_Rules, THE Item_Service SHALL store every Code_Block in the order shown in the Editor, including each Code_Block with empty content or an empty Filename.

### Requirement 3: Markdown Editing and Preview

**User Story:** As a developer, I want a live preview while writing Markdown, so that I can check formatting before saving.

#### Acceptance Criteria

1. THE Editor SHALL provide three views of the Markdown_Body: edit only, preview only, and split.
2. WHILE the split view is active and the browser viewport is at least 1,024 CSS pixels wide, THE Editor SHALL display the Markdown input and the preview side by side.
3. WHILE a preview is visible, WHEN the user changes the Markdown_Body, THE Editor SHALL show the change in the preview within 300 ms of the change, including while the user continues typing, for a Markdown_Body of up to 20,000 characters.
4. THE Renderer SHALL render CommonMark plus GitHub Flavored Markdown tables, task lists with read-only checkboxes, strikethrough, and autolinks.
5. WHEN the user switches views, THE Editor SHALL retain the unsaved Title, Markdown_Body, Code_Blocks, and Tags.
6. WHEN the Editor opens for a new or existing Item, THE Editor SHALL show the split view.
7. WHILE a preview is visible, THE Editor SHALL render the current Markdown_Body, including unsaved changes, exactly as the Item_View renders the same text.
8. IF rendering the preview fails, THEN THE Editor SHALL replace the preview with a message stating that the preview failed and keep the unsaved content available to edit and save.

### Requirement 4: Saving, Unsaved Changes, and Deletion

**User Story:** As a developer, I want protection against accidental loss, so that a stray key or click does not destroy my work.

#### Acceptance Criteria

1. WHEN the user presses `Ctrl+S` or `Cmd+S` in the Editor, or activates the save control, THE Editor SHALL add any text in the tag field as a tag entry and save the Item without opening the save-page dialog of the browser.
2. WHILE the Editor holds unsaved changes, WHEN the user starts an in-app, back, or forward navigation, THE Editor SHALL require confirmation to discard the changes before navigating.
3. WHILE the Editor holds unsaved changes, WHEN the user closes or reloads the browser tab, THE Editor SHALL trigger the leave-page confirmation of the browser.
4. WHEN the user activates the cancel button or presses `Escape` in a discard, conflict, or delete dialog, THE App SHALL close the dialog and leave the page address, any unsaved content, and the Knowledge_Base unchanged.
5. IF a save or deletion fails, is rejected, or gets no response from the Server within 10 seconds, THEN THE App SHALL display the reason and retain any unsaved content in the Editor.
6. IF a save targets an Item whose stored Title, Markdown_Body, Code_Blocks, or Tags differ from the values that the Editor last loaded or saved, THEN THE Item_Service SHALL reject the save with a conflict error and leave the stored Item unchanged.
7. WHEN the Editor receives a conflict error, THE Editor SHALL open a conflict dialog that offers to overwrite the stored Item with the Editor content, to replace the Editor content with the stored Item, or to cancel.
8. IF a save targets an Item that was deleted after the Editor loaded the Item, THEN THE Editor SHALL offer to save the Editor content as a new Item.
9. WHEN the user requests deletion of an Item, THE App SHALL display a confirmation dialog that names the Title of the Item and states that the deletion is permanent.
10. WHEN the App opens a discard, conflict, or delete dialog, THE App SHALL place keyboard focus on the cancel button.
11. WHEN the user confirms deletion, THE App SHALL permanently delete the Item together with the Code_Blocks and Tag assignments of the Item, and display the Item_List after the deletion succeeds.
12. THE App SHALL treat the Editor as holding unsaved changes exactly when the tag field contains text that is not yet a tag entry, or the Title, Markdown_Body, Code_Blocks, or Tags in the Editor differ from the values that the Editor most recently opened with, reloaded, or saved.
13. WHEN a save succeeds, THE Editor SHALL remain open for editing the stored Item, keep any input made while the save was in progress as unsaved changes, and display a saved confirmation for 2 seconds.
14. WHILE a save is in progress, THE Editor SHALL ignore further save requests.

### Requirement 5: Wiki-Link Parsing and Formatting

**User Story:** As a developer, I want `[[Title]]` recognized predictably, so that I can link notes while writing.

#### Acceptance Criteria

1. THE Link_Parser SHALL return, in order of appearance, each Wiki_Link located outside every Code_Region of a Markdown_Body, with the Link_Text exactly as written (`[[__init__]]` yields `__init__`, and `[[a\]]` yields `a\`), the zero-based offset of the opening `[[`, and the offset just after the closing `]]`, both counted in UTF-16 code units.
2. IF a `[[...]]` sequence is inside a Code_Region, THEN THE Link_Parser SHALL return no Wiki_Link for the sequence.
3. IF an odd number of consecutive backslashes immediately precedes the opening `[[`, as in `\[[A]]` but not `\\[[A]]`, THEN THE Link_Parser SHALL return no Wiki_Link for the sequence.
4. IF a bracket sequence contains no substring that matches the Wiki_Link grammar, as in `[[]]`, `[[ ]]`, `[[a]b]]`, or `[[` and `]]` on different lines, THEN THE Link_Parser SHALL return no Wiki_Link for the sequence.
5. THE Link_Formatter SHALL write a given Link_Text into Markdown as `[[`, the Link_Text, and `]]`.
6. THE Link_Parser SHALL read the Link_Formatter output for any Title that satisfies criteria 1.4 and 1.5 as exactly one Wiki_Link whose Link_Text equals the Title (round-trip property).
7. WHEN the Link_Formatter rewrites each parsed Wiki_Link of a Markdown_Body with the original Link_Text of that Wiki_Link, THE Link_Formatter SHALL return a Markdown_Body identical to the input, character for character (round-trip property).
8. WHEN the Link_Formatter rewrites selected Wiki_Links of a Markdown_Body with a new Link_Text, THE Link_Formatter SHALL replace only the characters between `[[` and `]]` of each selected Wiki_Link and leave all other characters unchanged, including identical `[[...]]` text that is escaped or inside a Code_Region.
9. IF extra brackets adjoin a Wiki_Link, as in `[[[A]]]` or `[[[A]]`, THEN THE Link_Parser SHALL return the Wiki_Link `[[A]]` and exclude the extra brackets.
10. IF text given to the Link_Formatter does not meet the Link_Text definition, THEN THE Link_Formatter SHALL return an error to the caller and produce no Markdown.

### Requirement 6: Link Resolution, Backlinks, and Renaming

**User Story:** As a developer, I want links and backlinks to stay accurate as notes change, so that I can trust the connections between notes.

#### Acceptance Criteria

1. THE App SHALL resolve a Wiki_Link to the Item whose Title has the same Title_Key as the Link_Text.
2. THE Renderer SHALL display a Resolved_Link as a link to the Item_View of the resolved Item, showing the Link_Text without the brackets and with no Markdown formatting applied to the Link_Text.
3. THE Renderer SHALL display an Unresolved_Link as a link that shows the Link_Text in the same form as a Resolved_Link, with a different underline style, such as dashed instead of solid.
4. WHEN the user activates an Unresolved_Link, THE App SHALL open the Editor for a new, unsaved Item with the Link_Text, without leading or trailing whitespace, as the Title.
5. WHEN an Item is created, updated, deleted, or restored, THE App SHALL show Resolved_Links, Unresolved_Links, and Backlinks that match the changed Knowledge_Base in every Item_View and preview opened afterward, including through back navigation, without a manual page reload.
6. THE Item_View SHALL display a "Backlinks" section listing, once each and in Name_Order of Title_Key, the other Items that contain a Resolved_Link to the displayed Item, each shown by Title as a link to the Item_View of that Item.
7. IF an Item contains a Wiki_Link that resolves to the same Item, THEN THE Item_View SHALL omit the Item from the Backlinks section of the same Item.
8. WHEN a save changes the stored Title of an Item (a rename), including a change of only letter case or whitespace, THE Item_Service SHALL replace with the new Title the Link_Text of each Wiki_Link that has the Title_Key of the old Title, in all Items including the renamed Item, and leave the rest of each Markdown_Body unchanged.
9. WHEN a rename changes the Markdown_Body of another Item, THE Item_Service SHALL set the last-updated time of the other Item to the new last-updated time of the renamed Item.
10. IF any part of a rename fails, THEN THE Item_Service SHALL leave the Knowledge_Base unchanged and return an error message.
11. WHEN the user deletes an Item, THE Item_Service SHALL leave the Markdown_Body and last-updated time of every other Item unchanged.
12. IF no other Item contains a Resolved_Link to the displayed Item, THEN THE Item_View SHALL display in the "Backlinks" section a message stating that no Items link to the displayed Item.
13. WHEN a rename rewrites links in the Markdown_Body of the renamed Item, THE Editor SHALL show the rewritten Link_Text without counting the rewrite as an unsaved change, and keep any input made while the save was in progress.

### Requirement 7: Full-Text Search

**User Story:** As a developer, I want to search everything I saved, so that I can find a snippet from a fragment I remember.

#### Acceptance Criteria

1. THE Search_Index SHALL cover the Title, Markdown_Body, Code_Block content, Filenames, and Tags of every Item.
2. THE App SHALL synchronize the Search_Index with Item data through database triggers.
3. WHEN an Item is created, updated, deleted, or restored, THE Search_Engine SHALL reflect the change in the next search.
4. WHEN the Search_Engine receives a Search_Query that contains a Search_Term or a Filter_Token, THE Search_Engine SHALL return, once each, exactly the Items that match every Search_Term, in the same or different indexed fields, and satisfy every Filter_Token.
5. THE Search_Engine SHALL treat a Search_Term of any length, including 1 or 2 Characters, as matching an Item exactly when the Characters of the Search_Term occur consecutively, ignoring letter case (by Unicode simple case folding) but not accent marks, anywhere within the Title, the Markdown_Body, the content of one Code_Block, one Filename, or one Tag of the Item (for example, `State` matches `useState`, `ทดสอบ` matches `การทดสอบระบบ`, `É` matches `é`, `e` does not match `é`, and `ss` does not match `ß`).
6. THE Search_Engine SHALL treat Search_Term input as literal text without FTS5 query-syntax or wildcard meaning, so that characters such as quotation marks, `*`, `^`, `+`, `-`, `:`, `%`, `_`, and parentheses match only themselves, and `AND`, `OR`, `NOT`, and `NEAR` are ordinary Search_Terms.
7. IF a non-blank Search_Query contains no Search_Term and no Filter_Token (for example, `tag:` or `lang:` alone), THEN THE Search_Engine SHALL return an empty result list.
8. WHEN the Search_Engine receives a Search_Query that contains a Search_Term, THE Search_Engine SHALL order the results by these keys in turn: Items whose Title contains every Search_Term (compared as in criterion 5) first; then, if at least one Search_Term has 3 or more Characters, FTS5 `bm25` relevance for those Search_Terms, with every indexed field weighted equally and the best match first; then last-updated time with the newest first; then Name_Order of Title_Key.
9. THE Search_Engine SHALL complete without an error for every Search_Query string.
10. IF a Search_Query is longer than 500 characters, THEN THE Search_Engine SHALL search with only the first 500 characters.

### Requirement 8: Search Query Syntax and Filters

**User Story:** As a developer, I want to narrow a search by tag or language from the keyboard, so that I can reach the right snippet in a large collection.

#### Acceptance Criteria

1. THE Query_Parser SHALL split a Search_Query at whitespace into parts, treat each part starting with `tag:` or `lang:`, in any letter case, as a Filter_Token, and treat every other part, including a part made only of symbols such as `=>`, as a Search_Term.
2. IF a part starting with `tag:` or `lang:` has no value after normalization, THEN THE Query_Parser SHALL discard the whole part, producing neither a Filter_Token nor a Search_Term.
3. THE Query_Parser SHALL normalize `tag:` values with the Tag_Normalizer, lowercase `lang:` values, and replace each Language_Alias with the corresponding Supported_Language.
4. THE Search_Engine SHALL treat a `tag:` Filter_Token as satisfied by exactly those Items that have the named Tag or a Descendant_Tag of the named Tag.
5. THE Search_Engine SHALL treat a `lang:` Filter_Token as satisfied by exactly those Items that have at least one Code_Block in the named Language, not counting Fenced_Code, and by no Item when the value is outside Supported_Language.
6. WHEN a Search_Query contains Filter_Tokens and no Search_Term, THE Search_Engine SHALL order the results by last-updated time with the newest first, then by Name_Order of Title_Key.
7. WHILE the text cursor is at the end of a `tag:` part of the Search_Query, THE Command_Palette SHALL suggest up to 10 Tags, in Name_Order with the first one selected, that at least one Item has directly or through a Descendant_Tag and in which the typed value occurs anywhere in the Tag, ignoring letter case and any leading `#` in the value (an empty value matches every such Tag).
8. THE Query_Formatter SHALL write Filter_Tokens and Search_Terms as one space-separated Search_Query.
9. THE Query_Parser SHALL produce the same Filter_Tokens and Search_Terms, each in the same order, from the Query_Formatter output as from the original Search_Query (round-trip property).
10. WHILE the text cursor is at the end of a `lang:` part of the Search_Query, THE Command_Palette SHALL suggest up to 10 Languages, in Name_Order with the first one selected, that at least one Code_Block uses and whose name or Language_Alias starts with the typed value, ignoring letter case (an empty value matches every such Language).
11. WHEN the user presses `Enter` on a selected suggestion, THE Command_Palette SHALL replace the typed value with the suggested Tag or Language, add one space after the value, place the text cursor after the space, and remain open.
12. THE Command_Palette SHALL limit the Search_Query to at most 500 characters.

### Requirement 9: Command Palette and Keyboard Operation

**User Story:** As a developer, I want a command palette, so that I can find, filter, and create items without touching the mouse.

#### Acceptance Criteria

1. WHEN the user presses `Ctrl+K` or `Cmd+K` anywhere in the App, THE App SHALL open the Command_Palette with a blank Search_Query, focus in the search input, and the first entry selected.
2. WHILE the Command_Palette is open, WHEN the user presses `Escape`, THE App SHALL close the Command_Palette and return focus to the element that had focus before the Command_Palette opened.
3. WHILE the Command_Palette is open, WHEN the user presses the up or down arrow key, THE Command_Palette SHALL move the selection to the previous or next entry, wrapping between the first and last entries, with the selected entry in view and styled differently from the other entries.
4. WHILE an Item is selected in the Command_Palette, WHEN the user presses `Enter`, THE App SHALL close the Command_Palette and open the selected Item in the Item_View.
5. WHILE the Search_Query is blank, THE Command_Palette SHALL list the 10 most recently updated Items, or all Items if fewer than 10 exist, with the newest first.
6. THE Command_Palette SHALL list, for every Search_Query, any suggestions from criteria 8.7 and 8.10 first, then any Items, and a "New item" entry last.
7. WHILE "New item" is selected in the Command_Palette, WHEN the user presses `Enter`, THE App SHALL close the Command_Palette and open the Editor for a new Item, with focus in the Title field and a Title made of the Search_Terms in typed order and letter case, joined by single spaces (empty if the Search_Query contains no Search_Term).
8. WHEN the Search_Query changes, THE Command_Palette SHALL display the results for the current Search_Query, with the first entry selected, within 300 ms for a Knowledge_Base of up to 1,000 Items, each with up to 20,000 characters of Markdown_Body and Code_Block content.
9. THE Command_Palette SHALL display at most 50 Search_Results.
10. THE App SHALL let the user reach every interactive control with `Tab`, `Shift+Tab`, or the arrow keys, and perform with the keyboard alone every action that the control offers to a pointer.
11. IF retrieving recent Items or Search_Results returns an error or takes longer than 5 seconds, THEN THE Command_Palette SHALL show, in place of the Item entries, a message stating that Items could not be loaded, and retain the Search_Query.
12. WHILE a control has keyboard focus, THE App SHALL display on the control a focus indicator at least 2 CSS pixels thick, with a contrast ratio of at least 3:1 against the adjacent background in both themes.
13. WHILE a Thai keyboard layout is active, WHEN the user presses `Ctrl` or `Cmd` with the key that types `K` or `S` on a US English layout, THE App SHALL respond as criterion 1 specifies for `K` and as criterion 4.1 specifies for `S`.

### Requirement 10: Search Result Highlighting

**User Story:** As a developer, I want matched text highlighted, so that I can tell why a result appeared.

#### Acceptance Criteria

1. THE Command_Palette SHALL display the complete Title and all Tags of each Search_Result.
2. THE Command_Palette SHALL highlight, in the Title, Tags, and excerpt of each Search_Result, each grapheme cluster that contains a Character belonging to an occurrence of a Search_Term under criterion 7.5, in a style that differs from unmatched text in both themes.
3. WHEN the Command_Palette displays a Search_Result with a Search_Term match in the Markdown_Body, Code_Block content, or a Filename, THE Command_Palette SHALL display one excerpt of at most 160 consecutive characters from one of those fields, containing a whole match, or the first 160 characters of a match longer than 160 characters.
4. THE Command_Palette SHALL display Item text in Search_Results as literal text, with highlight styling as the only added markup.
5. WHEN the Command_Palette displays a Search_Result in which a Search_Term matches neither the Title nor the Tags, THE Command_Palette SHALL select a match of such a Search_Term for the excerpt.

### Requirement 11: Tags and Tag Tree

**User Story:** As a developer, I want hierarchical tags, so that I can organize items by topic and subtopic.

#### Acceptance Criteria

1. WHEN the user types or pastes a comma, or presses `Enter`, in the tag field, THE Editor SHALL add the text before each comma, and on `Enter` also the remaining text, as separate tag entries and remove the added text and commas from the field.
2. THE Tag_Normalizer SHALL split entered tag text at `/`, remove all leading `#` and whitespace characters and all trailing whitespace from each part, lowercase each part, replace each inner whitespace run with `-`, apply Unicode NFC normalization to each part, drop empty parts, and join the remaining parts with `/`.
3. IF no part remains after normalization, THEN THE Tag_Normalizer SHALL discard the tag entry.
4. THE Tag_Normalizer SHALL return any Tag produced by the Tag_Normalizer unchanged when given that Tag as input (idempotence property).
5. IF a normalized Tag exceeds 100 characters or an Item has more than 50 distinct Tags, THEN THE Item_Service SHALL reject the save with a message naming the over-long Tag or stating the 50-Tag limit.
6. THE Item_Service SHALL store each Tag at most once per Item.
7. THE Sidebar SHALL display the Tags of all Items as a tree with one level per Tag_Segment, including parent nodes whose Tag no Item has directly, with sibling nodes in Name_Order of their Tag_Segments.
8. THE Sidebar SHALL show on each tree node the number of distinct Items in the whole Knowledge_Base that have the Tag of the node or a Descendant_Tag, regardless of active Sidebar filters.
9. THE Sidebar SHALL let the user expand and collapse each tree node that has child nodes without changing the active Tag filter, with each node collapsed until the user expands the node and the user's choice kept until the page is reloaded.
10. WHEN an Item is saved or deleted, or a restore succeeds, THE Sidebar SHALL update the tree to match the Tags of the stored Items without a manual page reload, removing each node for which no Item has the Tag of the node or a Descendant_Tag.
11. THE Editor SHALL list each Tag of the Item open in the Editor once, in the form returned by the Tag_Normalizer, with a control that removes the Tag from the Item.

### Requirement 12: Sidebar and Item List

**User Story:** As a developer, I want a sidebar with pinned items, tags, and languages, so that I can browse without searching.

#### Acceptance Criteria

1. THE Sidebar SHALL list every pinned Item by Title, in Name_Order of Title_Key, regardless of active filters.
2. THE Sidebar SHALL list each Language used by at least one Code_Block, in Name_Order, with the number of distinct Items in the Knowledge_Base using the Language, regardless of active filters.
3. WHEN the user selects a Tag in the Sidebar, THE App SHALL display the Item_List with the selected Tag as the only Tag filter and any Language filter unchanged.
4. WHEN the user selects a Language in the Sidebar, THE App SHALL display the Item_List with the selected Language as the only Language filter and any Tag filter unchanged.
5. WHEN the user selects or clears a filter, THE Item_List SHALL show, within 300 ms for a Knowledge_Base of up to 1,000 Items, exactly the Items that satisfy every active filter, where a Tag filter requires the selected Tag or a Descendant_Tag and a Language filter requires at least one Code_Block in the selected Language.
6. WHEN the user activates the clear control of an active filter, THE App SHALL remove that filter and keep any other active filter.
7. THE Item_List SHALL show each Item by Title, ordered by last-updated time with the newest first and then, for equal times, by Name_Order of Title_Key.
8. WHEN an Item is saved, deleted, pinned, or unpinned, or a restore succeeds, THE App SHALL update the pinned list, Tag tree, Language list, all counts, and Item_List in the originating browser tab within 1 second, without a manual page reload, for a Knowledge_Base of up to 1,000 Items.
9. WHEN the user activates an Item in the pinned list or the Item_List, THE App SHALL open the Item_View of the Item without changing the active filters.
10. WHILE a filter is active, THE Item_List SHALL display the selected Tag or Language with a clear control, even when the Item_List is empty or the Sidebar no longer lists the selected Tag or Language.
11. IF reading data for the Sidebar or the Item_List fails, THEN THE App SHALL display, in place of the affected content, a message stating that the Items could not be loaded.

### Requirement 13: Markdown ZIP Export

**User Story:** As a developer, I want all items exported as Markdown files, so that I can read my knowledge base without braindump.

#### Acceptance Criteria

1. WHEN the user activates the export control, THE Export_Service SHALL return, as a browser download with the extension `.zip`, an Export_Archive containing exactly one Exported_File for each Item in the Knowledge_Base and no other entries, completing the download within 10 seconds for up to 1,000 Items that each hold up to 20,000 characters of Markdown_Body and Code_Block content.
2. THE Export_Service SHALL begin each Exported_File with YAML frontmatter between `---` lines that holds at least the keys `id`, `title`, `tags`, `pinned`, `created`, and `updated`, in which a YAML 1.2 parser reads `title` and each tag as strings equal to the stored values, `tags` as a list (empty for an Item without Tags), and `pinned` as a boolean, and in which `created` and `updated` are ISO 8601 UTC times in the form `YYYY-MM-DDTHH:mm:ss.sssZ`.
3. THE Export_Service SHALL write the Markdown_Body unchanged after the frontmatter, followed by each Code_Block in stored order as a fenced code block with the Language as the first word of the info string.
4. IF Code_Block content contains a run of backticks, THEN THE Export_Service SHALL enclose the content in a fence of at least 3 backticks that is longer than the longest run.
5. THE Export_Service SHALL place each Exported_File at the root of the Export_Archive, named after the Title with the extension `.md`.
6. WHEN deriving a filename, THE Export_Service SHALL replace each of `< > : " / \ | ? *` and each control character (Unicode category Cc) with `-`.
7. WHEN deriving a filename, THE Export_Service SHALL keep at most the first 100 characters of the replaced Title and then remove trailing dots and spaces.
8. IF the part of a derived name before the first dot is a Reserved_Device_Name, ignoring case and trailing spaces, THEN THE Export_Service SHALL prefix the name with `_`.
9. IF a derived name is empty, THEN THE Export_Service SHALL use the name `untitled`.
10. IF a derived filename equals, ignoring case, a filename already assigned, THEN THE Export_Service SHALL insert ` (n)` before `.md`, using the smallest integer n of 2 or more that gives an unassigned filename, with filenames assigned to Items in order of creation time (oldest first) and then ascending identifier.
11. THE Export_Service SHALL encode filenames and file content as UTF-8, with LF line endings and no byte order mark in file content.
12. THE Export_Parser SHALL recover from the Exported_File of any Item the identifier, Title, Tags, pinned state, times, Markdown_Body, and ordered Code_Blocks, each equal to the stored value, with text compared character for character, Tags compared as a set, and no Fenced_Code of the Markdown_Body read as a Code_Block (round-trip property).
13. IF a Code_Block has a Filename, THEN THE Export_Service SHALL write immediately before the fence of the Code_Block a separate paragraph in which a CommonMark parser reads the Filename as literal text.
14. IF an Item has Code_Blocks and the Markdown_Body leaves a fenced code block or HTML block unclosed, THEN THE Export_Service SHALL write the Exported_File so that a CommonMark parser reads each Code_Block as a separate fenced code block holding only the content of that Code_Block.
15. IF the Export_Service cannot read every Item or cannot complete the Export_Archive, THEN THE App SHALL deliver no file, leave the Knowledge_Base unchanged, and display a message stating that the export failed.

### Requirement 14: JSON Backup

**User Story:** As a developer, I want a full JSON backup, so that I can move or recover my knowledge base.

#### Acceptance Criteria

1. WHEN a backup is requested, THE Backup_Service SHALL return a Backup_File containing every Item exactly once, with all Item fields equal to the stored values.
2. THE Backup_Service SHALL include in each Backup_File the format identifier `braindump-backup`, the format version number `1`, and the backup creation time in ISO 8601 UTC format.
3. THE App SHALL expose backup and restore as Route Handler endpoints and as controls in the user interface.
4. WHEN the user activates the backup control, THE App SHALL download the Backup_File as a file with the extension `.json`.
5. IF a database read fails during a backup, THEN THE Backup_Service SHALL return an error response that contains no Item data.
6. IF a backup started from the backup control fails, THEN THE App SHALL download no file and display a message stating that the backup failed.

### Requirement 15: JSON Restore

**User Story:** As a developer, I want to restore from a backup without risking current data, so that a bad file cannot damage my knowledge base.

#### Acceptance Criteria

1. WHEN the user chooses a Backup_File in the user interface, THE App SHALL start the restore only after the user confirms a dialog that states the current Item count and states that the restore replaces all current Items.
2. WHEN a restore request arrives, THE Restore_Service SHALL validate the whole Backup_File before changing any data.
3. IF the Backup_File is not valid JSON, lacks the format identifier, has a format version other than the one the Backup_Service writes, or lacks a collection of Items (an empty collection is valid), THEN THE Restore_Service SHALL reject the file and state which condition failed.
4. IF any Item in the Backup_File lacks an Item or Code_Block field other than Filename, violates the Validation_Rules, or repeats the identifier of another Item in the Backup_File, THEN THE Restore_Service SHALL reject the whole Backup_File.
5. IF the Restore_Service rejects a Backup_File because of invalid Items, THEN THE Restore_Service SHALL report all violations, or the first 20 in Item order if there are more than 20, each with the 1-based Item position, field, and reason.
6. WHEN a Backup_File passes validation, THE Restore_Service SHALL write a Safety_Backup of the current Knowledge_Base to a new file before replacing data, leaving earlier Safety_Backups unchanged.
7. IF writing the Safety_Backup fails, THEN THE Restore_Service SHALL abort the restore.
8. WHEN the Safety_Backup has been written, THE Restore_Service SHALL replace all current Items with the Items in the Backup_File in one database transaction.
9. IF a restore is rejected or fails, THEN THE App SHALL leave the Knowledge_Base unchanged and give the user or requesting client an error message stating the cause.
10. WHEN a restore succeeds, THE App SHALL display the number of restored Items and the file path of the Safety_Backup, and update the Sidebar and Item_List to match the restored Knowledge_Base without a manual page reload.
11. THE Restore_Service SHALL accept every Backup_File of at most 100 MB that the App produces, including Safety_Backups.
12. THE Restore_Service SHALL reproduce from a Backup_File of at most 100 MB a set of Items identical to the backed-up Knowledge_Base, including identifiers, times, and pinned states (round-trip property).
13. IF a Backup_File is larger than 100 MB (104,857,600 bytes), THEN THE Restore_Service SHALL reject the file and state the size limit.
14. WHEN the restore confirmation dialog opens, THE App SHALL place keyboard focus on the cancel button.

### Requirement 16: Local Security and Content Safety

**User Story:** As a developer, I want secure defaults, so that other machines, other websites, and pasted content cannot read or alter my notes.

#### Acceptance Criteria

1. THE Server SHALL accept connections on `127.0.0.1` and refuse connections to every non-loopback address of the machine, whether started by the development or the start npm script.
2. IF a request has a Host header value other than `localhost:<port>`, `127.0.0.1:<port>`, or `[::1]:<port>`, where `<port>` is the port on which the Server listens, THEN THE Server SHALL reject the request with status 403, return no Item data, and leave the Knowledge_Base unchanged.
3. IF a State_Changing_Request has an Origin header that differs from `http://` followed by the Host header of the request, THEN THE Server SHALL reject the request with status 403 and leave the Knowledge_Base unchanged.
4. WHEN a State_Changing_Request with an accepted Host header has no Origin header, THE Server SHALL process the request.
5. THE Server SHALL create, modify, or delete Items only in response to POST, PUT, PATCH, or DELETE requests.
6. THE Server SHALL omit the `Access-Control-Allow-Origin` header from all responses.
7. THE Server SHALL validate the type and size of every client-supplied input before using the input, applying the Validation_Rules to Item input and criterion 15.13 to Backup_Files.
8. THE Renderer SHALL limit rendered Markdown to an allowlist of elements and attributes, covering the constructs in criterion 3.4, Wiki_Links, syntax highlighting, and the "Copy Code" button, that excludes script, style, form, frame, iframe, object, and embed elements, event handler attributes, and every input element other than a disabled task-list checkbox.
9. THE App SHALL display raw HTML in a Title, Markdown_Body, Filename, code content, or Tag as literal text.
10. IF an absolute URL in a Markdown_Body uses a scheme other than `http`, `https`, or `mailto`, THEN THE Renderer SHALL show the link text or image alt text as plain text and create no link or image for the URL.
11. WHEN the user activates an `http` or `https` link in rendered content that leads to an origin other than the App_Origin, THE App SHALL open the link in a new tab without opener access and without a referrer.
12. IF an Item input or a Backup_File has the wrong type or exceeds a limit, THEN THE Server SHALL reject the whole request with an error naming the invalid input and leave the Knowledge_Base unchanged.
13. THE Server SHALL instruct browsers to block the display of App pages inside a frame on a page of another origin.

### Requirement 17: Offline Operation

**User Story:** As a developer, I want braindump to run without external services, so that my notes stay on my machine and remain usable offline.

#### Acceptance Criteria

1. WHILE the machine has no network connection other than loopback, THE App SHALL provide every feature specified in Requirements 1 to 16, 18, and 22, excluding the loading of external link destinations.
2. THE App SHALL load all scripts, styles, fonts, and icons from the App_Origin.
3. THE App SHALL send network requests only to the App_Origin, except for navigation that the user starts by activating a link.
4. IF an image URL in a Markdown_Body resolves to an `http` or `https` origin other than the App_Origin, THEN THE Renderer SHALL display, in place of the image, a link to the image URL, labeled with the alt text, or with the URL when the alt text is empty.
5. THE App SHALL operate without an account, an authentication service, or a remote database.
6. WHILE the machine has no network connection other than loopback and npm dependencies are installed, THE Project SHALL complete the build and testing npm scripts, and a seeding run on an empty Knowledge_Base, with exit status 0.
7. WHEN the user runs an npm script, THE Project SHALL send no Next.js or other framework telemetry, regardless of the machine-wide telemetry setting.
8. IF an image covered by criterion 4 is inside a link, THEN THE Renderer SHALL show the label from criterion 4 as text of the enclosing link, with no separate link to the image URL.
9. WHEN the Renderer displays a Markdown_Body, THE App SHALL trigger no DNS lookup, preconnection, or prefetch for the hosts of external links or remote images in the Markdown_Body.
10. WHILE the machine has no network connection other than loopback and npm dependencies are installed, WHEN the user runs the development or start npm script, THE Server SHALL serve the App at the App_Origin.

### Requirement 18: Appearance

**User Story:** As a developer, I want a minimal dark or light interface, so that the app is comfortable for long sessions.

#### Acceptance Criteria

1. THE App SHALL provide a dark theme and a light theme that each cover all pages, in-app dialogs, the Command_Palette, form controls, scrollbars, rendered Markdown, and the syntax highlighting of Code_Blocks and Fenced_Code.
2. WHILE the user has made no theme choice, THE App SHALL match the operating system color scheme from the first paint of each page load and apply a later scheme change within 1 second without a page reload.
3. WHEN the user chooses the dark theme or the light theme, THE App SHALL apply the chosen theme within 300 ms without a page reload and remember the choice in the browser.
4. THE App SHALL use Lucide icons for interface icons.
5. WHILE the user has made a theme choice, THE App SHALL display the chosen theme from the first paint of each page load, including after a browser restart, regardless of the operating system color scheme.
6. IF the browser cannot save or read the theme choice, or the saved value is neither dark nor light, THEN THE App SHALL follow the operating system color scheme at page load without showing an error.
7. THE App SHALL meet a WCAG 2.1 contrast ratio of at least 4.5:1 for text, including highlighted code, and at least 3:1 for icons and focus indicators, in both themes, with disabled controls exempt.

### Requirement 19: Storage and Project Setup

**User Story:** As a developer, I want predictable local storage and commands, so that I can run and maintain the project safely.

#### Acceptance Criteria

1. THE Project SHALL use Next.js with the App Router, TypeScript, Tailwind CSS, and SQLite.
2. THE App SHALL perform every create, update, delete, search, export, backup, and restore operation through a Server Action or a Route Handler.
3. THE App SHALL store the Knowledge_Base in a SQLite database at `./data/kb.sqlite` under the Project root.
4. IF the `data` directory, the database file, or any part of the schema is missing when the App first accesses the Knowledge_Base after the Server starts, THEN THE App SHALL create each missing part, including the Search_Index and the triggers that synchronize the Search_Index, before completing that access.
5. THE Project SHALL exclude the `data` directory from version control.
6. THE Project SHALL provide the npm scripts `dev`, `build`, `start`, `seed`, and `test`, each of which runs on Windows without a Unix-like shell.
7. WHEN the user runs `npm run dev`, or runs `npm run start` after a successful `npm run build`, THE Server SHALL serve the App on port 3000.
8. WHEN the Server restarts or the user runs `npm run build`, THE App SHALL keep every stored Item unchanged.
9. IF the App cannot create, open, or read the database at `./data/kb.sqlite`, THEN THE App SHALL display an error message naming that path and leave any existing file at that path unchanged.

### Requirement 20: Seed Data

**User Story:** As a developer, I want sample content, so that I can try the features right after setup.

#### Acceptance Criteria

1. WHILE the Knowledge_Base contains no Items, WHEN the user runs `npm run seed`, THE Seed_Script SHALL create 5 to 8 Items that pass the Validation_Rules, each with non-blank Markdown_Body or Code_Block content about a programming language, developer tool, or software development practice.
2. WHEN the Seed_Script seeds an empty Knowledge_Base, THE Seed_Script SHALL create Code_Blocks with non-blank content in at least 4 distinct Languages.
3. WHEN the Seed_Script seeds an empty Knowledge_Base, THE Seed_Script SHALL create at least one pinned Item, one Tag with two or more Tag_Segments, one Resolved_Link to a different Item, and one Unresolved_Link.
4. IF the Knowledge_Base already contains an Item, THEN THE Seed_Script SHALL leave the Knowledge_Base unchanged, print a message stating that seeding was skipped because the Knowledge_Base is not empty, and exit with status 0.
5. IF the database file or schema is missing, THEN THE Seed_Script SHALL create the missing directory, database file, and schema before inserting Items.
6. WHEN seeding succeeds, THE Seed_Script SHALL print the number of Items created and exit with status 0.
7. IF the database cannot be created or opened, or any Item write fails, THEN THE Seed_Script SHALL leave the Knowledge_Base unchanged, print an error message stating the reason, and exit with a non-zero status.
8. WHEN the Seed_Script seeds an empty Knowledge_Base, THE Seed_Script SHALL create, among the Items counted in criterion 1, at least 2 Items that each have Thai text in both the Title and the Markdown_Body.

### Requirement 21: Automated Testing

**User Story:** As a developer, I want automated tests, so that changes do not silently break search, links, export, or restore.

#### Acceptance Criteria

1. WHEN the user runs `npm test`, THE Test_Suite SHALL execute all Vitest tests once and then exit, with an exit status of 0 if and only if every test passes.
2. THE Test_Suite SHALL include unit tests for FTS5 search queries and the Query_Parser (criteria 7.1, 7.4 to 7.9, 8.1 to 8.6, and 8.9), the Link_Parser and Link_Formatter (criteria 5.1 to 5.10), link resolution and the Backlinks section (criteria 6.1, 6.6, and 6.7), and the Export_Service and Export_Parser (criteria 13.1 to 13.15), with at least one test for each listed criterion.
3. THE Test_Suite SHALL include integration tests of Server Actions and Route Handlers for create (criteria 1.1, 1.4 to 1.6, and 1.13), update (criteria 1.2, 4.6, and 6.8 to 6.10), delete (criteria 4.11 and 6.11), search (criterion 7.3), backup (criteria 14.1 and 14.2), and restore (criteria 15.2 to 15.9, 15.11, and 15.12), with at least one test for each listed criterion.
4. THE Test_Suite SHALL include, for each Server Action and Route Handler that creates, modifies, or deletes Items, an integration test that sends a cross-origin request and verifies the rejection and the unchanged Knowledge_Base required by criterion 16.3.
5. WHILE tests run, THE Test_Suite SHALL use temporary directories in place of `./data/` for databases and Safety_Backups, leaving `./data/kb.sqlite` and all other content of `./data/` unchanged.
6. THE Test_Suite SHALL verify each of criteria 5.6, 5.7, 7.9, 8.9, 13.12, and 15.12 with at least 100 generated inputs.
7. THE Test_Suite SHALL include a test in which a Thai Search_Term matches text in the middle of a Thai sentence (criterion 7.5).
8. THE Test_Suite SHALL include a test in which a Search_Term shorter than 3 Characters matches an Item (criterion 7.5).
9. THE Test_Suite SHALL include a test that fails if any string of UI_Text lacks a Thai version or an English version (criterion 22.2).

### Requirement 22: Interface Language (Thai and English)

**User Story:** As a developer who reads Thai and English, I want to choose the interface language, so that I can use braindump in the language I prefer.

#### Acceptance Criteria

1. THE App SHALL present all UI_Text, including file-selection control labels and validation messages, in the active Interface_Language; text that the browser or operating system supplies in the leave-page confirmation and the file chooser window is exempt.
2. THE App SHALL hold, for every string of UI_Text, a non-empty Thai version and a non-empty English version, where each Thai version contains at least one Thai letter unless it consists only of `braindump`, `Markdown`, `JSON`, `ZIP`, `English`, Language names, key names (such as `Ctrl+K`), `tag:`, `lang:`, numbers, and symbols.
3. THE App SHALL set the page language attribute to the code of the active Interface_Language, `th` or `en`.
4. THE App SHALL leave Titles, Markdown_Bodies, Code_Block content, Filenames, Tags, Language names (including `plaintext`), and the `tag:` and `lang:` keywords untranslated.
5. THE App SHALL use the same download filename pattern and file format for each export and backup, including frontmatter keys, JSON keys, and the filename `untitled`, under either Interface_Language.
6. THE Project SHALL write the terminal output of npm scripts in English.
7. THE App SHALL provide on every page, including the Editor, a Language_Switcher that offers Thai and English, labels them `ไทย` and `English` in both Interface_Languages, and can be operated with the keyboard alone.
8. WHEN the user chooses an Interface_Language, THE App SHALL remember the choice in the browser and, without a page reload, present all UI_Text, including messages already on screen, in the chosen Interface_Language within 300 ms for a Knowledge_Base of up to 1,000 Items, each with up to 20,000 characters of Markdown_Body and Code_Block content.
9. WHEN the user chooses an Interface_Language, THE App SHALL keep unchanged the page address, the active Sidebar filters, the selected Editor view, and the unsaved Title, Markdown_Body, Code_Blocks, Tags, and tag field text.
10. WHILE the browser holds a saved Interface_Language choice, THE App SHALL present UI_Text in the saved Interface_Language from the first paint of each page load, including after a browser restart.
11. WHILE the browser holds no saved choice that can be read as Thai or English, THE App SHALL use Thai if the most preferred language of the browser is Thai (as in `th` or `th-TH`) and English otherwise, from the first paint of each page load.
12. THE App SHALL display Thai vowel and tone marks in UI_Text and Item text with no part of a mark cut off or overlapping another line of text, including marks stacked above or below a consonant (as in `ปั๊ม` and `ผู้`).
13. WHILE a tab has not been reloaded since the user chose an Interface_Language in another tab, THE App SHALL present all UI_Text in that tab, including after in-app, back, or forward navigation, in a single Interface_Language: either the one the tab showed before or the chosen one.
14. IF the browser cannot save the Interface_Language choice, THEN THE App SHALL still apply the choice in the current tab until the next page load, without showing an error.
