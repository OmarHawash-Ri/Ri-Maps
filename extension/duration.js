// Shared by the content script and the tests.
const HOURS = '(?:hours?|hrs?|h|std|ч|час(?:а|ов)?|sa|saat)'
const MINUTES = '(?:minutes?|mins?|min|мин(?:ут[аы]?)?|dk|dakika)'
const DURATION = new RegExp(`^(?:(\\d+)\\s*${HOURS}\\.?)?\\s*(?:(\\d+)\\s*${MINUTES}\\.?)?$`, 'i')

/** Minutes in a text that is only a travel time ("1 hr 5 min", "14 мин"), otherwise null. */
function parseMinutes(text) {
  const clean = text.replace(/[\s\u00a0\u2009\u202f]+/g, ' ').trim()
  if (!clean || clean.length > 24) return null
  const match = DURATION.exec(clean)
  return match ? Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) || null : null
}

function songLabel(minutes, songSeconds) {
  const n = Math.max(1, Math.round((minutes * 60) / songSeconds))
  return `${n} ${n === 1 ? 'song' : 'songs'}`
}

globalThis.riMaps = { parseMinutes, songLabel }
