import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { frameCode } from '../../../shared/frameCode.ts'
import { tokensCss, tokensUsedBy } from '../../../shared/designTokens.ts'
import { elementIdOf } from '../../../shared/elementId.ts'
import type { Actor, ElementComment } from '../../../shared/types.ts'
import * as actions from '../../actions.ts'
import { frameSummary } from '../../canvasOverview.ts'
import { env } from '../../env.ts'
import { FrameVersionConflict, runCanvasWrite } from '../../canvasWrites.ts'
import {
  compactFrameHtml,
  editFrameHtml,
  frameEditProblem,
  unbalancedEdit,
  unbalancedProblem,
} from '../../componentActions.ts'
import { getFrameVersion, listFrameVersions } from '../../db/persist.ts'
import { compareWithPage, compareWithPicture } from '../../designCompare.ts'
import { composedHtml } from '../../frameCompose.ts'
import { selectionOf } from '../../realtime/rooms.ts'
import { checkFrame } from '../../screenshot.ts'
import { store } from '../../store.ts'
import { websiteAccessErrorMessage } from '../../websiteAccess.ts'
import { agentName, type ToolContext } from '../context.ts'
import { describeFeedback } from '../feedback.ts'
import { searches } from '../rateLimits.ts'
import { err, REVIEW_NUDGE, text, textWithNudge, withComponentNotes } from '../responses.ts'
import { htmlChanges } from '../htmlChanges.ts'

/** The tools of the design-to-code loop: what the person points at, what changed, the design as
 *  code, and the design beside the page built from it. */

const MAX_EDITS = 50
/** the longest one call waits: agents' clients give a tool call about a minute */
const MAX_WAIT_SECONDS = 50
const POLL_MS = 2_000
const MAX_CHANGED_FRAMES = 40
/** frames whose changed text is worked out; the rest are named only */
const MAX_DIFFED_FRAMES = 8

