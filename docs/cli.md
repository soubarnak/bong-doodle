# The doodle CLI

`doodle` is Doodle from a shell, for coding agents (Claude Code, Codex, Cursor) and for scripts and CI. Frames and
components are local files you edit with your own tools; screenshots and exports are written to disk. It works
against doodle.bongbetic.com and any self-hosted server, with an [agent key](../README.md#headless-agents-agent-keys).

It complements the MCP server and does not replace it: MCP is the way in for chat clients and for agents
without a shell.

## Install

```bash
npm install -g @bongbetic/doodle-cli     # or: bun add -g @bongbetic/doodle-cli, pnpm add -g @bongbetic/doodle-cli
doodle --version
```

Or run it without installing, which suits CI: `npx @bongbetic/doodle-cli <command>` (`bunx` works the same). It
needs Node 20 or newer and has no dependencies.

Every Doodle server also serves the CLI it was built with, as one file. Use that for a self-hosted server that
is older than the latest release, or where no registry is reachable:

```bash
curl -fsSL https://doodle.bongbetic.com/cli/doodle.mjs -o doodle && chmod +x doodle
sudo mv doodle /usr/local/bin/        # or anywhere on your PATH
```

For a self-hosted server, download from your own origin (`https://your-doodle/cli/doodle.mjs`) and point the CLI at
it with `DOODLE_SERVER`.

## Sign in

```bash
doodle login
```

This opens your browser. Sign in to Doodle if you aren't, press **Connect the CLI**, and the terminal finishes by
itself. The CLI is handed an agent key named after your machine (`doodle CLI on design-laptop`), saved in
`~/.config/doodle/credentials.json`. It shows up, and can be revoked, under **Settings → Agent keys**.

`doodle logout` deletes that key again.

On a machine with no browser (over SSH, in a container), `doodle login --no-browser` prints a link to open on
any device and takes the code the page shows.

For CI, or anywhere nobody is there to approve, use an agent key directly. Make one under **Settings → Agent
keys**, then either save it or pass it in the environment:

```bash
doodle login --key dpk_…              # saved for doodle.bongbetic.com
export DOODLE_API_KEY=dpk_…           # nothing is written to disk
```

For a self-hosted server, name it: `doodle login --server https://your-doodle`, or set `DOODLE_SERVER`.

| Variable            | What it sets                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `DOODLE_API_KEY`    | The agent key                                                       |
| `DOODLE_SERVER`     | The server, when it is not https://doodle.bongbetic.com             |
| `DOODLE_AGENT_NAME` | The name people see beside the work (default: the agent's own name) |

A key from the environment is sent only to the server you point it at: `DOODLE_SERVER`, `--server`, or
doodle.bongbetic.com when neither is set. It is never sent to a server that only a repository's `.doodle/config.json` or a
canvas URL names, so a cloned repository cannot collect it. A key saved with `doodle login` belongs to the server
it was saved for.

## The loop

```bash
doodle link "Onboarding v2"           # or a canvas id or URL; --create "Name" makes one
doodle pull                           # frames -> designs/*.html, components -> designs/components/
# edit the files
doodle push                           # changed files -> the canvas, live for everyone watching
doodle screenshot designs/hero.html   # prints the path to the frame JPEG
doodle wait                           # blocks until a person leaves feedback or a comment
```

A new design is a new file:

```bash
doodle push designs/pricing.html --width 1440 --height 900
```

`doodle link` writes `.doodle/config.json`, which is meant to be committed so everyone on the repository works on
the same canvas. `.doodle/state.json` and the generated files beside it are ignored by git.

To tell the coding agents that work in a repository about Doodle, run `doodle init`: it adds a short block to
`AGENTS.md` and, with `--skill` or in a repository set up for Claude, a Claude Code skill. Both point the agent
at `doodle guide`, which explains the loop and Doodle's design conventions.

`doodle wait` remembers the newest comment it has seen in `.doodle/state.json`, so a comment left while the agent
was busy is the first thing the next `doodle wait` reports.

## Conflicts

People edit the same canvas while an agent works. A push carries the version of the frame the file came from,
and the server refuses it (exit code 3) if somebody changed the frame's HTML since:

```bash
doodle diff designs/hero.html            # what differs
doodle pull designs/hero.html --force    # take the canvas
doodle push designs/hero.html --force    # take the file
```

A comment on an element counts as a change, because it adds an id to the markup that an older file would strip.
A frame that was only renamed, moved or approved is not a conflict.

## Components

Each component on the canvas is three files in `designs/components/`:

| File          | Holds                           |
| ------------- | ------------------------------- |
| `button.html` | The template, one root element  |
| `button.css`  | Its rules                       |
| `button.json` | Its name, description and props |

Edit them and `doodle push`: every instance on the canvas follows. A new component is a new `.html` there, pushed
by path. In a frame, an instance is a `<doodle-use component="Button" label="Save">` tag, so a frame file opened
in a browser does not show its components. To see the real page:

```bash
doodle screenshot designs/hero.html   # a JPEG of the rendered frame
doodle screenshot designs/hero.html --delay-ms 1500   # capture 1.5 seconds into playback
doodle expand designs/hero.html       # the frame with components and tokens written out, in .doodle/expanded/
```

Frame screenshots use JPEG. By default, Doodle waits 120 ms after the frame and fonts load and
finishes one-shot animations before capture. To capture an animation in progress, set `--delay-ms`
to a whole number from 0 to 10000. This replaces the default wait and lets animations play naturally.
Each timed capture starts a fresh render, so the timing is approximate.

Component previews use PNG and do not accept `--delay-ms`.

The expanded file is for reading and for implementing a design as code. It is generated: `doodle push` refuses
it. `doodle pull --ready --expand` fetches the frames a person marked ready for dev together with their expanded
form.

## Commands

| Command                         | What it does                                                        |
| ------------------------------- | ------------------------------------------------------------------- |
| `login`, `logout`, `whoami`     | The saved key, and the account and canvas in use                    |
| `canvases`, `link`              | List canvases; link this directory to one                           |
| `init`                          | Tell the repository's coding agents about Doodle                    |
| `guide [topic]`                 | How to design in Doodle                                             |
| `frames [--ready]`              | The frames on the canvas                                            |
| `pull`, `push`, `diff`          | Frames and components to and from local files                       |
| `screenshot`, `inspect`         | Frame JPEGs, component PNGs and layout diagnostics                  |
| `expand`                        | A frame as it renders, in a file a browser opens                    |
| `export`                        | Frames as PNG, JPG or one PDF                                       |
| `wait`                          | Block until a person leaves feedback or a comment                   |
| `status "<one line>"`           | Show people what the agent is working on                            |
| `tokens pull`, `tokens push`    | Design tokens as JSON, CSS, Tailwind or markdown; push only changes |
| `asset upload <file or URL>…`   | Upload images and print their URLs                                  |
| `tools [name]`, `call <tool> …` | List the MCP tools; run any of them                                 |

`doodle <command> --help` shows a command's options. Every command takes `--json` for one JSON document on
stdout (`ok`, `data`, and `warnings`, `notes` and `feedback` when there are any).

`doodle call` reaches everything without a command of its own. Arguments are `key=text` (always a string),
`key:=json` for a number, boolean or list, `key@=file` for a file's contents, or one JSON object; the canvas
and the agent's name are filled in:

```bash
doodle call search_icons query=arrow
doodle call reply_to_comment comment_id=abc123 text="Done"
doodle call get_frame_screenshot frame_id=Wuszc9yhNj scale:=2
```

### Exit codes

| Code | Meaning                               |
| ---- | ------------------------------------- |
| 0    | Done                                  |
| 1    | Failed                                |
| 2    | Wrong usage                           |
| 3    | Conflict with the canvas              |
| 4    | Not signed in, or the key was refused |
| 5    | Not found                             |
| 6    | `doodle wait` timed out               |

## In CI

```yaml
- run: npx @bongbetic/doodle-cli tokens push tokens.json
  env:
    DOODLE_API_KEY: ${{ secrets.DOODLE_API_KEY }}
- run: npx @bongbetic/doodle-cli export --all --format png -o public/designs
  env:
    DOODLE_API_KEY: ${{ secrets.DOODLE_API_KEY }}
```

`doodle inspect <frame> --fail-on-problems` exits 1 when a frame has content past its edge, clipped text or
overlapping elements.

## The agent API

Frame HTML travels over three endpoints, which a script can call without the CLI. They take an agent key as a
bearer token and nothing else. The name in `Doodle-Agent` is the one people see beside the work.

```bash
# read: the body is the HTML, the ETag is the frame's version
curl -H "Authorization: Bearer $DOODLE_API_KEY" -i https://doodle.bongbetic.com/api/v1/frames/<frame id>/html

# replace, only while the frame is still at that version
curl -X PUT -H "Authorization: Bearer $DOODLE_API_KEY" -H "Doodle-Agent: CI" \
     -H 'Content-Type: text/html' -H 'If-Match: "<version>"' \
     --data-binary @hero.html https://doodle.bongbetic.com/api/v1/frames/<frame id>/html

# create
curl -X POST -H "Authorization: Bearer $DOODLE_API_KEY" -H 'Content-Type: text/html' \
     --data-binary @hero.html \
     'https://doodle.bongbetic.com/api/v1/canvases/<canvas id>/frames?name=Hero&width=1440&height=900'
```

`GET …/html?form=rendered` answers the frame as it renders, with components and token values written out.

A write answers JSON: the `frame` (with its new `version`), `html_changed` when the canvas stored the markup
differently than it was sent, `warnings` for what could not be done as written (an instance of a component that
does not exist), `notes`, and the `feedback` people left for the agent.

| Status | `error.code`   | When                                                              |
| ------ | -------------- | ----------------------------------------------------------------- |
| 400    | `invalid`      | The body is not HTML, a frame has no name, or `If-Match` is wrong |
| 401    | `unauthorized` | No agent key, or one that was revoked                             |
| 403    | `forbidden`    | The account may read the canvas but not change it                 |
| 404    | `not_found`    | No such frame or canvas for this account                          |
| 409    | `conflict`     | The frame moved past `If-Match`; `error.frame` is the frame now   |
| 409    | `paused`       | Someone on the canvas paused this agent                           |
| 413    | `too_large`    | More than 10 MB of HTML                                           |
| 422    | `refused`      | The HTML embeds base64 data; upload the file as an asset instead  |

Everything else an agent does (components, tokens, screenshots, comments) goes through the
[MCP tools](architecture/mcp.md), which `doodle call` runs.
