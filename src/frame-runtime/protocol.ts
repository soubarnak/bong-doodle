/* What the editor and a frame's runtime say to each other: every `doodle:*`
   message, in both directions, with the fields it carries. Both sides
   compile against these maps (src/lib/frameBridge.ts sends and listens for
   the editor, commands.ts and the other runtime modules answer), so a
   misspelt name or a renamed field is a type error on the side that got it
   wrong, not a reply that is quietly undefined.

   - FrameRequests: the editor asks, the runtime answers `doodle:<name>-result`
     with the request's reqId (frameBridge's `askFrameWindow`).
   - FrameCommands: the editor tells the runtime, nothing comes back.
   - FrameEvents: the runtime tells the editor on its own.
   - RuntimePortMessage: keys, wheels, saves and a mouse's side buttons, which travel over the
     private port (channel.ts), never as window messages.

   Types only: nothing here is in the runtime's bundle. */

import type { Interaction, SideButtonStep } from '../../shared/prototype'
import type {
  ElementInfo,
  ElementMeasure,
  FrameFill,
  GeometryEdit,
  InspectedLayer,
  LayoutDrop,
  PanelEditPhase,
  PickedLayerEdit,
  PlacementOrigin,
  ScannedHotspot,
  StylePatch,
} from '../lib/frameBridge'
import type { DropTarget, FlowPlacement } from '../lib/layers'
import type { TextFormatCommand, TextFormatState } from '../lib/richText'
import type { DrawingHit, HitInfo, HoverHit } from './hit'
import type { ImageCropQuery, ImageCropTarget } from './images'
import type { MissingPart } from './missing'
import type { PathInfo, PathQuery } from './paths'
import type { Rect, Size } from './types'

/** a message with nothing besides its type */
type NoFields = Record<never, never>

/** the editor's layers picked in this frame, one selector or a multi-pick's
 *  list, which tell the runtime how deep in its groups a point lands */
type Picked = { selected?: string | string[] }

/** a request's id, echoed by its reply: frameBridge numbers its own, the prototype player names some */
export type ReqId = number | string

