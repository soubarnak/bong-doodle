/**
 * The page a new shader frame starts from: one picture drawn by a short program on the graphics card, with nothing to
 * download. The colours are the canvas element's own fill and text colour, so the design panel changes them like any
 * layer's, and the program is plain text in the page for a person or an agent to rewrite.
 */
export const SHADER_STARTER = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; height: 100% }
  #shader { display: block; width: 100%; height: 100%; background-color: #10233f; color: #7fb4ff }
</style>
</head>
<body>
<canvas id="shader" role="img" aria-label="Slowly moving bands of colour"></canvas>
<script id="look" type="x-shader/x-fragment">
precision highp float;
uniform vec2 size;     // width and height, in pixels
uniform float time;    // seconds
uniform vec2 pointer;  // 0 to 1 across the picture
uniform vec3 fill;     // the canvas's background colour
uniform vec3 ink;      // the canvas's text colour

void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - size) / min(size.x, size.y);
  p += (pointer - 0.5) * 0.4;
  for (float i = 1.0; i < 5.0; i++) {
    p.x += 0.5 / i * sin(i * 1.7 * p.y + time * 0.25);
    p.y += 0.5 / i * cos(i * 1.3 * p.x + time * 0.2);
  }
  float band = 0.5 + 0.5 * sin(p.x + p.y);
  gl_FragColor = vec4(mix(fill, ink, smoothstep(0.1, 0.95, band)), 1.0);
}
</script>
<script>
  const canvas = document.getElementById('shader')
  const gl = canvas.getContext('webgl')
  const compile = (type, source) => {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('The shader has a mistake: ' + gl.getShaderInfoLog(shader))
    return shader
  }
  function start() {
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }'))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, document.getElementById('look').textContent))
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const at = gl.getAttribLocation(program, 'at')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
    const uniform = (name) => gl.getUniformLocation(program, name)

    /* any colour CSS can write, as three numbers from 0 to 1 */
    const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const known = {}
    const rgb = (color) => {
      if (known[color]) return known[color]
      swatch.fillStyle = color
      swatch.fillRect(0, 0, 1, 1)
      return (known[color] = [...swatch.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255))
    }

    let pointer = [0.5, 0.5]
    addEventListener('pointermove', (event) => {
      pointer = [event.clientX / innerWidth, 1 - event.clientY / innerHeight]
    })
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const look = getComputedStyle(canvas)
    requestAnimationFrame(function draw(now) {
      const ratio = Math.min(devicePixelRatio, 2)
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      gl.viewport(0, 0, width, height)
      gl.uniform2f(uniform('size'), width, height)
      gl.uniform1f(uniform('time'), still ? 0 : now / 1000)
      gl.uniform2fv(uniform('pointer'), pointer)
      gl.uniform3fv(uniform('fill'), rgb(look.backgroundColor))
      gl.uniform3fv(uniform('ink'), rgb(look.color))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      /* after the first complete picture: previews and exports take theirs now */
      document.documentElement.dataset.previewReady = ''
      requestAnimationFrame(draw)
    })
  }
  if (gl) start()
  else document.documentElement.dataset.previewReady = ''
</script>
</body>
</html>`
