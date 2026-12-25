import type { KeyAccess } from '../../shared/agentKeyAccess.ts'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

/** A connection may ask for part of the tools: `/mcp?tools=design,review`. An agent chooses better
 *  among fewer, and some clients cap how many they take. The address without `tools` has them all,
 *  as it always did. */

const CORE = [
  'get_guide',
  'get_guidelines',
  'list_canvases',
  'create_canvas',
  'get_canvas',
  'get_frame',
  'get_frame_screenshot',
  'get_selection',
  'get_feedback',
  'set_status',
  'report_issue',
  'share_feedback',
]

const SETS: Record<string, string[]> = {
  design: [
    'create_frame',
    'set_frame_html',
    'append_frame_html',
    'edit_frame_html',
    'apply_edits',
    'update_frame',
    'delete_frame',
    'check_frame',
    'inspect_frame',
    'get_tokens',
    'create_tokens',
    'set_tokens',
    'list_components',
    'get_component',
    'create_components',
    'insert_instance',
    'update_instances',
    'search_inspiration',
    'search_images',
    'search_icons',
    'search_logos',
    'generate_image',
    'upload_asset',
    'upload_font',
    'import_webpage',
    'view_website',
    'list_frame_versions',
    'restore_frame_version',
  ],
  components: [
    'list_components',
    'get_component',
    'get_component_preview',
    'create_component',
    'create_components',
    'update_component',
    'delete_component',
    'insert_instance',
    'update_instances',
    'import_component',
    'sync_component',
    'publish_library',
    'get_tokens',
    'create_tokens',
    'set_tokens',
    'set_token_themes',
    'list_storybook_components',
    'import_storybook',
    'sync_storybook',
  ],
  review: [
    'get_comments',
    'reply_to_comment',
    'resolve_comment',
    'wait_for_feedback',
    'get_changes_since',
    'set_frame_approval',
    'check_frame',
    'inspect_frame',
    'list_frame_versions',
  ],
  code: [
    'export_code',
    'export_frame',
    'export_layer',
    'compare_with_code',
    'get_changes_since',
    'wait_for_feedback',
    'inspect_frame',
    'get_tokens',
    'list_components',
    'get_component',
    'upload_asset',
  ],
  '3d': [
    'create_frame',
    'set_frame_html',
    'append_frame_html',
    'edit_frame_html',
    'apply_edits',
    'update_frame',
    'check_frame',
    'list_backgrounds',
    'upload_asset',
    'generate_image',
  ],
}

/** What `?tools=` asked for: nothing for all of them, an error naming the sets when it names one
 *  there is not. */
export function askedToolSets(query: unknown): { sets?: string[] } | { error: string } {
  const asked = (Array.isArray(query) ? query : [query])
    .filter((value): value is string => typeof value === 'string')
    .flatMap((value) => value.toLowerCase().split(','))
    .map((name) => name.trim())
    .filter(Boolean)
  if (!asked.length || asked.includes('all')) return {}
  const unknown = asked.filter((name) => !(name in SETS))
  if (unknown.length)
    return {
      error: `Unknown tool set ${unknown.join(', ')}. Use any of ${Object.keys(SETS).join(', ')}, or leave tools out.`,
    }
  return { sets: asked }
}

/** Every tool registered from here on that `keep` turns down is left out. */
function keepTools(server: McpServer, keep: (name: string, readOnly: boolean) => boolean): void {
  const register = server.registerTool.bind(server) as (...args: unknown[]) => ReturnType<McpServer['registerTool']>
  server.registerTool = ((name: string, ...rest: unknown[]) => {
    const tool = register(name, ...rest)
    if (!keep(name, tool.annotations?.readOnlyHint === true)) tool.remove()
    return tool
  }) as McpServer['registerTool']
}

/** Leaves out every tool that none of these sets has. */
export function onlyToolSets(server: McpServer, sets: readonly string[]): void {
  const wanted = new Set([...CORE, ...sets.flatMap((name) => SETS[name] ?? [])])
  keepTools(server, (name) => wanted.has(name))
}

/** Leaves out what an agent key may not do: a tool that is not there cannot be called. */
export function limitTools(server: McpServer, access: Exclude<KeyAccess, 'full'>): void {
  keepTools(server, (name, readOnly) => (access === 'read' ? readOnly : !name.startsWith('delete_')))
}

/** Ends the server's instructions, so an agent knows why a tool they name is missing. */
export const ACCESS_NOTE: Record<KeyAccess, string> = {
  full: '',
  'no-delete': '\nThis key cannot delete.',
  read: '\nThis key can only read.',
}
