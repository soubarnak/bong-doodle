/**
 * Every `data-doodle-*` attribute Doodle writes or reads, in one place. Most of them sit in a frame's
 * stored HTML: a persisted contract that comments, element links, components, prototypes, locks and
 * drawings hang on, and that agents are told to keep when they rewrite markup. A misspelt copy
 * matches nothing and fails silently, so code names an attribute through `DOODLE_ATTR`, never as a
 * string. Each key is the attribute's name after `data-doodle-`, in camelCase.
 *
 * Spelled out on purpose elsewhere: tests (they check the stored format on their own), prose for
 * agents and people (tool descriptions, guides, error messages), `public/doodle-sync.js` (shipped
 * unbundled) and functions serialized into a browser page (`page.evaluate`), which cannot import.
 */
export const DOODLE_ATTR = {
  /* --- elements and layers --- */
  /** an element's stable id (6 lowercase letters or digits): what comments and element links point at */
  id: 'data-doodle-id',
  /** a layer's name as the Layers panel shows it */
  name: 'data-doodle-name',
  /** a locked layer: the stage will not hover, pick or edit it or anything inside it */
  locked: 'data-doodle-locked',
  /** a layer hidden with the Layers panel's eye, switched off with an inline display */
  hidden: 'data-doodle-hidden',
  /** the inline display a hidden layer had (with ` !important` when it had it), put back on show */
  display: 'data-doodle-display',

  /* --- drawing and text --- */
  /** a drawn layer and its kind: `group`, `path`, `text`, `image`, `svg` or a shape tool's name */
  drawing: 'data-doodle-drawing',
  /** on `<body>`: a standalone element, a drawing on the canvas with no frame around it */
  canvasElement: 'data-doodle-canvas-element',
  /** a paragraph edited as one text layer */
  text: 'data-doodle-text',
  /** a styled run being inserted while a text edit restyles a selection; never saved */
  run: 'data-doodle-run',
  /** the hidden `<svg>` that holds an imported file's gradients, clips and masks: no layer of its own */
  defs: 'data-doodle-defs',

  /* --- components (.context/specs/components.md) --- */
  /** a component's main */
  component: 'data-doodle-component',
  /** an instance's root, naming its component */
  instance: 'data-doodle-instance',
  /** on an instance: the component revision its markup was last rendered from */
  rev: 'data-doodle-rev',
  /** on an instance: its prop values, as JSON */
  props: 'data-doodle-props',
  /** On a nested override, the names in props that still follow the parent. */
  inherited: 'data-doodle-inherited',
  /** on an instance: its per-part overrides, as JSON */
  overrides: 'data-doodle-overrides',
  /** a template element's stable key: what an override is pinned to */
  part: 'data-doodle-part',
  /** a template element whose children each instance supplies */
  slot: 'data-doodle-slot',
  /** on a `<template slot>` of a stored reference: the part key of the slot it fills, which stays
   *  the slot's when it is renamed */
  slotKey: 'data-doodle-slot-key',
  /** on a slot: the components suggested for it, comma-separated */
  slotSuggest: 'data-doodle-slot-suggest',
  /** `label` binds the text; `href:link,--accent:accent,style.color:ink` bind attributes and styles */
  prop: 'data-doodle-prop',
  /** `showIcon`, `!showIcon`, `tone=ghost` or `tone!=ghost`: the element exists only when this holds */
  if: 'data-doodle-if',
  /** a `<doodle-use>` that could not be rendered when its frame was read, kept whole (base64url source) */
  lostUse: 'data-doodle-lost-use',
  /** a component's scoped CSS in the head of a frame that uses it */
  componentCss: 'data-doodle-component-css',
  /** a stylesheet link or framework script a component brought into a frame's head */
  componentHead: 'data-doodle-component-head',
  /** the stylesheet update_component writes in the frame holding the main */
  componentSource: 'data-doodle-component-source',
  /** a detached instance's root: `<component id>.<rev>`, what its frozen stylesheet is scoped to */
  detachedFrom: 'data-doodle-detached-from',
  /** that frozen stylesheet, in the head of the frame holding the detached element */
  detachedCss: 'data-doodle-detached-css',

  /* --- tokens, themes and fonts --- */
  /** the `<style>` block of the canvas's design tokens, composed in when a frame is read */
  tokens: 'data-doodle-tokens',
  /** switches a frame or a subtree to a token theme: `<html data-doodle-theme="dark">` */
  theme: 'data-doodle-theme',
  /** the `<style>` block of `@font-face` rules for the custom fonts a frame uses */
  fonts: 'data-doodle-fonts',
  /** the `<link>` to the hosted web fonts a frame uses */
  webfonts: 'data-doodle-webfonts',
  /** the `<style>` block of fonts a PDF import embedded */
  pdfFonts: 'data-doodle-pdf-fonts',

  /* --- prototypes (shared/prototype.ts) --- */
  /** an interaction's trigger: `click`, `hover`, `press`, `key:Escape` … */
  on: 'data-doodle-on',
  /** an interaction's action: `navigate:<frameId>`, `back`, `overlay:<frameId>` … */
  action: 'data-doodle-action',
  /** how a navigation animates: `dissolve`, `slide-left` … */
  transition: 'data-doodle-transition',
  /** a transition's length in milliseconds */
  duration: 'data-doodle-duration',
  /** where an overlay opens: `center`, `anchor` … */
  overlayPosition: 'data-doodle-overlay-position',
  /** an anchored overlay's offset from its anchor, `x,y` */
  overlayOffset: 'data-doodle-overlay-offset',
  /** whether a click outside an overlay closes it */
  overlayCloseOutside: 'data-doodle-overlay-close-outside',
  /** whether an overlay dims what is behind it */
  overlayBackdrop: 'data-doodle-overlay-backdrop',
  /** several interactions on one element, as a JSON array of `{ on, action, … }` */
  interactions: 'data-doodle-interactions',

  /* --- the editor's own markup, outside stored frame HTML --- */
  /** the `<iframe>` a canvas frame renders in */
  frame: 'data-doodle-frame',
  /** the `<iframe>` a prototype player screen renders in */
  protoFrame: 'data-doodle-proto-frame',
  /** the session replay recorder's `<script>` inside a frame */
  replay: 'data-doodle-replay',
  /** the park, where far frames' iframes wait out of sight (`useParkedFrames`); session replay records nothing in it */
  park: 'data-doodle-park',
  /** the `<style>` of rules a layer pasted into another frame carried with it */
  carried: 'data-doodle-carried',
  /** the scope a carried layer's rules are cut to */
  carriedScope: 'data-doodle-carried-scope',
  /** the height release a render installs to measure a frame's content (`server/screenshot.ts`) */
  fit: 'data-doodle-fit',
  /** the `<style>` a website import's collected CSS rides in */
  import: 'data-doodle-import',

  /* --- the embeddable sync snippet (public/doodle-sync.js) --- */
  /** a subtree the snippet redacts before it uploads */
  mask: 'data-doodle-mask',
  /** an element the snippet never uploads */
  syncIgnore: 'data-doodle-sync-ignore',
  /** the `<style>` the snippet's collected CSS rides in */
  sync: 'data-doodle-sync',
} as const

/** What every Doodle attribute starts with: a prop may not take a name that would read as one. */
export const DOODLE_ATTR_PREFIX = 'data-doodle-'

/** Persisted import identity. Community copies strip it even without the original importer. */
export const FIGMA_COMPONENT_ATTR = 'data-figma-component'
