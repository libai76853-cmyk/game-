import { build } from 'vite'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const lite = process.argv.includes('--lite')
const sizes = {
  cover: [640, 61],
  logo: [400, 58],
  sky: [534, 55],
  altar: [350, 44],
  moss: [334, 45],
  lava: [334, 45],
  armor: [210, 45],
  robe: [210, 45],
  skills: [230, 62],
}

function texture(file, name) {
  const path = 'public' + file
  const [width, quality] = sizes[name] ?? [342, 48]
  const image = lite
    ? execFileSync('convert', [path, '-resize', width + 'x>', '-quality', String(quality), 'webp:-'])
    : readFileSync(path)
  return 'data:image/webp;base64,' + image.toString('base64')
}

// Bundle all JS first so the offline page makes no file:// module requests.
const { output } = await build({
  define: { 'import.meta.env.SINGLE_PLAYER': 'true' },
  build: { write: false, rolldownOptions: { output: { codeSplitting: false } } },
})
const chunk = output.find((o) => o.type === 'chunk')
const style = output.find((o) => o.fileName.endsWith('.css'))
if (!chunk || !style || output.filter((o) => o.type === 'chunk').length !== 1)
  throw Error('Unexpected bundle layout')

// Keep only one copy of each background, shared by the title, HUD and trial cards.
const backgrounds = new Set()
const css = style.source.replace(/url\(["']?\/art\/([\w-]+)\.webp["']?\)/g, (url, name) => {
  backgrounds.add('--image-' + name + ':' + url)
  return 'var(--image-' + name + ')'
})
const root = ':root{' + [...backgrounds].join(';') + '}'
let page = readFileSync('index.html', 'utf8')
  .replace(/<link rel="(?:icon|preload)".*>/g, '')
  .replace(/<link rel="stylesheet".*>/, () => '<style>' + root + css + '</style>')
  .replace(
    /<script type="module".*<\/script>/,
    () => '<script type="module">' + chunk.code.replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace(/\/art\/([\w-]+)\.webp/g, texture)
page += '\n<!-- Three.js\n' + readFileSync('public/three-LICENSE.txt', 'utf8') + '\n-->'
mkdirSync('playable', { recursive: true })
const target = lite ? 'playable/play.html' : 'playable/永夜神谕.html'
writeFileSync(target, page)
console.log(target, Buffer.byteLength(page), 'bytes')