export function registerCodeLoopTools(server: McpServer, ctx: ToolContext): void {
  const {
    ownerId,
    actorFrom,
    canvasFor,
    frameFor,
    noCanvas,
    noFrame,
    withFeedback,
    withFeedbackNotice,
    withStatusNudge,
    arrive,
    previewMeta,
    withPreview,
  } = ctx

  server.registerTool(
    'get_selection',
    {
      title: 'Read what your person has selected',
      description:
        'What the person you work for has selected on this canvas right now: the frames, and the elements picked inside one, by selector. Call it when they say "this", "the selected card" or "what I am looking at". It reads only their own selection, and only while they have the canvas open.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: { canvas_id: z.string(), agent_name: agentName },
    },
    async ({ canvas_id, agent_name }) => {
      if (!(await canvasFor(canvas_id, 'view'))) return noCanvas(canvas_id)
      arrive(canvas_id, agent_name)
      const { open, selection } = selectionOf(canvas_id, ownerId)
      const element = selection?.element
      const frames = (selection?.frameIds ?? []).flatMap((id) => {
        const frame = store.getFrame(id)
        return frame?.canvasId === canvas_id ? [{ id, name: frame.name }] : []
      })
      const inFrame = element ? store.getFrame(element.frameId) : undefined
      const note = !open
        ? 'Your person does not have this canvas open, so nothing is selected. Ask them to open it and select what they mean.'
        : frames.length || inFrame
          ? 'Selectors work in inspect_frame, export_layer and get_frame_screenshot.'
          : 'The canvas is open and nothing is selected. Ask them to click the frame or element they mean.'
      return withFeedbackNotice(
        text({
          canvas_open: open,
          frames,
          ...(element && inFrame?.canvasId === canvas_id
            ? {
                elements: {
                  frame_id: inFrame.id,
                  frame_name: inFrame.name,
                  selectors: element.selectors,
                  element_ids: element.selectors.flatMap((selector) => elementIdOf(selector) ?? []),
                },
              }
            : {}),
          ...(selection ? { selected_at: new Date(selection.at).toISOString() } : {}),
          note,
        }),
        canvas_id,
        actorFrom(agent_name),
      )
    },
  )

  server.registerTool(
    'wait_for_feedback',
    {
      title: 'Wait for feedback on your work',
      description: `Wait up to ${MAX_WAIT_SECONDS} seconds for a human to leave feedback for you or a comment on the canvas, and return as soon as one arrives. Use it after you hand a design over and want to act on the reply, in place of asking again and again. Feedback it returns is assigned to you, as with get_feedback; comments are only listed. When the time runs out, call it once more if your person is still reviewing, otherwise stop: feedback waits on the canvas for your next call.`,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        canvas_id: z.string(),
        seconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_WAIT_SECONDS)
          .default(45)
          .describe(`How long to wait, 1 to ${MAX_WAIT_SECONDS}. Default 45.`),
        agent_name: agentName,
      },
    },
    async ({ canvas_id, seconds, agent_name }, extra) => {
      if (!(await canvasFor(canvas_id, 'edit'))) return noCanvas(canvas_id)
      const actor = actorFrom(agent_name)
      const since = Date.now()
      const until = since + seconds * 1000
      for (;;) {
        arrive(canvas_id, agent_name)
        const comments = (await actions.comments(canvas_id)).filter((comment) => isNewFrom(comment, since, actor))
        /* looked at before it is claimed, so a wait that finds nothing writes nothing */
        const waiting = await actions.openFeedbackFor(canvas_id, actor)
        const left = until - Date.now()
        if (waiting.length || comments.length || left <= 0 || extra.signal.aborted) {
          const claimed = waiting.length && !extra.signal.aborted ? await actions.takeFeedbackFor(canvas_id, actor) : []
          const found = claimed.length || comments.length
          return text({
            feedback: await describeFeedback(canvas_id, claimed, actor),
            comments: comments.map((comment) => describeComment(comment)),
            note: found
              ? 'Address each one now, then review with get_frame_screenshot. Answer a comment with reply_to_comment and close it with resolve_comment.'
              : 'Nothing arrived. Wait once more if your person is still reviewing; otherwise tell them you are done and stop.',
          })
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_MS, left)))
      }
    },
  )

  server.registerTool(
    'get_changes_since',
    {
      title: 'See what changed on a canvas',
      description:
        'What people and agents changed on a canvas since a moment you name: frames made, edited or renamed (with the text that changed), comments, tokens and components. Use it to carry a design edit into the code you built from it: keep the `now` this returns, and pass it as `since` next time.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        canvas_id: z.string(),
        since: z.string().describe('An ISO date and time, such as the `now` a previous call returned.'),
        agent_name: agentName,
      },
    },
    async ({ canvas_id, since, agent_name }) => {
      const canvas = await canvasFor(canvas_id, 'view')
      if (!canvas) return noCanvas(canvas_id)
      const from = Date.parse(since)
      if (!Number.isFinite(from))
        return err('since is not a date: pass an ISO date and time, e.g. 2026-12-25T09:30:00Z')
      arrive(canvas_id, agent_name)
      const now = new Date().toISOString()
      const changed = canvas.frames.filter((f) => f.updatedAt > from).sort((a, b) => b.updatedAt - a.updatedAt)
      const frames = await Promise.all(
        changed.slice(0, MAX_CHANGED_FRAMES).map(async (frame, i) => {
          const made = frame.createdAt > from
          return {
            id: frame.id,
            name: frame.name,
            change: made ? 'created' : 'edited',
            by: frame.updatedBy,
            at: new Date(frame.updatedAt).toISOString(),
            ...(!made && i < MAX_DIFFED_FRAMES ? await changedText(frame.id, frame.html, from) : {}),
          }
        }),
      )
      const comments = (await actions.comments(canvas_id)).filter((c) => c.at > from || (c.resolvedAt ?? 0) > from)
      const result = {
        now,
        frames,
        ...(changed.length > frames.length ? { frames_not_listed: changed.length - frames.length } : {}),
        comments: comments.map(describeComment),
        tokens: (canvas.tokens ?? [])
          .filter((token) => token.updatedAt > from)
          .map((token) => ({ name: token.name, value: token.value, by: token.updatedBy })),
        components: (canvas.components ?? [])
          .filter((def) => def.updatedAt > from)
          .map((def) => ({ name: def.name, by: def.updatedBy, ...(def.code ? { code: def.code } : {}) })),
        note: 'Deleted frames are not listed: get_canvas shows what is there now.',
      }
      return withFeedbackNotice(text(result), canvas_id, actorFrom(agent_name))
    },
  )

  server.registerTool(
    'export_code',
    {
      title: 'Export a frame as code',
      description:
        'A frame, or one element of it, as code for your project: React with inline styles, React with Tailwind classes, a Vue single-file component, or plain HTML. A component instance becomes an import of your real component when the canvas component is linked to its file, with its props and slots, and the tokens it uses come as CSS variables. Keep the comment that links the frame: it is how the editor and the next agent find the design. Start from this when you build a design, then fit it to the project’s own conventions, and check the result with compare_with_code.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        frame_id: z.string(),
        format: z.enum(['react', 'tailwind', 'vue', 'html']).describe('tailwind is React with Tailwind classes'),
        element_id: z.string().optional().describe('The data-doodle-id of one element, to export only that'),
        agent_name: agentName.optional(),
      },
    },
    async ({ frame_id, format, element_id, agent_name }) => {
      const frame = await frameFor(frame_id, 'view')
      if (!frame) return noFrame(frame_id)
      arrive(frame.canvasId, agent_name)
      const canvas = store.getCanvas(frame.canvasId)
      const composed = composedHtml(frame.canvasId, frame.html)
      const actor = agent_name ? actorFrom(agent_name) : undefined
      if (format === 'html') {
        if (element_id) return err('html exports the whole frame: use export_layer for one element, or another format')
        return withFeedbackNotice({ content: [{ type: 'text' as const, text: composed }] }, frame.canvasId, actor)
      }
      const made = frameCode({
        html: compactFrameHtml(frame),
        name: frame.name,
        format,
        components: canvas?.components ?? [],
        elementId: element_id,
        link: `${env.BETTER_AUTH_URL}/c/${frame.canvasId}?frame=${frame.id}`,
      })
      if (!made)
        return err(`no element with data-doodle-id "${element_id}" in this frame: get_frame shows the ids it has`)
      const tokens = tokensCss(tokensUsedBy(composed, canvas?.tokens ?? []), canvas?.tokenThemes)
      const parts = [
        made.code,
        ...(made.css && format !== 'vue' ? [`/* styles.css */\n${made.css}`] : []),
        ...(tokens ? [`/* tokens.css: the design tokens this frame uses */\n${tokens}`] : []),
        ...(made.components.length
          ? [
              `Components:\n${made.components.map((c) => `- ${c.name} from ${c.import}${c.linked ? '' : ' (not linked to a file on the canvas: point the import at yours)'}`).join('\n')}`,
            ]
          : []),
        ...(made.notes.length ? [`Notes:\n${made.notes.map((note) => `- ${note}`).join('\n')}`] : []),
      ]
      return withFeedbackNotice(
        { content: parts.map((part) => ({ type: 'text' as const, text: part })) },
        frame.canvasId,
        actor,
      )
    },
  )

  server.registerTool(
    'compare_with_code',
    {
      title: 'Compare a frame with the page you built',
      description:
        'Compare a frame with the page built from it: a picture of the design, the page and their differences side by side, where the pictures differ, and which texts moved or changed size, weight, font or color. Pass page_url for a page on the public web. This server cannot open localhost or a private address: take a screenshot of your page at the frame’s width, upload it with upload_asset, and pass the URL it returns as image_url. Fix the largest regions first, then compare again.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        frame_id: z.string(),
        page_url: z.string().optional().describe('The built page, on the public web'),
        image_url: z.string().optional().describe('A screenshot of the built page, from upload_asset'),
        agent_name: agentName,
      },
    },
    async ({ frame_id, page_url, image_url, agent_name }) => {
      const frame = await frameFor(frame_id, 'view')
      if (!frame) return noFrame(frame_id)
      if (!page_url === !image_url) return err('pass one of page_url and image_url')
      if (!searches.take(ownerId ?? agent_name)) return err('rate limit: wait a minute, then compare again')
      arrive(frame.canvasId, agent_name)
      try {
        const { picture, ...facts } = page_url
          ? await compareWithPage(frame, page_url)
          : await compareWithPicture(frame, image_url!)
        return await withFeedbackNotice(
          {
            content: [
              { type: 'image' as const, data: picture.toString('base64'), mimeType: 'image/jpeg' },
              {
                type: 'text' as const,
                text: JSON.stringify(
                  {
                    different_percent: facts.differentPercent,
                    size: facts.size,
                    regions: facts.regions,
                    ...(page_url ? { text: facts.text } : {}),
                    note: `Left: the design. Middle: the page. Right: what differs, in red. ${
                      page_url
                        ? 'The page was read once with its scripts removed, so a state that needs a click is not shown.'
                        : 'A picture says nothing about fonts and sizes: read those with inspect_frame and check them in your code.'
                    }`,
                  },
                  null,
                  2,
                ),
              },
            ],
          },
          frame.canvasId,
          actorFrom(agent_name),
        )
      } catch (e) {
        const reason = websiteAccessErrorMessage(e, 'connected-agent') ?? (e instanceof Error ? e.message : String(e))
        return err(
          `the comparison failed: ${reason}. If the page is on your machine or behind a sign-in, upload a screenshot with upload_asset and pass it as image_url.`,
        )
      }
    },
  )

  server.registerTool(
    'check_frame',
    {
      title: 'Check a frame for faults',
      description:
        'Render a frame and report what is wrong with it in one call: script errors and files that did not load, text with too little contrast, pictures and controls without a name, text cut off, overlapping or running past the edge, and 3D scenes that are blank or lost. Call it before you hand a frame over, next to get_frame_screenshot: this finds faults, the picture shows whether the design is good.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: { frame_id: z.string(), agent_name: agentName },
    },
    async ({ frame_id, agent_name }) => {
      const frame = await frameFor(frame_id, 'view')
      if (!frame) return noFrame(frame_id)
      arrive(frame.canvasId, agent_name)
      const { checks, problems, problemCount, loadProblems = [] } = await checkFrame(frame)
      const scenes = checks.scenes.filter((scene) => scene.state !== 'ok' || scene.detail)
      const total = loadProblems.length + checks.contrastCount + checks.unnamed.length + problemCount + scenes.length
      return withFeedbackNotice(
        text({
          ok: total === 0,
          summary: total === 0 ? 'No faults found.' : `${total} ${total === 1 ? 'fault' : 'faults'} found.`,
          ...(loadProblems.length ? { errors: loadProblems } : {}),
          ...(checks.contrast.length ? { contrast: checks.contrast } : {}),
          ...(checks.contrastCount > checks.contrast.length
            ? { contrast_not_listed: checks.contrastCount - checks.contrast.length }
            : {}),
          ...(problems.length ? { layout: problems } : {}),
          ...(checks.unnamed.length ? { without_a_name: checks.unnamed } : {}),
          ...(checks.scenes.length ? { scenes: checks.scenes } : {}),
          note: 'Contrast is measured on plain backgrounds; look at text over a picture or a gradient yourself.',
        }),
        frame.canvasId,
        actorFrom(agent_name),
      )
    },
  )

  server.registerTool(
    'apply_edits',
    {
      title: 'Make several edits at once',
      _meta: previewMeta('Editing the frame…', 'Frame edited'),
      description: `Make up to ${MAX_EDITS} find-and-replace edits to one frame in a single step: all of them or none. Each works as edit_frame_html does (old_str must appear exactly once) and sees the edits before it. If one cannot be made, nothing is written and the answer says which and why. People see one change and undo it in one step. Use it in place of several edit_frame_html calls in a row.`,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        frame_id: z.string(),
        edits: z
          .array(z.object({ old_str: z.string().min(1), new_str: z.string() }))
          .min(1)
          .max(MAX_EDITS)
          .describe('In order: each is matched against the frame as the edits before it left it'),
        agent_name: agentName,
      },
    },
    async ({ frame_id, edits, agent_name }) => {
      const before = await frameFor(frame_id, 'edit')
      if (!before) return noFrame(frame_id)
      let html = before.html
      for (const [i, { old_str, new_str }] of edits.entries()) {
        const failed = (why: string) => err(`edit ${i + 1} of ${edits.length}: ${why} None of the edits was written.`)
        const unbalanced = unbalancedEdit(old_str, new_str)
        if (unbalanced) return failed(unbalancedProblem(unbalanced, 'old_str', 'new_str'))
        const edited = editFrameHtml({ ...before, html }, old_str, new_str)
        if (!('html' in edited)) return failed(frameEditProblem(edited, 'old_str', 'get_frame'))
        html = edited.html
      }
      const actor = actorFrom(agent_name)
      let frame
      try {
        frame = await runCanvasWrite(before.canvasId, {
          type: 'write-frame',
          frameId: frame_id,
          patch: { html },
          actor,
          /* always keeps the frame as it was before the edits as a version of its own */
          replace: true,
          inline: 'mcp',
          ifUpdatedAt: before.updatedAt,
        })
      } catch (error) {
        if (!(error instanceof FrameVersionConflict)) throw error
        return err('someone changed this frame at the same moment, so nothing was written. Call apply_edits again.')
      }
      if (!frame) return noFrame(frame_id)
      if ('inline' in frame) return err(frame.inline)
      const result = textWithNudge({ ok: true, edits: edits.length, frame: frameSummary(frame) }, REVIEW_NUDGE)
      return withPreview(
        await withStatusNudge(
          await withFeedback(withComponentNotes(result, frame), frame.canvasId, actor),
          frame.canvasId,
          actor,
        ),
        frame.canvasId,
        [frame],
      )
    },
  )
}

