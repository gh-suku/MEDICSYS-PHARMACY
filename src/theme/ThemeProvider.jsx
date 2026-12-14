/**
 * ThemeProvider & CSS Custom Property Generator
 *
 * Reads the central theme configuration (src/theme/theme.js) and applies
 * all CSS custom properties onto :root cleanly at runtime (matching SSR tokens).
 */
import { useEffect, useLayoutEffect } from 'react';
import { theme as defaultTheme } from './theme';
import { computeThemeCssVars } from './themeCssVars';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Generates flat CSS custom property entries from the theme object and applies
 * them to document.documentElement.
 */
export function applyThemeTokens(activeTheme = defaultTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const vars = computeThemeCssVars(activeTheme);

  Object.entries(vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
}

applyThemeTokens(defaultTheme);

export function ThemeProvider({ theme = defaultTheme, children }) {
  useIsomorphicLayoutEffect(() => {
    applyThemeTokens(theme);
  }, [theme]);

  return children;
}
