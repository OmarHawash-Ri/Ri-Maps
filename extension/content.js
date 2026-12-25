// In a block: both scripts share one global scope, so these names would clash with duration.js.
{
  // Labels are drawn by CSS from an attribute, so the map site's own page structure is never touched.
  const LABEL = 'data-ri-songs'
  const { parseMinutes, songLabel } = globalThis.riMaps
  let songSeconds = 210
  let queued = false

  const showsRoute = () => location.pathname.includes('/dir/') || /[?&](rtext|mode=routes)/.test(location.search)

  function scan() {
    queued = false
    const found = new Map()
    if (showsRoute()) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const el = walker.currentNode.parentElement
        if (!el || el.childElementCount || el.closest('script, style, [contenteditable]')) continue
        const minutes = parseMinutes(el.textContent)
        if (minutes) found.set(el, songLabel(minutes, songSeconds))
      }
    }
    for (const el of document.querySelectorAll(`[${LABEL}]`)) if (!found.has(el)) el.removeAttribute(LABEL)
    for (const [el, label] of found) if (el.getAttribute(LABEL) !== label) el.setAttribute(LABEL, label)
  }

  function queue() {
    if (queued) return
    queued = true
    setTimeout(scan, 300)
  }

  new MutationObserver(queue).observe(document.body, { childList: true, characterData: true, subtree: true })
  chrome.storage.sync.get({ songSeconds }).then((saved) => {
    songSeconds = saved.songSeconds
    queue()
  })
  chrome.storage.onChanged.addListener((changes) => {
    if (!changes.songSeconds) return
    songSeconds = changes.songSeconds.newValue
    queue()
  })
}
