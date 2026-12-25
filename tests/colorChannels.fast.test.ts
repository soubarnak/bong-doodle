import { describe, expect, it } from 'vitest'
import { hslToRgb, oklchToRgb, rgbToHsl, rgbToOklch } from '../src/lib/colorChannels'

describe('picker color channels', () => {
  it('converts hue in degrees and saturation and lightness as percentages', () => {
    expect(rgbToHsl([255, 0, 128])[0]).toBeCloseTo(329.88)
    expect(rgbToHsl([0, 255, 0])).toEqual([120, 100, 50])
    expect(hslToRgb([360, 100, 50])).toEqual([255, 0, 0])
    expect(hslToRgb([270, 50, 40])).toEqual([102, 51, 153])
  })

  it('round-trips dark, light, gray and saturated colors without rounding the intermediate HSL', () => {
    for (const r of [0, 1, 52, 127, 254, 255]) {
      for (const g of [0, 1, 52, 127, 254, 255]) {
        for (const b of [0, 1, 52, 127, 254, 255]) {
          expect(hslToRgb(rgbToHsl([r, g, b]))).toEqual([r, g, b])
        }
      }
    }
  })

  it('reads OKLCH the way CSS defines it', () => {
    for (const [rgb, l, c, h] of [
      [[255, 0, 0], 62.796, 0.25768, 29.23],
      [[0, 255, 0], 86.644, 0.29483, 142.5],
      [[0, 0, 255], 45.201, 0.31321, 264.05],
    ] as const) {
      const [lightness, chroma, hue] = rgbToOklch([...rgb])
      expect(lightness).toBeCloseTo(l, 1)
      expect(chroma / 250).toBeCloseTo(c, 3)
      expect(hue).toBeCloseTo(h, 1)
    }
    expect(rgbToOklch([128, 128, 128]).slice(1)).toEqual([0, 0])
  })

  it('round-trips colors through OKLCH', () => {
    for (const r of [0, 1, 52, 127, 254, 255]) {
      for (const g of [0, 1, 52, 127, 254, 255]) {
        for (const b of [0, 1, 52, 127, 254, 255]) {
          expect(oklchToRgb(rgbToOklch([r, g, b]))).toEqual([r, g, b])
        }
      }
    }
  })

  it('gives up chroma, not lightness or hue, for a color outside the screen', () => {
    const [lightness, chroma, hue] = rgbToOklch(oklchToRgb([70, 100, 150]))
    expect(lightness).toBeCloseTo(70, 0)
    expect(Math.abs(hue - 150)).toBeLessThan(1)
    expect(chroma).toBeLessThan(100)
  })
})
