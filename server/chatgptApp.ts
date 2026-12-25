/* The ChatGPT app surface of the MCP server. ChatGPT (and any MCP Apps host)
   can render an HTML component next to a tool result; here that is a preview
   card showing the frames a tool just touched, as still pictures from the public
   /i/<frame>.png route, with a button that opens it live in Doodle: the frame itself
   when the card shows one, else the canvas, each frame then carrying its own
   Open link. The model keeps getting the same text results it always did —
   the component only reads `structuredContent`, so other MCP clients are
   unaffected.

   Two generations of host API coexist: the MCP Apps standard
   (`_meta.ui.*`, `text/html;profile=mcp-app`, `ui/notifications/tool-result`
   over postMessage) and ChatGPT's original aliases (`openai/outputTemplate`,
   `window.openai.toolOutput`). Both are declared and both are read, so the
   component works whichever one the host speaks. */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { frameLength } from './storedText.ts'
import { env } from './env.ts'
import { SCREENSHOT_QUALITY } from './previews.ts'
import type { Frame } from '../shared/types.ts'

/* Hosts cache the component by URI, so a change to the markup or script
   below must bump the version or linked users keep the old card. A chat
   that holds a retired URI fails with "Failed to fetch template", so a
   bumped version is ADDED to RETIRED_PREVIEW_URIS, never replaced. */
const PREVIEW_VERSION = 7
export const FRAME_PREVIEW_URI = `ui://doop/frame-preview-${PREVIEW_VERSION}.html`
const RETIRED_PREVIEW_URIS: readonly string[] = [
  'ui://doop/frame-preview-1.html',
  'ui://doop/frame-preview-2.html',
  'ui://doop/frame-preview-3.html',
  'ui://doop/frame-preview-4.html',
  'ui://doop/frame-preview-5.html',
  'ui://doop/frame-preview-6.html',
]
const PREVIEW_MIME = 'text/html;profile=mcp-app'

type FramePreview = {
  id: string
  name: string
  width: number
  height: number
  /** public render of the frame's CURRENT design, cache-busted per edit: the
   *  very image `get_frame_screenshot` returns by default (JPEG, scale 1, its
   *  quality; `frameScreenshot` in previews.ts), so the card's load is usually
   *  a cache hit, and a 1x frame is already far wider than a chat card.
   *  Empty for a one-off capture that has no matching public image. */
  image_url: string
  /** the canvas, scrolled to this frame */
  url: string
  /** no HTML yet (created, not streamed into): the card shows a placeholder
   *  instead of rendering a blank artboard */
  empty: boolean
}

export type CanvasPreview = {
  canvas: { id: string; name: string; url: string }
  totalFrames?: number
  frames: FramePreview[]
}

const origin = () => env.BETTER_AUTH_URL

/** The structured result every previewable tool returns alongside its text. */
export function previewOf(canvas: { id: string; name: string }, frames: Frame[], compact = false): CanvasPreview {
  const canvasUrl = `${origin()}/c/${canvas.id}`
  return {
    canvas: { id: canvas.id, name: canvas.name, url: canvasUrl },
    ...(compact ? { totalFrames: frames.length } : {}),
    frames: (compact ? frames.slice(0, 6) : frames).map((f) => ({
      id: f.id,
      name: f.name,
      width: f.width,
      height: f.height,
      /* `card`: served from this origin even where `/i/` redirects to the bucket, which the
         card's content policy (resourceDomains below) does not allow */
      image_url: `${origin()}/i/${f.id}.jpg?scale=1&quality=${SCREENSHOT_QUALITY}&v=${f.updatedAt}&card`,
      url: `${canvasUrl}?frame=${f.id}`,
      empty: !compact && frameLength(f) === 0,
    })),
  }
}

/** Tool `_meta` that links a tool to the preview component. The invoking /
 *  invoked strings are the status ChatGPT shows while the call runs (64 chars max). */
