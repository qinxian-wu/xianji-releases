import 'core-js/stable';
// Core-JS covers ECMAScript APIs; older Android WebViews also lack the
// ReadableStream async iterator used by PDF.js text extraction.
if (typeof ReadableStream !== 'undefined' && !(Symbol.asyncIterator in ReadableStream.prototype)) {
  Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, {
    configurable: true,
    writable: true,
    value: async function* <T>(this: ReadableStream<T>) {
      const reader = this.getReader();
      let ended = false;
      try {
        while (true) {
          const result = await reader.read();
          if (result.done) {
            ended = true;
            return;
          }
          yield result.value;
        }
      } finally {
        try {
          if (!ended) await reader.cancel();
        } finally {
          reader.releaseLock();
        }
      }
    },
  });
}
export {};
