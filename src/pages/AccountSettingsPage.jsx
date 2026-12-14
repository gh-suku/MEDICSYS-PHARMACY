import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Cookie,
  FileText,
  LogOut,
  MapPin,
  Pill,
  QrCode,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { companyInfo } from '../data/siteData';
import { AppLink, useRouter } from '../router/RouterContext';
import { QrPassCard } from '../components/QrPassCard';
import { logoutUser, updateAccountProfile } from '../services/authApi';
import { fetchMyPrescriptions } from '../services/servicesApi';
import { loadCachedPlacedOrders } from '../utils/localStoreCache';

const ACCOUNT_TABS = [
  { id: 'profile', label: 'Profile Details', icon: User },
  { id: 'address', label: 'Saved Address', icon: MapPin },
  { id: 'preferences', label: 'Notifications & Privacy', icon: Bell },
  { id: 'records', label: 'Orders & Prescriptions', icon: FileText },
];

function buildProfileState(user) {
  return {
    fullName: user?.fullName || 'Guest Patient',
    email: user?.email || 'patient@medicsyspharmacy.in',
    phone: user?.phone || '+91 90000 00000',
    addressLine: user?.addressLine || 'Satanpur',
    city: user?.city || 'Samastipur',
    state: user?.state || 'Bihar',
    pincode: user?.pincode || '848132',
    orderAlerts: user?.orderAlerts ?? true,
    healthTipsDigest: user?.healthTipsDigest ?? true,
  };
}

/**
 * User Profile & Account Settings Page (/account)
 */
