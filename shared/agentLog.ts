/** The tools whose calls are kept for the person whose agent made them: what cannot simply be drawn over. */
export const LOGGED_TOOLS = {
  delete_canvas: 'delete',
  delete_component: 'delete',
  delete_folder: 'delete',
  delete_frame: 'delete',
  delete_webhook: 'delete',
  restore_component: 'restore',
  restore_component_version: 'restore',
  restore_frame_version: 'restore',
  set_frame_approval: 'approve',
  create_webhook: 'share',
  publish_library: 'share',
  update_library_everywhere: 'share',
} as const
export type LoggedTool = keyof typeof LOGGED_TOOLS

export const isLoggedTool = (name: string): name is LoggedTool => Object.hasOwn(LOGGED_TOOLS, name)

export interface AgentLogEntry {
  id: string
  tool: string
  /** the name the agent signed with, else its app's */
  agent: string
  canvasId: string | null
  canvasName: string | null
  /** what it was done to, by name: a frame, a component, a folder */
  subject: string | null
  /** the status an approval set */
  detail: string | null
  at: number
}
