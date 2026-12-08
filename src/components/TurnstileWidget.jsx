import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { fetchAuthConfig } from '../services/authApi';

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise = null;
let cachedRuntimeSiteKey = null;

function loadTurnstileScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is unavailable.'));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-cf-turnstile="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile));
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load Cloudflare Turnstile script.'))
      );
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.cfTurnstile = 'true';
    script.onload = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        turnstileScriptPromise = null;
        reject(new Error('Cloudflare Turnstile loaded without window.turnstile.'));
      }
    };
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Unable to load Cloudflare Turnstile verification widget.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

/**
 * Renders a Cloudflare Turnstile challenge widget with automatic token reset support.
 * Reads VITE_TURNSTILE_SITE_KEY first, falling back to /api/auth/config when needed.
 */
export function TurnstileWidget({
  action = 'auth',
  resetSignal = 0,
  fetchConfig = fetchAuthConfig,
  onVerify,
  onExpire,
  onError,
}) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError });
  callbacksRef.current = { onVerify, onExpire, onError };

  const buildSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  const [siteKey, setSiteKey] = useState(() => buildSiteKey || cachedRuntimeSiteKey || '');
  const [configResolved, setConfigResolved] = useState(() => Boolean(buildSiteKey || cachedRuntimeSiteKey));
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (buildSiteKey || cachedRuntimeSiteKey) return;
    let active = true;

    fetchConfig()
      .then((cfg) => {
        if (!active) return;
        const resolved = String(cfg?.turnstileSiteKey || '').trim();
        cachedRuntimeSiteKey = resolved;
        setSiteKey(resolved);
        setConfigResolved(true);
      })
      .catch(() => {
        if (!active) return;
        setConfigResolved(true);
      });

    return () => {
      active = false;
    };
  }, [buildSiteKey, fetchConfig]);

  useEffect(() => {
    if (!configResolved || !siteKey || !containerRef.current) return undefined;

    let cancelled = false;
    setLoadError('');

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current || !turnstile) return;

        if (widgetIdRef.current !== null) {
          try {
            turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore cleanup errors if already unmounted
          }
          widgetIdRef.current = null;
        }

        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: 'light',
          size: 'flexible',
          callback: (token) => {
            callbacksRef.current.onVerify?.(token);
          },
          'expired-callback': () => {
            callbacksRef.current.onExpire?.();
          },
          'error-callback': () => {
            callbacksRef.current.onError?.('Turnstile check encountered an error. Please retry.');
          },
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err.message || 'Unable to load Cloudflare Turnstile.');
        callbacksRef.current.onError?.(err.message);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [configResolved, siteKey, action]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset failures
      }
    }
  }, [resetSignal]);

  if (!configResolved) {
    return (
      <div className="turnstile-box turnstile-box--muted">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Loading security check...</span>
      </div>
    );
  }

  if (!siteKey) {
    return (
      <div className="auth-error-box" role="alert">
        <ShieldAlert size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span>
          Cloudflare Turnstile site key is not configured. Set{' '}
          <code>VITE_TURNSTILE_SITE_KEY</code> in your <code>.env</code> file.
        </span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="auth-error-box" role="alert">
        <ShieldAlert size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span>{loadError}</span>
      </div>
    );
  }

  return (
    <div className="turnstile-box">
      <div ref={containerRef} />
    </div>
  );
}
