import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'whiteboard',
  component: 'Pane',
  requestId: 'whiteboard',
  props: { title: 'Whiteboard', isFocused: false, bodyColumns: 140, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

// 1x1 white JPEG, standing in for a rendered PDF page.
const JPG = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='

test('a whiteboard call draws its step on the desktop pane, newest step animated', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { name: `mcp__whiteboard__${e.name}` } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const r1 = await $.tool.call({ tool: 'mcp__whiteboard__whiteboard', svg: '<circle cx="200" cy="200" r="80" fill="none" stroke="#2563eb"/>', title: 'Cells', clear: true } as never)
  expect(JSON.stringify(r1)).toContain('step 1')
  await $.tool.call({ tool: 'mcp__whiteboard__whiteboard', svg: '<text x="300" y="200">nucleus</text>' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svg = JSON.stringify(await ui.find({ type: 'Svg' }))
  expect(svg).toContain('stroke=\\"#2563eb\\"')
  expect(svg).toContain('class=\\"n\\">' + '<text')
  expect((await ui.find({ type: 'Text', text: /Cells/ }))?.text).toBe('Cells')
  await ui.unmount()

  const bad = await $.tool.call({ tool: 'mcp__whiteboard__whiteboard', svg: '<script>x</script>' } as never)
  expect(JSON.stringify(bad)).toContain('fragments only')
})

test('a shown PDF page sits beside the board, its annotations on top', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { name: `mcp__whiteboard__${(e as { name?: string }).name}` } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // Stand in for the PowerShell renderer and the files it writes.
  on('process.hookEnv' as never, () => ({ value: { CLAUDE_PLUGIN_DATA: 'C:/data' } }) as never)
  on('process.run' as never, () => ({ value: { exitCode: 0, stdout: '{"w":1000,"h":1294,"pages":5}\r\n', stderr: '' } }) as never)
  on('fs.read' as never, () => ({ value: { base64: JPG } }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const r = await $.tool.call({ tool: 'mcp__whiteboard__show_pdf', path: 'C:\\x\\a.pdf', page: 2, svg: '<rect x="100" y="180" width="400" height="30" fill="#facc15" fill-opacity="0.35"/>' } as never)
  expect(JSON.stringify(r)).toContain('page space is 1000 x 1294')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /a\.pdf/ }))?.text).toBe('a.pdf · page 2/5')
  const svgs = JSON.stringify(await ui.find({ type: 'Svg' }))
  expect(svgs).toContain('data:image/jpeg;base64,')
  await ui.unmount()
})

test('the terminal says where the board draws', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('The whiteboard draws in the desktop app.')
  await ui.unmount()
})
