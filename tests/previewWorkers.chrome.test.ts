import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findBrowserPath, inspectFrame } from '../server/screenshot.ts'
import { store } from '../server/store.ts'
import type { Frame } from '../shared/types.ts'

/* A model decoder (Draco, KTX2) unpacks in a worker the page makes from a blob. The page's own requests are answered
   by the server under its rules on addresses, and a worker's must not get past them. */
store.init([{ id: 'worker-canvas', name: 'Workers', createdAt: 0, updatedAt: 0, frames: [] }])

const asked: string[] = []
const inside = http.createServer((req, res) => {
  asked.push(req.url!)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.end('self.postMessage("secret")')
})
beforeAll(() => new Promise<void>((resolve) => inside.listen(0, '127.0.0.1', () => resolve())))
afterAll(() => new Promise((resolve) => inside.close(resolve)))

async function said(script: string): Promise<string | undefined> {
  const frame: Frame = {
    id: 'worker',
    canvasId: 'worker-canvas',
    name: 'Worker',
    html: `<!doctype html><html><body><p>waiting</p><script>
      const say = (text) => { document.querySelector('p').textContent = text }
      const start = (code) => {
        const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
        worker.onmessage = (e) => say(e.data)
        worker.onerror = () => say('refused')
      }
      ${script}</script></body></html>`,
    x: 0,
    y: 0,
    width: 200,
    height: 80,
    createdAt: 0,
    updatedAt: 0,
    updatedBy: 'alice',
  }
  const seen = await inspectFrame(frame)
  return seen.elements.find((element) => element.tag === 'p')?.text
}

describe.skipIf(!findBrowserPath())('workers in server renders', () => {
  it('runs a worker the design makes itself', async () => {
    expect(await said(`start('postMessage("decoded")')`)).toBe('decoded')
  }, 30_000)

  it("keeps a worker off the server's own network", async () => {
    const address = `http://127.0.0.1:${(inside.address() as AddressInfo).port}`
    const report = `.then((r) => r.text()).then(postMessage, () => postMessage('refused'))`
    expect(await said(`start("fetch('${address}/fetch')${report}")`)).toBe('refused')
    await said(`start("importScripts('${address}/import')")`)
    await said(
      `start("const x = new XMLHttpRequest(); x.open('GET', '${address}/xhr', false); try { x.send() } catch {}")`,
    )
    await said(`start("new Worker(URL.createObjectURL(new Blob([\\"fetch('${address}/nested')\\"])))")`)
    await said(`start("const s = new WebSocket('${address.replace('http', 'ws')}/socket')")`)
    await said(`fetch('${address}/page')${report.replaceAll('postMessage', 'say')}`)
    await said(
      `try { new SharedWorker('data:text/javascript,' + encodeURIComponent("fetch('${address}/shared')")) } catch {}`,
    )
    expect(asked).toEqual([])
  }, 60_000)
})
