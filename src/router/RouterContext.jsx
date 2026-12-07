import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const RouterContext = createContext({
  pathname: '/',
  navigate: () => {},
});

function normalizePath(path) {
  if (!path) return '/';
  const [clean] = path.split('#');
  if (!clean || clean === '/') return '/';
  return clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

/**
 * Lightweight dependency-free SPA router supporting clean paths, hash
 * scrolling across routes, and browser back/forward navigation.
 */
export function RouterProvider({ children }) {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/'
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to) => {
    if (!to) return;

    const hashIndex = to.indexOf('#');
    const targetPath = normalizePath(hashIndex >= 0 ? to.slice(0, hashIndex) || '/' : to);
    const targetHash = hashIndex >= 0 ? to.slice(hashIndex) : '';

    if (typeof window !== 'undefined') {
      const fullUrl = targetPath + targetHash;
      if (window.location.pathname + window.location.hash !== fullUrl) {
        window.history.pushState({}, '', fullUrl);
      }
      setPathname(targetPath);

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
    <RouterContext.Provider value={{ pathname, navigate }}>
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

  const handleClick = (e) => {
    if (onClick) onClick(e);
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

    const isStaticAsset = /\.(xml|txt|svg|png|jpg)$/i.test(to || '');
    if (isStaticAsset || /^https?:\/\//i.test(to || '') || /^mailto:/i.test(to || '')) {
      return;
    }

    e.preventDefault();
    navigate(to);
  };

  return (
    <a href={to} className={className} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
