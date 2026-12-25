# doodle

[Doodle](https://doodle.bongbetic.com) from a shell, for coding agents (Claude Code, Codex, Cursor), scripts and CI. Frames
and components on a Doodle canvas become local files you edit with your own tools; screenshots and exports are
written to disk.

```bash
npm install -g @bongbetic/doodle-cli     # or: bun add -g, pnpm add -g
```

Or run it without installing: `npx @bongbetic/doodle-cli <command>`. Needs Node 20 or newer.

## Use

```bash
doodle login                          # opens your browser to approve this machine
doodle link "Onboarding v2"           # a canvas name, id or URL; --create "Name" makes one
doodle pull                           # frames -> designs/*.html, components -> designs/components/
# edit the files
doodle push                           # changed files -> the canvas, live for everyone watching
doodle screenshot designs/hero.html   # prints the path to the frame JPEG
doodle wait                           # blocks until a person leaves feedback or a comment
```

`doodle init` tells the coding agents that work in a repository about Doodle, and `doodle guide` explains the loop and
Doodle's design conventions to them. `doodle help` lists every command.

For CI, sign in with an agent key from **Settings → Agent keys**: `doodle login --key dpk_…`, or set
`DOODLE_API_KEY`. For a self-hosted server, name it: `doodle login --server https://your-doodle`, or set `DOODLE_SERVER`.

## Docs

Commands, conflicts, components, CI use and the HTTP API underneath: <https://github.com/soubarnak/bong-doodle/blob/main/docs/cli.md>.

Doodle is open source under the GNU AGPL v3: <https://github.com/soubarnak/bong-doodle>.
