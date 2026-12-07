import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ToolCallResult } from 'claude-code'

import type { Board, Doc } from '../types'

const PANE = 'whiteboard'
const BOARD_TOOL = 'mcp__whiteboard__whiteboard'
const PDF_TOOL = 'mcp__whiteboard__show_pdf'
const MAX_SVG = 125_000 // the engine refuses an Svg source past 131,072 characters

const board = atom({ plugin: 'whiteboard', key: 'board' } as const, { title: 'Whiteboard', layers: [] } as Board, { shape: 'board-1' })
const doc = atom({ plugin: 'whiteboard', key: 'doc' } as const, null as Doc | null, { shape: 'doc-1' })

const GUIDE = `## Whiteboard
A whiteboard pane sits beside the chat (tools ${BOARD_TOOL} and ${PDF_TOOL}). When the person asks you to explain something a sketch would help with (a concept, process, structure, math, comparison), and above all when they talk to you by voice, draw while you explain: alternate a sentence or two with a whiteboard call that draws only the part you are talking about, in 3-8 small steps rather than one big drawing. Each step animates in as if drawn by hand. Start a new topic with clear: true and a title.

When the person shares a PDF (attached, or by path) and asks about it, call show_pdf to put the relevant page beside the board. If the question is about something on the page (a sentence, figure, formula, table), explain it on the page itself: highlight, circle, underline, arrows, short margin notes, placed with the grid image show_pdf returns. If it needs a concept beyond the page, sketch it on the whiteboard beside it. Use both when that helps.

SVG: send fragments only (no <svg> wrapper, no script, no image). Board space is x 0-1000, y 0-700; page space is x 0-1000, y 0 to the height show_pdf reports. Strokes: stroke-width 3-5, fill="none" on outlines. Board text: font-size 28-40 (a handwriting font is applied). Colors: #1f2937 ink, #2563eb blue, #dc2626 red, #16a34a green, #ea580c orange. Highlight: <rect fill="#facc15" fill-opacity="0.35"/>. Elements of one call appear in the order written, so put a shape first and its label right after it.`

// Newest layer draws in: strokes trace on, then each next element after a beat.
const DELAYS = Array.from({ length: 40 }, (_, i) => `.n>*:nth-child(${i + 1}){animation-delay:${(i * 0.45).toFixed(2)}s}`).join('')
const DEFS = `<defs><filter id="r"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="2.5"/></filter></defs><style>text{font-family:'Segoe Print','Comic Sans MS',cursive}.n>*{stroke-dasharray:3000;stroke-dashoffset:3000;opacity:0;animation:d 1.3s ease-out forwards}@keyframes d{1%{opacity:1}to{stroke-dashoffset:0;opacity:1}}${DELAYS}</style>`
const layered = (ls: string[]) =>
  ls.map((l, i) => `<g filter="url(#r)" stroke-linecap="round" stroke-linejoin="round"${i === ls.length - 1 ? ' class="n"' : ''}>${l}</g>`).join('')
