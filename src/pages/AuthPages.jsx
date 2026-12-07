import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, Phone, ShieldCheck, User } from 'lucide-react';
import { assets } from '../assets/images';
import { companyInfo } from '../data/siteData';
import { AppLink, useRouter } from '../router/RouterContext';

function AuthSplitShell({ badge, titleLead, titleAccent, subtitle, children }) {
  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="auth-layout">
          <div className="auth-showcase">
            <span className="eyebrow-badge">
              <ShieldCheck size={15} aria-hidden="true" />
              {badge}
            </span>

            <h1 className="page-title">
              {titleLead} <span className="text-accent">{titleAccent}</span>
            </h1>

            <p className="section-subtitle">{subtitle}</p>

            <div className="auth-showcase__media">
              <img
                src={assets.heroDoctor}
                alt="Medicsys Pharmacy healthcare specialist"
                className="auth-showcase__img"
              />
            </div>

            <div className="auth-trust-row">
              <span className="card-pill-tag">100% Genuine Products</span>
              <span className="card-pill-tag">{companyInfo.supportHours} Support</span>
              <span className="card-pill-tag">Secure Account UI</span>
            </div>
          </div>

          <div className="card auth-card">{children}</div>
        </div>
      </div>
    </section>
  );
}

/**
 * Dedicated Login Page (/login)
 */
export function LoginPage({ onPreviewAuthSuccess }) {
  const { navigate } = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (onPreviewAuthSuccess) {
      onPreviewAuthSuccess({ email: identifier || 'patient@medicsyspharmacy.in' });
    }
  };

  return (
    <AuthSplitShell
      badge="Welcome Back"
      titleLead="Sign In to"
      titleAccent="Medicsys"
      subtitle="Access your Medicsys Pharmacy profile, saved addresses, and preference settings."
    >
      <div className="auth-card__header">
        <h2 className="auth-card__title">Account Login</h2>
        <p className="benefit-card__desc">
          New to Medicsys Pharmacy?{' '}
          <AppLink to="/signup" className="text-primary-brand" style={{ fontWeight: 600 }}>
            Create an account
          </AppLink>
        </p>
      </div>

      <div className="demo-notice">
        Frontend Preview: Authentication UI is ready for integration. No real password
        verification or backend login API is connected yet.
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="field-group">
          <span className="field-label">Email or Mobile Number</span>
          <div className="input-with-icon">
            <Mail size={17} className="input-icon" aria-hidden="true" />
            <input
              type="text"
              className="form-input form-input--with-icon"
              placeholder="name@example.com or +91 98XXXXXXXX"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </div>
        </label>

        <label className="field-group">
          <span className="field-label">Password</span>
          <div className="input-with-icon">
            <Lock size={17} className="input-icon" aria-hidden="true" />
            <input
              type={showPassword ? 'text' : 'password'}
              className="form-input form-input--with-icon form-input--with-end"
              placeholder="Enter your password"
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

        <div className="auth-row-between">
          <label className="cookie-inline-toggle">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            <span>Keep me signed in (local preview)</span>
          </label>
          <AppLink to="/account" className="text-primary-brand" style={{ fontSize: 'var(--text-small)', fontWeight: 600 }}>
            Profile Preview
          </AppLink>
        </div>

        <button type="submit" className="btn btn--accent" style={{ width: '100%' }}>
          Sign In
          <ArrowRight size={17} aria-hidden="true" />
        </button>

        {submitted && (
          <div className="auth-success-box">
            <p>Login preview verified locally! Continue to your Account Settings preview:</p>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => navigate('/account')}
            >
              Go to Profile &amp; Settings
            </button>
          </div>
        )}
      </form>

      <p className="auth-legal-note">
        By signing in, you acknowledge our{' '}
        <AppLink to="/terms-and-conditions" className="text-primary-brand">
          Terms &amp; Conditions
        </AppLink>{' '}
        and{' '}
        <AppLink to="/privacy-policy" className="text-primary-brand">
          Privacy Policy
        </AppLink>
        .
      </p>
    </AuthSplitShell>
  );
}

/**
 * Dedicated Sign Up Page (/signup)
 */
export function SignupPage({ onPreviewAuthSuccess }) {
  const { navigate } = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (onPreviewAuthSuccess) {
      onPreviewAuthSuccess({
        fullName: fullName || 'Medicsys Member',
        email: email || 'member@medicsyspharmacy.in',
        phone: phone || '+91 90000 00000',
      });
    }
  };

  return (
    <AuthSplitShell
      badge="Create Your Account"
      titleLead="Join Medicsys"
      titleAccent="Pharmacy"
      subtitle="Set up your healthcare profile for faster category browsing, address management, and 24 x 7 support."
    >
      <div className="auth-card__header">
        <h2 className="auth-card__title">Create Account</h2>
        <p className="benefit-card__desc">
          Already registered?{' '}
          <AppLink to="/login" className="text-primary-brand" style={{ fontWeight: 600 }}>
            Sign in here
          </AppLink>
        </p>
      </div>

      <div className="demo-notice">
        Frontend Preview: Registration stores sample profile details in local browser
        memory only — no backend database is connected yet.
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="field-group">
          <span className="field-label">Full Name</span>
          <div className="input-with-icon">
            <User size={17} className="input-icon" aria-hidden="true" />
            <input
              type="text"
              className="form-input form-input--with-icon"
              placeholder="Enter your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
        </label>

        <div className="auth-two-col">
          <label className="field-group">
            <span className="field-label">Email Address</span>
            <div className="input-with-icon">
              <Mail size={17} className="input-icon" aria-hidden="true" />
              <input
                type="email"
                className="form-input form-input--with-icon"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </label>

          <label className="field-group">
            <span className="field-label">Mobile Number</span>
            <div className="input-with-icon">
              <Phone size={17} className="input-icon" aria-hidden="true" />
              <input
                type="tel"
                className="form-input form-input--with-icon"
                placeholder="+91 98XXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
          </label>
        </div>

        <label className="field-group">
          <span className="field-label">Create Password</span>
          <div className="input-with-icon">
            <Lock size={17} className="input-icon" aria-hidden="true" />
            <input
              type={showPassword ? 'text' : 'password'}
              className="form-input form-input--with-icon form-input--with-end"
              placeholder="Minimum 8 characters"
              minLength={6}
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

        <label className="cookie-inline-toggle">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            required
          />
          <span>
            I accept the{' '}
            <AppLink to="/terms-and-conditions" className="text-primary-brand">
              Terms &amp; Conditions
            </AppLink>
            ,{' '}
            <AppLink to="/privacy-policy" className="text-primary-brand">
              Privacy Policy
            </AppLink>
            , and{' '}
            <AppLink to="/refund-policy" className="text-primary-brand">
              Refund Policy
            </AppLink>
            .
          </span>
        </label>

        <button type="submit" className="btn btn--primary" style={{ width: '100%' }}>
          Create Account
          <ArrowRight size={17} aria-hidden="true" />
        </button>

        {submitted && (
          <div className="auth-success-box">
            <p>Account preview created locally! Review your profile settings:</p>
            <button
              type="button"
              className="btn btn--accent btn--sm"
              onClick={() => navigate('/account')}
            >
              Open User Profile
            </button>
          </div>
        )}
      </form>
    </AuthSplitShell>
  );
}
