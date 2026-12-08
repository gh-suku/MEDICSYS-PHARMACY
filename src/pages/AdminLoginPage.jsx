import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { AppLink, useRouter } from '../router/RouterContext';
import { fetchAdminConfig, loginAdmin } from '../services/adminApi';

/**
 * Dedicated Admin Login Gate (/admin/login).
 * Login-only by design: no public signup, registration, or self-service password reset.
 */
export function AdminLoginPage({ currentAdmin, onAdminLoginSuccess }) {
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (currentAdmin) {
      navigate('/admin');
    }
  }, [currentAdmin, navigate]);

  const resetSecurityToken = () => {
    setTurnstileToken('');
    setTurnstileReset((n) => n + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!turnstileToken) {
      setError('Please complete the Cloudflare Turnstile security check before signing in.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginAdmin({
        email,
        password,
        turnstileToken,
      });
      onAdminLoginSuccess?.(res.admin);
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Unable to sign in to Admin Console.');
      resetSecurityToken();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="container admin-topbar__inner">
          <div className="admin-topbar__brand">
            <BrandLogo variant="light" />
            <span className="eyebrow-badge">
              <ShieldCheck size={14} aria-hidden="true" />
              Admin Security Gate
            </span>
          </div>

          <AppLink to="/" className="btn btn--secondary btn--sm">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Storefront</span>
          </AppLink>
        </div>
      </header>

      <section className="section page-hero-surface">
        <div className="container">
          <div className="auth-layout">
            <div className="auth-showcase">
              <span className="eyebrow-badge">
                <Lock size={15} aria-hidden="true" />
                Restricted Access
              </span>

              <h1 className="page-title">
                Medicsys <span className="text-accent">Admin Portal</span>
              </h1>

              <p className="section-subtitle">
                Protected administration gateway for catalog management. Only administrators
                provisioned via the server command line can authenticate.
              </p>

              <div className="card admin-security-note">
                <div className="admin-security-note__head">
                  <span className="icon-circle">
                    <Terminal size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <div className="tip-row-card__title">CLI-Provisioned Accounts Only</div>
                    <p className="benefit-card__desc">
                      Public registration is disabled for administrator safety.
                    </p>
                  </div>
                </div>
                <p className="benefit-card__desc">
                  Add or update admin credentials directly from your terminal using{' '}
                  <code>npm run admin:add</code> (or <code>npm run admin:add:remote</code> for
                  production D1).
                </p>
              </div>

              <div className="auth-trust-row">
                <span className="card-pill-tag">Cloudflare Turnstile Guarded</span>
                <span className="card-pill-tag">Isolated Admin Cookie</span>
                <span className="card-pill-tag">Brute-Force Lockout</span>
              </div>
            </div>

            <div className="card auth-card">
              <div className="auth-card__header">
                <h2 className="auth-card__title">Administrator Sign In</h2>
                <p className="benefit-card__desc">
                  Sign in with your administrator email and password. No self-signup is permitted.
                </p>
              </div>

              {error && (
                <div className="auth-error-box" role="alert">
                  <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{error}</span>
                </div>
              )}

              <form className="auth-form" onSubmit={handleSubmit}>
                <label className="field-group">
                  <span className="field-label">Admin Email</span>
                  <div className="input-with-icon">
                    <Mail size={17} className="input-icon" aria-hidden="true" />
                    <input
                      type="email"
                      autoComplete="username"
                      className="form-input form-input--with-icon"
                      placeholder="admin@medicsyspharmacy.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </label>

                <label className="field-group">
                  <span className="field-label">Admin Password</span>
                  <div className="input-with-icon">
                    <Lock size={17} className="input-icon" aria-hidden="true" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      className="form-input form-input--with-icon form-input--with-end"
                      placeholder="Enter admin password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="input-end-btn"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>

                <TurnstileWidget
                  action="admin_login"
                  resetSignal={turnstileReset}
                  fetchConfig={fetchAdminConfig}
                  onVerify={(token) => setTurnstileToken(token)}
                  onExpire={() => setTurnstileToken('')}
                  onError={(msg) => {
                    setTurnstileToken('');
                    if (msg) setError(msg);
                  }}
                />

                <button
                  type="submit"
                  className="btn btn--accent"
                  style={{ width: '100%' }}
                  disabled={loading || !turnstileToken}
                >
                  {loading ? 'Verifying Admin Credentials...' : 'Sign In to Admin Console'}
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </form>

              <p className="auth-legal-note">
                Protected by Cloudflare Turnstile, isolated D1 admin sessions, and endpoint CSRF
                verification.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
