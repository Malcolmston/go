// Documentation may be fetched from hand-written or older JSON files. Treat
// missing or malformed collections as empty rather than breaking the renderer.
export function docArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}
