import { useRef, useCallback, useEffect } from 'react';

/**
 * Grab-to-pan for the board's lane strip (§7.6). Click bare board space and
 * drag to scroll the lanes left or right instead of hunting the scrollbar.
 *
 * Rules:
 *  - A single click (press + release without moving) never pans — the pointer
 *    must travel past DRAG_THRESHOLD_PX before the strip scrolls.
 *  - Pointer down on a card, column handle, button, link, focusable element,
 *    or lane section leaves that element's own click/drag machine untouched.
 *  - Touch devices work natively: touchstart/touchmove/touchend drive the pan.
 *
 * @param {{ ref: React.RefObject<HTMLDivElement>, enabled?: boolean }} props
 * @returns {{ panning: boolean }}
 */
export function useBoardPan({ ref, enabled = true }) {
  const [panning, setPanning] = useState(false);
  const start = useRef({ x: 0, clientX: 0, scrollLeft: 0 });
  const hasDragged = useRef(false);
  const handlers = useRef({});
  const dragThreshold = useRef(5); // pixels — a click is not a drag

  useEffect(() => {
    handlers.current.onMove = (event) => {
      if (!ref.current || !hasDragged.current) return;

      const clientX =
        event.touches && event.touches.length
          ? event.touches[0].clientX
          : event.clientX;

      const dx = Math.abs(clientX - start.current.clientX);
      if (dx < dragThreshold.current) return;

      event.preventDefault();
      if (!panning) setPanning(true);

      const moveX = clientX - start.current.x;
      ref.current.scrollLeft = start.current.scrollLeft - moveX;
    };

    handlers.current.onUp = () => {
      setPanning(false);
      hasDragged.current = false;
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
  }, [panning, ref]);

  const onDown = useCallback(
    (event) => {
      if (!enabled || !ref.current) return;
      // Only left mouse button (0) or primary touch.
      if (
        event.type === 'mousedown' &&
        event.button !== 0
      ) return;

      // Bare board space only — never steal a card lift, column reorder,
      // button/link click, focusable element, or lane section.
      let node = event.target;
      const strip = ref.current;
      while (node && node !== strip) {
        if (
          node.matches &&
          (node.matches(
            'button, input, textarea, select, a, [role="button"]'
          ) ||
            node.matches(
              '[draggable="true"], [data-lane-handle], [data-task-grip], [data-lane]'
            ) ||
            node.closest?.('[draggable="true"]') ||
            node.closest?.('[data-lane]'))
        ) {
          return;
        }
        node = node.parentElement;
      }

      const clientX =
        event.touches && event.touches.length
          ? event.touches[0].clientX
          : event.clientX;

      event.preventDefault();
      hasDragged.current = false;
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

  // Mark that a genuine drag (past threshold) has begun.
  useEffect(() => {
    handlers.current.onMoveThreshold = (event) => {
      if (!ref.current || !start.current) return;
      const clientX =
        event.touches && event.touches.length
          ? event.touches[0].clientX
          : event.clientX;
      const dx = Math.abs(clientX - start.current.clientX);
      if (dx >= dragThreshold.current) {
        hasDragged.current = true;
        setPanning(true);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }
    };
  }, []);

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