import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { App } from './App.tsx'
import { begin } from './live.ts'

if (window.self !== window.top) document.documentElement.classList.add('framed')
void begin()

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)
