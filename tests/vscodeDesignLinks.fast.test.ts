import { describe, expect, it } from 'vitest'
import { frameLinksIn, selectedFrames, selectionPrompt } from '../vscode-extension/src/designLinks.ts'

const ORIGIN = 'https://doodle.example.com'
const code = (link: string) => `/* Design: ${link} */\nexport function Card() {}\n`

describe('frameLinksIn', () => {
  it('reads the frame a file names, and where', () => {
    const text = code(`${ORIGIN}/c/canvas01?frame=frame001`)
    expect(frameLinksIn(text, ORIGIN)).toEqual([
      { canvasId: 'canvas01', frameId: 'frame001', at: text.indexOf('https') },
    ])
  })

  it('names a frame once, and leaves another server alone', () => {
    const own = `${ORIGIN}/c/canvas01?frame=frame001`
    expect(frameLinksIn(code(own) + code(own), ORIGIN)).toHaveLength(1)
    expect(frameLinksIn(code('https://other.example.com/c/canvas01?frame=frame001'), ORIGIN)).toEqual([])
  })

  it('finds nothing in a link to a canvas alone', () => {
    expect(frameLinksIn(code(`${ORIGIN}/c/canvas01`), ORIGIN)).toEqual([])
  })
})

describe('the selection', () => {
  const canvas = { id: 'canvas01', url: `${ORIGIN}/c/canvas01` }

  it('says nothing when nothing is selected', () => {
    expect(selectionPrompt(canvas, { canvas_open: true, frames: [] })).toBeNull()
  })

  it('names the frames, and the elements picked in one', () => {
    const selection = {
      frames: [
        { id: 'f2', name: 'Pricing' },
        { id: 'f1', name: 'Home' },
      ],
      elements: { frame_id: 'f1', frame_name: 'Home', selectors: ['h1', '.cta'] },
    }
    expect(selectedFrames(selection).map((frame) => frame.id)).toEqual(['f1', 'f2'])
    const prompt = selectionPrompt(canvas, selection)
    expect(prompt).toContain('"Home" (frame_id: f1)')
    expect(prompt).toContain('In "Home" I selected `h1`, `.cta`.')
  })
})
