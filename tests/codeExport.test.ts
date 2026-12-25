// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

type ConverterFn = (html: string) => string

async function loadConverter(modulePath: string, exportName: string): Promise<ConverterFn | null> {
  try {
    const mod = (await import(/* @vite-ignore */ modulePath)) as Record<string, unknown>
    return typeof mod[exportName] === 'function' ? (mod[exportName] as ConverterFn) : null
  } catch {
    return null
  }
}

async function getHtmlToReact(): Promise<ConverterFn> {
  const fn = await loadConverter('../src/lib/htmlToReact', 'htmlToReact')
  expect(fn, 'expected src/lib/htmlToReact.ts to export htmlToReact()').toBeTypeOf('function')
  return fn!
}

async function getHtmlToTailwind(): Promise<ConverterFn> {
  const fn = await loadConverter('../src/lib/htmlToTailwind', 'htmlToTailwind')
  expect(fn, 'expected src/lib/htmlToTailwind.ts to export htmlToTailwind()').toBeTypeOf('function')
  return fn!
}

describe('htmlToReact (AC-10, AC-12)', () => {
  it('test_ac10_converts_class_for_style_void_tags_and_strips_data_doodle', async () => {
    const htmlToReact = await getHtmlToReact()
    const input = [
      '<div class="card hero" data-doodle-id="el-1" data-doodle-node="box" style="background-color: #ffffff; font-size: 14px; border-radius: 8px; flex-direction: column">',
      '  <label for="email-input" data-doodle-selected="true">Email</label>',
      '  <input id="email-input" type="email" placeholder="you@example.com">',
      '  <img src="/logo.png" alt="Logo">',
      '  <br>',
      '  <hr>',
      '</div>',
    ].join('\n')

    const output = htmlToReact(input)

    expect(output).toContain('className="card hero"')
    expect(output).not.toMatch(/\bclass="/)
    expect(output).toContain('htmlFor="email-input"')
    expect(output).not.toMatch(/\sfor="/)
    expect(output).not.toContain('data-doodle')

    expect(output).toContain('style={{')
    expect(output).toContain('backgroundColor')
    expect(output).toContain('fontSize')
    expect(output).toContain('borderRadius')
    expect(output).toContain('flexDirection')
    expect(output).not.toContain('background-color')
    expect(output).not.toContain('font-size')

    expect(output).toMatch(/<input\b[^>]*\/>/)
    expect(output).toMatch(/<img\b[^>]*\/>/)
    expect(output).toMatch(/<br\s*\/>/)
    expect(output).toMatch(/<hr\s*\/>/)
  })

  it('test_ac10_converts_svg_attributes_to_camelcase', async () => {
    const htmlToReact = await getHtmlToReact()
    const input = [
      '<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd" clip-path="url(#c)">',
      '  <path d="M2 12h20" stroke="currentColor" stroke-dasharray="4 2"></path>',
      '</svg>',
    ].join('\n')

    const output = htmlToReact(input)

    expect(output).toContain('viewBox="0 0 24 24"')
    expect(output).toContain('strokeWidth="2"')
    expect(output).toContain('strokeLinecap="round"')
    expect(output).toContain('strokeLinejoin="round"')
    expect(output).toContain('fillRule="evenodd"')
    expect(output).toContain('clipPath="url(#c)"')
    expect(output).toContain('strokeDasharray="4 2"')
    expect(output).not.toContain('stroke-width=')
    expect(output).not.toContain('fill-rule=')
    expect(output).not.toContain('clip-path=')
  })

  it('test_ac12_handles_nested_trees_text_braces_and_svg', async () => {
    const htmlToReact = await getHtmlToReact()
    const input =
      '<section class="outer"><div class="inner"><p>Template {name} value</p><svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"></circle></svg></div></section>'

    const output = htmlToReact(input)

    expect(output).toContain('<section className="outer">')
    expect(output).toContain('<div className="inner">')
    expect(output).toContain('</section>')
    expect(output).toContain('</div>')
    expect(output).not.toContain('Template {name} value')
    expect(output).toMatch(/(\{'\{'\}|&#123;|&#x7b;).*name.*(\{'\}'\}|&#125;|&#x7d;)/i)
    expect(output).toContain('viewBox="0 0 10 10"')
    expect(output).toMatch(/<circle\b[^>]*\/>/)
  })

  it('test_ac12_handles_empty_whitespace_and_malformed_html_without_throwing', async () => {
    const htmlToReact = await getHtmlToReact()

    expect(() => htmlToReact('')).not.toThrow()
    expect(htmlToReact('')).toBe('')
    expect(() => htmlToReact('   \n\t  ')).not.toThrow()
    expect(() => htmlToReact('<div class="broken"><span>unclosed')).not.toThrow()
    expect(() => htmlToReact('<div style=":::; bad-prop">ok</div>')).not.toThrow()
    expect(() => htmlToReact('<<<>>>')).not.toThrow()
  })
})

describe('htmlToTailwind (AC-11, AC-12)', () => {
  it('test_ac11_maps_layout_spacing_typography_color_and_radius_to_tailwind', async () => {
    const htmlToTailwind = await getHtmlToTailwind()
    const input =
      '<div style="display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 16px; padding: 13px; font-size: 19px; font-weight: 700; text-align: center; color: #1a2b3c; background-color: #ff5500; border-radius: 13px">Hello</div>'

    const output = htmlToTailwind(input)

    expect(output).toContain('className="')
    expect(output).toMatch(/\bflex\b/)
    expect(output).toMatch(/\bflex-col\b/)
    expect(output).toMatch(/\bitems-center\b/)
    expect(output).toMatch(/\bjustify-between\b/)
    expect(output).toMatch(/\bgap-(?:4|\[16px\])/)
    expect(output).toContain('p-[13px]')
    expect(output).toContain('text-[19px]')
    expect(output).toMatch(/\bfont-bold\b/)
    expect(output).toMatch(/\btext-center\b/)
    expect(output).toContain('text-[#1a2b3c]')
    expect(output).toContain('bg-[#ff5500]')
    expect(output).toContain('rounded-[13px]')
    expect(output).not.toContain('style={{')
  })

  it('test_ac11_maps_shadow_blur_blend_mode_and_preserves_residual_style', async () => {
    const htmlToTailwind = await getHtmlToTailwind()
    const input =
      '<div data-doodle-id="fx-1" style="box-shadow: 0 4px 12px rgba(0,0,0,0.25); filter: blur(8px); backdrop-filter: blur(12px); mix-blend-mode: multiply; writing-mode: vertical-rl">FX</div>'

    const output = htmlToTailwind(input)

    expect(output).not.toContain('data-doodle')
    expect(output).toMatch(/\bshadow-/)
    expect(output).toMatch(/\bblur-/)
    expect(output).toMatch(/\bbackdrop-blur-/)
    expect(output).toContain('mix-blend-multiply')
    expect(output).toContain('style={{')
    expect(output).toContain('writingMode')
    expect(output).not.toContain('mixBlendMode')
  })

  it('test_ac11_preserves_existing_classes_and_handles_svg', async () => {
    const htmlToTailwind = await getHtmlToTailwind()
    const input = [
      '<div class="hero-box" style="display: grid; gap: 12px">',
      '  <p style="color: #112233">Body {x}</p>',
      '  <svg viewBox="0 0 16 16" stroke-width="1.5"><path d="M0 0h16"></path></svg>',
      '</div>',
    ].join('\n')

    const output = htmlToTailwind(input)

    expect(output).toContain('hero-box')
    expect(output).toMatch(/\bgrid\b/)
    expect(output).toMatch(/\bgap-(?:3|\[12px\])/)
    expect(output).toContain('text-[#112233]')
    expect(output).not.toContain('Body {x}')
    expect(output).toContain('viewBox="0 0 16 16"')
    expect(output).toContain('strokeWidth="1.5"')
    expect(output).toMatch(/<path\b[^>]*\/>/)
  })

  it('test_ac12_tailwind_handles_empty_whitespace_and_malformed_html_without_throwing', async () => {
    const htmlToTailwind = await getHtmlToTailwind()

    expect(() => htmlToTailwind('')).not.toThrow()
    expect(htmlToTailwind('')).toBe('')
    expect(() => htmlToTailwind('   ')).not.toThrow()
    expect(() => htmlToTailwind('<div style="padding: 13px"><span>unclosed')).not.toThrow()
    expect(() => htmlToTailwind('<div style=":::; bad">ok</div>')).not.toThrow()
    expect(() => htmlToTailwind('<<<>>>')).not.toThrow()
  })
})