export interface FrameRequests {
  /** the element summary the Design panel shows */
  'doodle:inspect': { send: { selector: string }; reply: { info: ElementInfo | null } }
  /** the frame's own fill: what its root paints */
  'doodle:root-fill': { send: NoFields; reply: { fill: FrameFill | null } }
  /** computed values, a text run's own where asked (what ⌥⌘C copies) */
  'doodle:computed': {
    send: { selector: string; properties: string[]; fromTextRun: boolean }
    reply: { values: Record<string, string> | null }
  }
  /** every pending save sent; answered over the private port, after those saves */
  'doodle:settle': { send: NoFields; reply: NoFields }
  /** Read the cascade without modifying the live layer or scheduling a save. */
  'doodle:style-priority': {
    send: { selector: string; instanceId: string; part: string; name: string; value: string }
    reply: { important: boolean | null }
  }
  'doodle:part-preview': {
    send: { targets: PickedLayerEdit[]; phase: Exclude<PanelEditPhase, 'read'> }
    reply: { info?: ElementInfo | null; patches?: StylePatch[] }
  }
  'doodle:style': {
    send: { selector: string; styles: StylePatch; uniformText: boolean }
    reply: { ok: boolean; info: ElementInfo | null }
  }
  'doodle:replace-image': {
    send: { selector: string; image: NonNullable<ElementInfo['image']>; url: string }
    reply: { ok: boolean; info: ElementInfo | null }
  }
  'doodle:nudge': { send: { selectors: string[]; dx: number; dy: number }; reply: { ok: boolean } }
  /** a Design panel edit across every picked layer, read back per layer except on begin and preview */
  'doodle:design-selection': {
    send: { targets: PickedLayerEdit[]; phase: PanelEditPhase }
    reply: { layers?: InspectedLayer[] }
  }
  'doodle:geometry': {
    send: { selector: string; edit: GeometryEdit }
    reply: { ok: boolean; info: ElementInfo | null }
  }
  /** a scrub previewed locally, then saved once or put back */
  'doodle:style-gesture': {
    send: { selector: string; phase: 'begin' | 'commit' | 'cancel'; followers: string[] }
    reply: { info: ElementInfo | null }
  }
  /** show this document; `basis` is the edit a document built from one of the runtime's own was made from.
   *  `stale`: a script that already ran here changed, so only a fresh frame document can show it */
  'doodle:html': { send: { html: string; basis?: number }; reply: { outdated?: true; stale?: true } }
  /** with `selectors`, whole layers (answered with their selectors afterwards); without, the edited text's selection */
  'doodle:text-format': {
    send: { command: TextFormatCommand; selectors?: string[] }
    reply: { selectors: string[] | null }
  }
  /** a wheel over a cover laid on the frame: the document scrolls as if it had it */
  'doodle:scroll-by': { send: { dx: number; dy: number }; reply: NoFields }
  /** the Layers panel's rename; `elementId` stamps the id the saved document gave it, null takes it off */
  'doodle:rename': {
    send: { selector: string; name: string | null; elementId?: string | null }
    reply: { ok: boolean }
  }
  'doodle:visibility': { send: { selector: string; hidden: boolean }; reply: { ok: boolean } }
  'doodle:lock': { send: { selector: string; locked: boolean }; reply: { ok: boolean } }
  /** what a click at (x, y) picks; `grouped` picks a group as a whole */
  'doodle:probe': { send: { x: number; y: number; grouped?: boolean } & Picked; reply: { hit: HitInfo | null } }
  'doodle:link-hit': { send: { x: number; y: number }; reply: { href: string | null } }
  /** a double-click: the layer one level into a picked group */
  'doodle:enter-group': { send: { x: number; y: number } & Picked; reply: { hit: HitInfo | null } }
  'doodle:context-hit': { send: { x: number; y: number } & Picked; reply: { hit: HitInfo | null } }
  'doodle:drawing-hit': {
    send: { x: number; y: number; standalone?: boolean } & Picked
    reply: { hit: DrawingHit | null }
  }
  'doodle:move-hit': { send: { x: number; y: number } & Picked; reply: { hit: HitInfo | null } }
  'doodle:placement-origin': { send: NoFields; reply: { origin: PlacementOrigin } }
  'doodle:layer-placement': { send: { selector: string; target: DropTarget }; reply: { styles: FlowPlacement | null } }
  /** where a drop at (x, y) puts the layer; `at` is where a drag draws its copy */
  'doodle:move-target': {
    send: { selector: string; x: number; y: number; at?: Rect }
    reply: { result: { free: boolean; drop: LayoutDrop | null } }
  }
  /** the editable path at a selector, or under a point */
  'doodle:path': { send: PathQuery; reply: { hit: PathInfo | null } }
  /** the path editor draws its own copy: the original stays laid out, unpainted (null: painted again) */
  'doodle:path-editing': { send: { selector: string | null }; reply: NoFields }
  /** the image crop target at a selector or under a double-click point */
  'doodle:image-crop-target': { send: ImageCropQuery; reply: { hit: ImageCropTarget | null } }
  /** the crop editor draws its own copy: hide the underlying image/background while cropping */
  'doodle:crop-editing': { send: { selector: string | null; kind?: 'img' | 'background' }; reply: NoFields }
  'doodle:drawing-moving': { send: { selector: string | null }; reply: NoFields }
  /** `text`: the Text tool's hover, text layers only */
  'doodle:hover': { send: { x: number; y: number; text?: boolean } & Picked; reply: { hit: HoverHit | null } }
  'doodle:measure': {
    send: { selector: string; x: number; y: number; selected: string[] }
    reply: { measure: ElementMeasure | null }
  }
  /** the element behind a selector, as a click on it would pick it */
  'doodle:select': { send: { selector: string }; reply: { hit: HitInfo | null } }
  /** where a selector's element is now: comment pins, outlines of a pick */
  'doodle:locate': {
    send: { selector: string }
    reply: { selector: string; rect: Rect | null; sizable: boolean; rotation: number; box: Size | null }
  }
  /** the live document with what an image export needs captured in; null when it could not be read */
  'doodle:snapshot': { send: NoFields; reply: { html: string | null } }
  /** two current animation frames after the editor stopped moving the camera */
  'doodle:zoom-ready': { send: { since: number; timeout: number }; reply: NoFields }
  /** the prototype player's switch; answered once it has taken */
  'doodle:proto': { send: { on: boolean; hints?: boolean }; reply: { on: boolean } }
  /** a key offered to the screen's own key interactions */
  'doodle:proto-key': { send: { key: string }; reply: { handled: boolean } }
  'doodle:proto-scan': { send: NoFields; reply: { items: ScannedHotspot[] } }
}

interface FrameCommands {
  /** carries the private port (channel.ts) in its transfer list */
  'doodle:runtime-port': NoFields
  /** ⌘Y: draw the document as outlines */
  'doodle:outlines': { on: boolean }
  /** the canvas zooms: hold the design's animations still (hold.ts) */
  'doodle:hold': { on: boolean }
  /** nobody can see the frame: its loops, videos and drawing scripts stand by (hold.ts) */
  'doodle:unseen': { on: boolean }
  /** swap the frame's 3D scenes for their last picture, or start them again in a fresh document (drawing.ts) */
  'doodle:rest': { on: boolean }
  /** the pointer, wheel and keys are the design's (interact.ts) */
  'doodle:interact': { on: boolean }
  /** the margin the iframe grew by, which the body is inset by */
  'doodle:bleed': { px: number }
  /** the canvas tool's cursor, worn over the document */
  'doodle:cursor': { cursor: string }
  /** text editing on or off; on at a point starts there with its text selected */
  /** `caret`: put the caret at the point rather than select the whole text */
  'doodle:edit': { on: boolean; x?: number; y?: number; caret?: boolean; protectInstances?: boolean }
  /** a ⌘-clicked #link: scroll to the element it names */
  'doodle:anchor': { id: string }
  /** the player's missed click: flash where the hotspots are */
  'doodle:proto-hotspots': NoFields
  'doodle:proto-track-anchor': { anchorId: number; overlayKey: number } | { anchorId: null }
  /** session replay inside the frame (replay.ts) */
  'doodle:replay': { generation: number; options: Record<string, unknown> | null; url: string; snapshot: boolean }
}

