/**
 * A working copy of the editor with a made-up year, to be looked at outside
 * Standard Notes: `npm run preview:page` writes it as one HTML file.
 */
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/source-serif-4/wght-italic.css'
import '../src/styles.css'
import '../src/desk.css'
import './preview.css'
import App from '../src/App.tsx'
import { parseMarkdown, serializeMarkdown } from '../src/lib/markdown'
import { YearStore } from '../src/lib/store'
import { putList, restingPage, writtenOn } from '../src/lib/whole-page'
import { foldPage } from '../src/lib/year-page'
import { DEMO_PASTE, demoYear } from '../src/sample/demo'

interface Hot {
  data?: { note?: string }
  ready?: (start: (data: { note?: string }) => void) => void
  snapshot?: (read: () => { note: string }) => void
}
interface Downloads {
  save: (file: { filename: string; data: Blob }) => Promise<unknown>
}
const claude = (window as unknown as { claude?: { hot?: Hot; use?: (name: string) => Promise<Downloads | null> } }).claude
const hot = claude?.hot

/** A page like this may not start a download itself: files the editor makes are handed to the page around it. */
let downloads: Downloads | null = null
const made = new Map<string, Blob>()
const createObjectURL = URL.createObjectURL.bind(URL)
URL.createObjectURL = (thing: Blob | MediaSource) => {
  const url = createObjectURL(thing)
  if (thing instanceof Blob) made.set(url, thing)
  return url
}
const handOver = (a: HTMLAnchorElement) => {
  const data = made.get(a.href)
  if (!a.download || !data || !downloads) return false
  downloads.save({ filename: a.download, data }).catch(() => {})
  return true
}
const { click, dispatchEvent } = HTMLAnchorElement.prototype
HTMLAnchorElement.prototype.click = function () {
  if (!handOver(this)) click.call(this)
}
HTMLAnchorElement.prototype.dispatchEvent = function (event: Event) {
  return event.type === 'click' && handOver(this) ? true : dispatchEvent.call(this, event)
}
void claude?.use?.('downloads').then((d) => { downloads = d }, () => {})

/** The keys the editor listens to anyway: a for the Write page, 2 for the Desk, 1 for the Book. */
const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }))
const showInBook = (number: string) => {
  press('1')
  setTimeout(() => document.querySelector(`article[aria-label="Lesson ${number}"]`)?.scrollIntoView({ block: 'center' }), 80)
}

/** The sample list below all that is on the page, as if it were pasted there. */
function putSample(store: YearStore) {
  const { data, draft } = store.getSnapshot()
  const page = draft?.whole ? draft.text : restingPage(data)
  const put = putList(page, [page.length, page.length], DEMO_PASTE, data)
  if (put) store.setDraft(writtenOn(draft?.whole ? draft : null, put.text, data))
}

