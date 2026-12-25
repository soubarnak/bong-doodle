/* paper.js asks a canvas for its blend modes as it loads; happy-dom has no
   2D context, and combining outlines never draws, so any answer will do. */
export function stubPaperContext() {
  const context = new Proxy({} as Record<PropertyKey, unknown>, {
    get: (held, key) =>
      key in held ? held[key] : key === 'getImageData' ? () => ({ data: [0, 0, 0, 0] }) : () => undefined,
  })
  HTMLCanvasElement.prototype.getContext = (() => context) as unknown as HTMLCanvasElement['getContext']
}
