import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import './ui/style.css'

const root = createRoot(document.getElementById('root')!)
// The showroom, until it replaces the app: ...?new. It reads the same data and has its own styles.
if (new URLSearchParams(location.search).has('new')) {
  document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel=stylesheet], style').forEach(s => { s.disabled = true; s.media = 'not all' })
  document.querySelectorAll('meta[name=theme-color]').forEach(m => m.setAttribute('content', '#d6bea0'))
  void import('./show/Show').then(({ Show }) => root.render(<Show />))
} else root.render(<App />)
