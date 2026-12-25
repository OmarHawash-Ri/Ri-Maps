import { native } from './platform'
import '@fontsource-variable/geist'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import './styles.css'
import { App } from './App'
import { Crash } from './Crash'

// In the installed app the page never zooms, as no app does. A browser keeps pinch zoom.
if (native) document.documentElement.dataset.app = ''
if (native) document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')

localStorage.removeItem('trip.routes') // from before a trip could have several ways
createRoot(document.getElementById('root')!).render(
  <Crash>
    <App />
  </Crash>,
)

if (import.meta.env.PROD && import.meta.env.MODE !== 'html' && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
}
