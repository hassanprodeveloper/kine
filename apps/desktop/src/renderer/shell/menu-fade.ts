// Menu fade-in (M3: 120 ms ease-out): a popover mounts at opacity 0 and the next frame turns the `on` class on.
import { useEffect, useState } from 'react';

/** True one frame after mount; the popover's CSS transitions opacity on it. */
export function useFadeIn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return on;
}
