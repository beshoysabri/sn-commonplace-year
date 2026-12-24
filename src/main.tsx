import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The book's serif on devices without Iowan Old Style or Palatino (Android,
// Linux); browsers only download it where the stack reaches it.
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/source-serif-4/wght-italic.css'
import './styles.css'
import './desk.css'
import App from './App.tsx'
import { StandardNotesBridge } from './lib/sn-bridge'
import { YearStore } from './lib/store'

// Standard Notes speaks while the page loads, before React is there to listen.
const store = window.parent !== window ? new YearStore(new StandardNotesBridge()) : undefined

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
)
