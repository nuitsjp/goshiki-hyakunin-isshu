import { createRoot } from 'react-dom/client'
import './base.css'
import { App } from './App'
import { catalog } from './catalog'
import timings from './data/timing.json'

createRoot(document.getElementById('root') as HTMLElement).render(<App poems={catalog(timings)} />)
