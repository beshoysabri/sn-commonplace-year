// Builds preview/ into one HTML file: script, styles and fonts inside.
// Usage: node scripts/preview-page.mjs <output.html>
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const target = process.argv[2]
if (!target) throw new Error('Say where to write the page.')
const result = await build({
  root: path.join(root, 'preview'),
  configFile: false,
  logLevel: 'warn',
  base: './',
  plugins: [react()],
  build: {
    write: false,
    target: 'es2020',
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const files = result.output
const text = (ext) => files.filter((f) => f.fileName.endsWith(ext)).map((f) => f.code ?? f.source).join('\n')
const html = files.find((f) => f.fileName.endsWith('.html')).source
const page = html
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${text('.css')}</style>`)
  .replace('</body>', () => `<script type="module">${text('.js').replace(/<\/script/g, '<\\/script')}</script></body>`)
fs.mkdirSync(path.dirname(target), { recursive: true })
fs.writeFileSync(target, page)
console.log(`${target}: ${(page.length / 1024 / 1024).toFixed(2)} MB`)
