// Sandboxed viewers may block the localStorage getter or reject writes.
// Keep any values used this session, even if saving later hits a quota.
export function createStorage(host) {
  const memory = new Map()
  let persistent = true
  return {
    get persistent() {
      return persistent
    },
    get(key) {
      if (memory.has(key)) return memory.get(key)
      try {
        return host.localStorage.getItem(key)
      } catch {
        persistent = false
        return null
      }
    },
    set(key, value) {
      const text = String(value)
      memory.set(key, text)
      if (!persistent) return
      try {
        host.localStorage.setItem(key, text)
      } catch {
        persistent = false
      }
    },
  }
}

export const storage = createStorage(globalThis)
