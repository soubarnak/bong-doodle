import { isFileAgent, type FileAgentId } from '../../shared/agentSetup'

type AgentBridge = {
  /** the agents the desktop shell can set up, and whether each is installed on this computer */
  __DOODLE_AGENT_SETUP__?: Record<string, boolean>
  __TAURI__?: { core?: { invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown> } }
}

const bridge = globalThis as AgentBridge

/** The desktop app can write this agent's settings for the person. */
export const canSetUpAgent = (id: string): id is FileAgentId =>
  isFileAgent(id) && bridge.__DOODLE_AGENT_SETUP__?.[id] !== undefined && !!bridge.__TAURI__?.core

/** The agent's app was found on this computer. */
export const agentInstalled = (id: string): boolean => bridge.__DOODLE_AGENT_SETUP__?.[id] === true

/** The native command takes the server's address from its own window, so a page can only name the agent. */
export async function setUpAgent(id: FileAgentId): Promise<void> {
  await bridge.__TAURI__!.core!.invoke('agent_add_mcp', { agent: id })
}
