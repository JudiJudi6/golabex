'use client';

import { useEffect, useState } from 'react';

export function useOnScreen(element: Element | null): boolean {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (element === null) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? true));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return visible;
}
