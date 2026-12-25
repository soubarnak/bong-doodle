/** What differs between two versions of a frame's HTML, as the pieces an agent carries into code:
 *  each run of tags and text that was replaced, before and after. */

export interface HtmlChange {
  before: string
  after: string
}

const MAX_CHANGES = 20
const MAX_CHARS = 400
/** the table below is this large at most, in cells; a bigger change is told as one */
const MAX_CELLS = 4_000_000

const pieces = (html: string) => (html.match(/<[^>]*>|[^<]+/g) ?? []).filter((piece) => piece.trim())

const short = (run: readonly string[]) => {
  const said = run.join('').replace(/\s+/g, ' ').trim()
  return said.length > MAX_CHARS ? `${said.slice(0, MAX_CHARS)}…` : said
}

export function htmlChanges(before: string, after: string): HtmlChange[] {
  const a = pieces(before)
  const b = pieces(after)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const [x, y] = [a.slice(start, endA), b.slice(start, endB)]
  if (!x.length && !y.length) return []
  if (x.length * y.length > MAX_CELLS) return [{ before: short(x), after: short(y) }]

  /* the longest run of pieces both keep, from the end, so it reads off from the start */
  const wide = y.length + 1
  const kept = new Uint32Array((x.length + 1) * wide)
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      kept[i * wide + j] =
        x[i] === y[j] ? kept[(i + 1) * wide + j + 1]! + 1 : Math.max(kept[(i + 1) * wide + j]!, kept[i * wide + j + 1]!)

  const changes: HtmlChange[] = []
  let [i, j] = [0, 0]
  while ((i < x.length || j < y.length) && changes.length < MAX_CHANGES) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      i++
      j++
      continue
    }
    const [fromI, fromJ] = [i, j]
    while ((i < x.length || j < y.length) && !(i < x.length && j < y.length && x[i] === y[j])) {
      if (j >= y.length || (i < x.length && kept[(i + 1) * wide + j]! >= kept[i * wide + j + 1]!)) i++
      else j++
    }
    changes.push({ before: short(x.slice(fromI, i)), after: short(y.slice(fromJ, j)) })
  }
  return changes
}
