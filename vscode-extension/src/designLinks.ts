/* How a design and its code find each other: a code file names its frame by the frame's own link,
   in a comment (`export_code` writes it there). Nothing else is kept, so the link survives a move
   or a rename of the file, and works for anyone who can open the canvas. */

export interface FrameLink {
  canvasId: string
  frameId: string
  /** where the link starts in the text */
  at: number
}

const LINK = /https?:\/\/[^\s"'`<>()]+\/c\/([\w-]{6,64})\?frame=([\w-]{6,64})/g

/** The frames a piece of code says it was built from, each once. */
export function frameLinksIn(text: string, origin: string): FrameLink[] {
  const found = new Map<string, FrameLink>()
  for (const match of text.matchAll(LINK)) {
    const [link, canvasId, frameId] = match as unknown as [string, string, string]
    if (new URL(link).origin === origin && !found.has(frameId))
      found.set(frameId, { canvasId, frameId, at: match.index })
  }
  return [...found.values()]
}

/** What `get_selection` answers. */
export interface Selection {
  canvas_open?: boolean
  frames?: { id: string; name: string }[]
  elements?: { frame_id: string; frame_name: string; selectors: string[] }
}

/** The frames a selection is about, the one an element was picked in first. */
export function selectedFrames(selection: Selection): { id: string; name: string }[] {
  const inside = selection.elements
  const frames = selection.frames ?? []
  return inside
    ? [{ id: inside.frame_id, name: inside.frame_name }, ...frames.filter((frame) => frame.id !== inside.frame_id)]
    : frames
}

/** What to tell an agent about the selection, for the person to finish; null with nothing selected. */
export function selectionPrompt(canvas: { id: string; url: string }, selection: Selection): string | null {
  const frames = selectedFrames(selection)
  if (!frames.length) return null
  const named = frames.map((frame) => `"${frame.name}" (frame_id: ${frame.id})`).join(', ')
  const picked = selection.elements?.selectors.length
    ? ` In "${selection.elements.frame_name}" I selected ${selection.elements.selectors.map((s) => `\`${s}\``).join(', ')}.`
    : ''
  return `Use the Doodle MCP server. On the canvas ${canvas.url} (canvas_id: ${canvas.id}) look at ${named}.${picked} `
}
