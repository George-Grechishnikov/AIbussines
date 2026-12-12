import { useEffect, useState } from 'react';

const themeKey = 'rassa:workspace-theme';

export function useWorkspaceTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (localStorage.getItem(themeKey) === 'dark') setTheme('dark');
      } catch { /* Browser storage is optional. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function switchTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try { localStorage.setItem(themeKey, next); } catch { /* Keep the in-memory theme. */ }
  }

  return { theme, switchTheme };
}
