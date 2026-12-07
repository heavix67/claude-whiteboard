# Whiteboard for Claude Code

Claude draws on a whiteboard while it explains. Ask "explain how X works" (typed or by voice) and a whiteboard pane opens beside the chat; Claude sketches the idea step by step, each step animating in as if drawn by hand.

Attach a PDF and ask about it: the page you're asking about opens next to the whiteboard. If the question is about something on the page, Claude marks up the page itself (highlights, circles, arrows, margin notes). If it needs a bigger idea explained, Claude sketches it on the board beside the page.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install whiteboard --marketplace heavix67/claude-whiteboard
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install whiteboard --marketplace heavix67/claude-whiteboard
```

In the Claude desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `heavix67/claude-whiteboard`, then **Add plugin**.

## Requirements

- The pane draws in the Claude desktop app (Code tab). In a plain terminal it shows a note instead.
- PDF pages are rendered with Windows' built-in PDF engine, so the PDF part needs Windows. Nothing else to install.

## Limits

- Annotations on a PDF are placed by eye on a coordinate grid, so a highlight can sit slightly off.
- A busy board fills up; Claude wipes it and continues.

## License

MIT
