#!/usr/bin/env node
/* Draws every shipped icon from the Bongbetic mark in src/components/Logo.tsx, so there is one drawing of it:
   `node scripts/brand-art.mjs`. With CHROME_PATH set it also renders the macOS installer's background and the
   Chrome store's small promotional picture, which need a browser for their text. The web app's own icons
   (public/) are the brand files from bong-design and are not drawn here. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const root = join(import.meta.dirname, '..')
const at = (path) => join(root, path)
const glyph = /B_GLYPH_PATH =\s*'([^']+)'/.exec(readFileSync(at('src/components/Logo.tsx'), 'utf8'))?.[1]
if (!glyph) throw new Error('src/components/Logo.tsx no longer holds B_GLYPH_PATH')

const TILE = '#111110'
const INK = '#fdfdfc'
const mark = (fill) =>
  `<g fill="${fill}" transform="translate(46,30) scale(0.281548)"><g transform="translate(2.765143,475.70954) scale(0.1,-0.1)"><path d="${glyph}"/></g></g>`
/** The mark on its tile. `inset` is the clear edge a platform wants around it, in 200ths. */
const tile = ({ inset = 0, radius = 48 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="${-inset} ${-inset} ${200 + inset * 2} ${200 + inset * 2}"><rect width="200" height="200" rx="${radius}" fill="${TILE}"/>${mark(INK)}</svg>`

const png = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toBuffer()
const write = async (path, svg, size) => writeFileSync(at(path), await png(svg, size))

/** Windows reads the first entry for the title bar and the task bar, so the largest comes first. */
async function ico(svg, sizes) {
  const images = await Promise.all(sizes.map((size) => png(svg, size)))
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let offset = head.length
  images.forEach((image, index) => {
    const entry = 6 + 16 * index
    head[entry] = head[entry + 1] = sizes[index] % 256
    head.writeUInt16LE(1, entry + 4)
    head.writeUInt16LE(32, entry + 6)
    head.writeUInt32LE(image.length, entry + 8)
    head.writeUInt32LE(offset, entry + 12)
    offset += image.length
  })
  return Buffer.concat([head, ...images])
}

async function icns(svg) {
  const kinds = { ic11: 32, ic12: 64, ic07: 128, ic13: 256, ic08: 256, ic14: 512, ic09: 512, ic10: 1024 }
  const parts = await Promise.all(
    Object.entries(kinds).map(async ([kind, size]) => {
      const image = await png(svg, size)
      const head = Buffer.from(`${kind}....`)
      head.writeUInt32BE(image.length + 8, 4)
      return Buffer.concat([head, image])
    }),
  )
  const body = Buffer.concat(parts)
  const head = Buffer.from('icns....')
  head.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([head, body])
}

/* the desktop app: macOS keeps a clear edge around an icon, and the same picture serves the others */
const app = tile({ inset: 20 })
await write('desktop/app-icon.png', app, 1024)
const icons = 'desktop/src-tauri/icons'
for (const [name, size] of Object.entries({ '32x32': 32, '64x64': 64, '128x128': 128, '128x128@2x': 256, icon: 512 }))
  await write(`${icons}/${name}.png`, app, size)
for (const size of [30, 44, 71, 89, 107, 142, 150, 284, 310])
  await write(`${icons}/Square${size}x${size}Logo.png`, app, size)
await write(`${icons}/StoreLogo.png`, app, 50)
writeFileSync(at(`${icons}/icon.ico`), await ico(app, [256, 128, 64, 48, 40, 32, 24, 20, 16]))
writeFileSync(at(`${icons}/icon.icns`), await icns(app))

/* editors, agents and the browser extension */
for (const size of [16, 32, 48, 128]) await write(`chrome-extension/icon-${size}.png`, tile(), size)
await write('chrome-extension/logo.png', app, 512)
await write('vscode-extension/media/icon.png', app, 512)
await write('cursor-plugin/assets/logo.png', app, 512)
await write('chatgpt-plugin/assets/logo.png', tile(), 512)
writeFileSync(
  at('vscode-extension/media/doodle.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${mark('currentColor')}</svg>\n`,
)

/* the phones cut the corners themselves, and iOS refuses an icon with transparency */
const square = async (path, size, inset) =>
  writeFileSync(
    at(path),
    await sharp(Buffer.from(tile({ inset, radius: 0 })))
      .resize(size, size)
      .flatten({ background: TILE })
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toBuffer(),
  )
await square('ios/Doodle/Assets.xcassets/AppIcon.appiconset/AppIcon.png', 1024, 20)
await square('ios/Doodle/Assets.xcassets/AppMark.imageset/AppMark.png', 128, 20)
await square('android/app/src/main/res/drawable-nodpi/app_mark.png', 128, 20)

if (process.env.CHROME_PATH) {
  const { default: puppeteer } = await import('puppeteer-core')
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 660, height: 400, deviceScaleFactor: 2 })
    await page.setContent(readFileSync(at('desktop/src-tauri/dmg/background.html'), 'utf8'))
    await page.evaluate('document.fonts.ready')
    /* 144 dpi is what makes Finder show the 1320x800 picture at 660x400 points */
    writeFileSync(
      at('desktop/src-tauri/dmg/background.png'),
      await sharp(await page.screenshot())
        .withMetadata({ density: 144 })
        .png({ compressionLevel: 9 })
        .toBuffer(),
    )
    await page.setViewport({ width: 440, height: 280, deviceScaleFactor: 1 })
    await page.setContent(
      readFileSync(at('release/chrome-store/promo-small.html'), 'utf8').replace('<!-- mark -->', tile()),
    )
    writeFileSync(at('release/chrome-store/promo-small.jpg'), await page.screenshot({ type: 'jpeg', quality: 92 }))
  } finally {
    await browser.close()
  }
} else console.log('CHROME_PATH is not set: the installer background and the store picture were left as they are')
