/**
 * What an agent needs to know to use the CLI. MCP clients are handed Doodle's server instructions
 * when they connect; a shell hands an agent nothing, so `doodle guide` prints this ahead of the
 * guide and `doodle init` leaves a pointer to it where the agent's harness looks.
 */

export const PRIMER = `# Doodle from the command line

Doodle is a shared design canvas: frames are HTML documents that render live for everyone on the
canvas. This CLI is Doodle's MCP tool set shaped for a shell. Frames are local files you edit with
your own tools, and images land on disk instead of in your context.

## The loop

  doodle link <canvas>          once per directory; \`doodle canvases\` lists them, --create "Name" makes one
  doodle pull                   the canvas's frames -> designs/*.html, its components -> designs/components/
  (edit the files)
  doodle push                   changed files -> the canvas, live for everyone watching
  doodle screenshot <file>      prints the path of an image: open it and look. Do this after every push.
  doodle inspect <file>         overflow, clipped text and overlaps, as data
  doodle wait                   blocks until a person leaves feedback or a comment (run it in the background)

## Rules

- A new design is a new file: write designs/pricing.html, then
  \`doodle push designs/pricing.html --width 1440 --height 900\`.
- Keep every data-doodle-* attribute you find in a file: comments, links and prototype wiring hang
  on them. When push says it rewrote a file (the canvas stores some markup differently, such as
  a component instance), read the file again before the next edit.
- Exit code 4 is not signed in: a person runs \`doodle login\` (\`doodle login --device\` on a machine
  they are not sitting at, over SSH or in a container); CI sets DOODLE_API_KEY instead.
- Exit code 3 is a conflict: someone changed the frame on the canvas since your pull.
  \`doodle diff <file>\` shows it; \`doodle pull <file> --force\` takes theirs, \`doodle push <file> --force\` yours.
- Components: each is three files in designs/components/ (button.html is the template with one
  root element, button.css its rules, button.json its name, description and props). Edit them and
  push, and every instance on the canvas follows. A new one is a new .html there (with .css and
  .json if it needs them). In a frame, an instance is \`<doodle-use component="Button" label="Save">\`:
  never redraw a component's markup by hand. Before the first screen of a new product, write its
  component system (Button, Input, the nav, a card), then compose screens from it.
- A frame file with <doodle-use> shows no component in a browser. \`doodle screenshot\` shows the real
  page; \`doodle expand <file>\` writes it with every component and token written out, to read or
  open (never edit or push that file). To implement approved designs as code:
  \`doodle pull --ready --expand\`.
- Colors, fonts and sizes are design tokens, written var(--name). \`doodle tokens pull\` lists them;
  \`doodle tokens push tokens.json\` adds or changes them. Never a palette on a frame's :root.
- Images: \`doodle asset upload ./logo.svg\` prints a URL to reference. Never a base64 data: URI.
- A line starting HUMAN FEEDBACK is a request from a person on the canvas: handle it before your plan.
- \`doodle status "Designing the pricing page"\` shows people what you are working on; "" clears it.
- Only a person marks a frame ready for dev.

## Everything else

The guide names MCP tools. Each one is \`doodle call <tool> key=text ...\` (key:=json for a
number, boolean or list, key@=file for a file's contents; canvas_id and agent_name are filled in for you); \`doodle tools\` lists them and \`doodle tools <name>\` shows one's arguments.
Where the guide says get_canvas use \`doodle frames\`; get_frame / set_frame_html / append_frame_html /
edit_frame_html are pull, edit the file, push; get_frame_screenshot is \`doodle screenshot\`;
inspect_frame is \`doodle inspect\`; export_frame is \`doodle export\`; get_feedback is \`doodle wait\`;
upload_asset is \`doodle asset upload\`; get_component / create_component / update_component are the
files in designs/components/ and get_component_preview is \`doodle screenshot\` on one of them.
Designs made in Paper, or static JSX files, become frames by rule with \`doodle import\` (\`doodle import --help\`; \`doodle import paper list --file <file>\` shows a file's artboards, and each one imported is one of the few calls Paper allows a week, so import with --id, not --all).
Instance overrides, libraries, comments, prototypes, other imports and searches go through \`doodle call\`. Add --json to any command for one JSON document on stdout.
`

export const SKILL = `---
name: doodle
description: Design on a Doodle canvas from the shell with the doodle CLI. Use when asked to design, mock up or redesign a screen, page or component in Doodle, to implement a Doodle frame as code, or to sync design tokens or assets with a Doodle canvas.
---

# Doodle

This project is linked to a Doodle canvas (\`.doodle/config.json\`). Use the \`doodle\` CLI.

1. Run \`doodle guide\` once and follow it: it explains the loop and Doodle's design conventions.
2. \`doodle pull\`, edit the HTML files, \`doodle push\`, then \`doodle screenshot <file>\` and look at the image.
3. When the work is with a person for review, run \`doodle wait\` in the background; it exits when they answer.

\`doodle help\` lists every command.
`

export const AGENTS_BLOCK_START = '<!-- doodle:start -->'
export const AGENTS_BLOCK_END = '<!-- doodle:end -->'

export const AGENTS_BLOCK = `${AGENTS_BLOCK_START}
## Doodle

Designs for this project live on a Doodle canvas (\`.doodle/config.json\`). Work on them with the
\`doodle\` CLI: run \`doodle guide\` once and follow it, then \`doodle pull\`, edit the HTML files,
\`doodle push\`, and check with \`doodle screenshot <file>\`. \`doodle wait\` blocks until a person leaves
feedback. \`doodle help\` lists every command.
${AGENTS_BLOCK_END}`
