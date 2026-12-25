import * as vscode from 'vscode'
import { frameLinksIn } from './designLinks.ts'
import { serverUrl } from './server.ts'

/** The files that can hold a screen's code. */
export const CODE_FILES = '**/*.{tsx,jsx,ts,js,vue,svelte,astro,html,mdx,php,erb,swift,kt,dart}'
const NOT_THEIRS = '**/{node_modules,dist,build,out,.next,.nuxt,vendor,target,.git}/**'
const MAX_FILES = 5_000
const MAX_BYTES = 1_000_000
const AT_ONCE = 32

/** The files in this workspace that name a frame by its link. */
export async function filesOfFrame(frameId: string): Promise<vscode.Uri[]> {
  const files = await vscode.workspace.findFiles(CODE_FILES, NOT_THEIRS, MAX_FILES)
  const found: vscode.Uri[] = []
  for (let from = 0; from < files.length; from += AT_ONCE)
    await Promise.all(
      files.slice(from, from + AT_ONCE).map(async (uri) => {
        const bytes = await vscode.workspace.fs.readFile(uri).then(
          (read) => read,
          () => null,
        )
        if (!bytes || bytes.byteLength > MAX_BYTES) return
        const links = frameLinksIn(new TextDecoder().decode(bytes), serverUrl())
        if (links.some((link) => link.frameId === frameId)) found.push(uri)
      }),
    )
  return found.sort((a, b) => a.path.localeCompare(b.path))
}

/** "Open this frame" above the comment that names one. */
export class FrameLenses implements vscode.CodeLensProvider {
  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    return frameLinksIn(document.getText(), serverUrl()).map(
      ({ canvasId, frameId, at }) =>
        new vscode.CodeLens(document.lineAt(document.positionAt(at)).range, {
          title: 'Open this frame in Doodle',
          command: 'doodle.openFrame',
          arguments: [canvasId, frameId],
        }),
    )
  }
}