export function AccountSettingsPage({
  initialUser,
  authLoading = false,
  onUserUpdated,
  onLogout,
  onOpenCookiePrefs,
}) {
  const { navigate } = useRouter();
  const [activeTab, setActiveTab] = useState('profile');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [profile, setProfile] = useState(() => buildProfileState(initialUser));
  const [myPrescriptions, setMyPrescriptions] = useState([]);
  const [loadingRx, setLoadingRx] = useState(false);
  const [cachedOrders, setCachedOrders] = useState([]);
  const [expandedOrderNum, setExpandedOrderNum] = useState('');

  useEffect(() => {
    setCachedOrders(loadCachedPlacedOrders());
  }, [activeTab]);

  useEffect(() => {
    setProfile(buildProfileState(initialUser));
  }, [initialUser]);

  useEffect(() => {
    if (!initialUser || activeTab !== 'records') return;
    let active = true;
    setLoadingRx(true);
    fetchMyPrescriptions()
      .then((res) => {
        if (!active) return;
        setMyPrescriptions(Array.isArray(res?.prescriptions) ? res.prescriptions : []);
      })
      .catch(() => {
        if (!active) return;
        setMyPrescriptions([]);
      })
      .finally(() => {
        if (active) setLoadingRx(false);
      });
    return () => {
      active = false;
    };
  }, [initialUser, activeTab]);

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorNotice('');
    setSavedNotice('');

    if (!initialUser) {
      setErrorNotice('Please sign in first to save profile changes to your Medicsys account.');
      return;
    }

    setSaving(true);
    try {
      const res = await updateAccountProfile({
        fullName: profile.fullName,
        phone: profile.phone,
        addressLine: profile.addressLine,
        city: profile.city,
        state: profile.state,
        pincode: profile.pincode,
        orderAlerts: profile.orderAlerts,
        healthTipsDigest: profile.healthTipsDigest,
      });
      onUserUpdated?.(res.user);
      setSavedNotice('Your account settings have been saved.');
      setTimeout(() => setSavedNotice(''), 4000);
    } catch (err) {
      setErrorNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoutClick = async () => {
    try {
      await logoutUser();
    } finally {
      onLogout?.();
      navigate('/login');
    }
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
              {initialUser?.canScanQr && (
                <AppLink to="/scan-qr" className="btn btn--accent btn--sm">
                  <QrCode size={15} aria-hidden="true" />
                  <span>Delivery &amp; QR Desk</span>
                </AppLink>
              )}
              {initialUser ? (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={handleLogoutClick}
                >
                  <LogOut size={15} aria-hidden="true" />
                  Sign Out
                </button>
              ) : (
                <AppLink to="/login" className="btn btn--primary btn--sm">
                  Sign In / Sign Up
                </AppLink>
              )}
            </div>
          </aside>

          <div className="card account-panel">
            {!authLoading && !initialUser && (
              <div className="demo-notice">
                You are viewing as a guest.{' '}
                <AppLink to="/login" className="text-primary-brand" style={{ fontWeight: 600 }}>
                  Sign in
                </AppLink>{' '}
                or{' '}
                <AppLink to="/signup" className="text-primary-brand" style={{ fontWeight: 600 }}>
                  create an account
                </AppLink>{' '}
                to save your profile and delivery address.
              </div>
            )}

            {initialUser && (
              <div className="demo-notice">
                Verified Account &bull; {initialUser.email}
              </div>
            )}

            {errorNotice && (
              <div className="auth-error-box" role="alert">
                <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{errorNotice}</span>
              </div>
            )}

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
                  <span className="field-label">Email Address (Verified)</span>
                  <input
                    type="email"
                    className="form-input"
                    value={profile.email}
                    disabled
                    readOnly
                  />
                </label>

                <div>
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={saving || !initialUser}
                  >
                    {saving ? 'Saving...' : 'Save Profile Changes'}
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
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={saving || !initialUser}
                  >
                    {saving ? 'Saving...' : 'Save Address'}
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
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={saving || !initialUser}
                  >
                    {saving ? 'Saving...' : 'Save Preferences'}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'records' && (
              <div className="auth-form">
                <div className="auth-row-between">
                  <h2 className="auth-card__title">Placed Orders &amp; Prescriptions</h2>
                  <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                    <Pill size={15} aria-hidden="true" />
                    <span>Upload Prescription</span>
                  </AppLink>
                </div>

                {cachedOrders.length > 0 && (
                  <div className="admin-item-list">
                    <h3 className="tip-row-card__title">
                      Recent Placed Orders ({cachedOrders.length})
                    </h3>
                    {cachedOrders.map((ord) => {
                      const isOpen = expandedOrderNum === ord.orderNumber;
                      return (
                        <div key={ord.orderNumber} className="card admin-rx-card">
                          <div className="cart-item-row" style={{ border: 'none', padding: 0, background: 'transparent' }}>
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{ord.orderNumber}</span>
                                <span className="card-pill-tag">{ord.orderStatus || 'placed'}</span>
                                <span className="card-pill-tag">{ord.paymentStatus}</span>
                              </div>
                              <div className="tip-row-card__desc">
                                {ord.fulfillmentType === 'delivery'
                                  ? `Satanpur Delivery (${ord.distanceKm} km)`
                                  : 'Store Pickup'}{' '}
                                &bull; Total: <strong>₹{Number(ord.totalInr).toFixed(2)}</strong>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() =>
                                setExpandedOrderNum((prev) =>
                                  prev === ord.orderNumber ? '' : ord.orderNumber
                                )
                              }
                            >
                              {isOpen ? 'Hide Details' : 'Details & QR'}
                            </button>
                          </div>

                          {isOpen && (
                            <div className="auth-form">
                              {Array.isArray(ord.items) && ord.items.length > 0 && (
                                <div className="checkout-items-list">
                                  {ord.items.map((item, idx) => {
                                    const itemName = item.productName || item.name || 'Item';
                                    return (
                                      <div key={`${itemName}-${idx}`} className="checkout-item-compact">
                                        <div className="checkout-item-compact__info">
                                          <img
                                            src={item.imageUrl || '/images/products/tablets-capsules.svg'}
                                            alt={itemName}
                                            className="cart-item-thumb"
                                          />
                                          <div className="checkout-item-compact__text">
                                            <div className="tip-row-card__title">{itemName}</div>
                                            <div className="tip-row-card__desc">
                                              Qty: {item.quantity} &bull; ₹{Number(item.lineTotalInr || 0).toFixed(2)}
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {ord.fulfillmentType === 'delivery' && ord.qrToken && (
                                <QrPassCard
                                  kind="order"
                                  refNumber={ord.orderNumber}
                                  customerName={ord.customerName}
                                  qrToken={ord.qrToken}
                                  qrVerifyUrl={ord.qrVerifyUrl}
                                  title="Customer Delivery Confirmation QR Pass"
                                  subtitle="Show this QR pass to your delivery partner upon handover."
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {loadingRx ? (
                  <p className="benefit-card__desc">Loading your submitted prescriptions...</p>
                ) : myPrescriptions.length === 0 ? (
                  <div className="cart-item-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
                      <span className="icon-circle">
                        <ShieldCheck size={20} />
                      </span>
                      <div>
                        <div className="tip-row-card__title">No Uploaded Prescriptions Yet</div>
                        <div className="tip-row-card__desc">
                          Upload your doctor&apos;s prescription photo to track pharmacist review and delivery here.
                        </div>
                      </div>
                    </div>
                    <AppLink to="/#products" className="btn btn--secondary btn--sm">
                      Browse Catalog
                    </AppLink>
                  </div>
                ) : (
                  <div className="admin-item-list">
                    {myPrescriptions.map((rx) => (
                      <div key={rx.id} className="cart-item-row">
                        <div className="admin-row-with-thumb">
                          <img
                            src={`/api/prescriptions/${encodeURIComponent(rx.id)}/image`}
                            alt={`Prescription ${rx.referenceNumber}`}
                            className="admin-item-thumb"
                          />
                          <div>
                            <div className="admin-item-row__title">
                              <span className="tip-row-card__title">{rx.referenceNumber}</span>
                              <span className="card-pill-tag">{rx.status}</span>
                            </div>
                            <div className="tip-row-card__desc">
                              {rx.fulfillmentType === 'delivery'
                                ? `Satanpur Delivery (${rx.distanceKm} km)`
                                : 'Store Pickup'}{' '}
                              {rx.quotedTotalInr !== null && rx.quotedTotalInr !== undefined
                                ? `• Quoted: ₹${Number(rx.quotedTotalInr).toFixed(2)}`
                                : ''}
                            </div>
                            {rx.adminNotes && (
                              <div className="benefit-card__desc">
                                Pharmacist Note: {rx.adminNotes}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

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
