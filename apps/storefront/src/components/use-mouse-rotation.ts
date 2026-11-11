'use client';

import { useCallback, useEffect, useRef, type PointerEvent } from 'react';

/** Relative mouse movement turns the model without capturing or requiring a press. */
export function useMouseRotation({ enabled, resetKey, widthFraction = 1, onRotate }: { enabled: boolean; resetKey: string; widthFraction?: number; onRotate: (delta: number) => void }) {
  const lastX = useRef<number | null>(null);
  const rotate = useRef(onRotate); rotate.current = onRotate;
  const leave = useCallback(() => { lastX.current = null; }, []);
  useEffect(leave, [enabled, resetKey, widthFraction, leave]);
  useEffect(() => {
    window.addEventListener('blur', leave);
    return () => window.removeEventListener('blur', leave);
  }, [leave]);
  function enter(event: PointerEvent<HTMLDivElement>) {
    lastX.current = enabled && event.pointerType === 'mouse' ? event.clientX : null;
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || event.pointerType !== 'mouse') return false;
    const previous = lastX.current;
    lastX.current = event.clientX;
    if (previous !== null) rotate.current((event.clientX - previous) * 360 / Math.max(1, event.currentTarget.clientWidth * widthFraction));
    return true;
  }
  return { enter, move, leave };
}
