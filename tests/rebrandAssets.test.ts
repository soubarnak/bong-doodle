import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(import.meta.dirname, '..')
const BONG_DESIGN_ASSETS = '/home/dev/workspace/bong-design/assets'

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
    const brandSourceLink = readRepoFile('src/components/BrandSourceLink.tsx')
    expect(brandSourceLink).toContain('Doodle')
    expect(brandSourceLink.toLowerCase()).toContain('modified from doop')
    expect(brandSourceLink).toContain('https://github.com/soubarnak/bong-doodle/tree/deploy/doodle-branding')

    const appRail = readRepoFile('src/components/AppRail.tsx')
    expect(appRail).toContain('BrandSourceLink')

    const authPage = readRepoFile('src/pages/AuthPage.tsx')
    expect(authPage).toContain('BrandSourceLink')
  })

  it('test_ac12_site_links_github_star_and_public_icons_rebranded (AC-12)', () => {
    const githubStar = readRepoFile('src/lib/githubStar.ts')
    expect(githubStar).not.toContain('kgoedecke/doop')
    expect(githubStar).not.toContain('doop.design')

    const siteLinks = readRepoFile('src/lib/siteLinks.ts')
    expect(siteLinks).not.toContain('doop.design')
    expect(siteLinks).not.toContain('kgoedecke/doop')

    const faviconIco = path.join(ROOT, 'public/favicon.ico')
    const appleTouchIcon = path.join(ROOT, 'public/apple-touch-icon.png')
    expect(sha256(faviconIco)).toBe(sha256(path.join(BONG_DESIGN_ASSETS, 'favicon.ico')))
    expect(sha256(appleTouchIcon)).toBe(sha256(path.join(BONG_DESIGN_ASSETS, 'apple-touch-icon.png')))

    const faviconPng = path.join(ROOT, 'public/favicon.png')
    const logoPng = path.join(ROOT, 'public/logo.png')
    expect(readFileSync(faviconPng).subarray(0, 8)).toEqual(PNG_SIGNATURE)
    expect(readFileSync(logoPng).subarray(0, 8)).toEqual(PNG_SIGNATURE)
    expect(sha256(faviconPng)).not.toBe(UPSTREAM_FAVICON_PNG_SHA256)
    expect(sha256(logoPng)).not.toBe(UPSTREAM_LOGO_PNG_SHA256)
  })
})
