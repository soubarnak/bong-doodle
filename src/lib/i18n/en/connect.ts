/** Connect AI: the agent picker, each agent's setup steps, and the desktop Codex hand-off. */
export const connect = {
  blurbClaudeCode: 'Connect from your terminal',
  blurbClaude: 'Add Doodle to Claude',
  blurbChatgpt: 'Connect in your browser',
  blurbCodex: 'ChatGPT desktop and Codex CLI',
  blurbVibe: 'Vibe CLI and Vibe Desktop',
  blurbCursor: 'Add Doodle to Cursor',
  otherClientName: 'Other MCP client',
  headlessName: 'Headless agent or server',
  blurbHeadless: 'n8n, Mastra, CI and scripts, with an agent key',
  blurbOtherClient: 'Use a manual connection',

  chooseTitle: 'Choose your agent',
  chooseLede:
    'Let an agent you already use work on this canvas via MCP. Choose yours to see its connection instructions.',

  pointAtTitle: 'Point it at this canvas',
  pointAtWithPrompt: 'Paste this as your first message. Everything else the agent needs comes from the server.',
  pointAtNoPrompt: 'Open a canvas and tell the agent to work on it. Everything else it needs comes from the server.',
  approveSignInTitle: 'Approve the sign-in',

  claudeCodeLede: 'Three steps, about a minute. Claude Code then designs on this canvas as you.',
  claudeCodeAddTitle: 'Add Doodle as an MCP server',
  claudeCodeAddBefore: 'Run this once in any terminal. It registers the ',
  claudeCodeAddAfter: ' server for every project.',
  claudeCodeSignInTitle: 'Sign in from Claude Code',
  claudeCodeSignInBefore: 'Inside Claude Code type ',
  claudeCodeSignInPick: ', pick ',
  claudeCodeSignInThen: ', then ',
  claudeCodeSignInAfter: '. A browser tab opens so you can approve the connection.',

  claudeDesktopLede: 'Add Doodle from the desktop app, confirm in Claude, and start designing together.',
  claudeDesktopAddTitle: 'Add Doodle to Claude Desktop',
  claudeDesktopAddBody:
    'Click Add to Claude in the Doodle desktop app, then confirm the installation in Claude. Your Doodle server address is filled in for you.',
  claudeDesktopConnectTitle: 'Connect your Doodle account',
  claudeDesktopConnectBody:
    'Enable the extension in Claude. Sign in to Doodle in the browser that opens and approve the connection.',
  claudeDesktopPointWithPrompt:
    'Start a new Claude chat, enable Doodle in the tools menu, and send this as your first message.',
  claudeDesktopPointNoPrompt:
    'Start a new Claude chat, enable Doodle in the tools menu, and tell it which canvas to work on.',

  claudePublicLede: 'Claude’s online connector needs a publicly reachable HTTPS server.',
  claudeLocalTitle: 'Use the desktop connection for this server',
  claudeLocalBody:
    'This Doodle address is local or uses HTTP. Choose Desktop app above to connect from your computer, or open Doodle at its public HTTPS address.',

  claudeWebLede: 'Add Doodle to your Claude account, approve the connection, and start designing. No download needed.',
  claudeWebAddTitle: 'Add Doodle to Claude',
  claudeWebAddBody:
    'Open Claude with Doodle’s name and server address already filled in. Review the details and add the connector.',
  addToClaude: 'Add to Claude',
  claudeWebApproveBody: 'Click Connect on the new connector. A browser tab opens so you can approve the connection.',
  claudeWebPointWithPrompt: 'In a new chat enable Doodle under the tools menu and send this as your first message.',
  claudeWebPointNoPrompt: 'In a new chat enable Doodle under the tools menu and tell it which canvas to work on.',

  chatgptPublicLede: 'ChatGPT needs a public HTTPS address or a secure tunnel to reach this Doodle server.',
  chatgptReachTitle: 'Make your Doodle server reachable',
  chatgptReachBody:
    'ChatGPT cannot reach this address directly. Open your public HTTPS Doodle address and start this connection there, or configure an OpenAI Secure MCP Tunnel for this server.',
  chatgptGuide: 'View ChatGPT setup guide',

  chatgptLede: 'No download. Open ChatGPT, paste the server address below, and approve the Doodle connection.',
  chatgptOpenTitle: 'Open ChatGPT plugins',
  chatgptOpenBefore: 'Click the ',
  chatgptOpenMiddle: ' button on the Plugins page, then ',
  chatgptOpenAfter: '. Your account or workspace must allow custom servers.',
  chatgptOpenButton: 'Open ChatGPT setup',
  chatgptAddTitle: 'Add Doodle and sign in',
  chatgptAddBefore: 'Name it ',
  chatgptAddDescribe: ', describe it as a design canvas, and paste this as the MCP server URL. Choose ',
  chatgptAddReview: ', review the permissions, then select ',
  chatgptAddAfter: '. Sign in to Doodle when prompted and install the resulting plugin.',
  chatgptPointWithPrompt: 'Start a new chat, type @ and select Doodle, then send this as your first message.',
  chatgptPointNoPrompt: 'Start a new chat, type @ and select Doodle, then tell it which canvas to work on.',

  codexLede: 'Add Doodle from the desktop app, sign in, and start designing with Codex.',
  codexAddTitle: 'Add Doodle to Codex',
  codexAddBody:
    'Doodle Desktop configures Codex for you. This works with Codex CLI and the Codex tab in the ChatGPT desktop app.',
  codexSignInTitle: 'Sign in from Codex',
  codexSignInBody:
    'Open a new Codex chat. If Doodle needs authentication, sign in from its MCP settings. For Codex CLI, run the command below and approve the connection in your browser.',

  vibeLede: 'Add Doodle from the desktop app, sign in, and start designing with Vibe.',
  vibeAddTitle: 'Add Doodle to Vibe',
  vibeAddBody:
    'Doodle Desktop configures Vibe for you. This works with the Vibe CLI and Vibe Desktop, which share one configuration.',
  vibeSignInTitle: 'Sign in from Vibe',
  vibeSignInBody:
    'Adding the server opens your browser to approve the connection. In a Vibe session, run the command below if Doodle asks you to sign in again.',

  cursorLede: 'Add Doodle to Cursor, sign in, and start designing together.',
  cursorAddTitle: 'Add Doodle to Cursor',
  cursorAddBody: 'Open Cursor and review the server connection. No file download needed.',
  cursorApproveBody:
    'Enable the Doodle server in Cursor and complete its browser sign-in. Your agent can then work on the canvases you can access.',
  cursorPointWithPrompt: 'Open the Agent chat and send this as your first message.',
  cursorPointNoPrompt: 'Open the Agent chat and tell it which canvas to work on.',

  mcpLede: 'Doodle is a streamable-HTTP MCP server with OAuth. Any client that supports that can design here.',
  mcpConfigTitle: "Add this server to your client's MCP config",
  mcpConfigBefore: 'Windsurf, Zed, Cline and VS Code all read a JSON file like this. Paste the ',
  mcpConfigAfter: ' entry into it.',
  mcpApproveBody:
    'The first time your client connects, a browser tab opens to authorize it. The agent then works as you, and its edits are attributed to you.',

  connectAgentTitle: 'Connect {name}',
  claudeMethodAria: 'Claude connection method',
  desktopApp: 'Desktop app',
  connectOnline: 'Connect online',
  connectionHelp: 'Connection help',
  helpBefore: 'If Claude asks you to sign in first, return here and click Add to Claude again. You can also use ',
  helpAfter: ' in Claude with this address:',
  mcpMethodAria: 'How the client signs in',
  mcpBrowser: 'Sign in with a browser',
  mcpAgentKey: 'Agent key (headless)',
  agentKeyLede:
    'For agents that run without a person at a browser. The key acts as you, on the canvases you can reach.',
  agentKeyCreateTitle: 'Create an agent key',
  agentKeyCreateBody:
    'Name it after the agent that will use it. Copy the key when it appears: it is shown only once, and you can revoke it there at any time.',
  agentKeyOpen: 'Open Settings → Agent keys',
  agentKeySendTitle: 'Send it with every request',
  agentKeySendBody:
    'Add the server with your key as a bearer header, replacing dpk_… with it. n8n’s MCP Client node, Mastra’s MCPClient and most MCP SDKs take headers like this.',
  done: 'Done',

  arrived: '{name} is here — it worked',
  listening: 'listening for {name}…',
  yourAgent: 'your agent',

  codexSetupTitle: 'Open the matching Doodle server',
  codexSetupBody:
    'This setup link is for a different Doodle server or is incomplete. Open Connect AI in the desktop app for that server, or use the manual Codex setup in your browser.',
  vibeSetupTitle: 'Open the matching Doodle server',
  vibeSetupBody:
    'This setup link is for a different Doodle server or is incomplete. Open Connect AI in the desktop app for that server, or use the manual Vibe setup in your browser.',
  backToDoodle: 'Back to Doodle',

  blurbAntigravity: 'Google’s agent app, editor and terminal',
  blurbVscode: 'Copilot’s agent mode in VS Code',
  blurbEditor: 'Add Doodle to your editor',
  agentLede: 'Add Doodle to {name}, sign in once, and design together.',
  agentAddTitle: 'Add Doodle to {name}',
  agentAddBody: 'Nothing else in its settings changes.',
  agentAdd: 'Add to {name}',
  agentAdding: 'Adding Doodle…',
  agentAdded: 'Added to {name}',
  agentConfigured: 'Doodle is set up. Start {name} again so it finds Doodle.',
  agentNotFound:
    '{name} wasn’t found on this computer. You can still add Doodle now, and it will be ready once {name} is installed.',
  agentPasteFile: 'Add this to {file}. Create the file if it isn’t there.',
  agentPasteVscode: 'Run “MCP: Open User Configuration” from the command palette and add this.',
  agentPasteTrae: 'Open Settings → MCP, choose Add Manually, and paste this.',
  agentSignInItself: '{name} opens a browser tab the first time it uses Doodle. Approve the connection there.',
  agentSignInCommand: 'Run this in {name}. A browser tab opens so you can approve the connection.',

  testButton: 'Test connection',
  testAgain: 'Test again',
  testing: 'Testing…',
  testPassed: 'Everything an agent needs is working.',
  testAddress: 'Server address',
  testAddressFix:
    'The server gives agents the address {address}, not this one. Let your proxy pass the Host and X-Forwarded-Proto headers to Doodle.',
  testAddressBlocked: 'Agents can’t read how to sign in. Let your proxy pass /.well-known through to Doodle.',
  testSignIn: 'Agent signed in',
  testSignInFix: 'No agent is signed in yet. Finish the sign-in step above, then test again.',
  testCanvases: 'Canvases',
  testCanvasesFound: { one: '{count} canvas', other: '{count} canvases' },
  testCanvasesFix: 'Doodle couldn’t list your canvases. Reload this page and test again.',
  testPreview: 'Preview of a frame',
  testPreviewSkipped: 'You have no frames yet, so there was nothing to draw.',
  testPreviewFix: 'Doodle couldn’t draw “{detail}”. Restart the server so its browser starts again.',
  testCard: 'Preview card in chat',
  testCardFix: 'The preview card didn’t load. Update the server to the newest version.',
  testFailed: 'The test couldn’t run. Check that you’re online and signed in, then try again.',
} as const
