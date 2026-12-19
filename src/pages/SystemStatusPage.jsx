import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileCheck,
  FlaskConical,
  HeartPulse,
  Lock,
  Mail,
  MessageSquare,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Stethoscope,
  Syringe,
  XCircle,
} from 'lucide-react';
import { AppLink } from '../router/RouterContext';
import { fetchSystemFeatureHealth } from '../services/servicesApi';

const FEATURE_ICONS = {
  auth: ShieldCheck,
  catalog: ShoppingBag,
  consultations: Stethoscope,
  labTests: FlaskConical,
  physiotherapy: HeartPulse,
  vaccination: Syringe,
  prescriptions: FileCheck,
  payments: CreditCard,
  invoicesAndEmail: Mail,
  qrDesk: QrCode,
  contact: MessageSquare,
  security: Lock,
};

function getStatusBadgeInfo(status) {
  if (status === 'healthy') {
    return {
      label: 'Operational',
      cls: 'status-pill--ok',
      Icon: CheckCircle2,
    };
  }
  if (status === 'error') {
    return {
      label: 'Error',
      cls: 'status-pill--err',
      Icon: XCircle,
    };
  }
  return {
    label: status === 'unconfigured' ? 'Setup Needed' : 'Attention',
    cls: 'status-pill--warn',
    Icon: AlertTriangle,
  };
}

function getBannerMeta(overallStatus, summary) {
  if (overallStatus === 'operational') {
    return {
      cls: 'status-hero-banner--ok',
      Icon: CheckCircle2,
      title: 'All Medicsys Pharmacy Systems Operational',
      subtitle: `${summary?.healthy || 0} of ${summary?.total || 0} core features passed live verification checks.`,
    };
  }
  if (overallStatus === 'degraded') {
    return {
      cls: 'status-hero-banner--err',
      Icon: XCircle,
      title: 'One or More Core Services Need Attention',
      subtitle: `${summary?.failing || 0} failing check(s) detected. Review highlighted feature cards below.`,
    };
  }
  return {
    cls: 'status-hero-banner--warn',
    Icon: AlertTriangle,
    title: 'Core Systems Active (Partial Configuration)',
    subtitle: `${summary?.healthy || 0} operational • ${summary?.attention || 0} awaiting configuration keys or setup.`,
  };
}

/**
 * Live API Health & Feature Readiness Page (`/status`).
 * Styled seamlessly with the Medicsys Pharmacy design system tokens.
 */
