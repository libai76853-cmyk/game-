// last is the persistence timestamp. Updating it alone shouldn't resend a bag.
// A fresh stream (new socket or travel) always starts with a complete profile.
export function profileStream() {
  let previous
  return function changed(p) {
    const key = JSON.stringify({ ...p, last: 0 })
    if (previous === key) return
    previous = key
    return p
  }
}
