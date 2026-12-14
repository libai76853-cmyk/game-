import { storage } from './storage.js'

let ctx,
  index = 0
export let enabled = storage.get('audio') !== '0'
function tone(note, duration, level, delay = 0, end = note) {
  if (!enabled || !ctx || document.hidden) return
  const at = ctx.currentTime + delay,
    osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.frequency.value = note
  osc.frequency.exponentialRampToValueAtTime(end, at + duration)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.1, duration / 7))
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  osc.connect(gain).connect(ctx.destination)
  osc.start(at)
  osc.stop(at + duration)
}
function melody() {
  const base = [146.83, 116.54, 174.61, 130.81][(index >> 3) % 4]
  if (index % 8 === 0) {
    tone(base, 5, 0.095)
    tone(base * 1.5, 4, 0.04)
    tone(base / 2, 5, 0.11)
  }
  const f = base * [2, 3, 4, 3, 4.5, 4, 3, 2.25][index++ % 8]
  tone(f, 2, 0.035)
  tone(f * 2, 1, 0.008, 0.08)
}
export function startSound() {
  if (!enabled || !window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext()
    melody()
    setInterval(melody, 570)
  }
  if (ctx.state === 'suspended') ctx.resume()
}
export function toggle() {
  enabled = !enabled
  storage.set('audio', enabled ? '1' : '0')
  if (enabled) startSound()
  else ctx?.suspend()
}
export function sound(i) {
  if (i === -1) {
    tone(620, 0.22, 0.05)
    tone(930, 0.28, 0.03, 0.06)
    return
  }
  tone(220, 0.24, 0.24, 0, 35)
  if (i > 0) for (let j = 0; j < 5; j++) tone(260 * 1.26 ** j, 0.9, 0.045, j * 0.065)
  else tone(1300, 0.17, 0.03, 0, 180)
}