export function previewToolMeta(invoking: string, invoked: string): Record<string, unknown> {
  return {
    ui: { resourceUri: FRAME_PREVIEW_URI },
    'openai/outputTemplate': FRAME_PREVIEW_URI,
    'openai/toolInvocation/invoking': invoking,
    'openai/toolInvocation/invoked': invoked,
  }
}

/* Clients known to show the card inside the conversation, which may not say so on `initialize`: ChatGPT, Claude and
   Antigravity, each under the name it sends there and, where it has one, the name its OAuth application registered
   with (what handleMcpRequest falls back to after a restart or a token refresh, until the client initializes again).
   Compared in lower case, an mcp-remote bridge's suffix dropped. */
const EMBEDDING_CLIENTS: ReadonlySet<string> = new Set([
  'openai-mcp',
  'chatgpt',
  'anthropic/claudeai',
  'claude',
  'claude-ai',
  'doop for claude desktop',
  'doodle for claude desktop',
  'antigravity-client',
  'antigravity',
])
const BRIDGE_SUFFIX = / \(via mcp-remote [^)]*\)$/

/* Clients that say they show cards and have nowhere to put one: Pi's adapter opened a browser tab per get_canvas, edit
   and screenshot, with the card's button landing a signed-out browser on the sign-in page. `openai-mcp (Codex)` and
   `codex-mcp-client` are Codex in a terminal. */
const NO_CARD_CLIENTS = /^pi(?:$|[^a-z])|\bcodex\b/

/** Whether a client's `initialize` says that it shows MCP Apps cards of the kind the preview is. */
export function claimsCards(capabilities: unknown): boolean {
  const extensions = (capabilities as { extensions?: Record<string, unknown> } | undefined)?.extensions
  const ui = extensions?.['io.modelcontextprotocol/ui'] as { mimeTypes?: unknown } | undefined
  return !!ui && Array.isArray(ui.mimeTypes) && ui.mimeTypes.includes(PREVIEW_MIME)
}

/** Whether the connecting client is told about the card: one known to show it, or one that says it does and is not
 *  known to get it wrong. Everyone else keeps the text results, which are the same either way. */
export function embedsPreview(clientName: string | undefined, claims = false): boolean {
  const name = clientName?.trim().toLowerCase().replace(BRIDGE_SUFFIX, '') ?? ''
  if (NO_CARD_CLIENTS.test(name)) return false
  return claims || EMBEDDING_CLIENTS.has(name)
}

const WIDGET_DESCRIPTION =
  'Shows a rendered preview of the Doodle frames this tool touched, with links that open each frame in Doodle.'

/** Registers the component resource. One per server instance; the host
 *  fetches it once per URI and caches it, so the URI doubles as a version. */
export function registerFramePreview(server: McpServer): void {
  for (const uri of [FRAME_PREVIEW_URI, ...RETIRED_PREVIEW_URIS]) registerPreviewResource(server, uri)
}

function registerPreviewResource(server: McpServer, uri: string): void {
  server.registerResource(
    `doop-frame-preview-${uri.replace(/\W+/g, '-')}`,
    uri,
    { title: 'Doodle frame preview', description: WIDGET_DESCRIPTION, mimeType: PREVIEW_MIME },
    async () => ({
      contents: [
        {
          uri,
          mimeType: PREVIEW_MIME,
          text: framePreviewHtml(),
          /* No `ui.domain`: Claude only accepts its own
             `<hash>.claudemcpcontent.com` there and shows "There was a problem
             displaying content" for anything else, so the host picks the
             sandbox origin. ChatGPT keeps its own `openai/widgetDomain`. */
          _meta: {
            ui: {
              prefersBorder: true,
              csp: { connectDomains: [], resourceDomains: [origin()] },
            },
            'openai/widgetDescription': WIDGET_DESCRIPTION,
            'openai/widgetPrefersBorder': true,
            'openai/widgetDomain': origin(),
            'openai/widgetCSP': { connect_domains: [], resource_domains: [origin()], redirect_domains: [origin()] },
          },
        },
      ],
    }),
  )
}

