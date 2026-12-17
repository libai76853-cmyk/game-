// 采用相对路径。字体和武将图集也随构建输出，移动端可以直接打开离线包。
import { readFileSync } from 'node:fs'

export default {
  base: './',
  build: { assetsInlineLimit: 1024 * 1024, outDir: 'dist', emptyOutDir: true },
  plugins: [
    {
      name: 'font-license',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'OFL.txt',
          source: readFileSync(new URL('./src/ui/art/OFL.txt', import.meta.url)),
        })
      },
    },
  ],
}
