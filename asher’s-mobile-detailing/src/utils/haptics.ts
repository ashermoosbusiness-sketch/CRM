export function triggerHaptic(type: 'light' | 'medium' | 'success' = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    if (type === 'light') {
      navigator.vibrate(8);
    } else if (type === 'medium') {
      navigator.vibrate(14);
    } else {
      navigator.vibrate([10, 30, 12]);
    }
  } catch {
    // Ignore if blocked by device permissions
  }
}