interface FrameEvents {
  /** the runtime runs; the editor answers with the private port */
  'doodle:frame-ready': NoFields
  /** the document's look changed outside a render: what was measured is stale */
  'doodle:frame-updated': NoFields
  /** a design script did not load (`detail`: its address, empty for a module's import) or threw (`detail`: the message) */
  'doodle:script-problem': { kind: 'load' | 'error'; detail: string }
  /** the pictures and fonts the design asks for that never came, all of them each time (missing.ts) */
  'doodle:missing': { missing: MissingPart[] }
  /** the document animates: a zoom holds it still (hold.ts) */
  'doodle:animates': NoFields
  /** the design draws in a loop or plays a video, with this many live 3D scenes (drawing.ts) */
  'doodle:draws': { scenes: number }
  /** the selected run inside an edited element changed */
  'doodle:text-selection': NoFields
  /** which formats the edited text's selection wears */
  'doodle:text-state': { state: TextFormatState }
  /** the element being edited, or null */
  'doodle:active': { hit: HitInfo | null }
  /** Escape while editing text */
  'doodle:edit-esc': NoFields
  /** Escape the document did not take */
  'doodle:esc': NoFields
  /** a right-click in the document, in design px */
  'doodle:context-menu': { x: number; y: number }
  /** the margin the document wants drawn outside its box */
  'doodle:bleed-want': { px: number }
  /** a prototype trigger fired; `press` reverts on release */
  'doodle:proto-action': { interaction: Interaction; press: boolean; rect: Rect; anchorId?: number }
  'doodle:proto-anchor': { overlayKey: number; rect: Rect }
  'doodle:proto-release': NoFields
  /** a wheel no box of a playing screen could take, in px: the player's to scroll */
  'doodle:proto-wheel': { deltaX: number; deltaY: number }
}

/** Messages of a map, each `{ type, ...fields }`, with whatever else every one carries. */
type MessagesOf<Map, Fields, Extra = NoFields> = {
  [K in keyof Map]: { type: K } & Extra & Fields[K & keyof Fields]
}[keyof Map]

type Sends = { [K in keyof FrameRequests]: FrameRequests[K]['send'] }
type Replies = { [K in keyof FrameRequests as `${K}-result`]: FrameRequests[K]['reply'] }

export type FrameRequestType = keyof FrameRequests

/** what the editor posts to a frame's window */
export type EditorMessage =
  | MessagesOf<FrameRequests, Sends, { reqId?: ReqId }>
  | MessagesOf<FrameCommands, FrameCommands>

/** what a frame's runtime posts to the editor's window */
export type FrameMessage = MessagesOf<Replies, Replies, { reqId?: ReqId }> | MessagesOf<FrameEvents, FrameEvents>

export type EditorMessageOf<T extends EditorMessage['type']> = Extract<EditorMessage, { type: T }>
type FrameMessageOf<T extends FrameMessage['type']> = Extract<FrameMessage, { type: T }>

/** a request's reply, as the editor receives it */
export type FrameReply<K extends FrameRequestType> = FrameMessageOf<`${K}-result`>

/** a key the runtime relays from its own document */
interface KeyRelay {
  event: 'keydown' | 'keyup'
  key: string
  code: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  repeat: boolean
}

/** a wheel the runtime relays while its text is edited, in design px */
interface WheelRelay {
  event: 'wheel'
  x: number
  y: number
  deltaX: number
  deltaY: number
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/** what travels over the private port */
export type RuntimePortMessage =
  | KeyRelay
  | WheelRelay
  | { event: 'edit-click' }
  /** the edited document; `edit` counts the runtime's edits, `discrete` keeps it out of a typing run */
  | { event: 'edited'; html: string; discrete?: boolean; edit?: number }
  /** a mouse's Back or Forward button let go over a playing screen: the player's step, not the browser's */
  | { event: 'prototype-fullscreen' }
  | { event: 'side-button'; direction: SideButtonStep }
  /** `doodle:settle` answered, after the saves it waited for */
  | { event: 'settled'; reqId: ReqId | undefined }
  /** the design's scripts changed under it: this document cannot show it, and a fresh one is needed */
  | { event: 'stale' }
