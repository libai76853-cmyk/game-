// 在构建后生成可直接保存到手机的单页，图片和字体由 Vite 内联。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
const load = (kind) =>
  readFileSync('dist/assets/' + readdirSync('dist/assets').find((f) => f.endsWith(kind)), 'utf8')
const license = readFileSync('dist/OFL.txt', 'utf8')
const page = readFileSync('dist/index.html', 'utf8')
  .replace(/<script type="module".*?<\/script>/, '')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + load('.css') + '</style>')
  .replace('</body>', () => '<script type="module">' + load('.js') + '</script></body>')
writeFileSync('dist/jiuzhou-v4.html', page + '\n<!-- Ma Shan Zheng (subset)\n' + license + '\n-->')