/* The component: no framework, no build step, nothing fetched but the frame
   images. Everything it needs arrives as `structuredContent` (a CanvasPreview);
   it re-renders whenever the host hands it a new one.

   Two host dialects. MCP Apps: the page posts `ui/initialize` to its parent,
   acknowledges with `ui/notifications/initialized`, then receives
   `ui/notifications/tool-result` (and theme changes) as JSON-RPC
   notifications; links open through a `ui/open-link` request. ChatGPT's
   original API: the result sits on `window.openai.toolOutput`, updates fire
   `openai:set_globals`, and `window.openai.openExternal` opens links. The
   script speaks both and uses whichever answers.

   The CSS reads the host's design tokens (`--color-background-primary` …)
   with fallbacks, so inside ChatGPT the card takes the thread's surface and
   text colors instead of bringing its own. */
export function framePreviewHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root {
    color-scheme: light dark;
    --surface: var(--color-background-primary, #ffffff);
    --well: var(--color-background-secondary, #f3f3f6);
    --ink: var(--color-text-primary, #17171b);
    --ink-soft: var(--color-text-secondary, #5c5c66);
    --line: var(--color-border-primary, #e4e4ea);
    --brand: #e5533c;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) {
      --surface: var(--color-background-primary, #151518);
      --well: var(--color-background-secondary, #1e1e23);
      --ink: var(--color-text-primary, #f3f3f6);
      --ink-soft: var(--color-text-secondary, #a0a0ab);
      --line: var(--color-border-primary, #2c2c33);
    }
  }
  :root[data-theme='dark'] {
    --surface: var(--color-background-primary, #151518);
    --well: var(--color-background-secondary, #1e1e23);
    --ink: var(--color-text-primary, #f3f3f6);
    --ink-soft: var(--color-text-secondary, #a0a0ab);
    --line: var(--color-border-primary, #2c2c33);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font: 14px/1.4 var(--font-family-base, -apple-system, "Segoe UI", Inter, Roboto, sans-serif); color: var(--ink); background: var(--surface); -webkit-font-smoothing: antialiased; }
  .wrap { padding: 14px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .title { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { color: var(--ink-soft); font-size: 12px; }
  .open { flex: none; appearance: none; border: 0; border-radius: 999px; background: var(--brand); color: #fff; font: inherit; font-weight: 600; font-size: 13px; padding: 7px 14px; cursor: pointer; }
  .open:hover { filter: brightness(0.95); }
  .grid { display: grid; gap: 12px; align-items: start; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
  .grid.one { grid-template-columns: 1fr; }
  .card { border: 1px solid var(--line); border-radius: var(--border-radius-md, 12px); overflow: hidden; background: var(--well); }
  .card > a { display: block; text-decoration: none; color: inherit; cursor: pointer; }
  .card > a:hover .shot, .card > a:focus-visible .shot { outline: 2px solid var(--ink); outline-offset: -2px; }
  .shot { display: block; width: 100%; background: var(--well); object-fit: contain; object-position: top; }
  .meta { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px; background: var(--surface); border-top: 1px solid var(--line); font-size: 12px; }
  .meta b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta span { color: var(--ink-soft); flex: none; }
  .meta .side { display: flex; gap: 10px; align-items: baseline; flex: none; }
  .meta .frame-open { color: var(--brand); font-weight: 600; text-decoration: none; }
  .meta .frame-open:hover { text-decoration: underline; }
  .empty { color: var(--ink-soft); font-size: 13px; margin: 0; }
  .shot.missing { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 96px; color: var(--ink-soft); font-size: 12px; }
  .retry { appearance: none; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--ink); font: inherit; font-size: 12px; padding: 4px 12px; cursor: pointer; }
  .card.more { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 120px; color: var(--ink); text-decoration: none; font-weight: 600; font-size: 14px; }
  .card.more span { color: var(--ink-soft); font-weight: 400; font-size: 12px; }
</style>
</head>
<body>
<div class="wrap" id="root"><p class="empty">Waiting for the canvas…</p></div>
<script>
(function () {
  var root = document.getElementById('root');
  var latest = null;
  /* Each image is a metered render on the public /i/ route (12 per minute per
     anonymous IP, and the sandbox iframe sends no cookies). Showing at most
     this many keeps a cold canvas inside that budget; the rest are one click away. */
  var MAX_SHOWN = 6;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---- MCP Apps bridge: JSON-RPC over postMessage to the host frame ---- */
  var bridge = { connected: false, nextId: 1, pending: {} };
  function post(msg) { try { window.parent.postMessage(msg, '*'); } catch (e) { /* no host */ } }
  function request(method, params) {
    var id = bridge.nextId++;
    post({ jsonrpc: '2.0', id: id, method: method, params: params });
    return new Promise(function (resolve, reject) { bridge.pending[id] = { resolve: resolve, reject: reject }; });
  }
  function notify(method, params) { post({ jsonrpc: '2.0', method: method, params: params || {} }); }

  function setTheme(theme) {
    if (theme === 'dark' || theme === 'light') document.documentElement.setAttribute('data-theme', theme);
  }

  function open(href) {
    var api = window.openai;
    if (api && typeof api.openExternal === 'function') { api.openExternal({ href: href }); return; }
    if (bridge.connected) { request('ui/open-link', { url: href }).catch(function () { window.open(href, '_blank', 'noopener'); }); return; }
    window.open(href, '_blank', 'noopener');
  }

  function reportSize() {
    if (!bridge.connected) return;
    notify('ui/notifications/size-changed', { width: Math.ceil(document.documentElement.scrollWidth), height: Math.ceil(document.documentElement.scrollHeight) });
  }

  function render(data) {
    if (!data || !data.canvas) { root.innerHTML = '<p class="empty">Nothing to preview yet.</p>'; reportSize(); return; }
    var frames = Array.isArray(data.frames) ? data.frames : [];
    /* one frame shown: the button opens it, not the canvas around it. With
       several, it opens the canvas and each frame has its own Open link. */
    var total = data.totalFrames ?? frames.length;
    var single = frames.length === 1 && frames[0].url ? frames[0] : null;
    var target = single ? single.url : data.canvas.url;
    var html = '<div class="head"><div><div class="title">' + esc(data.canvas.name || 'Canvas') + '</div>' +
      '<div class="sub">' + (total === 1 ? '1 frame' : esc(total) + ' frames') + ' · Still pictures · Doodle</div></div>' +
      '<button class="open" type="button" data-href="' + esc(target) + '" title="' + esc(single ? 'Open ' + single.name + ' in Doodle' : 'Open the canvas in Doodle') + '">Open live canvas</button></div>';
    if (single && !single.image_url) html += '<p class="empty">Captured during playback</p>';
    else if (!frames.length) html += '<p class="empty">This canvas has no frames yet.</p>';
    else {
      var shown = frames.slice(0, MAX_SHOWN);
      html += '<div class="grid' + (frames.length === 1 ? ' one' : '') + '">';
      for (var i = 0; i < shown.length; i++) {
        var f = shown[i];
        var ratio = f.width && f.height ? f.width + ' / ' + f.height : '4 / 3';
        var shot = f.empty
          ? '<div class="shot missing" style="aspect-ratio:' + esc(ratio) + '; max-height: 240px;"><span>Design in progress</span></div>'
          : '<img class="shot" src="' + esc(f.image_url) + '" alt="' + esc(f.name) + '" loading="lazy" style="aspect-ratio:' + esc(ratio) + '; max-height: 480px;" />';
        var openLink = single ? '' : '<a class="frame-open" href="' + esc(f.url) + '" data-href="' + esc(f.url) + '" title="Open ' + esc(f.name) + ' in Doodle">Open</a>';
        html += '<div class="card"><a href="' + esc(f.url) + '" data-href="' + esc(f.url) + '" title="Open ' + esc(f.name) + ' in Doodle">' + shot + '</a>' +
          '<div class="meta"><b>' + esc(f.name) + '</b><div class="side"><span>' + esc(f.width) + '×' + esc(f.height) + '</span>' + openLink + '</div></div></div>';
      }
      if (total > shown.length) {
        var rest = total - shown.length;
        html += '<a class="card more" href="' + esc(data.canvas.url) + '" data-href="' + esc(data.canvas.url) + '">+' + rest + ' more frame' + (rest === 1 ? '' : 's') + '<span>Open in Doodle</span></a>';
      }
      html += '</div>';
    }
    root.innerHTML = html;
    var links = root.querySelectorAll('[data-href]');
    for (var j = 0; j < links.length; j++) links[j].addEventListener('click', function (e) { e.preventDefault(); open(this.getAttribute('data-href')); });
    var imgs = root.querySelectorAll('img');
    for (var k = 0; k < imgs.length; k++) watch(imgs[k]);
    reportSize();
  }

  /* A failed load is almost always the render budget (HTTP 429 from /i/):
     keep the slot, say so, and offer a retry rather than dropping the frame. */
  function watch(img) {
    img.addEventListener('load', reportSize);
    img.addEventListener('error', function () { missing(img); });
  }
  function missing(img) {
    var box = document.createElement('div');
    box.className = 'shot missing';
    box.style.aspectRatio = img.style.aspectRatio;
    /* A timed capture is kept only briefly. The enclosing link can still open the live frame. */
    if (new URL(img.src).searchParams.has('capture')) {
      box.textContent = 'Timed preview unavailable · Open live canvas';
      img.parentNode.replaceChild(box, img);
      reportSize();
      return;
    }
    box.innerHTML = '<span>Preview not ready yet</span><button class="retry" type="button">Retry</button>';
    box.querySelector('.retry').addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var again = document.createElement('img');
      again.className = 'shot'; again.alt = img.alt; again.style.cssText = img.style.cssText;
      again.src = img.src.replace(/&r=\\d+$/, '') + '&r=' + Date.now();
      watch(again);
      box.parentNode.replaceChild(again, box);
    });
    img.parentNode.replaceChild(box, img);
    reportSize();
  }

  function apply(data, source) {
    if (!data || typeof data !== 'object' || data === latest) return;
    latest = data;
    render(data);
  }

  /* MCP Apps: the host posts JSON-RPC into the frame */
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.id != null && bridge.pending[m.id]) { var done = bridge.pending[m.id]; delete bridge.pending[m.id]; if (m.error) done.reject(m.error); else done.resolve(m.result); return; }
    if (m.method === 'ping' && m.id != null) { post({ jsonrpc: '2.0', id: m.id, result: {} }); return; }
    if (m.method === 'ui/notifications/tool-result') {
      if (m.params && m.params.structuredContent) apply(m.params.structuredContent, 'tool-result');
      else unavailable();
    }
    if (m.method === 'ui/notifications/host-context-changed' && m.params && m.params.theme) setTheme(m.params.theme);
  });
  request('ui/initialize', { appInfo: { name: 'Doodle frame preview', version: '1' }, appCapabilities: {}, protocolVersion: '2026-01-26' })
    .then(function (result) {
      bridge.connected = true;
      notify('ui/notifications/initialized');
      if (result && result.hostContext && result.hostContext.theme) setTheme(result.hostContext.theme);
      reportSize();
    })
    .catch(function () { /* the host refused the handshake: stay unconnected so links fall back to window.open */ });

  /* ChatGPT's original API: the result is on window.openai; updates announce
     themselves with openai:set_globals. A remounted card may get no new
     tool-result at all, so this is also the rehydration path. */
  function unavailable() {
    if (latest) return;
    root.textContent = 'No preview available. Ask for get_canvas with the full view to see frames.';
    reportSize();
  }
  setTimeout(unavailable, 15000);
  function fromGlobals(event) {
    var api = (event && event.detail && event.detail.globals) || window.openai;
    if (!api) return;
    if (api.theme) setTheme(api.theme);
    if (api.toolOutput) apply(api.toolOutput, 'toolOutput');
  }
  window.addEventListener('openai:set_globals', fromGlobals);
  fromGlobals();
})();
</script>
</body>
</html>`
}
