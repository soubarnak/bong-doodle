/* The app is split into files named after their content, and a new version replaces them all. A tab left open across
   an update still asks for the old names, so the first part it has not fetched yet is gone. Loading the page again
   brings the new version; the address and the saved work are the same. */

const RELOADED_AT = 'doodle:reloaded-for-update'
/* a file missing again this soon after a reload is not an update, and another reload would only loop */
const ONCE_PER_MS = 60_000

export function reloadOnStaleBuild(reload: () => void = () => location.reload()): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (!navigator.onLine) return
    try {
      const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0)
      if (Date.now() - last < ONCE_PER_MS) return
      sessionStorage.setItem(RELOADED_AT, String(Date.now()))
    } catch {
      return // nowhere to note the reload, so nothing to stop a loop
    }
    event.preventDefault()
    reload()
  })
}
