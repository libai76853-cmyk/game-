import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStorage } from '../src/storage.js'

test('saved settings and profile persist across launches', () => {
  const data = new Map()
  const host = {
    localStorage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    },
  }
  const settings = createStorage(host)
  settings.set('realm', 2)
  settings.set('localHero', '{"level":4}')
  const next = createStorage(host)
  assert.equal(next.get('realm'), '2')
  assert.equal(next.get('localHero'), '{"level":4}')
  assert.equal(next.persistent, true)
})

test('opaque origin keeps changes in memory without storage permission', () => {
  const settings = createStorage({
    get localStorage() {
      throw new DOMException('Blocked', 'SecurityError')
    },
  })
  assert.equal(settings.get('audio'), null)
  settings.set('audio', 0)
  assert.equal(settings.get('audio'), '0')
  assert.equal(settings.persistent, false)
})

test('a write failure retains new progress and existing readable preferences', () => {
  const settings = createStorage({
    localStorage: {
      getItem: (key) => (key === 'audio' ? '1' : null),
      setItem() {
        throw new DOMException('Full', 'QuotaExceededError')
      },
    },
  })
  settings.set('localHero', '{"level":5}')
  assert.equal(settings.get('audio'), '1')
  assert.equal(settings.get('localHero'), '{"level":5}')
  assert.equal(settings.persistent, false)
})
