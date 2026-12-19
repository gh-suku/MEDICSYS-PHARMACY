import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const RouterContext = createContext({
  pathname: '/',
  search: '',
  navigate: () => {},
});

function normalizePath(path) {
  if (!path) return '/';
  const [clean] = path.split(/[?#]/);
  if (!clean || clean === '/') return '/';
  return clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

function extractSearch(path) {
  if (!path) return '';
  const withoutHash = path.split('#')[0];
  const qIdx = withoutHash.indexOf('?');
  return qIdx >= 0 ? withoutHash.slice(qIdx) : '';
}

function isSafeInternalRoute(to) {
  if (typeof to !== 'string') return false;
  const trimmed = to.trim();
  if (!trimmed) return false;
  // Block protocol-relative //evil.com, javascript:, data:, or external origins in SPA navigation
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return false;
  return trimmed.startsWith('/') || trimmed.startsWith('#');
}

export function sanitizeHrefTarget(to) {
  if (typeof to !== 'string') return '/';
  const trimmed = to.trim();
  if (isSafeInternalRoute(trimmed)) return trimmed;
  if (/^(?:https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  return '/';
}

/**
 * Lightweight dependency-free SPA router supporting clean paths, query strings,
 * hash scrolling across routes, and browser back/forward navigation.
 */
export function RouterProvider({ initialPath = '/', initialSearch = '', children }) {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined'
      ? normalizePath(window.location.pathname)
      : normalizePath(initialPath)
  );
  const [search, setSearch] = useState(() =>
    typeof window !== 'undefined' ? window.location.search || '' : initialSearch || ''
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(normalizePath(window.location.pathname));
      setSearch(window.location.search || '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to) => {
    if (!isSafeInternalRoute(to)) return;

    const hashIndex = to.indexOf('#');
    const beforeHash = hashIndex >= 0 ? to.slice(0, hashIndex) : to;
    const targetPath = normalizePath(beforeHash || '/');
    const targetSearch = extractSearch(beforeHash);
    const targetHash = hashIndex >= 0 ? to.slice(hashIndex) : '';

    if (typeof window !== 'undefined') {
      const fullUrl = targetPath + targetSearch + targetHash;
      if (window.location.pathname + window.location.search + window.location.hash !== fullUrl) {
        window.history.pushState({}, '', fullUrl);
      }
      setPathname(targetPath);
      setSearch(targetSearch);

      if (targetHash) {
        const id = targetHash.slice(1);
        window.requestAnimationFrame(() => {
          setTimeout(() => {
            const el = document.getElementById(id);
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }, 40);
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, []);

  return (
    <RouterContext.Provider value={{ pathname, search, navigate }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  return useContext(RouterContext);
}

/**
 * Client-side navigation link preserving standard anchor semantics.
 */
export function AppLink({ to, className = '', onClick, children, ...rest }) {
  const { navigate } = useRouter();
  const safeTo = sanitizeHrefTarget(to);

  const handleClick = (e) => {
    if (onClick) onClick(e);
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

    const cleanTarget = safeTo.split(/[?#]/)[0];
    const isStaticAsset = /\.(xml|txt|svg|png|jpg|jpeg|webp|avif|webmanifest)$/i.test(cleanTarget);
    if (
      isStaticAsset ||
      /^https?:\/\//i.test(safeTo) ||
      /^mailto:/i.test(safeTo) ||
      /^tel:/i.test(safeTo)
    ) {
      return;
    }

    e.preventDefault();
    navigate(safeTo);
  };

  return (
    <a href={safeTo} className={className} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
