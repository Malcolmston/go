// copyText copies text on a best-effort basis without requiring the caller to
// await a result. Use copyTextAsync when feedback must reflect copy success.
export function copyText(text: string): void {
  void copyTextAsync(text);
}

// Prefer the async Clipboard API, falling back when the API is unavailable or
// permission/focus prevents it from working. Failure is reported as false.
export async function copyTextAsync(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // The async API may be blocked; try the legacy fallback below.
  }
  return fallbackCopy(text);
}

function fallbackCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;

  let ta: HTMLTextAreaElement | undefined;
  const previous = document.activeElement;
  try {
    if (typeof document.execCommand !== 'function') return false;
    ta = document.createElement('textarea');
    ta.value = text;
    ta.readOnly = true;
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (ta) {
      ta.remove();
      // Restore the previous focus without scrolling the page after copying.
      if (previous instanceof HTMLElement && previous.isConnected) {
        try { previous.focus({ preventScroll: true }); } catch { /* best effort */ }
      }
    }
  }
}
