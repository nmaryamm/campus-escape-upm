/** True on phones and tablets, which get lighter graphics. */
export const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;

/** Can something under the finger still scroll up? Then dragging down must keep working. */
function canScrollUp(target) {
  for (let el = target; el instanceof Element; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Stops a downward drag from refreshing the page, which would throw away a guest's game.
 * The CSS rule overscroll-behavior does the same, but not every phone browser follows it.
 */
export function blockPullToRefresh() {
  let startX = 0;
  let startY = 0;
  document.addEventListener(
    'touchstart',
    (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      const down = e.touches[0].clientY - startY;
      const sideways = Math.abs(e.touches[0].clientX - startX);
      if (down > sideways && !canScrollUp(e.target)) e.preventDefault();
    },
    { passive: false }
  );
}