function Page({ store, onAgain }: { store: YearStore; onAgain: () => void }) {
  const [open, setOpen] = useState(false)
  const go = (then: () => void) => {
    setOpen(false)
    then()
  }
  return (
    <>
      <div className="pv-strip">
        <span>Working copy with sample lessons. Nothing here is saved.</span>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'Close' : 'What to try'}
        </button>
      </div>
      <App store={store} />
      {open && (
        <div className="pv-sheet" role="dialog" aria-label="What to try">
          <h2>Six things to try</h2>
          <ol>
            <li>
              <b>Write in your year.</b> The Write page shows every lesson as text. Change a word anywhere, or go on below the last one. Enter twice gives the next number.
              <button type="button" onClick={() => go(() => press('a'))}>
                Open the Write page
              </button>
            </li>
            <li>
              <b>Paste a list there.</b> It gets the form of your lessons and the next numbers. In this one three are new, one changes, one is there already.
              <button type="button" onClick={() => go(() => { putSample(store); press('a') })}>
                Put a sample list on the page
              </button>
            </li>
            <li>
              <b>Change several together.</b> In the Table, select lessons and give them a theme, then press Undo.
              <button type="button" onClick={() => go(() => press('2'))}>
                Open the Table
              </button>
            </li>
            <li>
              <b>Fill in what is missing.</b> In the Table, press “Without a theme”.
            </li>
            <li>
              <b>Export to WordPress.</b> Choose WordPress, press Copy, and paste into a new page there. The PDF prints Arabic now too.
              <button type="button" onClick={() => go(() => document.querySelector<HTMLElement>('.cp-hdr-export')?.click())}>
                Open Export
              </button>
            </li>
            <li>
              <b>Read some Arabic.</b> It is set in Levanta’s Arabic font, in every view, whatever theme is on.
              <button type="button" onClick={() => go(() => showInBook('26#11'))}>
                Show an Arabic lesson
              </button>
            </li>
          </ol>
          <p>Your own old lists work too: paste one on the Write page. It stays in this window.</p>

          <h2>New in version 0.2.5</h2>
          <p>Mistakes put right on the Write page:</p>
          <ul>
            <li><b>A pasted list</b> can no longer write over a lesson that is not in it. If one of its numbers is taken, the new lesson gets the next free one.</li>
            <li><b>Undo</b> goes back through everything you did on the page, one thing after the other: typing, a pasted list, a choice on a card, what went into the book. On the phone there are two arrows for it at the top.</li>
            <li><b>Another text under a lesson’s number</b> waits for your tick, unless you typed it there yourself.</li>
            <li><b>A lesson you cut out</b> and paste somewhere else stays the same lesson.</li>
            <li><b>Phone and computer at the same time:</b> what you write on both is kept.</li>
          </ul>

          <h2>Four choices that are yours</h2>
          <p>This copy shows the first option of each. You can answer “1a 2b 3a 4a”.</p>
          <dl>
            <dt>1. How a lesson reads as text</dt>
            <dd>
              <b>a)</b> Number, words, — name, then labels such as “Themes: path”. <b>b)</b> Your bullet style, “- 24#01”, exactly.
            </dd>
            <dt>2. Where the Desk lives</dt>
            <dd>
              <b>a)</b> In List’s place: the Table sorts and selects too, and the header keeps eight tabs. <b>b)</b> List stays, and the Desk is a ninth tab.
            </dd>
            <dt>3. What it calls missing</dt>
            <dd>
              <b>a)</b> Name and theme in view, the rest behind “More”. <b>b)</b> All six in view.
            </dd>
            <dt>4. The words</dt>
            <dd>
              <b>a)</b> “Who” and “From” everywhere. <b>b)</b> “Sources” and “References”, as before.
            </dd>
          </dl>
          <p>Your plugin has version 0.2.5 as well, after Standard Notes is closed completely and opened again. What you do here stays in this window.</p>
          <button type="button" className="pv-again" onClick={onAgain}>
            Start over with the sample year
          </button>
        </div>
      )}
    </>
  )
}

function Preview({ note }: { note?: string }) {
  const make = (text?: string) => {
    const store = new YearStore(null, { load: () => (text ? parseMarkdown(text) : demoYear()), save: () => {} })
    // Known a moment after the page is up; asked when the Export window opens.
    Object.defineProperty(store, 'canDownload', { get: () => !claude?.use || downloads !== null })
    return store
  }
  const [store, setStore] = useState(() => make(note))
  const [turn, setTurn] = useState(0)
  hot?.snapshot?.(() => {
    const { data, draft } = store.getSnapshot()
    return { note: serializeMarkdown(draft ? { ...data, draft: foldPage(draft, data) } : data) }
  })
  return (
    <Page
      key={turn}
      store={store}
      onAgain={() => {
        setStore(make())
        setTurn(turn + 1)
      }}
    />
  )
}

const start = (data: { note?: string }) =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Preview note={data?.note} />
    </StrictMode>,
  )
if (hot?.ready) hot.ready(start)
else start(hot?.data ?? {})
