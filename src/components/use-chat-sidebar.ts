import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const defaultWidth = 256;
const minWidth = 248;
const maxWidth = 464;
const storageKey = 'rasa:chat-sidebar:v2';
const mobileQuery = '(max-width:760px)';

type Drag = { pointerId: number; left: number; startingWidth: number; startingContentWidth: number; width: number };

function maximum(viewport: number) {
  return Math.min(maxWidth, Math.max(minWidth, Math.round(viewport * 0.48)));
}

function snap(width: number, limit: number) {
  return width < minWidth ? 0 : Math.round(Math.min(limit, width));
}

export function useChatSidebar() {
  const [width, setWidth] = useState(defaultWidth);
  const [contentWidth, setContentWidth] = useState(defaultWidth);
  const [mobile, setMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<Drag | null>(null);
  const preferred = useRef(defaultWidth);
  const content = useRef(defaultWidth);
  const lastOpen = useRef(defaultWidth);
  const limit = useRef(maxWidth);

  useEffect(() => {
    const query = matchMedia(mobileQuery);
    function viewportChanged() {
      limit.current = maximum(window.innerWidth);
      setMobile(query.matches);
      if (!query.matches && !drag.current) {
        setWidth(Math.min(preferred.current, limit.current));
        content.current = Math.min(preferred.current || lastOpen.current, limit.current);
        setContentWidth(content.current);
      }
    }
    const frame = requestAnimationFrame(() => {
      viewportChanged();
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
        if (typeof saved?.lastOpen === 'number' && Number.isFinite(saved.lastOpen)) {
          lastOpen.current = Math.max(minWidth, Math.min(maxWidth, saved.lastOpen));
        }
        if (typeof saved?.width === 'number' && Number.isFinite(saved.width)) {
          preferred.current = snap(saved.width, maxWidth);
          setWidth(Math.min(preferred.current, limit.current));
        }
        content.current = Math.min(preferred.current || lastOpen.current, limit.current);
        setContentWidth(content.current);
      } catch { /* The sidebar still works with its default width. */ }
    });
    window.addEventListener('resize', viewportChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', viewportChanged);
    };
  }, []);

  function growContent(nextWidth: number) {
    if (nextWidth <= content.current) return;
    content.current = nextWidth;
    setContentWidth(nextWidth);
  }

  function settle(nextWidth: number) {
    const next = snap(nextWidth, limit.current);
    preferred.current = next;
    if (next) lastOpen.current = next;
    // Keep the content still while dragging. Once released, fit it to the saved panel.
    if (next) {
      content.current = next;
      setContentWidth(next);
    }
    setWidth(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        width: next, lastOpen: lastOpen.current,
      }));
    }
    catch { /* Keep the width until the page closes. */ }
  }

  function toggle() {
    if (mobile) setMobileOpen(previous => !previous);
    else settle(width ? 0 : lastOpen.current);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const measured = event.currentTarget.parentElement?.getBoundingClientRect().width ?? width;
    drag.current = {
      pointerId: event.pointerId, left: event.clientX, startingWidth: measured,
      startingContentWidth: content.current, width: measured,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.width = Math.max(0, Math.min(limit.current, current.startingWidth + event.clientX - current.left));
    growContent(current.width);
    setWidth(current.width);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (cancelled) {
      content.current = current.startingContentWidth;
      setContentWidth(content.current);
    }
    settle(cancelled ? current.startingWidth : current.width);
  }

  function adjust(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case 'Home': settle(0); break;
      case 'End': settle(limit.current); break;
      case 'ArrowLeft': settle(width - 24); break;
      case 'ArrowRight': settle(width ? width + 24 : minWidth); break;
      case 'Enter': toggle(); break;
      default: return;
    }
    event.preventDefault();
  }

  return {
    width, contentWidth, dragging, mobile, mobileOpen,
    visible: mobile ? mobileOpen : width > 0,
    toggle, closeMobile: () => setMobileOpen(false),
    resize: {
      onPointerDown: startDrag, onPointerMove: moveDrag, onPointerUp: endDrag,
      onPointerCancel: (event: PointerEvent<HTMLDivElement>) => endDrag(event, true),
      onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => endDrag(event, true),
      onKeyDown: adjust,
    },
  };
}
