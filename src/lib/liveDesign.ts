/** Whether a design answers the pointer or the keys: what "Play with the design" has something to show for. */
export const isPlayable = (html: string) =>
  /<(?:script|video|audio|input|select|textarea|button|details)\b|:hover\b/i.test(html)

/** Whether a design's picture depends on when it is taken. */
export const isMoving = (html: string) => /<(?:script|video|canvas)\b|@keyframes/i.test(html)
