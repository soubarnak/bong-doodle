/* The players an animation file needs in a frame, from the CDN three.js comes from in the 3D guide. Pinned, so a
   design keeps playing the way it did when it was made. */
const LOTTIE = 'https://cdn.jsdelivr.net/npm/lottie-web@5.13.0/build/player/lottie_light.min.js'
const RIVE = 'https://cdn.jsdelivr.net/npm/@rive-app/canvas@2.61.0/rive'

export function isLottie(file: unknown): file is { w: number; h: number; layers: unknown[] } {
  if (!file || typeof file !== 'object') return false
  const { w, h, fr, op, layers } = file as Record<string, unknown>
  return [w, h, fr, op].every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0) && Array.isArray(layers)
}

/* the still that is shown instead to someone who asked for less motion */
const STILL = `matchMedia('(prefers-reduced-motion: reduce)').matches`

/** `attributes` go on the element that holds the animation. */
export function lottieMarkup(url: string, attributes = 'style="width:100%;height:100%"'): string {
  return `<div ${attributes}></div><script src="${LOTTIE}"></script><script>(function(box){const still=${STILL};const player=lottie.loadAnimation({container:box,renderer:'svg',loop:!still,autoplay:!still,path:'${url}'});if(still)player.addEventListener('DOMLoaded',()=>player.goToAndStop(player.totalFrames/2,true))})(document.currentScript.previousElementSibling.previousElementSibling)</script>`
}

export function riveMarkup(url: string, attributes = 'style="width:100%;height:100%"'): string {
  return `<canvas ${attributes}></canvas><script src="${RIVE}.js"></script><script>(function(canvas){rive.RuntimeLoader.setWasmUrl('${RIVE}.wasm');const player=new rive.Rive({src:'${url}',canvas,autoplay:!${STILL},onLoad:()=>player.resizeDrawingSurfaceToCanvas()});addEventListener('resize',()=>player.resizeDrawingSurfaceToCanvas())})(document.currentScript.previousElementSibling.previousElementSibling)</script>`
}
