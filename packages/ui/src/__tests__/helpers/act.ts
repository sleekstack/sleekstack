// Runs `f` and awaits it; the renderer needs no scheduler flushing, so this is all a test needs.
export const act = async <T>(f: () => T | Promise<T>): Promise<T> => await f()
