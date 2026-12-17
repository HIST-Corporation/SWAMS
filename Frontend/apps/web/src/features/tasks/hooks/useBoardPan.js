import { useRef, useState, useCallback, useEffect } from 'react';

/**
 * Grab-to-pan for the board's lane strip (§7.6). Click bare board space and
 * drag to scroll the lanes left or right instead of hunting the scrollbar.
 *
 * Rules:
 *  - A plain click (press + release without moving) does NOTHING — no pan.
 *  - Pan only starts once the pointer moves past DRAG_THRESHOLD_PX while the
 *    button is held down — this is a deliberate click-and-drag gesture.
 *  - Pointer down on a card, column handle, button, link, or focusable element
 *    leaves that element's own click/drag machine untouched.
 *  - Touch devices work natively: touchstart/touchmove/touchend drive the pan.
 *
 * @param {{ ref: React.RefObject<HTMLDivElement>, enabled?: boolean }} props
 * @returns {{ panning: boolean }}
 */
export function useBoardPan({ ref, enabled = true }) {
  const [panning, setPanning] = useState(false);
  const start = useRef({ x: 0, clientX: 0, scrollLeft: 0 });
  const handlers = useRef({});
  const dragThreshold = useRef(8); // pixels — must move this far to count as drag

  useEffect(() => {
    handlers.current.onMove = (event) => {
      if (!ref.current) return;

      const clientX =
        event.touches && event.touches.length
          ? event.touches[0].clientX
          : event.clientX;

      const dx = Math.abs(clientX - start.current.clientX);

      // A plain click never pans: only start scrolling once the pointer has
      // clearly moved past the threshold while the button is held down.
      if (dx < dragThreshold.current) return;

      event.preventDefault();
      if (!panning) setPanning(true);

      const moveX = clientX - start.current.x;
      ref.current.scrollLeft = start.current.scrollLeft - moveX;
    };

    handlers.current.onUp = () => {
      setPanning(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handlers.current.onMove);
      window.removeEventListener('mouseup', handlers.current.onUp);
      window.removeEventListener('touchmove', handlers.current.onMove, {
        passive: false,
      });
      window.removeEventListener('touchend', handlers.current.onUp);
      window.removeEventListener('touchcancel', handlers.current.onUp);
    };
  }, [ref]);

  const onDown = useCallback(
    (event) => {
      if (!enabled || !ref.current) return;
      // Only left mouse button (0) or primary touch.
      if (
        event.type === 'mousedown' &&
        event.button !== 0
      ) return;

      // Bare board space only — never steal a card lift, column reorder,
      // button/link click, or focusable element.
      let node = event.target;
      const strip = ref.current;
      while (node && node !== strip) {
        if (
          node.matches &&
          (node.matches(
            'button, input, textarea, select, a, [role="button"]'
          ) ||
            node.matches(
              '[draggable="true"], [data-lane-handle], [data-task-grip]'
            ) ||
            node.closest?.('[draggable="true"]'))
        ) {
          return;
        }
        node = node.parentElement;
      }

      const clientX =
        event.touches && event.touches.length
          ? event.touches[0].clientX
          : event.clientX;

      // Don't preventDefault on down — let normal clicks work. We only
      // preventDefault on move once pan is confirmed.
      start.current = {
        x: clientX,
        clientX,
        scrollLeft: strip.scrollLeft,
      };
      document.body.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';

      window.addEventListener('mousemove', handlers.current.onMove);
      window.addEventListener('mouseup', handlers.current.onUp);
      window.addEventListener('touchmove', handlers.current.onMove, {
        passive: false,
      });
      window.addEventListener('touchend', handlers.current.onUp);
      window.addEventListener('touchcancel', handlers.current.onUp);
    },
    [enabled, ref]
  );

  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    strip.addEventListener('mousedown', onDown);
    strip.addEventListener('touchstart', onDown, { passive: false });
    return () => {
      strip.removeEventListener('mousedown', onDown);
      strip.removeEventListener('touchstart', onDown);
    };
  }, [onDown, ref]);

  return { panning };
}
