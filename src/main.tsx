import { createRoot } from 'react-dom/client'
import { Show } from './show/Show'

const root = createRoot(document.getElementById('root')!)
// The design from before, for a while: ...?old. Same data, its own styles and fonts.
if (new URLSearchParams(location.search).has('old')) {
  document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel=stylesheet], style').forEach(s => { s.disabled = true; s.media = 'not all' })
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,500&family=Figtree:wght@400;500;600&display=swap' }))
  void import('./ui/App').then(({ App }) => root.render(<App />))
} else root.render(<Show />)
