import { useEffect, useRef, useState } from 'react'
import { Bell, ChevronRight, FolderPlus, LocateFixed, Music2, SquarePlay } from 'lucide-react'
import { calm } from './journey'
import { askToNotify } from './notify'
import * as spotify from './spotify'
import { WelcomeScene } from './WelcomeScene'

const LAST = 3

interface Props {
  onLocate: () => void
  onConnect: () => void
  onMusic: () => void
  onDone: () => void
}

/** What a stranger sees first: what the app does, what it asks for, and where the music comes from. */
export function Welcome({ onLocate, onConnect, onMusic, onDone }: Props) {
  // -1: the logo, on its own for a moment
  const [step, setStep] = useState(() => (calm() ? 0 : -1))
  const next = () => setStep((s) => Math.min(LAST, s + 1))
  const finish = (then: () => void) => () => { onDone(); then() }
  useEffect(() => {
    if (step >= 0) return
    const timer = setTimeout(() => setStep(0), 1750)
    return () => clearTimeout(timer)
  }, [step])

  // Swipe between the steps, as phones do.
  const from = useRef<number | null>(null)
  const swipe = (x: number) => {
    const by = from.current === null ? 0 : x - from.current
    from.current = null
    if (by < -50) next()
    else if (by > 50) setStep((s) => Math.max(0, s - 1))
  }

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title" data-logo={step < 0 || undefined}
      onPointerDown={(e) => (from.current = e.clientX)} onPointerUp={(e) => swipe(e.clientX)} onPointerCancel={() => (from.current = null)}
    >
      {step < 0 ? (
        <div className="welcome-logo" onClick={() => setStep(0)}>
          <svg viewBox="0 0 330 390" aria-hidden="true">
            <path className="logo-pin" d="M122 384 44.500 284A98 98 0 1 1 199.500 284ZM84 224a38 38 0 1 0 76 0 38 38 0 1 0-76 0Z" />
            <path className="logo-note" d="M186 224V18c0-12 10-20 22-16 10 58 96 66 96 146 0 22-6 42-18 58 2-58-28-78-66-90v108Z" />
          </svg>
          <h1 id="welcome-title">Ri Maps</h1>
        </div>
      ) : (
        <>
          <WelcomeScene step={step} />
          <div className="welcome-text" key={step}>
            {step === 0 && <><h1 id="welcome-title">Every trip, counted in songs</h1><p>Say where you’re going. See how many songs away it is, and where on the road each one plays.</p></>}
            {step === 1 && <><h1 id="welcome-title">Turns in time with your music</h1><p>A voice guides you there. Skip a song or miss a turn, and the road redraws itself.</p></>}
            {step === 2 && <><h1 id="welcome-title">Start from where you are</h1><p>Your location sets the start and follows you as you go. A notification says when you should be there.</p></>}
            {step === 3 && <><h1 id="welcome-title">Where is your music?</h1><p>You can change this whenever you like.</p></>}
          </div>

          <div className="welcome-actions" key={`actions${step}`}>
            {step < 2 && <button className="button primary" onClick={next}>{step ? 'Next' : 'Get started'}<ChevronRight size={18} aria-hidden /></button>}
            {step === 2 && (
              <>
                <button className="button primary" onClick={() => { onLocate(); void askToNotify(); next() }}><LocateFixed size={18} aria-hidden />Allow location<Bell size={18} aria-hidden /></button>
                <button className="text-button centre" onClick={next}>Not now</button>
              </>
            )}
            {step === 3 && (
              <>
                {spotify.available && <button className="button primary" onClick={finish(onConnect)}><Music2 size={18} aria-hidden />Spotify</button>}
                <button className="button" onClick={finish(onMusic)}><SquarePlay size={18} aria-hidden />YouTube or a playlist link</button>
                <button className="button" onClick={finish(onMusic)}><FolderPlus size={18} aria-hidden />My own files</button>
                <button className="text-button centre" onClick={finish(() => {})}>Later</button>
              </>
            )}
          </div>

          <div className="welcome-dots" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} data-on={i === step || undefined} />)}</div>
        </>
      )}
    </div>
  )
}
