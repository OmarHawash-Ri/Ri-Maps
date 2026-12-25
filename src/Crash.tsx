import { Component, type ReactNode } from 'react'

/** If a screen breaks, say so and offer a way back, never a blank screen. */
export class Crash extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(error: unknown) {
    return { error: String((error as Error)?.message ?? error) }
  }
  startOver = () => {
    for (const key of ['trip.to', 'trip.ways', 'trip.on', 'trip.line', 'trip.there']) localStorage.removeItem(key)
    location.reload()
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Something went wrong</h1>
        <p>Your music and places are safe.</p>
        <button className="button primary" onClick={this.startOver}>Start over</button>
        <small>{this.state.error}</small>
      </div>
    )
  }
}