export function SystemStatusPage() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [filterMode, setFilterMode] = useState('all');

  const runHealthCheck = useCallback(async ({ isManual = false } = {}) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setErrorMsg('');

    try {
      const data = await fetchSystemFeatureHealth();
      setReport(data);
    } catch (err) {
      if (err?.data?.features) {
        setReport(err.data);
      } else {
        setErrorMsg(err?.message || 'Unable to run feature health diagnostics.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    runHealthCheck({ isManual: false });
  }, [runHealthCheck]);

  const filteredFeatures = useMemo(() => {
    const list = Array.isArray(report?.features) ? report.features : [];
    if (filterMode === 'healthy') {
      return list.filter((item) => item.status === 'healthy');
    }
    if (filterMode === 'attention') {
      return list.filter((item) => item.status !== 'healthy');
    }
    return list;
  }, [report, filterMode]);

  const bannerMeta = getBannerMeta(report?.overallStatus, report?.summary);
  const BannerIcon = bannerMeta.Icon;

  return (
    <section className="section page-hero-surface status-page-section">
      <div className="container status-container">
        <div className="card status-header-card">
          <div className="status-header-top">
            <div>
              <span className="eyebrow-badge">
                <Activity size={15} aria-hidden="true" />
                <span>Medicsys Live Platform Health</span>
              </span>
              <h1 className="status-page-title">Feature Status &amp; Diagnostics</h1>
              <p className="benefit-card__desc">
                Real-time verification across storefront catalog, customer sign-in, clinical slot booking,
                private prescriptions, online checkout, invoices, QR verification, and security guards.
              </p>
            </div>

            <div className="status-header-actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => runHealthCheck({ isManual: true })}
                disabled={loading || refreshing}
              >
                <RefreshCw
                  size={16}
                  className={refreshing ? 'spin-icon' : ''}
                  aria-hidden="true"
                />
                <span>{refreshing ? 'Checking All Features...' : 'Re-Run All Checks'}</span>
              </button>
              <AppLink to="/" className="btn btn--secondary">
                Back to Storefront
              </AppLink>
            </div>
          </div>

          {!loading && report && (
            <div className={`status-hero-banner ${bannerMeta.cls}`} role="status">
              <div className="status-hero-banner__main">
                <span className="icon-circle status-hero-banner__icon">
                  <BannerIcon size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="status-banner-title">{bannerMeta.title}</h2>
                  <p className="benefit-card__desc">{bannerMeta.subtitle}</p>
                </div>
              </div>
              <div className="status-checked-time">
                <span>Checked:</span>{' '}
                <strong>
                  {report.checkedAt
                    ? new Date(report.checkedAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : 'Just now'}
                </strong>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="status-error-box" role="alert">
              <XCircle size={18} aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!loading && report?.summary && (
            <div className="admin-kpi-grid status-kpi-grid">
              <div className="card admin-kpi-card">
                <span className="benefit-card__desc">Checked Subsystems</span>
                <strong className="admin-kpi-card__value">{report.summary.total}</strong>
              </div>
              <div className="card admin-kpi-card">
                <span className="benefit-card__desc">Operational</span>
                <strong className="admin-kpi-card__value text-primary-brand">
                  {report.summary.healthy}
                </strong>
              </div>
              <div className="card admin-kpi-card">
                <span className="benefit-card__desc">Needs Attention / Setup</span>
                <strong className="admin-kpi-card__value">
                  {(report.summary.attention || 0) + (report.summary.failing || 0)}
                </strong>
              </div>
              <div className="card admin-kpi-card">
                <span className="benefit-card__desc">Avg Probe Latency</span>
                <strong className="admin-kpi-card__value status-latency-accent">
                  {report.summary.avgLatencyMs} ms
                </strong>
              </div>
            </div>
          )}
        </div>

        <div className="status-toolbar">
          <div className="status-filter-pills" role="group" aria-label="Filter feature checks">
            {[
              { id: 'all', label: `All Checks (${report?.summary?.total || 0})` },
              { id: 'healthy', label: `Operational (${report?.summary?.healthy || 0})` },
              {
                id: 'attention',
                label: `Attention (${(report?.summary?.attention || 0) + (report?.summary?.failing || 0)})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn btn--sm ${filterMode === tab.id ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setFilterMode(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="benefit-card__desc">Endpoint: GET /api/health/features</span>
        </div>

        {loading ? (
          <div className="card status-loading-card">
            <RefreshCw size={22} className="spin-icon text-primary-brand" aria-hidden="true" />
            <p className="benefit-card__desc">Running non-destructive platform health probes...</p>
          </div>
        ) : (
          <div className="status-cards-grid">
            {filteredFeatures.map((item) => {
              const badge = getStatusBadgeInfo(item.status);
              const BadgeIcon = badge.Icon;
              const FeatureIcon = FEATURE_ICONS[item.id] || Activity;

              return (
                <article key={item.id} className="card status-feature-card">
                  <div className="status-feature-card__head">
                    <div className="status-feature-card__title-wrap">
                      <span className="icon-circle">
                        <FeatureIcon size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <span className="status-category-tag">{item.category}</span>
                        <h3 className="tip-row-card__title">{item.label}</h3>
                      </div>
                    </div>

                    <span className={`status-pill ${badge.cls}`}>
                      <BadgeIcon size={14} aria-hidden="true" />
                      <span>{badge.label}</span>
                    </span>
                  </div>

                  <p className="benefit-card__desc status-feature-card__summary">{item.summary}</p>

                  {Array.isArray(item.checks) && item.checks.length > 0 && (
                    <ul className="status-check-list">
                      {item.checks.map((line, idx) => (
                        <li key={`${item.id}-${idx}`} className="status-check-list__item">
                          <CheckCircle2 size={14} className="text-primary-brand" aria-hidden="true" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="status-feature-card__foot">
                    <span>Latency: {item.latencyMs} ms</span>
                    {item.metrics && typeof item.metrics === 'object' && Object.keys(item.metrics).length > 0 && (
                      <span>
                        {Object.entries(item.metrics)
                          .slice(0, 2)
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(' • ')}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
