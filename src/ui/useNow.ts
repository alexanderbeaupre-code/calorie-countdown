import { useEffect, useState } from 'react';

/** Re-renders `fps` times a second so the digits tick. Kept in a small component so the rest of the screen doesn't. */
export function useNow(fps: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000 / fps);
    return () => clearInterval(t);
  }, [fps]);
  return now;
}
