/** What Connect AI's "Test connection" checks, in the order an agent meets them. */
export type ConnectionCheckId = 'address' | 'signIn' | 'canvases' | 'preview' | 'card'

export interface ConnectionCheck {
  id: ConnectionCheckId
  /** `skipped`: there was nothing to try it on, such as no frame to draw */
  state: 'passed' | 'failed' | 'skipped'
  /** what was found: an agent's name, a count, or the server's own error */
  detail?: string
}

/** The server's half: everything but `address`, which only the browser can judge. */
export interface ConnectionTest {
  checks: ConnectionCheck[]
}
