const bounded = async <A>(promise: Promise<A>) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Bell stream timed out')), 5000)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

export const bellFrames = (response: Response) => {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const frame = async () => {
    while (true) {
      const boundary = /\r?\n\r?\n/.exec(buffer)
      if (boundary) {
        const value = buffer.slice(0, boundary.index)
        buffer = buffer.slice(boundary.index + boundary[0].length)
        if (value === ': ping') continue
        return value
      }
      const chunk = await reader.read()
      if (chunk.done) throw new Error('Bell stream ended')
      buffer += decoder.decode(chunk.value, { stream: true })
    }
  }
  return { next: () => bounded(frame()), close: () => bounded(reader.cancel()) }
}
