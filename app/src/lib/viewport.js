/* On a tablet the on-screen keyboard covers the bottom of the page without resizing it. Follow the visual viewport so overlays (modals) sit above the
 * keyboard, and scroll the field being typed in to the middle of what is left. Harmless with a hardware keyboard. */
export function trackViewport() {
  const vv = window.visualViewport, root = document.documentElement;
  const set = () => { if (!vv) return; root.style.setProperty('--vvh', vv.height + 'px'); root.style.setProperty('--vvt', vv.offsetTop + 'px'); };
  const reveal = () => {
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'file') setTimeout(() => a.scrollIntoView({ block: 'center', inline: 'nearest' }), 60);
  };
  if (vv) { vv.addEventListener('resize', set); vv.addEventListener('scroll', set); vv.addEventListener('resize', reveal); set(); }
  document.addEventListener('focusin', reveal);
}

/* Opening a diagram fits all of it on screen. On a tablet that can make a wide diagram unreadably small, so with a finger the fit never goes below
 * half size: the rest is a pan away. (A mouse keeps the whole-diagram fit.) */
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const FIT = coarse ? { padding: 0.12, minZoom: 0.5 } : { padding: 0.12 };

/* true on a screen too narrow for the left rail beside the work (a tablet held upright, a phone) */
import { useEffect, useState } from 'react';
export function useNarrow(px = 900) {
  const q = `(max-width: ${px - 1}px)`, [n, setN] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => setN(m.matches); m.addEventListener('change', f); f(); return () => m.removeEventListener('change', f); }, [q]);
  return n;
}
