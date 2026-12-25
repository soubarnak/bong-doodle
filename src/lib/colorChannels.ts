type Channels = [number, number, number]

/** Keep fractional channels until display so editing one doesn't round the others. */
export function rgbToHsl([r, g, b]: Channels): Channels {
  const high = Math.max(r, g, b)
  const low = Math.min(r, g, b)
  const span = high - low
  const lightness = (high + low) / 510
  if (!span) return [0, 0, lightness * 100]
  const sector = high === r ? (g - b) / span : high === g ? (b - r) / span + 2 : (r - g) / span + 4
  const saturation = span / (255 - Math.abs(high + low - 255))
  return [(sector * 60 + 360) % 360, saturation * 100, lightness * 100]
}

export function hslToRgb([h, s, l]: Channels): Channels {
  const lightness = l / 100
  const amplitude = (s / 100) * Math.min(lightness, 1 - lightness)
  function channel(offset: number) {
    const k = (offset + h / 30) % 12
    return Math.round(255 * (lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return [channel(0), channel(8), channel(4)]
}

/** Lightness and chroma as CSS percentages (100% chroma is 0.4), then hue in degrees. */
export function rgbToOklch(rgb: Channels): Channels {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Channels
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const chroma = Math.hypot(a, bb)
  // grays carry rounding noise, which would otherwise read as a hue
  const hue = chroma < 0.0005 ? 0 : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360
  return [lightness * 100, chroma < 0.0005 ? 0 : chroma * 250, hue]
}

function linearFromOklch(lightness: number, chroma: number, hue: number): Channels {
  const a = chroma * Math.cos((hue * Math.PI) / 180)
  const b = chroma * Math.sin((hue * Math.PI) / 180)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** A color the screen cannot show gives up chroma, never its lightness or hue. */
export function oklchToRgb([l, c, h]: Channels): Channels {
  const lightness = l / 100
  const fits = (chroma: number) => linearFromOklch(lightness, chroma, h).every((v) => v > -0.0005 && v < 1.0005)
  let chroma = c / 250
  if (!fits(chroma)) {
    let low = 0
    let high = chroma
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2
      if (fits(middle)) low = middle
      else high = middle
    }
    chroma = low
  }
  return linearFromOklch(lightness, chroma, h).map((v) => {
    const c = Math.min(1, Math.max(0, v))
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
  }) as Channels
}