const svg = (h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${h}" width="1000" height="${h}">${DEFS}${body}</svg>`
const boardSvg = (b: Board) => svg(700, `<rect width="1000" height="700" rx="12" fill="#fcfcf9" stroke="#d6d3d1" stroke-width="2"/>${layered(b.layers)}`)
const docSvg = (d: Doc) => svg(d.height, `<image href="data:image/jpeg;base64,${d.jpg}" width="1000" height="${d.height}"/>${layered(d.layers)}`)

const badFragment = (s: string) => /<\s*(svg|script|image|foreignObject)\b/i.test(s) ? 'Send SVG fragments only: no <svg>, <script>, <image> or <foreignObject>.' : undefined

async function showPdf($: EngineInterface, e: object): Promise<ToolCallResult> {
  const a = e as unknown as { path: string; page: number; svg?: string; clear?: boolean }
  const bad = a.svg ? badFragment(a.svg) : undefined
  if (bad) return { deny: bad }
  const content: { type: string; [k: string]: unknown }[] = []
  let d = await read($, doc)
  if (!d || d.path !== a.path || d.page !== a.page) {
    const out = `${(await $.process.hookEnv()).CLAUDE_PLUGIN_DATA}/page`
    const script = `${$.plugin.root}/scripts/render-pdf.ps1`
    const r = await $.process.run(
      ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Pdf', a.path, '-Page', String(a.page), '-Out', out],
      { timeoutMs: 60_000 },
    )
    const last = r.stdout.trim().split(/\r?\n/).pop() ?? ''
    if (r.exitCode !== 0 || !last.startsWith('{')) return { deny: `Could not render the page: ${(r.stderr || r.stdout).slice(0, 400)}` }
    const { h, pages } = JSON.parse(last) as { h: number; pages: number }
    const jpg = (await $.fs.read(`${out}.jpg`, { as: 'bytes' })).base64
    const grid = (await $.fs.read(`${out}-grid.jpg`, { as: 'bytes' })).base64
    d = { path: a.path, name: a.path.split(/[\\/]/).pop() ?? a.path, page: a.page, pages, height: h, jpg, layers: [] }
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: grid } })
  }
  const nextDoc: Doc = { ...d, layers: [...(a.clear ? [] : d.layers), ...(a.svg ? [a.svg] : [])] }
  if (docSvg(nextDoc).length > MAX_SVG) return { deny: 'Too many annotations on this page: call again with clear: true.' }
  await update($, doc, () => nextDoc)
  void $.ui.open({ id: PANE, title: 'Whiteboard' })
  const text = `Showing ${nextDoc.name} page ${nextDoc.page} of ${nextDoc.pages}; page space is 1000 x ${nextDoc.height}${content.length ? ' (the image has a grid every 100 units)' : ''}.`
  return { result: text, content: [{ type: 'text', text }, ...content] }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'whiteboard',
      description: 'Draw on the whiteboard pane beside the chat, one step of an explanation per call. `svg` is an SVG fragment in a 1000x700 space, added on top of what is there and animated in as if hand-drawn.',
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          svg: { type: 'string', description: 'SVG elements to add (no <svg> wrapper).' },
          title: { type: 'string', description: 'Board title; set it with clear.' },
          clear: { type: 'boolean', description: 'Wipe the board before drawing (new topic).' },
        },
        required: ['svg'],
      },
    })
    await $.tool.register({
      name: 'show_pdf',
      description: 'Show a PDF page beside the whiteboard and optionally annotate on it. Returns the page with a coordinate grid the first time a page is shown. `svg` is a fragment in page space (x 0-1000, y 0 to the reported height).',
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Absolute path of the PDF.' },
          page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
          svg: { type: 'string', description: 'Annotations to add on the page (no <svg> wrapper).' },
          clear: { type: 'boolean', description: 'Remove earlier annotations on this page first.' },
        },
        required: ['path', 'page'],
      },
    })
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return { sections: [...r.sections, { id: 'whiteboard:guide', text: GUIDE, scope: 'session' }] }
  })

  // An attached PDF reaches the model as a document with no path: save it so show_pdf can render it.
  on('prompt.submit', async ($, e, next) => {
    const pdfs = (e.attachments ?? []).filter(a => a.type === 'document' && a.id && (a.mediaType ?? 'application/pdf') === 'application/pdf')
    if (pdfs.length === 0) return next(e)
    const notes: string[] = []
    try {
    const dir = (await $.process.hookEnv()).CLAUDE_PLUGIN_DATA
    for (const a of pdfs) {
      let b64 = ''
      let offset: number | undefined = 0
      while (offset !== undefined) {
        const m = await $.prompt.media({ id: a.id!, offset })
        if (typeof m.base64 !== 'string') break
        b64 += m.base64
        offset = m.next
      }
      if (!b64) continue
      const name = (a.filename ?? `upload-${Date.now()}.pdf`).replace(/[^\w.-]+/g, '_')
      const path = `${dir}/${name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`}`
      await $.fs.write(path, { base64: b64 })
      notes.push(`The attached PDF "${a.filename ?? name}" is saved at ${path}; pass that path to show_pdf to put its pages beside the whiteboard.`)
    }
    } catch (err) {
      $.ui.log(`whiteboard: could not save the attached PDF: ${String(err)}`, { to: 'debug' })
    }
    return next(notes.length ? { ...e, context: [...(e.context ?? []), ...notes] } : e)
  })

  on('tool.run', { tool: BOARD_TOOL }, async ($, e) => {
    const a = e as unknown as { svg: string; title?: string; clear?: boolean }
    const bad = badFragment(a.svg ?? '')
    if (bad) return { deny: bad }
    let size = 0
    let steps = 0
    await update($, board, b => {
      const next = { title: a.title ?? b.title, layers: [...(a.clear ? [] : b.layers), a.svg] }
      size = boardSvg(next).length
      steps = next.layers.length
      return size > MAX_SVG ? b : next
    })
    if (size > MAX_SVG) return { deny: 'The board is full: call again with clear: true.' }
    void $.ui.open({ id: PANE, title: 'Whiteboard' })
    return { result: `Drawn (step ${steps} on the board).` }
  })

  on('tool.run', { tool: PDF_TOOL }, ($, e) =>
    showPdf($, e).catch(err => ({ deny: `show_pdf failed: ${String(err).slice(0, 400)}` })))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface === 'terminal') {
      const { Text } = $.ui.resolve(e)
      return <Text dimColor>The whiteboard draws in the desktop app.</Text>
    }
    const { Box, Text, Svg } = $.ui.resolve(e)
    const b = await read($, board)
    const d = await read($, doc)
    const wide = (e.viewport?.columns ?? 120) >= 110
    return (
      <Box flexDirection={wide ? 'row' : 'column'} gap={1}>
        {d && (
          <Box flexDirection="column" flexGrow={1}>
            <Text bold>{d.name} · page {d.page}/{d.pages}</Text>
            <Svg source={docSvg(d)} alt={`Page ${d.page} of ${d.name}, annotated`} isInteractive />
          </Box>
        )}
        <Box flexDirection="column" flexGrow={1}>
          <Text bold>{b.title}</Text>
          <Svg source={boardSvg(b)} alt={`Whiteboard: ${b.title}`} isInteractive />
        </Box>
      </Box>
    )
  })
}
