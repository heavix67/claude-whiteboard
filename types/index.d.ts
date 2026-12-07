/** The whiteboard: a title and SVG fragments drawn in order, in a 1000x700 space. */
export type Board = { title: string; layers: string[] }

/** The PDF page beside the board: the rendered page (JPEG, base64) and annotations in a 1000-wide space. */
export type Doc = {
  path: string
  name: string
  page: number
  pages: number
  height: number
  jpg: string
  layers: string[]
}

declare module 'claude-code' {
  interface PluginState {
    whiteboard: { board: Shaped<Board>; doc: Shaped<Doc | null> }
  }
}
