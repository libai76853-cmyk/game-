// 三张图集按从左至右、从上至下编排。位置显式绑定，不依赖数据文件的键顺序。
export const atlases = [
  'caocao xiahoudun xuhuang xuchu dianwei zhangliao guojia simayi liubei zhoucang mizhu zhangfei huangzhong zhaoyun machao guanyu',
  'zhugeliang sunquan huanggai lingtong ganning taishici sunce lvmeng luxun zhouyu huaxiong huatuo diaochan zhangjiao lvbu dongzhuo',
  'lijue guosi huzhen xurong liru gaoshun xl_spear xl_rider xl_archer xl_sage yuanshao yanliang',
].map((row) => row.split(' '))

const map = new Map(
  atlases.flatMap((list, sheet) =>
    list.map((key, i) => [
      key,
      {
        sheet,
        x: ((i % 4) * 100) / 3,
        y: (Math.floor(i / 4) * 100) / (list.length / 4 - 1),
      },
    ]),
  ),
)
export function portrait(key) {
  const pos = map.get(key)
  if (!pos) return ''
  return `<span class="portrait atlas${pos.sheet}" aria-hidden="true" style="background-position:${pos.x}% ${pos.y}%"></span>`
}
