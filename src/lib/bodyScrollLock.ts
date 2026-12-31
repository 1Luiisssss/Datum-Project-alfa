// Shared, reference-counted lock for `document.body.style.overflow`.
//
// Previously each consumer (the intro loader, the Shulker "Modo obra" full-screen dialog, etc.)
// did its own `const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';`
// and restored `prev` later. That has two failure modes that can leave the WHOLE app permanently
// unscrollable until a hard reload:
//   1. If the code that was supposed to restore it never runs (an exception thrown before reaching
//      the restore call, an unexpected unmount order, etc.), `overflow: hidden` sticks forever.
//   2. If two consumers are active at once, the second one to release can stomp the first one's
//      lock back open, or vice versa, since each only remembers a single snapshot.
//
// This lock fixes both: it reference-counts active locks (so it's only released once everyone is
// done) and only ever writes `document.body.style.overflow` itself, restoring the true original
// value exactly once, when the count returns to zero — regardless of call order or exceptions.
let lockCount = 0;
let originalOverflow = '';

export function acquireBodyScrollLock(): () => void {
  if (lockCount === 0) {
    originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  lockCount += 1;

  let released = false;
  return function release() {
    if (released) return; // guard against double-release (e.g. StrictMode re-invoking cleanup)
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.body.style.overflow = originalOverflow;
    }
  };
}

/** Force the lock fully open, in case something went wrong and a release was missed. Escape hatch only. */
export function forceReleaseAllBodyScrollLocks(): void {
  lockCount = 0;
  document.body.style.overflow = originalOverflow;
}
