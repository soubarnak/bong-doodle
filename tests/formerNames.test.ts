import { describe, expect, it } from 'vitest'
import {
  AGENT_ROLES,
  mentionedRole,
  normalizePipeline,
  roleByAgentName,
  roleById,
  withoutMentions,
} from '../shared/agents'
import { currentAgentName } from '../shared/formerNames'

/* Canvases made before the rename hold the default agent's work, and people's mentions of it, under the
   product's former name. */
describe('the former name', () => {
  it('reads a stored agent name as the one that agent has now', () => {
    expect(currentAgentName('Doop')).toBe('Doodle')
    expect(currentAgentName('Doodle')).toBe('Doodle')
    expect(currentAgentName('Claude Code')).toBe('Claude Code')
    expect(currentAgentName(undefined)).toBeUndefined()
    expect(currentAgentName(null)).toBeNull()
  })

  it('finds the default agent by either name', () => {
    expect(roleByAgentName('Doop', AGENT_ROLES)?.name).toBe('Doodle')
    expect(roleByAgentName('doodle', AGENT_ROLES)?.name).toBe('Doodle')
  })

  it('finds the default agent by its former id, in a stored pipeline too', () => {
    expect(roleById('doop', AGENT_ROLES)?.id).toBe('doodle')
    expect(normalizePipeline(['doop', 'ux'], AGENT_ROLES)).toEqual(['doodle', 'ux'])
  })

  it.each(['@doop', '@Doop', '@doodle', '@Doodle'])('answers to %s in a comment', (mention) => {
    expect(mentionedRole(`${mention} make it blue`, AGENT_ROLES)?.name).toBe('Doodle')
    expect(withoutMentions(`${mention} hi`, AGENT_ROLES)).toBe(`${mention.slice(1)} hi`)
  })
})