/** A comment a person left while an agent waited: not the agent's own reply. */
function isNewFrom(comment: ElementComment, since: number, actor: Actor): boolean {
  return comment.at >= since && comment.authorKind !== 'agent' && comment.from !== actor.name && !comment.resolvedAt
}

function describeComment(comment: ElementComment) {
  return {
    id: comment.id,
    ...(comment.parentId ? { in_reply_to: comment.parentId } : {}),
    from: comment.from,
    text: comment.text,
    at: new Date(comment.at).toISOString(),
    ...(comment.frameId ? { frame_id: comment.frameId } : {}),
    ...(comment.elementId ? { element_id: comment.elementId } : {}),
    ...(comment.resolvedAt ? { resolved_by: comment.resolvedBy } : {}),
  }
}

/** What a frame's HTML said at `from` against now. A version carries the time its state was
 *  written, so the newest one from before `from` is what the frame held then; with none that old,
 *  the oldest there is tells the most. */
async function changedText(frameId: string, html: string, from: number) {
  const versions = await listFrameVersions(frameId)
  /* newest first */
  const then = versions.find((version) => version.savedAt <= from) ?? versions.at(-1)
  if (!then) return {}
  const version = await getFrameVersion(frameId, then.id)
  if (!version) return {}
  const changes = htmlChanges(version.html, html)
  return changes.length ? { changes } : {}
}
