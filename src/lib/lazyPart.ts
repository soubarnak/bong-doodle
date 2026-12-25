import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

/* A file that did not arrive because the connection dropped is asked for once more when it is back. Any other
   failure is a file the server no longer has (src/lib/staleBuild.ts). */
async function fetchPart<M>(load: () => Promise<M | undefined>): Promise<M> {
  try {
    const part = await load()
    /* nothing: the page is on its way to being loaded again (staleBuild.ts), so there is nothing to draw */
    return part ?? (await new Promise<never>(() => {}))
  } catch (error) {
    if (navigator.onLine) throw error
    await new Promise<void>((resolve) => window.addEventListener('online', () => resolve(), { once: true }))
    return fetchPart(load)
  }
}

/** A component kept in a file of its own and fetched when it is first drawn, under a Suspense boundary.
 *  `preload` fetches it ahead of that. */
// oxlint-disable-next-line typescript/no-explicit-any -- React's own bound for lazy(): a component with any props
export function lazyPart<Name extends string, Part extends ComponentType<any>>(
  load: () => Promise<Record<Name, Part>>,
  name: Name,
): LazyExoticComponent<Part> & { preload: () => void } {
  let part: Promise<{ default: Part }> | null = null
  const fetchOnce = () => (part ??= fetchPart(load).then((module) => ({ default: module[name] })))
  /* a preload that fails is not an error yet: drawing the component reports it */
  return Object.assign(lazy(fetchOnce), { preload: () => void fetchOnce().catch(() => undefined) })
}
