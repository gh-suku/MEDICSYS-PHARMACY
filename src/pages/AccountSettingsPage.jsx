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
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink, useRouter } from '../router/RouterContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { QrPassCard } from '../components/QrPassCard';
import { logoutUser, updateAccountProfile } from '../services/authApi';
import { fetchMyPrescriptions } from '../services/servicesApi';
import { applySafeImageFallback } from '../utils/catalogCache';
import { loadCachedPlacedOrders } from '../utils/localStoreCache';

const ACCOUNT_TABS = [
  { id: 'profile', key: 'account.tab.profile', icon: User },
  { id: 'address', key: 'account.tab.address', icon: MapPin },
  { id: 'preferences', key: 'account.tab.preferences', icon: Bell },
  { id: 'records', key: 'account.tab.records', icon: FileText },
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
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('profile');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [profile, setProfile] = useState(() => buildProfileState(initialUser));
  const [myPrescriptions, setMyPrescriptions] = useState([]);
  const [rxLoadedOnce, setRxLoadedOnce] = useState(false);
  const [rxTotal, setRxTotal] = useState(0);
  const [rxHasMore, setRxHasMore] = useState(false);
  const [loadingRx, setLoadingRx] = useState(false);
  const [loadingMoreRx, setLoadingMoreRx] = useState(false);
  const [cachedOrders, setCachedOrders] = useState([]);
  const [expandedOrderNum, setExpandedOrderNum] = useState('');

  useEffect(() => {
    setCachedOrders(loadCachedPlacedOrders());
  }, [activeTab]);

  useEffect(() => {
    setProfile(buildProfileState(initialUser));
    setRxLoadedOnce(false);
    setMyPrescriptions([]);
    setRxTotal(0);
    setRxHasMore(false);
  }, [initialUser?.id]);

  useEffect(() => {
    if (!initialUser || activeTab !== 'records' || rxLoadedOnce) return;
    let active = true;
    setLoadingRx(true);
    fetchMyPrescriptions({ offset: 0, limit: CATALOG_PAGE_SIZE })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.prescriptions) ? res.prescriptions : [];
        setMyPrescriptions(list);
        setRxTotal(Number(res?.total ?? list.length));
        setRxHasMore(Boolean(res?.hasMore));
        setRxLoadedOnce(true);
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
  }, [initialUser, activeTab, rxLoadedOnce]);

  const handleLoadMoreRx = async () => {
    if (loadingMoreRx || !rxHasMore) return;
    setLoadingMoreRx(true);
    try {
      const res = await fetchMyPrescriptions({
        offset: myPrescriptions.length,
        limit: CATALOG_PAGE_SIZE,
      });
      const next = Array.isArray(res?.prescriptions) ? res.prescriptions : [];
      setMyPrescriptions((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...next.filter((r) => !seen.has(r.id))];
      });
      setRxTotal(Number(res?.total ?? myPrescriptions.length + next.length));
      setRxHasMore(Boolean(res?.hasMore));
    } finally {
      setLoadingMoreRx(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorNotice('');
    setSavedNotice('');

    if (!initialUser) {
      setErrorNotice(t('account.saveErrGuest'));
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
      setSavedNotice(t('account.savedNotice'));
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
            {t('account.badge')}
          </span>
          <h1 className="page-title">
            {t('account.titleLead')}{' '}
            <span className="text-accent">{t('account.titleAccent')}</span>
          </h1>
          <p className="section-subtitle">{t('account.subtitle')}</p>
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

            <nav className="account-nav" aria-label={t('account.navAria')}>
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
                    <span>{t(tab.key)}</span>
                  </button>
                );
              })}
            </nav>

            <div className="account-sidebar__links">
              {initialUser?.canScanQr && (
                <AppLink to="/scan-qr" className="btn btn--accent btn--sm">
                  <QrCode size={15} aria-hidden="true" />
                  <span>{t('nav.qrDesk')}</span>
                </AppLink>
              )}
              {initialUser ? (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={handleLogoutClick}
                >
                  <LogOut size={15} aria-hidden="true" />
                  {t('auth.signOut')}
                </button>
              ) : (
                <AppLink to="/login" className="btn btn--primary btn--sm">
                  {t('header.loginSignup')}
                </AppLink>
              )}
            </div>
          </aside>

          <div className="card account-panel">
            {!authLoading && !initialUser && (
              <div className="demo-notice">
                {t('account.guestNoticeLead')}{' '}
                <AppLink to="/login" className="text-primary-brand" style={{ fontWeight: 600 }}>
                  {t('account.guestSignIn')}
                </AppLink>{' '}
                {t('account.guestOr')}{' '}
                <AppLink to="/signup" className="text-primary-brand" style={{ fontWeight: 600 }}>
                  {t('account.guestSignup')}
                </AppLink>{' '}
                {t('account.guestNoticeTail')}
              </div>
            )}

            {initialUser && (
              <div className="demo-notice">
                {t('account.verified', { email: initialUser.email })}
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
                <h2 className="auth-card__title">{t('account.personalInfo')}</h2>
                <div className="auth-two-col">
                  <label className="field-group">
                    <span className="field-label">{t('common.fullName')}</span>
                    <input
                      type="text"
                      className="form-input"
                      value={profile.fullName}
                      onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                      required
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">{t('common.mobileNumber')}</span>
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
                  <span className="field-label">{t('account.emailVerified')}</span>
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
                    {saving ? t('common.saving') : t('account.saveProfile')}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'address' && (
              <form className="auth-form" onSubmit={handleSave}>
                <h2 className="auth-card__title">{t('account.deliveryAddress')}</h2>
                <label className="field-group">
                  <span className="field-label">{t('account.streetArea')}</span>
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
                    <span className="field-label">{t('account.cityDistrict')}</span>
                    <input
                      type="text"
                      className="form-input"
                      value={profile.city}
                      onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                      required
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">{t('account.state')}</span>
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
                  <span className="field-label">{t('account.pincode')}</span>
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
                    {saving ? t('common.saving') : t('account.saveAddress')}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'preferences' && (
              <form className="auth-form" onSubmit={handleSave}>
                <h2 className="auth-card__title">{t('account.prefsTitle')}</h2>

                <div className="cart-item-row cookie-lang-modal-row">
                  <div>
                    <div className="tip-row-card__title">{t('account.langRowTitle')}</div>
                    <div className="tip-row-card__desc">{t('account.langRowDesc')}</div>
                  </div>
                  <LanguageSwitcher variant="panel" showIcon={false} />
                </div>

                <label className="cart-item-row" style={{ cursor: 'pointer' }}>
                  <div>
                    <div className="tip-row-card__title">{t('account.orderAlertsTitle')}</div>
                    <div className="tip-row-card__desc">{t('account.orderAlertsDesc')}</div>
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
                    <div className="tip-row-card__title">{t('account.tipsAlertsTitle')}</div>
                    <div className="tip-row-card__desc">{t('account.tipsAlertsDesc')}</div>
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
                    <div className="tip-row-card__title">{t('account.cookieRowTitle')}</div>
                    <div className="tip-row-card__desc">{t('account.cookieRowDesc')}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={onOpenCookiePrefs}
                  >
                    <Cookie size={15} aria-hidden="true" />
                    {t('account.manageCookies')}
                  </button>
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={saving || !initialUser}
                  >
                    {saving ? t('common.saving') : t('account.savePrefs')}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'records' && (
              <div className="auth-form">
                <div className="auth-row-between">
                  <h2 className="auth-card__title">{t('account.recordsTitle')}</h2>
                  <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                    <Pill size={15} aria-hidden="true" />
                    <span>{t('service.prescription-medicines.cta')}</span>
                  </AppLink>
                </div>

                {cachedOrders.length > 0 && (
                  <div className="admin-item-list">
                    <h3 className="tip-row-card__title">
                      {t('account.recentOrders', { count: cachedOrders.length })}
                    </h3>
                    {cachedOrders.map((ord) => {
                      const isOpen = expandedOrderNum === ord.orderNumber;
                      return (
                        <div key={ord.orderNumber} className="card admin-rx-card">
                          <div
                            className="cart-item-row"
                            style={{ border: 'none', padding: 0, background: 'transparent' }}
                          >
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{ord.orderNumber}</span>
                                <span className="card-pill-tag">{ord.orderStatus || 'placed'}</span>
                                <span className="card-pill-tag">{ord.paymentStatus}</span>
                              </div>
                              <div className="tip-row-card__desc">
                                {ord.fulfillmentType === 'delivery'
                                  ? t('checkout.confirmedMsgDelivery', { km: ord.distanceKm })
                                  : t('common.storePickup')}{' '}
                                &bull; <strong>₹{Number(ord.totalInr).toFixed(2)}</strong>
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
                              {isOpen ? t('account.hideDetails') : t('account.detailsQr')}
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
                                            loading="lazy"
                                            decoding="async"
                                            onError={(e) => applySafeImageFallback(e)}
                                          />
                                          <div className="checkout-item-compact__text">
                                            <div className="tip-row-card__title">{itemName}</div>
                                            <div className="tip-row-card__desc">
                                              {t('common.qty')}: {item.quantity} &bull; ₹
                                              {Number(item.lineTotalInr || 0).toFixed(2)}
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
                                  title={t('checkout.qrTitle')}
                                  subtitle={t('checkout.qrSubtitle')}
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
                  <p className="benefit-card__desc">{t('account.loadingRx')}</p>
                ) : myPrescriptions.length === 0 ? (
                  <div className="cart-item-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
                      <span className="icon-circle">
                        <ShieldCheck size={20} />
                      </span>
                      <div>
                        <div className="tip-row-card__title">{t('account.noRxTitle')}</div>
                        <div className="tip-row-card__desc">{t('account.noRxDesc')}</div>
                      </div>
                    </div>
                    <AppLink to="/#products" className="btn btn--secondary btn--sm">
                      {t('account.browseCatalog')}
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
                            loading="lazy"
                            decoding="async"
                          />
                          <div>
                            <div className="admin-item-row__title">
                              <span className="tip-row-card__title">{rx.referenceNumber}</span>
                              <span className="card-pill-tag">{rx.status}</span>
                            </div>
                            <div className="tip-row-card__desc">
                              {rx.fulfillmentType === 'delivery'
                                ? t('checkout.confirmedMsgDelivery', { km: rx.distanceKm })
                                : t('common.storePickup')}{' '}
                              {rx.quotedTotalInr !== null && rx.quotedTotalInr !== undefined
                                ? `• ${t('account.quoted', {
                                    amount: Number(rx.quotedTotalInr).toFixed(2),
                                  })}`
                                : ''}
                            </div>
                            {rx.adminNotes && (
                              <div className="benefit-card__desc">
                                {t('account.pharmacistNote', { note: rx.adminNotes })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {rxHasMore && (
                  <div className="products-view-more-wrap" style={{ marginTop: 'var(--space-sm)' }}>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={loadingMoreRx}
                      onClick={handleLoadMoreRx}
                    >
                      {loadingMoreRx ? t('common.loadingMore') : t('common.showNextMore')}
                    </button>
                  </div>
                )}

                <p className="benefit-card__desc">
                  {t('account.needHelp', {
                    hours: companyInfo.supportHours,
                    email: companyInfo.supportEmail,
                  })}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
