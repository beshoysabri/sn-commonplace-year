# Commonplace Year for Standard Notes

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)
[![Standard Notes](https://img.shields.io/badge/Standard%20Notes-Plugin-086DD6.svg)](https://standardnotes.com/)

A serif-forward commonplace book editor plugin for [Standard Notes](https://standardnotes.com/). One note = one year. A living chapter in your intellectual autobiography — quotes, reflections, and the people who shaped your year, gathered into a book you'd actually want to read.

### Quick Install

Paste this URL in **Standard Notes > Preferences > Advanced Settings > Install Custom Plugin**:

```
https://beshoysabri.github.io/sn-commonplace-year/ext.json
```

### Highlights

- **8 Views** — Book, Desk, Quotes, Calendar, People, Themes, References, Insights
- **The Desk** — paste or type any number of lessons as text and see each one before it goes in; edit the whole year as a table; fill what is missing; undo everything.
- **Sources as first-class pages** — not tags. The Carl Jung page becomes a mini-essay over years.
- **Per-fragment attribution** — one lesson can fuse Hannibal, Rumi, Kabir, Kierkegaard under one theme, each fragment with its own source.
- **Bookish typography** — giant year numeral, typeset lesson blocks, hair-rule reflections, optional warm Paper Mode.
- **Arabic as Arabic** — set in IBM Plex Sans Arabic (the face of the Levanta themes), read from the right, in the PDF too.
- **PDF keystone** — export a properly typeset Book of the Year: title page, indexes, bibliography.
- **WordPress** — copy the year as blocks and paste it into a page or a post.
- **Human-readable storage** — the note body is markdown you could edit by hand.
- **Full SN theme support** — tracks the active Standard Notes theme via CSS variables.
- **Mobile ready** — responsive down to iPhone 16 widths.

---

## Features

### Eight Interactive Views

| View | Description |
|------|-------------|
| **Book** | The literary default. Chapter opener, typographic lesson blocks, per-fragment attributions, hair-ruled synthesis, boxed reflections. |
| **Desk** | Where the year is worked on. **Write** is a page of text; **Table** is a sheet on a wide screen and cards on a phone. See [How to use the Desk](docs/desk.md). |
| **Quotes** | Pure quote stream, sorted by lesson / date / source / length. Strips away every other affordance so the voices carry. |
| **Calendar** | 12-month mini-grid with heatmap intensity; a day opens its lessons right below its month; undated tray beneath. |
| **People** | Left sidebar of every source. Right pane is the source's own page — biography, reverence, timeline of every citing lesson, co-citations. |
| **Themes** | Card grid of theme "chapters." Expand to review every lesson under a theme. |
| **References** | Bibliography rows for books, articles, lectures. Expand to see every linked lesson. |
| **Insights** | Six Recharts panels: lessons per month, top sources, theme distribution, priority ratio, cross-pollination pairs. |

### Lessons

- Number (auto or manual), optional title, optional date, multi-fragment body
- Per-fragment source attribution (one lesson, many voices)
- Original-language text (Latin, Sanskrit, Chinese — whatever it came in)
- Reflection paragraph
- Star — with one keystroke, and export just the starred ones
- Any number of names, themes and books, made as you type them
- Every window saves by itself, as one step to undo: a lesson's, a person's, a theme's, a book's, the year's. In a lesson's, Previous and Next go through the year, "Write another" keeps the names and themes
- "Shareable" marks what may go into exports made for others

### Sources, References, Themes

Three independent entity types, each with its own modal and color palette:

| Entity | Examples | Page |
|--------|----------|------|
| **Source** | Carl Jung, Lao Tzu, a Latin proverb, a Sufi tradition | People view — biography, timeline of lessons, co-citations |
| **Reference** | _The Road Less Traveled_, a specific lecture, an essay | References view — bibliographic row, every linked lesson |
| **Theme** | "path", "ego", "method" | Themes view — expandable chapter card |

All three are made as you type them, wherever a name can go. Two spellings of one name can be merged, and keep what you wrote about both; a name no lesson uses any more goes by itself, unless you wrote something about it.

### On a Phone

- A compact header: title and five 40px buttons on one row, the eight views as evenly spaced icons with their names below them (from 500px), search behind a toggle
- Every control is finger-sized on touch screens, and form fields are 16px so iOS never zooms the page when you tap one
- Edit and other hover-only actions show without hover on touch screens
- The book's serif, Source Serif 4, ships with the plugin for phones and computers that lack Iowan Old Style and Palatino (Android, Linux)

### The Desk

**[How to use the Desk](docs/desk.md)** explains it step by step, with pictures. In short:

**Write** (`a`) shows the whole year as one page of text. Change any lesson where it stands, and go on below the last one: the next number waits there, and after a lesson `Enter` twice gives the one after it. Or paste a list as you have it: numbers or bullets, one paragraph for each quote, cells from a spreadsheet. Below your lessons, or on the empty line between two of them, it gets the same form as they have, with the next numbers. A list that has your own lessons in it, corrected in a chat or a spreadsheet, changes those lessons. Beside the page stands what was understood, before anything is in the book:

- a lesson that is there already is found by its number and words, and only the difference is shown, word by word; in doubt it is a new one, with the lesson it is much like offered beside it;
- what is added or changed starts ticked; taking something away never does: a missing line, a quote or a theme less, a shorter text. Nor does another text under the number of a lesson, unless you wrote it there yourself;
- only the words that changed are written: a lesson keeps its quotation marks, its line breaks and its names, also when a chat has given it back without them;
- a number with only a theme, a name or a date changes just that in its lesson, for as many lessons as you like;
- a name that looks like one you have, or like another one in the list, is asked about, not guessed;
- what could not be used is said, on the card or below the lessons;
- a lesson that is taken off the page stays in the book, and is offered for deletion;
- while the page is unfinished it goes along with the book: what is changed in the Table or on another device is changed on it too, below what you have written. Where both changed the same words nothing is ticked, and a lesson that was deleted there does not come back by itself.

"Edit as text", from a selection in the Table, puts only those lessons on a page of their own; so does emptying the page, for a list you want to look at by itself. "Bring in all lessons" makes it the whole year again.

On a phone "Check" leads from the page to all this; nothing goes in before it was seen. "Discard changes", "Tidy the page", pasted lists and "Edit as text" can be undone like every other change; on the page, Undo goes through all that was done there, one thing after the other: typing, lists, choices on the cards, and what went from it into the book. A line that begins with `//` is a note to yourself and never goes into the book.

An unfinished page is kept in the note until you add it or discard it, and so is what you left out, unticked or answered (one line, `@choices:`). After adding you are still on it: it shows the year with what came in, and what did not go in stays unfinished there, the lessons you left out, until you take them, and changes that still wait for a tick or an answer. The text the Desk writes itself, and reads best:

```
24#76 ★ A title
A quote, on as many lines as it takes. /
Another quote in the same lesson.
— Lao Tzu / Kabir
Themes: path, courage
From: Tao Te Ching
Date: 12 Mar
Original (latin): …
Reflection: …
```

**Table** is the year in cells: type over a cell, copy and paste blocks from and to a spreadsheet, fill down, sort, choose columns. "Without a theme: 11" shows only those, with the cursor where the work is, and counts what is left. Tick lessons to give them a name, a book, a theme or a date together; Replace changes words across the year, and makes one name of two. On a phone the same lessons are cards, filled with a tap; on any touch screen "Select", or holding a finger on a lesson, chooses several.

- What is marked or open stays with its lesson, whatever arrives from another device or moves in between. An open cell is saved while it is typed in, as one step to undo.
- A text goes whole into one cell; only cells are spread over cells. In the empty last row a text is a new lesson, and a list goes onto the Write page to be looked at first.
- A name is taken as it is typed, unless it begins one that is there. Several at once: commas between themes, `;` or ` / ` between people or books. A new name is announced.

Every change is saved at once and can be undone (`Ctrl+Z`), except those that came from another device.

### On-this-day Resurfacing

If today's month+day matches any lesson's date (year-agnostic), a subtle gold banner at the top of the app resurfaces it. Dismissible per session.

### Export

| Format | Notes |
|--------|-------|
| **PDF** | The keystone. A5 or US Letter, title page, optional dedication, people/theme indexes, bibliography, priority-only "canon" mode. |
| **WordPress** | Blocks to paste into a page or a post: titles, quotes with their credit, reflections; by number or by theme. |
| **Markdown** | Canonical (round-trips the `@commonplace` grammar) or readable (blog-friendly with headings and blockquotes). |
| **CSV** | One row per lesson with RFC 4180 quoting. |
| **Excel (.xlsx)** | Multi-sheet workbook: Cover, Lessons, Sources (with citation counts), References, Themes. |

Each takes all lessons, the important ones, or the shareable ones. The text formats can be copied as well as saved; in the phone app, which can't save files, copying is the way out.

### Keyboard Shortcuts

They work with the Arabic keyboard layout too, by the place of the key, and keep still while a list, a menu or a marked cell waits for letters.

| Key | Action |
|-----|--------|
| `1`–`8` | Jump to view (Book, Desk, Quotes, Calendar, People, Themes, References, Insights) |
| `a` | Write: the whole year as text, to change and to go on with |
| `Enter` `Enter` | On the Write page, after the last lesson: the next number |
| `Ctrl+Enter` | On the Write page: what is new or changed goes into the book |
| `n` | New lesson |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo; in a window, the last thing done there |
| `s` / `r` / `t` | New person / book / theme |
| `e` | Edit the year, its theme and letter |
| `/` | Search the lessons (Book, Desk, Quotes, Calendar) |
| `i` | Starred lessons only, or all |
| `p` | Toggle paper mode |
| `j` / `k` | Next / previous lesson in focus |
| `f` | Star the lesson you are on |
| `Enter` | Open it |
| `Esc` | Close a list, a window, clear the search |
| `?` | Shortcut overlay |

In the Table: `Tab` comes in, arrows move, `Enter` or typing edits, `Tab` goes right, `Shift` extends, `Ctrl+C` / `Ctrl+V` copy and paste, `Ctrl+D` fills down, `Ctrl+Enter` fills the whole selection, `Delete` clears, `Space` opens the lesson, `F6` goes to the bar for the selected lessons and back, `Escape` lets go.

### Standard Notes Integration

- Full theme support — automatically adapts to any SN theme (light or dark)
- Data persists as human-readable markdown inside your SN note
- Works on desktop, web, and mobile SN clients
- The same note open on two devices: both changes stay. What one had not seen of the other is put together, single names, fields and what was written on each in one text; where both changed the same words, the later ones stand and the others are offered
- An older version brought back from the note's history is shown as it was, with an Undo
- A locked note can be read and not changed
- Outside Standard Notes the year is kept in `localStorage`
- Paper Mode — opt-in warm parchment surface for Book view, independent of SN theme

### Mobile Support

- Responsive layout tested to iPhone 16 (420px) widths
- The Table becomes a list of cards; the Write page fills the screen, and "Next: 24#77" leads to its end
- Touch-friendly targets; bottom-sheet modals
- People view stacks sidebar on top instead of side-by-side

---

## Installation

### From URL (Recommended)

1. Open **Standard Notes**
2. Go to **Preferences** > **General** > **Advanced Settings** > **Install Custom Plugin**
3. Paste:
   ```
   https://beshoysabri.github.io/sn-commonplace-year/ext.json
   ```
4. Click **Install**
5. Open any note, switch its editor to **Commonplace Year**.

### From Source

1. Clone and build (see Development below)
2. Deploy the `dist/` folder to any static host
3. Update `public/ext.json` with your hosted URL
4. Install using your custom `ext.json` URL

---

## Tech Stack

| Technology | Purpose |
|---|---|
| [React](https://react.dev/) 19 | UI framework |
| [TypeScript](https://www.typescriptlang.org/) 5.9 | Type safety |
| [Vite](https://vite.dev/) 7 | Build tool and dev server |
| [Recharts](https://recharts.org/) 3 | Insights view charts |
| [jsPDF](https://github.com/parallax/jsPDF) 3 + [jspdf-autotable](https://github.com/simonbengtsson/jsPDF-AutoTable) 5 | Typeset Book PDF export |
| [xlsx](https://github.com/SheetJS/sheetjs) 0.18 | Excel export |
| [uuid](https://github.com/uuidjs/uuid) 13 | ID generation |
| [IBM Plex Sans Arabic](https://www.ibm.com/plex/) | Arabic, in every view and in the PDF; the files of the Levanta themes (SIL OFL 1.1) |
| [Source Serif 4](https://fonts.adobe.com/fonts/source-serif) via [Fontsource](https://fontsource.org/fonts/source-serif-4) | The book's serif where the system has none (SIL OFL 1.1) |
| [Vitest](https://vitest.dev/) 3 + [Testing Library](https://testing-library.com/) 16 | Unit and component tests |

Hand-written CSS with CSS variables — no Tailwind, no CSS-in-JS.

---

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) 22+
- npm 10+

### Setup

```bash
git clone https://github.com/beshoysabri/sn-commonplace-year.git
cd sn-commonplace-year
npm install
```

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server at `http://localhost:5173` |
| `npm run build` | `tsc -b && vite build` → writes to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | ESLint (flat config) |
| `npm test` | Vitest run (unit + component) |
| `npm run test:watch` | Vitest watch mode |
| `npm run preview:page` | One HTML file with a working copy and a made-up year, to look at outside Standard Notes (`preview.local/`) |

### Local Development with Standard Notes

1. `npm run dev` (starts at `http://localhost:5173`)
2. In SN, install the dev manifest:
   ```
   http://localhost:5173/ext.dev.json
   ```
3. Open any note and switch its editor to **Commonplace Year (Dev)**
4. Changes hot-reload instantly in the SN editor pane

### Standalone Dev (no SN)

Opening `http://localhost:5173/` loads the plugin outside Standard Notes. On first load it seeds sample data (the 23#1–23#5 lessons from `SPEC.md §6`). Changes persist to `localStorage` under `sn-commonplace-year`.

---

## Deployment

The repo includes a GitHub Actions workflow that automatically builds and deploys to GitHub Pages on every push to `main`.

- `.github/workflows/deploy.yml` runs `npm ci && npm run lint && npm test && npm run build`
- `peaceiris/actions-gh-pages@v4` publishes `dist/` to the `gh-pages` branch
- GitHub Pages serves the result at the URL in `public/ext.json`

Bump `version` in `package.json`, `public/ext.json`, and `public/ext.dev.json` together so SN invalidates its cached bundle on upgrade.

---

## Data Format

The note body is a small, handwritten-style markdown grammar. Section separator is a line containing only `---`. Inline attributes use `[key:value]`. Multi-line fields are nested at 2-space indent with content at 4-space indent.

```markdown
@commonplace: year
@version: 2
@year: 2023
@theme: CODE
@defaultView: book

@summary:
  A year spent learning that the path reveals itself only to the one
  who walks.

---

@theme: path [color:#62866C]
  The path reveals itself to those who walk.

---

@source: Carl Jung [kind:person] [years:1875–1961] [role:analytical psychologist] [color:#8C7DA8]

---

@reference: The Road Less Traveled [author:M. Scott Peck] [kind:book] [year:1978]

---

@lesson: 23#2
  @important: yes
  @date: 2023-02-14
  @sources: Hannibal, Rumi, Kabir, Søren Kierkegaard
  @themes: path
  @original: AUT VIAM INVENIAM AUT FACIAM
  @originalLanguage: latin
  @body:
    "I shall either find a way or make one." /
    Once you start to walk on the way, the way appears. /
    "Wherever you are is the entry point." /
    Above all, keep walking, but by sitting still…
  @bodySources:
    Hannibal
    Rumi
    Kabir
    Søren Kierkegaard
  @reflection:
    Four voices, one argument. The path is a verb, not a noun.
```

By hand, put a name with a comma in it in `"quotes"`. An unfinished Write page is kept below the summary as `@draft:`, each of its lines behind `| `; of lessons that were left alone it only says that they stand there, `// = 24#1 … 24#75`. What you jot down above `@commonplace:`, or anywhere between, is on the Write page the next time the note is opened.

A copy of version 0.1 may still be open on another device, and it writes the whole note anew when a star is tapped there. What it would break or drop is therefore written so that it passes through:

| In the note | Stands for |
|---|---|
| `\---`, `\@lesson:` | a line of a text that is only dashes, or begins like one of the note's own |
| `@original: one line\nand the next` | a line break in an original; a real backslash is `\\` |
| `Martin Luther King‚ Jr.` | a comma in a name (written `‚`, U+201A), because lists are divided at commas |
| `&#91;` and `&#93;` | a bracket in a name or a detail that would be taken for the start or end of `[key:value]` |
| `[also:22#11]` behind a lesson's `@createdAt` | links to lessons in other notes |
| `[draft:…]` behind the year's `@createdAt` | the unfinished page again, on one line. It is read only when 0.1 saved the note last, which shows in `@version: 1` |
| `[seen:k3f9x.mjk2l9z0 …]` in the same place | whose saves are in this text: a sign for each open editor, and the time of its last save. It tells "deleted on the other device" from "not there yet" (`lib/versions.ts`) |

A note can be opened as plain text and edited by hand, and other apps can damage it. It is read by its marks, `@lesson:` and the others in the first column, so a missing line of dashes, lost indentation or tabs do no harm. A line that belongs to nothing is never dropped: it goes onto the Write page, and the plugin says so.

`parseMarkdown(serializeMarkdown(x))` is structurally equal to `x` (modulo regenerated UUIDs, which the markdown intentionally doesn't encode for readability).

---

## Project Structure

```
src/
  main.tsx                      # Makes the store and the bridge before React
  App.tsx                       # Views, dialogs, shortcuts
  components/
    Header.tsx  ChapterOpener.tsx  LessonBookEntry.tsx  OnThisDayBanner.tsx
    LessonWindow.tsx            # One lesson
    EntityWindow.tsx            # A person, a theme or a book
    YearWindow.tsx              # The year, its theme and letter, and how it is shown
    desk/                       # Desk, Write, Table, Cards, Picker, SelectionBar, Replace
      Field.tsx  typing.ts      # The marked cell's field; what is typed, saved into its lesson
      mark.ts  kinds.ts         # What is marked, by lesson and column; what a typed name means
    views/                      # Book, Quotes, Calendar, People, Themes, References, Insights
    ExportDialog.tsx
    PlainNote.tsx               # A note that is not a year is shown, not changed
    shared/                     # Modal, name fields, colour picker…
                                # useLive: a window that saves by itself; useWindow: focus, Escape
  lib/
    sn-bridge.ts                # Standard Notes' component protocol
    store.ts                    # The year, undo, saving, changes from other devices
    markdown.ts                 # parseMarkdown + serializeMarkdown (the note)
    versions.ts                 # What a text from another device was built on
    identity.ts                 # The same lesson before and after a reload; merging
    merge-text.ts               # One text changed in two places
    reading/                    # Any list of lessons, read into fields (with a corpus of tests)
    lesson-text.ts              # Lessons as the text above
    plan.ts                     # A page against the year: new, changed, same
                                # match: which lesson it is; compare, mend: what changes in it;
                                # apply: doing it; page, choices: the page itself, and what was decided
    table.ts                    # Cells: copy, paste, fill, clear
    ops.ts  numbering.ts  replace.ts  missing.ts  similar.ts  search.ts  diff.ts
    export-pdf.ts  export-wordpress.ts  export-md.ts  export-csv.ts  export-xlsx.ts
    arabic.ts  colors.ts  dates.ts  calendar.ts  stats.ts  fragments.ts  keys.ts  icons.tsx
  sample/demo.ts                # A made-up year for the preview page and tests
  test/                         # A stand-in for Standard Notes, random years, and how 0.1 reads the note
  types/commonplace.ts          # All exported types
  fonts.css  fonts/             # Arabic
  styles.css  desk.css          # Design tokens and component styles
preview/                        # The page made by `npm run preview:page`
```

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Run `npm run lint && npm test && npm run build` before submitting
4. Keep the markdown grammar round-trip invariant — every existing test in `src/lib/markdown.test.ts` must continue to pass
5. If you add a new field to `CommonplaceYear` / `Lesson` / `Source` / `Reference` / `Theme`, update parser, serializer, reader (`lib/reading`), lesson window, and exports in the same change
6. Open a Pull Request

---

## License

MIT © Beshoy Sabri — see [LICENSE](LICENSE). The fonts are under the SIL Open Font License: [LICENSE-3RD-PARTY.txt](public/LICENSE-3RD-PARTY.txt).
