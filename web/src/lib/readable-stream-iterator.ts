/**
 * pdf.js reads a page's text with `for await` over a ReadableStream. Safari's streams cannot be
 * read that way, so the read throws, react-pdf passes the error up, and the whole page goes blank.
 * This gives those streams the same way of being read. Import it before any PDF is shown.
 */
const stream = ReadableStream.prototype as unknown as { [Symbol.asyncIterator]?: unknown }

stream[Symbol.asyncIterator] ??= async function* (this: ReadableStream) {
  const reader = this.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      yield value
    }
  } finally {
    reader.releaseLock()
  }
}

export {}
