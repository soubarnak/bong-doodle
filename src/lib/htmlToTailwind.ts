import { parseInlineStyle } from '../../shared/jsxSyntax'
import { tailwindClass } from '../../shared/tailwindClasses'
import { convertHtmlWithTransform } from './htmlToReact'

export function htmlToTailwind(html: string): string {
  return convertHtmlWithTransform(html, {
    transformAttributes(el, attrs) {
      const styleAttr = el.getAttribute('style')
      const styleEntries = styleAttr ? parseInlineStyle(styleAttr) : []
      if (styleEntries.length === 0) {
        return { attrs, styleEntries }
      }

      const generatedClasses: string[] = []
      const residualStyle: Array<[string, string]> = []

      for (const [prop, value] of styleEntries) {
        const tw = tailwindClass(prop, value)
        if (tw) {
          generatedClasses.push(tw)
        } else {
          residualStyle.push([prop, value])
        }
      }

      if (generatedClasses.length === 0) {
        return { attrs, styleEntries: residualStyle }
      }

      const nextAttrs: Array<[string, string]> = []
      let mergedClass = false

      for (const [name, value] of attrs) {
        if (name.toLowerCase() === 'class') {
          const existing = value.split(/\s+/).filter(Boolean)
          const merged = Array.from(new Set([...existing, ...generatedClasses]))
          nextAttrs.push(['class', merged.join(' ')])
          mergedClass = true
        } else {
          nextAttrs.push([name, value])
        }
      }

      if (!mergedClass) {
        const unique = Array.from(new Set(generatedClasses))
        nextAttrs.unshift(['class', unique.join(' ')])
      }

      return { attrs: nextAttrs, styleEntries: residualStyle }
    },
  })
}
