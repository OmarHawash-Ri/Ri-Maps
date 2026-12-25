const input = document.getElementById('length')
const shown = document.getElementById('shown')
const show = () => {
  shown.textContent = `${Math.floor(input.value / 60)}:${String(input.value % 60).padStart(2, '0')}`
}
input.addEventListener('input', show)
input.addEventListener('change', () => chrome.storage.sync.set({ songSeconds: Number(input.value) }))
chrome.storage.sync.get({ songSeconds: 210 }).then((saved) => {
  input.value = saved.songSeconds
  show()
})
