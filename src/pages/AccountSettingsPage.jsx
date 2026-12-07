import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Cookie,
  FileText,
  MapPin,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

const ACCOUNT_TABS = [
  { id: 'profile', label: 'Profile Details', icon: User },
  { id: 'address', label: 'Saved Address', icon: MapPin },
  { id: 'preferences', label: 'Notifications & Privacy', icon: Bell },
  { id: 'records', label: 'Orders & Prescriptions', icon: FileText },
];

/**
 * User Profile & Account Settings Page (/account)
 */
export function AccountSettingsPage({ initialUser, onOpenCookiePrefs }) {
  const [activeTab, setActiveTab] = useState('profile');
  const [savedNotice, setSavedNotice] = useState('');
  const [profile, setProfile] = useState({
    fullName: initialUser?.fullName || 'Guest Patient',
    email: initialUser?.email || 'patient@medicsyspharmacy.in',
    phone: initialUser?.phone || '+91 90000 00000',
    addressLine: 'Satanpur',
    city: 'Samastipur',
    state: 'Bihar',
    pincode: '848132',
    orderAlerts: true,
    healthTipsDigest: true,
  });

  const handleSave = (e) => {
    e.preventDefault();
    setSavedNotice('Settings saved locally for this frontend preview.');
    setTimeout(() => setSavedNotice(''), 4000);
  };

  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="section-header">
          <span className="eyebrow-badge">
            <Settings size={15} aria-hidden="true" />
            Account Center
          </span>
          <h1 className="page-title">
            User Profile &amp; <span className="text-accent">Account Settings</span>
          </h1>
          <p className="section-subtitle">
            Manage your contact information, delivery address, privacy preferences, and
            notification choices.
          </p>
        </div>

        <div className="account-layout">
          <aside className="card account-sidebar">
            <div className="account-avatar-card">
              <span className="icon-circle">
                <User size={24} />
              </span>
              <div>
                <div className="tip-row-card__title">{profile.fullName}</div>
                <div className="tip-row-card__desc">{profile.email}</div>
              </div>
            </div>

            <nav className="account-nav" aria-label="Account Settings Sections">
              {ACCOUNT_TABS.map((tab) => {
                const TabIcon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    className={`account-nav__btn ${isActive ? 'account-nav__btn--active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <TabIcon size={17} aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="account-sidebar__links">
              <AppLink to="/login" className="btn btn--secondary btn--sm">
                Switch Account
              </AppLink>
            </div>
          </aside>

          <div className="card account-panel">
            <div className="demo-notice">
              Frontend Preview: Profile updates are stored in local component state only.
              Server-side account persistence is not enabled yet.
            </div>

            {savedNotice && (
              <div className="auth-success-box" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <CheckCircle2 size={17} className="text-primary-brand" />
                  {savedNotice}
                </span>
              </div>
            )}

            {activeTab === 'profile' && (
              <form className="auth-form" onSubmit={handleSave}>
                <h2 className="auth-card__title">Personal Information</h2>
                <div className="auth-two-col">
                  <label className="field-group">
                    <span className="field-label">Full Name</span>
                    <input
                      type="text"
                      className="form-input"
                      value={profile.fullName}
                      onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                      required
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Mobile Number</span>
                    <input
                      type="tel"
                      className="form-input"
                      value={profile.phone}
                      onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                      required
                    />
                  </label>
                </div>

                <label className="field-group">
                  <span className="field-label">Email Address</span>
                  <input
                    type="email"
                    className="form-input"
                    value={profile.email}
                    onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                    required
                  />
                </label>

                <div>
                  <button type="submit" className="btn btn--primary">
                    Save Profile Changes
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'address' && (
              <form className="auth-form" onSubmit={handleSave}>
                <h2 className="auth-card__title">Delivery Address</h2>
                <label className="field-group">
                  <span className="field-label">Street / Area</span>
                  <input
                    type="text"
                    className="form-input"
                    value={profile.addressLine}
                    onChange={(e) => setProfile({ ...profile, addressLine: e.target.value })}
                    required
                  />
                </label>
                <div className="auth-two-col">
                  <label className="field-group">
                    <span className="field-label">City / District</span>
                    <input
                      type="text"
                      className="form-input"
                      value={profile.city}
                      onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                      required
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">State</span>
                    <input
                      type="text"
                      className="form-input"
                      value={profile.state}
                      onChange={(e) => setProfile({ ...profile, state: e.target.value })}
                      required
                    />
                  </label>
                </div>
                <label className="field-group">
                  <span className="field-label">PIN Code</span>
                  <input
                    type="text"
                    className="form-input"
                    value={profile.pincode}
                    onChange={(e) => setProfile({ ...profile, pincode: e.target.value })}
                    required
                  />
                </label>
                <div>
                  <button type="submit" className="btn btn--primary">
                    Save Address
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'preferences' && (
              <form className="auth-form" onSubmit={handleSave}>
                <h2 className="auth-card__title">Notifications &amp; Privacy Controls</h2>
                <label className="cart-item-row" style={{ cursor: 'pointer' }}>
                  <div>
                    <div className="tip-row-card__title">Order &amp; Prescription Alerts</div>
                    <div className="tip-row-card__desc">
                      Receive order status and pharmacy support notifications.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.orderAlerts}
                    onChange={(e) =>
                      setProfile({ ...profile, orderAlerts: e.target.checked })
                    }
                    className="consent-checkbox"
                  />
                </label>

                <label className="cart-item-row" style={{ cursor: 'pointer' }}>
                  <div>
                    <div className="tip-row-card__title">Health Tips Updates</div>
                    <div className="tip-row-card__desc">
                      Periodic wellness articles from Medicsys Pharmacy.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.healthTipsDigest}
                    onChange={(e) =>
                      setProfile({ ...profile, healthTipsDigest: e.target.checked })
                    }
                    className="consent-checkbox"
                  />
                </label>

                <div className="cart-item-row">
                  <div>
                    <div className="tip-row-card__title">Cookie Consent Preferences</div>
                    <div className="tip-row-card__desc">
                      Update functional and analytics cookie choices anytime.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={onOpenCookiePrefs}
                  >
                    <Cookie size={15} aria-hidden="true" />
                    Manage Cookies
                  </button>
                </div>

                <div>
                  <button type="submit" className="btn btn--primary">
                    Save Preferences
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'records' && (
              <div className="auth-form">
                <h2 className="auth-card__title">Orders &amp; Prescriptions Preview</h2>
                <div className="cart-item-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
                    <span className="icon-circle">
                      <ShieldCheck size={20} />
                    </span>
                    <div>
                      <div className="tip-row-card__title">No Active Backend Orders</div>
                      <div className="tip-row-card__desc">
                        Live prescription uploads and order history will appear here once
                        backend APIs are connected.
                      </div>
                    </div>
                  </div>
                  <AppLink to="/#products" className="btn btn--secondary btn--sm">
                    Browse Catalog
                  </AppLink>
                </div>
                <p className="benefit-card__desc">
                  Need help? Contact {companyInfo.supportHours} at{' '}
                  <strong>{companyInfo.supportEmail}</strong>.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
