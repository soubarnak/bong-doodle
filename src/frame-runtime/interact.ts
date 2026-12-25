/* The person works the design itself: orbits a 3D scene, drags a slider, types in a field. The canvas has
   lifted its shield off the frame, and the keys and the wheel stay here unless the design leaves them
   (keyRelay.ts, wheelRelay.ts); Escape gives the canvas its pointer back. Nothing is edited or saved. */

export let interacting = false

export function setInteracting(on: boolean): void {
  interacting = on
}
