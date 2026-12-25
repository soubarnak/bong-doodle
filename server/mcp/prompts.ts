import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

/** Ready-made requests a person picks from their own agent's menu (in Claude, the + menu or a
 *  slash command). Each is the steps of one common job, in the tools' own words. */

const canvas = z.string().describe('The canvas: its link or name')
const frame = z.string().describe('The frame: its link, or its name and canvas')

const ask = (text: string) => ({ messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] })

const START = 'First call get_guide({ topic: "doodle-instructions" }).'

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'design_from_repo',
    {
      title: 'Design from this repo',
      description:
        'Set up a canvas with this project’s own colors, type and components, then design a screen with them',
      argsSchema: { screen: z.string().describe('What to design, e.g. “a settings page”') },
    },
    ({ screen }) =>
      ask(
        `Design ${screen} in Doodle, using this repository's own design system. ${START}\n\n` +
          `1. Read the repository for its colors, fonts, spacing, radii and shared components (theme files, Tailwind config, CSS variables, the components folder).\n` +
          `2. Use the canvas we are working on, or create one. Record those values with create_tokens, and the components with create_components, each linked to its file.\n` +
          `3. Design the screen from those components and tokens, at the size the project targets.\n` +
          `4. Call check_frame and get_frame_screenshot, fix what they show, then give me the link.`,
      ),
  )
  server.registerPrompt(
    'build_frame',
    {
      title: 'Build this frame',
      description: 'Turn a frame into working code in this project, and compare the result with the design',
      argsSchema: { frame },
    },
    ({ frame: named }) =>
      ask(
        `Build this Doodle frame in this project: ${named}. ${START}\n\n` +
          `1. Read it with get_frame_screenshot, get_frame and export_code, in the format this project uses.\n` +
          `2. Fit the code to the project: its real components, its tokens and its file layout. Reuse what exists before you add anything. Keep the frame's link in a comment at the top of the file, and put it in the pull request when you open one.\n` +
          `3. Run it, take a screenshot at the frame's width, and call compare_with_code. Fix the differences and compare again until only intended ones are left.\n` +
          `4. Tell me what you built, where it is, and any difference you left on purpose.`,
      ),
  )
  server.registerPrompt(
    'update_design',
    {
      title: 'Update the design from the code',
      description: 'Bring a frame up to date with what was built, after showing what would change',
      argsSchema: { frame },
    },
    ({ frame: named }) =>
      ask(
        `The code has moved on from this Doodle frame: ${named}. ${START}\n\n` +
          `1. Find the code that names the frame by its link, run it, take a screenshot at the frame's width, and call compare_with_code.\n` +
          `2. Call get_changes_since for the canvas, and look at list_frame_versions, to see whether someone has edited the design since the code was written.\n` +
          `3. Show me the differences as a short list, and say which side is newer for each. Change nothing until I have said which ones to take: my edits to the design are not to be overwritten.\n` +
          `4. Make the ones I agree to with apply_edits, check with get_frame_screenshot, and tell me what changed.`,
      ),
  )
  server.registerPrompt(
    'fix_comments',
    {
      title: 'Fix my comments',
      description: 'Work through the open comments and feedback on a canvas, and answer each one',
      argsSchema: { canvas },
    },
    ({ canvas: named }) =>
      ask(
        `Work through my open comments on this Doodle canvas: ${named}. ${START}\n\n` +
          `1. Read them with get_comments (include_resolved: false) and get_feedback.\n` +
          `2. Take them one at a time: change the frame, check it with get_frame_screenshot, reply in the thread with what you did, then resolve it.\n` +
          `3. Leave a comment open, with a question in its thread, when you cannot tell what I meant.\n` +
          `4. Finish with a short list of what changed and what still needs me.`,
      ),
  )
  server.registerPrompt(
    'review_screen',
    {
      title: 'Review this screen',
      description: 'Look over a frame and report what to fix, without changing it',
      argsSchema: { frame },
    },
    ({ frame: named }) =>
      ask(
        `Review this Doodle frame and change nothing: ${named}. ${START}\n\n` +
          `1. Look at it with get_frame_screenshot, and call check_frame for faults.\n` +
          `2. Compare it with the canvas's guidelines and tokens (get_guidelines, get_tokens).\n` +
          `3. Tell me the few things most worth fixing, the most important first, each with the element it is about and the change you suggest. Ask before you make any.`,
      ),
  )
}
