import { SHADER_STARTER } from '../../shared/shaderStarter'
import type { Frame } from '../../shared/types'
import { api } from './api'
import { useCamera } from './camera'
import { recordCreates } from './history'
import { stageViewportSize } from './framePlacement'
import { useStore } from './store'

const WIDTH = 960
const HEIGHT = 620

/* plain markup with its own styles, so every part of it can be picked, edited and handed to an agent */
const SAMPLE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{font:15px/1.5 system-ui,sans-serif;color:#1c2430;background:#f6f7f9;padding:40px 48px}
header{display:flex;align-items:center;gap:32px;margin-bottom:36px}
header b{font-size:17px}
nav{display:flex;gap:22px;color:#5b6675;flex:1}
button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:10px 18px;background:#1f5fbf;color:#fff}
h1{font-size:36px;line-height:1.15;letter-spacing:-.02em;margin-bottom:10px}
.lead{color:#5b6675;max-width:52ch;margin-bottom:32px}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
.card{background:#fff;border:1px solid #e2e6ec;border-radius:12px;padding:22px}
.card span{color:#5b6675;font-size:13px}
.card strong{display:block;font-size:28px;margin:4px 0 14px}
.bar{height:6px;border-radius:3px;background:#e8edf5}
.bar i{display:block;height:100%;border-radius:3px;background:#1f5fbf}
</style></head><body>
<header><b>Harbour</b><nav><span>Overview</span><span>Bookings</span><span>Guests</span></nav><button>New booking</button></header>
<h1>Good morning, the week looks busy</h1>
<p class="lead">Eleven arrivals before Friday. Two rooms still need a clean, and one guest asked for a late check-out.</p>
<section class="cards">
<article class="card"><span>Rooms filled</span><strong>42 of 50</strong><div class="bar"><i style="width:84%"></i></div></article>
<article class="card"><span>Arrivals today</span><strong>6</strong><div class="bar"><i style="width:55%"></i></div></article>
<article class="card"><span>Ready to clean</span><strong>2</strong><div class="bar"><i style="width:20%"></i></div></article>
</section>
</body></html>`

/** A new frame in the middle of the stage, undone in one step. */
async function addInMiddle(canvasId: string, name: string, html: string): Promise<Frame> {
  const { viewport: vp } = useCamera.getState()
  const stage = stageViewportSize()
  const frame = await api.createFrame(canvasId, {
    name,
    html,
    width: WIDTH,
    height: HEIGHT,
    x: Math.round((stage.width / 2 - vp.x) / vp.zoom - WIDTH / 2),
    y: Math.round((stage.height / 2 - vp.y) / vp.zoom - HEIGHT / 2),
  })
  useStore.getState().upsertFrame(frame)
  recordCreates([frame])
  return frame
}

/** Put a small finished screen on the canvas, for someone who has nothing to open yet. */
export const openSample = (canvasId: string, name: string) => addInMiddle(canvasId, name, SAMPLE_HTML)

/** A frame drawn by a shader program, picked so its colours are at hand. */
export async function addShaderFrame(canvasId: string, name: string) {
  const frame = await addInMiddle(canvasId, name, SHADER_STARTER)
  useStore.getState().select(frame.id)
}
