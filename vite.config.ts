import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Writes sw.js with the list of files this build made. */
const offline = (base = '/'): Plugin => ({
  name: 'offline',
  apply: 'build',
  generateBundle(_, bundle) {
    // Rarely used alphabets are fetched when needed.
    const built = Object.keys(bundle).filter((f) => f !== 'index.html' && !/cyrillic|vietnamese/.test(f)).map((f) => `${base}${f}`)
    const files = [base, `${base}icon.svg`, `${base}manifest.webmanifest`, ...built]
    const version = createHash('sha256').update(files.join()).digest('hex').slice(0, 10)
    const source = `const VERSION = '${version}'\nconst FILES = ${JSON.stringify(files)}\n${readFileSync('src/offline.sw.js', 'utf8')}`
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
})

/** Folds the map's worker script and the icon into the single page. */
const packWorker = (): Plugin => ({
  name: 'pack-worker',
  enforce: 'post',
  // After the single-file plugin, which also runs last.
  generateBundle: { order: 'post', handler(_, bundle) {
    const page = bundle['index.html']
    const worker = Object.keys(bundle).find((f) => f.includes('worker'))
    if (page?.type !== 'asset' || !worker) return this.error('The page or the map worker is missing from the build')
    const file = bundle[worker]
    const code = file.type === 'asset' ? file.source : file.code
    const data = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
    const icon = `data:image/svg+xml;base64,${readFileSync('public/icon.svg', 'base64')}`
    const html = typeof page.source === 'string' ? page.source : Buffer.from(page.source).toString('utf8')
    const reference = new RegExp(`(["'\`])[^"'\`]*${worker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`)
    if (!reference.test(html)) return this.error('The page does not mention the map worker')
    page.source = html
      .replace(reference, () => JSON.stringify(data))
      .replace(/<link rel="manifest"[^>]*>/, '')
      .replace(/(<link rel="icon" href=")[^"]*/, (_m, start) => start + icon)
    delete bundle[worker]
  } },
})

// `--mode html` packs the whole app into one page that opens straight from a folder.
// `--mode site` is the app as it sits on the website, under /app/. See site/build.sh.
export default defineConfig(({ mode }) =>
  mode === 'html'
    ? { plugins: [react(), viteSingleFile({ removeViteModuleLoader: true }), packWorker()], worker: { format: 'es' }, build: { outDir: 'dist-html', copyPublicDir: false } }
    : mode === 'site'
      ? { base: `${process.env.BASE ?? '/'}app/`, plugins: [react(), offline(`${process.env.BASE ?? '/'}app/`)], worker: { format: 'es' }, build: { outDir: 'site-dist/app', chunkSizeWarningLimit: 1600 } }
      : { plugins: [react(), offline()], worker: { format: 'es' }, build: { chunkSizeWarningLimit: 1600 } },
)
