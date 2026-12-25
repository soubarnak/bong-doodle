import * as vscode from 'vscode'
import { agentPrompt, connectAgents, DoodleMcpProvider } from './agents.ts'
import { Auth } from './auth.ts'
import { CanvasPanels, VIEW_TYPE, type CanvasRef } from './canvasPanel.ts'
import { CanvasTree, type CanvasInfo } from './canvases.ts'
import { frameLinksIn, selectedFrames, selectionPrompt, type Selection } from './designLinks.ts'
import { CODE_FILES, filesOfFrame, FrameLenses } from './matchingCode.ts'
import { callTool, canvasIdFrom, canvasUrl, serverUrl } from './server.ts'

/* Doodle in the editor, modelled on how pen.dev sits in VS Code, but online:
   the activity bar lists the account's canvases, a canvas opens as a tab
   showing the live Doodle app, and the coding agents in and around the editor
   get Doodle's MCP server signed in as the same person, so what they design
   streams into that tab as they work. */

export function activate(context: vscode.ExtensionContext): void {
  const log = vscode.window.createOutputChannel('Doodle', { log: true })
  const auth = new Auth(context, log)
  const tree = new CanvasTree(auth)
  const panels = new CanvasPanels(context, auth, log)
  const mcp = new DoodleMcpProvider(auth)

  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90)
  status.name = 'Doodle'

  const sync = async () => {
    const signedIn = await auth.signedIn()
    await vscode.commands.executeCommand('setContext', 'doodle.signedIn', signedIn)
    const user = auth.user()
    status.text = signedIn ? '$(layout) Doodle' : '$(layout) Doodle: sign in'
    status.tooltip = signedIn
      ? `Signed in to ${new URL(serverUrl()).host}${user ? ` as ${user.email}` : ''}`
      : `Sign in to ${new URL(serverUrl()).host}`
    status.command = signedIn ? 'doodle.openCanvas' : 'doodle.signIn'
    status.show()
    tree.refresh()
  }

  /* An item from the tree, a CanvasRef from a command, or the focused Doodle tab. */
  const canvasOf = (arg: unknown): CanvasRef | undefined => {
    if (arg && typeof arg === 'object') {
      const value = arg as { id?: unknown; name?: unknown; canvas?: CanvasInfo }
      if (value.canvas) return { id: value.canvas.id, name: value.canvas.name }
      if (typeof value.id === 'string')
        return { id: value.id, name: typeof value.name === 'string' ? value.name : value.id }
    }
    return panels.activeCanvas()
  }

  const pickCanvas = async (): Promise<CanvasRef | undefined> => {
    const loading = tree.list().length ? Promise.resolve(tree.list()) : tree.load()
    type Item = vscode.QuickPickItem & { canvas?: CanvasInfo }
    const pick = await vscode.window.showQuickPick<Item>(
      loading.then((canvases): Item[] => [
        { label: '$(add) New canvas…' },
        ...canvases.map((canvas) => ({
          label: canvas.name,
          description: canvas.workspace_name ?? (canvas.shared ? 'shared with you' : ''),
          canvas,
        })),
      ]),
      { title: 'Open a Doodle canvas', placeHolder: 'Search your canvases', matchOnDescription: true },
    )
    if (!pick) return undefined
    if (!pick.canvas) return newCanvas()
    return { id: pick.canvas.id, name: pick.canvas.name }
  }

  const newCanvas = async (): Promise<CanvasRef | undefined> => {
    const key = await auth.key()
    if (!key) return void vscode.window.showWarningMessage('Doodle: sign in first.')
    const name = await vscode.window.showInputBox({
      title: 'New Doodle canvas',
      prompt: 'Name the canvas',
      value: vscode.workspace.name ?? '',
      validateInput: (value) => (value.trim() ? null : 'Give it a name'),
    })
    if (!name) return undefined
    try {
      const canvas = await callTool<{ id: string; name: string }>(key, 'create_canvas', { name: name.trim() })
      tree.refresh()
      return { id: canvas.id, name: canvas.name }
    } catch (err) {
      void vscode.window.showErrorMessage(`Doodle: could not create the canvas. ${(err as Error).message}`)
      return undefined
    }
  }

  const command = (id: string, run: (...args: unknown[]) => unknown) =>
    context.subscriptions.push(vscode.commands.registerCommand(id, run))

  command('doodle.signIn', () => auth.signIn())
  command('doodle.useAgentKey', () => auth.useAgentKey())
  command('doodle.signOut', async () => {
    await auth.signOut()
    void vscode.window.showInformationMessage(
      "Doodle: signed out. The editor's agent key was removed, so agents you connected with it are signed out too.",
    )
  })
  command('doodle.refresh', () => tree.refresh())
  command('doodle.newCanvas', async () => {
    const canvas = await newCanvas()
    if (canvas) await panels.show(canvas)
  })
  command('doodle.openCanvas', async (arg) => {
    const canvas = arg ? canvasOf(arg) : await pickCanvas()
    if (canvas) await panels.show(canvas)
  })
  command('doodle.openCanvasUrl', async () => {
    const input = await vscode.window.showInputBox({
      title: 'Open a Doodle canvas',
      prompt: 'Paste a canvas link',
      placeHolder: `${serverUrl()}/c/…`,
      validateInput: (value) => (canvasIdFrom(value) ? null : 'Not a Doodle canvas link'),
    })
    const id = input ? canvasIdFrom(input) : null
    if (!id) return
    const known = tree.list().find((canvas) => canvas.id === id)
    await panels.show({ id, name: known?.name ?? 'Doodle canvas' })
  })
  command('doodle.openInBrowser', (arg) => {
    const canvas = canvasOf(arg)
    if (canvas) void vscode.env.openExternal(vscode.Uri.parse(canvasUrl(canvas.id)))
  })
  command('doodle.openDoodle', () => vscode.env.openExternal(vscode.Uri.parse(serverUrl())))
  command('doodle.copyLink', async (arg) => {
    const canvas = canvasOf(arg)
    if (!canvas) return
    await vscode.env.clipboard.writeText(canvasUrl(canvas.id))
    void vscode.window.setStatusBarMessage('Doodle: link copied', 2500)
  })
  command('doodle.copyAgentPrompt', async (arg) => {
    const canvas = canvasOf(arg)
    if (!canvas) return
    await vscode.env.clipboard.writeText(agentPrompt(canvas))
    void vscode.window.showInformationMessage(
      'Doodle: a prompt naming this canvas is on your clipboard. Paste it into your agent and finish the sentence.',
    )
  })

  /* What the person has selected on the canvas in the focused Doodle tab. */
  const selectionOn = async (canvas: CanvasRef): Promise<Selection | undefined> => {
    const key = await auth.key()
    if (!key) return void vscode.window.showWarningMessage('Doodle: sign in first.')
    try {
      const selection = await callTool<Selection>(key, 'get_selection', { canvas_id: canvas.id })
      if (selectedFrames(selection).length) return selection
      void vscode.window.showInformationMessage('Doodle: select a frame or an element on the canvas first.')
    } catch (err) {
      void vscode.window.showErrorMessage(`Doodle: could not read the selection. ${(err as Error).message}`)
    }
    return undefined
  }

  command('doodle.sendSelection', async (arg) => {
    const canvas = canvasOf(arg)
    if (!canvas) return void vscode.window.showInformationMessage('Doodle: open a canvas first.')
    const selection = await selectionOn(canvas)
    const prompt = selection && selectionPrompt({ id: canvas.id, url: canvasUrl(canvas.id) }, selection)
    if (!prompt) return
    /* The editor's own chat takes the text and waits for the rest of the sentence. An editor without
       it (and an agent in a terminal) gets it by paste. */
    await vscode.env.clipboard.writeText(prompt)
    const chat = 'workbench.action.chat.open'
    if ((await vscode.commands.getCommands(true)).includes(chat)) {
      await vscode.commands.executeCommand(chat, { query: prompt, isPartialQuery: true })
      return
    }
    void vscode.window.showInformationMessage(
      'Doodle: your selection is on the clipboard. Paste it into your agent and say what you want.',
    )
  })

  command('doodle.openFrame', async (canvasId, frameId) => {
    const editor = vscode.window.activeTextEditor
    const link =
      typeof canvasId === 'string' && typeof frameId === 'string'
        ? { canvasId, frameId }
        : editor && frameLinksIn(editor.document.getText(), serverUrl())[0]
    if (!link)
      return void vscode.window.showInformationMessage(
        'Doodle: this file names no frame. Put the frame’s link in a comment, or ask your agent to.',
      )
    const known = tree.list().find((canvas) => canvas.id === link.canvasId)
    await panels.show(
      { id: link.canvasId, name: known?.name ?? 'Doodle canvas' },
      { frameId: link.frameId, column: vscode.ViewColumn.Beside },
    )
  })

  command('doodle.openMatchingCode', async (arg) => {
    const canvas = canvasOf(arg)
    if (!canvas) return void vscode.window.showInformationMessage('Doodle: open a canvas first.')
    const selection = await selectionOn(canvas)
    const frame = selection && selectedFrames(selection)[0]
    if (!frame) return
    const files = await filesOfFrame(frame.id)
    if (!files.length)
      return void vscode.window.showInformationMessage(
        `Doodle: no file in this workspace names "${frame.name}". Put the frame’s link in a comment in its code.`,
      )
    const file =
      files.length === 1
        ? files[0]
        : (
            await vscode.window.showQuickPick(
              files.map((uri) => ({ label: vscode.workspace.asRelativePath(uri), uri })),
              { title: `Code of "${frame.name}"` },
            )
          )?.uri
    if (file) await vscode.window.showTextDocument(file, { viewColumn: vscode.ViewColumn.Beside })
  })

  command('doodle.reloadCanvas', () => panels.reload())
  command('doodle.connectAgents', () => connectAgents(auth))

  context.subscriptions.push(
    log,
    status,
    vscode.window.registerUriHandler(auth),
    vscode.window.registerTreeDataProvider('doodle.canvases', tree),
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, panels),
    vscode.languages.registerCodeLensProvider({ scheme: 'file', pattern: CODE_FILES }, new FrameLenses()),
    vscode.lm.registerMcpServerDefinitionProvider('doodle.mcp', mcp),
    auth.onDidChange(() => {
      void sync()
      void panels.reloadAll()
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('doodle.serverUrl')) {
        panels.closeAll()
        auth.serverChanged()
      }
      if (event.affectsConfiguration('doodle.registerMcpServer')) mcp.refresh()
    }),
  )
  void sync()
}

export function deactivate(): void {}
