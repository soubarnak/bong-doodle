import { FREE_UPLOAD_BYTES } from '../shared/billing.ts'
import type { FontScope } from '../shared/fonts.ts'
import { billingEnabled } from './billing.ts'
import { env } from './env.ts'
import { store } from './store.ts'
import { getWorkspace, isActive, planFor } from './workspaces.ts'

/**
 * What the Pro plan adds beyond a shared workspace: bigger uploads and an
 * unlimited font library. Pro is a workspace subscription, so a perk applies
 * where the work happens in a paid workspace, and to anyone who belongs to
 * one, on their personal canvases too. A server without billing gives
 * everyone everything, as it does workspaces.
 */

/** Whether a person is on Pro: a member of a live paid workspace. */
function isProUser(userId: string | undefined): boolean {
  if (!billingEnabled()) return true
  return !!userId && planFor(userId) === 'team'
}

function isProWorkspace(workspaceId: string | null | undefined): boolean {
  if (!workspaceId) return false
  const workspace = getWorkspace(workspaceId)
  return !!workspace && isActive(workspace)
}

const MB = 1024 * 1024

/** The largest file this server takes (UPLOAD_MAX_MB): everyone's cap, or Pro's where there are plans. */
export const maxUploadBytes = () => env.UPLOAD_MAX_MB * MB

/** The largest file a person may upload to a canvas. */
function uploadLimit(input: { canvasId?: string; userId?: string }): number {
  if (isProUser(input.userId)) return maxUploadBytes()
  const canvas = input.canvasId ? store.getCanvas(input.canvasId) : undefined
  return isProWorkspace(canvas?.workspaceId) ? maxUploadBytes() : FREE_UPLOAD_BYTES
}

/** Whether a font library may grow past the Free plan's families. */
export function unlimitedFonts(scope: FontScope, userId: string): boolean {
  if (!billingEnabled()) return true
  return 'workspaceId' in scope ? isProWorkspace(scope.workspaceId) : isProUser(userId)
}

/** What follows a Free limit in a refusal: what Pro allows. */
function proNote(limit: number): string {
  return limit < maxUploadBytes() ? ` on the Free plan; Pro uploads up to ${env.UPLOAD_MAX_MB} MB` : ''
}

/** The cap createAsset applies to one person's upload, and its refusals:
 *  `message` for a file of known size, `exceeded` for a stream cut short. */
export function uploadCap(input: { canvasId?: string; userId?: string }) {
  const bytes = uploadLimit(input)
  return {
    bytes,
    message: (size: number) => `file is ${(size / MB).toFixed(1)} MB — the limit is ${bytes / MB} MB${proNote(bytes)}`,
    exceeded: `file exceeds the ${bytes / MB} MB limit${proNote(bytes)}`,
  }
}

/** The upload limits as an agent reads them in the guide and the tools. */
export function uploadLimits(): string {
  const most = `${env.UPLOAD_MAX_MB} MB`
  return billingEnabled() ? `max ${FREE_UPLOAD_BYTES / MB} MB on Free, ${most} on Pro` : `max ${most}`
}
