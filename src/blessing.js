import { blessLeft } from './progression.js'

export function blessing(p) {
  const left = blessLeft(p)
  const seconds = Math.ceil(left || Math.max(0, 7200 - p.daily.dusk))
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  if (left) return { state: 'full', text: '神佑 ' + clock, detail: '全额战斗收益，击杀后结算' }
  if (seconds) return { state: 'dusk', text: '余晖 ' + clock, detail: '剩余两成战斗收益' }
  return { state: 'spent', text: '微光 2%', detail: '神佑和余晖已用完，北京时间 05:00 恢复' }
}
