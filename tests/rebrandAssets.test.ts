import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { en } from '../src/lib/i18n/en'

const ROOT = path.resolve(import.meta.dirname, '..')
/* the icons as they stand in the bong-design repository's assets folder */
const BRAND_FAVICON_ICO_SHA256 = '88bdd7ec960966b0b75aab8af3c2f3e1bf60e7b154028c8c6264d6329c920f85'
const BRAND_APPLE_TOUCH_ICON_SHA256 = 'bb0e58b6b915d471204c352c521b94c420f1c6181b010ea69bc00afe2dc16503'

function readRepoFile(relPath: string): string {
  const fullPath = path.join(ROOT, relPath)
  return existsSync(fullPath) ? readFileSync(fullPath, 'utf8') : ''
}

function sha256(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

const UPSTREAM_FAVICON_PNG_SHA256 = '308b7cd94b3b6de0e78a64712f861a30a5872c2999ad54b152c1cd8030e0f195'
const UPSTREAM_LOGO_PNG_SHA256 = '529bac80571a2364179f499d8275d6899811f3e6980244fddd0d9306337e3b6e'
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

describe('rebrand assets and metadata', () => {
  it('test_ac10_index_html_identifies_bong_doodle_and_preserves_theme_key (AC-10)', () => {
    const html = readRepoFile('index.html')

    const titleMatch = html.match(/<title>([^<]*)<\/title>/i)
    expect(titleMatch?.[1] ?? '').toContain('Doodle')
    expect(titleMatch?.[1] ?? '').not.toMatch(/\bdoop\b/i)

    const ogTitleMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]*)"/i)
    expect(ogTitleMatch?.[1] ?? '').toContain('Doodle')
    expect(ogTitleMatch?.[1] ?? '').not.toMatch(/\bdoop\b/i)

    expect(html).toContain("localStorage.getItem('doop-theme')")
  })

  it('test_ac11_brand_source_link_notice_and_shell_usage (AC-11)', () => {
    /* the words are in the catalogs, the address in shared/links.ts (tests/outsideLinks.test.ts) */
    expect(en.shell.sourceNotice).toBe('Modified AGPL-3.0 software · Source code')
    expect(readRepoFile('src/components/BrandSourceLink.tsx')).toContain('SOURCE_URL')
    /* the licence keeps the original's name in one place */
    expect(readRepoFile('NOTICE')).toContain('modified version of')

    const appRail = readRepoFile('src/components/AppRail.tsx')
    expect(appRail).toContain('BrandSourceLink')

    const authPage = readRepoFile('src/pages/AuthPage.tsx')
    expect(authPage).toContain('BrandSourceLink')
  })

  it('test_ac12_site_links_github_star_and_public_icons_rebranded (AC-12)', () => {
    const githubStar = readRepoFile('src/lib/githubStar.ts')
    expect(githubStar).not.toContain('soubarnak/bong-doodle')
    expect(githubStar).not.toContain('doodle.bongbetic.com')

    const faviconIco = path.join(ROOT, 'public/favicon.ico')
    const appleTouchIcon = path.join(ROOT, 'public/apple-touch-icon.png')
    expect(sha256(faviconIco)).toBe(BRAND_FAVICON_ICO_SHA256)
    expect(sha256(appleTouchIcon)).toBe(BRAND_APPLE_TOUCH_ICON_SHA256)

    const faviconPng = path.join(ROOT, 'public/favicon.png')
    const logoPng = path.join(ROOT, 'public/logo.png')
    expect(readFileSync(faviconPng).subarray(0, 8)).toEqual(PNG_SIGNATURE)
    expect(readFileSync(logoPng).subarray(0, 8)).toEqual(PNG_SIGNATURE)
    expect(sha256(faviconPng)).not.toBe(UPSTREAM_FAVICON_PNG_SHA256)
    expect(sha256(logoPng)).not.toBe(UPSTREAM_LOGO_PNG_SHA256)
  })
})
