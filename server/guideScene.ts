/**
 * The 3D topic of the agents' guide, with a starter scene that tests/guideScene.chrome.test.ts draws as written: an
 * agent copies it, so it has to run.
 */

const THREE = 'https://cdn.jsdelivr.net/npm/three@0.188.0'

export const SCENE_STARTER = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; height: 100%; background: #0b0d12 }
  #scene { display: block; width: 100%; height: 100% }
</style>
<script type="importmap">
{ "imports": {
  "three": "${THREE}/build/three.module.js",
  "three/addons/": "${THREE}/examples/jsm/"
} }
</script>
</head>
<body>
<canvas id="scene" role="img" aria-label="A slowly turning knot"></canvas>
<script type="module">
  import * as THREE from 'three'
  import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
  import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

  const canvas = document.getElementById('scene')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0b0d12')
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
  camera.position.set(0, 0.8, 5)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true

  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1, 0.34, 220, 32),
    new THREE.MeshPhysicalMaterial({ color: '#7c9cff', metalness: 0.2, roughness: 0.25, clearcoat: 1 }),
  )
  scene.add(knot)

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()

  /* the clock decides where the scene is, so a slower frame rate never changes the motion */
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  renderer.setAnimationLoop((time) => {
    if (!still) knot.rotation.y = time / 4000
    controls.update()
    renderer.render(scene, camera)
    /* after the first complete draw: previews and exports take their picture now */
    document.documentElement.dataset.previewReady = ''
  })

  addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null)
    controls.dispose()
    pmrem.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  })
</script>
</body>
</html>`

export const SCENE_GUIDE = `# 3D scenes

A frame is a real page, so three.js, WebGL, WebGPU and canvas 2D all run in it, live on the
canvas and in the picture get_frame_screenshot takes. Start from the scene below: it is tested
on this server. Send it as one whole document with set_frame_html; a scene split over
append_frame_html chunks starts before its script is complete.

\`\`\`html
${SCENE_STARTER}
\`\`\`

## Keep these

- **Pin the version**, and load three and its addons from that one version: two copies of three
  in a page break instanceof checks and materials.
- **Say when the picture is ready.** Set data-preview-ready on <html> after the first complete
  draw, and after the model has loaded when there is one. Previews wait up to 10 seconds for
  that mark. Without it a frame with a canvas is given 2 seconds.
- **Pick the moment.** For an opening animation put data-preview-at="2.5" on <html>: the
  picture is taken that many seconds in, at most 10.
- **Move by the clock** (the time setAnimationLoop hands you, or THREE.Timer), never by a
  fixed step per draw: scenes off screen are slowed to save power.
- **Clean up on pagehide.** Browsers keep about 16 WebGL scenes alive in a tab. The canvas
  shows 12 at a time and a still picture of the rest, so put one renderer in a frame, not one
  per card.
- **Cap the pixel ratio at 2**, and size from the canvas element, not the window.
- **Give the canvas a role and a label**, and hold the motion for prefers-reduced-motion.

## Models, light and textures

- upload_asset takes glb, gltf, hdr, exr, ktx2, mp4 and webm as well as pictures, and returns the
  loader line to use. One self-contained .glb is best: a .gltf that points at other files needs
  their addresses rewritten to uploaded ones.
- GLTFLoader (three/addons/loaders/GLTFLoader.js) loads models, HDRLoader and EXRLoader load
  environment light, KTX2Loader compressed textures. A Draco or KTX2 file needs its decoder:
  new DRACOLoader().setDecoderPath('${THREE}/examples/jsm/libs/draco/gltf/'), new
  KTX2Loader().setTranscoderPath('${THREE}/examples/jsm/libs/basis/').detectSupport(renderer).
  They unpack in a worker, which runs here.
- Pictures from upload_asset, search_images and list_backgrounds can all be textures. Set
  texture.colorSpace = THREE.SRGBColorSpace on color maps.
- Keep a model under about 10 MB and 200,000 triangles: the frame loads on every open.

## Text and controls

- Put headlines, prices and buttons in HTML over the canvas, not in the scene: they stay
  sharp, selectable and editable on the canvas.
- On the canvas a drag moves the frame. People press "Play with the design" to orbit a scene
  or press its buttons, so OrbitControls is fine as it is.

## When it is blank

get_frame_screenshot and inspect_frame say which file did not load and what a script threw. The
usual causes: an import missing from the import map, a model at an address without cross-site
headers (upload it instead), a canvas with no height, or a camera inside the model.
`
