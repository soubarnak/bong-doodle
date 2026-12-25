import { describe, expect, it } from 'vitest'
import { previewMoment, withPreviewMoment } from '../shared/previewTiming.ts'

describe('the moment a frame names for its picture', () => {
  it('reads seconds from the document element alone, within the limit', () => {
    expect(previewMoment('<!doctype html><html lang="en" data-preview-at="2.5"><body></body></html>')).toBe(2500)
    expect(previewMoment("<html data-preview-at='90'>")).toBe(10_000)
    expect(previewMoment('<html data-preview-at=0>')).toBe(0)
    expect(previewMoment('<html data-preview-at="soon">')).toBeUndefined()
    expect(previewMoment('<html><body><div data-preview-at="2"></div></body></html>')).toBeUndefined()
  })

  it('sets, changes and removes the moment and leaves the rest of the document alone', () => {
    const page = '<!doctype html><html lang="en"><body>$& text</body></html>'
    const set = withPreviewMoment(page, 1.5)
    expect(set).toBe('<!doctype html><html lang="en" data-preview-at="1.5"><body>$& text</body></html>')
    expect(previewMoment(withPreviewMoment(set, 4))).toBe(4000)
    expect(withPreviewMoment(set, null)).toBe(page)
  })

  it('wraps a fragment only when there is a moment to keep', () => {
    expect(withPreviewMoment('<p>hi</p>', null)).toBe('<p>hi</p>')
    expect(withPreviewMoment('<!doctype html><p>hi</p>', 2)).toBe(
      '<!doctype html><html data-preview-at="2"><p>hi</p></html>',
    )
  })
})
