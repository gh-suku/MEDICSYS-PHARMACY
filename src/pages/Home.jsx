import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Globe,
  IndianRupee,
  LoaderCircle,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Unlock,
  X,
} from 'lucide-react';
import {
  MOCK_RAZORPAY_METHODS,
  SEO_AUDIT_PILLARS,
  SEO_REPORT_PRICE_INR,
  formatSeoAuditReportText,
  generateMockSeoAudit,
  normalizeAndValidatePharmacyUrl,
} from '../data/seoAuditMock';

const SCAN_STEPS = [
  'Checking HTTPS, robots.txt & sitemap signals',
  'Inspecting Pharmacy & LocalBusiness schema readiness',
  'Scoring medicine page titles, metadata & mobile speed',
];

/**
 * Medicsys Pharmacy SEO & Visibility Front Page
 * Allows pharmacy website owners to enter a URL, run a mock SEO visibility audit,
 * preview key findings, and unlock the full report via a simulated ₹20 Razorpay payment.
 */
export function Home() {
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const [auditStage, setAuditStage] = useState('idle'); // 'idle' | 'scanning' | 'preview' | 'unlocked'
  const [scanningDomain, setScanningDomain] = useState('');
  const [scanStepIndex, setScanStepIndex] = useState(0);
  const [auditResult, setAuditResult] = useState(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPayMethod, setSelectedPayMethod] = useState(MOCK_RAZORPAY_METHODS[0].id);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentReceipt, setPaymentReceipt] = useState(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    if (!paymentModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !paymentProcessing) {
        setPaymentModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [paymentModalOpen, paymentProcessing]);

  const startAuditForInput = (rawUrl) => {
    const validated = normalizeAndValidatePharmacyUrl(rawUrl);
    if (!validated.ok) {
      setUrlError(validated.error);
      return;
    }

    setUrlError('');
    setUrlInput(validated.normalizedUrl);
    setScanningDomain(validated.domain);
    setScanStepIndex(0);
    setPaymentReceipt(null);
    setCopiedSummary(false);
    setAuditStage('scanning');

    window.setTimeout(() => setScanStepIndex(1), 260);
    window.setTimeout(() => setScanStepIndex(2), 540);
    window.setTimeout(() => {
      const nextAudit = generateMockSeoAudit(validated.normalizedUrl, validated.domain);
      setAuditResult(nextAudit);
      setAuditStage('preview');
    }, 850);
  };

  const handleAuditSubmit = (event) => {
    event.preventDefault();
    startAuditForInput(urlInput);
  };

  const handleTrySample = () => {
    const sampleUrl = 'https://medicsyspharmacy.in';
    setUrlInput(sampleUrl);
    startAuditForInput(sampleUrl);
  };

  const handleConfirmMockRazorpay = () => {
    if (paymentProcessing || !auditResult) return;
    setPaymentProcessing(true);

    window.setTimeout(() => {
      const methodObj =
        MOCK_RAZORPAY_METHODS.find((m) => m.id === selectedPayMethod) ||
        MOCK_RAZORPAY_METHODS[0];
      const randomToken = Math.random().toString(36).slice(2, 8).toUpperCase();
      setPaymentReceipt({
        paymentId: `pay_mock_${randomToken}`,
        orderId: `order_mock_${Date.now().toString().slice(-6)}`,
        amountInr: SEO_REPORT_PRICE_INR,
        methodLabel: methodObj.label,
        paidAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
      setPaymentProcessing(false);
      setPaymentModalOpen(false);
      setAuditStage('unlocked');
    }, 550);
  };

  const handleCopyReport = async () => {
    if (!auditResult || !paymentReceipt) return;
    const text = formatSeoAuditReportText(auditResult, paymentReceipt);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedSummary(true);
        window.setTimeout(() => setCopiedSummary(false), 2200);
      }
    } catch {
      setCopiedSummary(false);
    }
  };

  const handleDownloadReport = () => {
    if (!auditResult || !paymentReceipt) return;
    const text = formatSeoAuditReportText(auditResult, paymentReceipt);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `${auditResult.domain}-seo-audit-report.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const handleResetAudit = () => {
    setUrlInput('');
    setUrlError('');
    setAuditResult(null);
    setPaymentReceipt(null);
    setCopiedSummary(false);
    setAuditStage('idle');
  };

  const scoreToneClass =
    auditResult && auditResult.overallScore >= 75
      ? 'seo-score-badge--good'
      : auditResult && auditResult.overallScore >= 60
        ? 'seo-score-badge--mid'
        : 'seo-score-badge--low';

  return (
    <section id="seo-audit" className="hero-section seo-hero-section">
      <div className="deco-blob hero-blob-right" aria-hidden="true" />
      <div className="deco-blob hero-blob-bottom" aria-hidden="true" />
      <Plus className="deco-plus" size={34} style={{ top: '12%', left: '46%' }} aria-hidden="true" />
      <Plus className="deco-plus" size={26} style={{ bottom: '16%', right: '7%' }} aria-hidden="true" />

      <div className="container">
        <div className="seo-hero-grid">
          <div className="hero-content">
            <div className="hero-copy">
              <span className="eyebrow-badge">
                <TrendingUp size={15} aria-hidden="true" />
                Pharmacy SEO &amp; Search Visibility
              </span>

              <h1 className="hero-title">
                Grow Your Pharmacy <span className="text-accent">Visibility</span>
              </h1>

              <p className="hero-supporting">
                Instant SEO Audits Built for Pharmacy Websites.
              </p>

              <p className="hero-description">
                Enter your pharmacy website URL to run a quick visibility check across local
                search, medicine page metadata, and Pharmacy schema. Unlock the full
                actionable SEO report via Razorpay for just ₹{SEO_REPORT_PRICE_INR}.
              </p>
            </div>

            <form
              className="card seo-url-form-card"
              onSubmit={handleAuditSubmit}
              noValidate
            >
              <label htmlFor="pharmacy-seo-url" className="field-label">
                Enter Your Pharmacy Website URL
              </label>

              <div className="seo-url-input-row">
                <div className="input-with-icon seo-url-input-wrap">
                  <Globe className="input-icon" size={18} aria-hidden="true" />
                  <input
                    id="pharmacy-seo-url"
                    type="url"
                    inputMode="url"
                    className="form-input form-input--with-icon"
                    placeholder="https://yourpharmacy.in"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (urlError) setUrlError('');
                    }}
                    disabled={auditStage === 'scanning'}
                    aria-invalid={Boolean(urlError)}
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn--accent seo-run-btn"
                  disabled={auditStage === 'scanning'}
                >
                  {auditStage === 'scanning' ? (
                    <>
                      <LoaderCircle size={17} className="seo-spin" aria-hidden="true" />
                      <span>Auditing...</span>
                    </>
                  ) : (
                    <>
                      <Search size={17} aria-hidden="true" />
                      <span>Run SEO Audit</span>
                    </>
                  )}
                </button>
              </div>

              {urlError && (
                <div className="auth-error-box" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                  <span>{urlError}</span>
                </div>
              )}

              <div className="seo-form-meta">
                <span className="seo-form-meta__hint">
                  Mock SEO audit preview is free • Full report is ₹{SEO_REPORT_PRICE_INR} via Razorpay (Demo)
                </span>
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={handleTrySample}
                  disabled={auditStage === 'scanning'}
                >
                  Try sample: medicsyspharmacy.in
                </button>
              </div>
            </form>

            <ul className="hero-highlights" aria-label="SEO Audit Highlights">
              <li className="hero-highlight-item">
                <span className="hero-highlight-icon">
                  <MapPin size={16} aria-hidden="true" />
                </span>
                <span>Local Google Maps SEO</span>
              </li>
              <li className="hero-highlight-item">
                <span className="hero-highlight-icon">
                  <Code2 size={16} aria-hidden="true" />
                </span>
                <span>Pharmacy &amp; Medicine Schema</span>
              </li>
              <li className="hero-highlight-item">
                <span className="hero-highlight-icon">
                  <IndianRupee size={16} aria-hidden="true" />
                </span>
                <span>₹{SEO_REPORT_PRICE_INR} Razorpay Report (Mock)</span>
              </li>
            </ul>

            <p className="seo-trust-note">
              <ShieldCheck size={16} className="text-primary-brand" aria-hidden="true" />
              <span>
                Trusted by local pharmacies across India to spot search gaps and boost organic visibility.
              </span>
            </p>
          </div>

          <div id="audit-scope" className="seo-audit-panel">
            <div className="card seo-report-card">
              <div className="card-top-row seo-report-card__head">
                <div className="seo-report-card__title-wrap">
                  <div className="icon-circle">
                    {auditStage === 'unlocked' ? (
                      <Unlock size={22} aria-hidden="true" />
                    ) : (
                      <Sparkles size={22} aria-hidden="true" />
                    )}
                  </div>
                  <div className="seo-report-card__heading">
                    <h2 className="seo-report-card__title">
                      {auditResult
                        ? `SEO Audit: ${auditResult.domain}`
                        : 'Pharmacy SEO Audit Report'}
                    </h2>
                    <p className="seo-report-card__subtitle">
                      {auditStage === 'idle' &&
                        'What our pharmacy search visibility check covers'}
                      {auditStage === 'scanning' &&
                        `Running mock SEO diagnostics on ${scanningDomain}...`}
                      {auditStage === 'preview' &&
                        `Audited ${auditResult?.auditedAt} • Free Preview`}
                      {auditStage === 'unlocked' &&
                        `Full Visibility Report Unlocked • Ref ${paymentReceipt?.paymentId}`}
                    </p>
                  </div>
                </div>

                <span className="card-pill-tag">
                  {auditStage === 'idle' && `₹${SEO_REPORT_PRICE_INR} Full Report`}
                  {auditStage === 'scanning' && 'Scanning'}
                  {auditStage === 'preview' && 'Preview Ready'}
                  {auditStage === 'unlocked' && 'Paid • ₹20'}
                </span>
              </div>

              {auditStage === 'idle' && (
                <div className="seo-idle-body">
                  <div className="seo-pillar-list">
                    {SEO_AUDIT_PILLARS.map((pillar, index) => (
                      <div key={pillar.id} className="seo-pillar-item">
                        <span className="seo-pillar-item__num">{index + 1}</span>
                        <div>
                          <div className="seo-pillar-item__title">{pillar.title}</div>
                          <div className="seo-pillar-item__desc">{pillar.description}</div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="demo-notice">
                    <strong>How it works:</strong> Paste your pharmacy URL, get a free instant
                    SEO score &amp; top findings, then pay <strong>₹{SEO_REPORT_PRICE_INR} via Razorpay (mock)</strong> to
                    unlock the complete action checklist &amp; keyword plan.
                  </div>
                </div>
              )}

              {auditStage === 'scanning' && (
                <div className="seo-scanning-body" role="status" aria-live="polite">
                  <div className="seo-scanning-banner">
                    <LoaderCircle size={22} className="seo-spin text-primary-brand" aria-hidden="true" />
                    <div>
                      <div className="seo-scanning-banner__title">
                        Analyzing {scanningDomain}
                      </div>
                      <div className="seo-scanning-banner__desc">
                        Simulating crawl, schema validation, and local pharmacy ranking checks...
                      </div>
                    </div>
                  </div>

                  <ul className="seo-scan-steps">
                    {SCAN_STEPS.map((label, idx) => {
                      const done = idx < scanStepIndex;
                      const active = idx === scanStepIndex;
                      return (
                        <li
                          key={label}
                          className={`seo-scan-step ${done ? 'seo-scan-step--done' : ''} ${active ? 'seo-scan-step--active' : ''}`}
                        >
                          <span className="seo-scan-step__dot" aria-hidden="true">
                            {done ? <Check size={13} /> : idx + 1}
                          </span>
                          <span>{label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {(auditStage === 'preview' || auditStage === 'unlocked') && auditResult && (
                <div className="seo-results-body">
                  {auditStage === 'unlocked' && paymentReceipt && (
                    <div className="demo-notice seo-receipt-box" role="status">
                      <CheckCircle2 size={18} className="text-primary-brand" style={{ flexShrink: 0 }} aria-hidden="true" />
                      <div>
                        <strong>Mock Razorpay Payment Successful</strong> — ₹{paymentReceipt.amountInr}.00
                        INR via {paymentReceipt.methodLabel} &bull; Ref: {paymentReceipt.paymentId}
                      </div>
                    </div>
                  )}

                  <div className="seo-score-overview">
                    <div className={`seo-score-badge ${scoreToneClass}`}>
                      <span className="seo-score-badge__value">{auditResult.overallScore}</span>
                      <span className="seo-score-badge__max">/100</span>
                    </div>

                    <div className="seo-score-meta">
                      <span className="card-pill-tag">{auditResult.scoreBand}</span>
                      <p className="seo-score-meta__url">{auditResult.normalizedUrl}</p>
                    </div>
                  </div>

                  <div className="seo-metrics-grid">
                    {auditResult.metrics.map((metric) => (
                      <div key={metric.id} className="seo-metric-box">
                        <div className="seo-metric-box__row">
                          <span className="seo-metric-box__label">{metric.label}</span>
                          <span className="seo-metric-box__val">{metric.score}/100</span>
                        </div>
                        <div className="seo-progress-track" aria-hidden="true">
                          <div
                            className="seo-progress-fill"
                            style={{ width: `${metric.score}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {auditStage === 'preview' && (
                    <>
                      <div className="seo-findings-preview">
                        <h3 className="seo-section-label">Free Preview Findings</h3>
                        <ul className="seo-findings-list">
                          {auditResult.previewFindings.map((finding) => (
                            <li key={finding.text} className="seo-finding-item">
                              <span className="card-pill-tag">{finding.severity}</span>
                              <span>{finding.text}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="seo-paywall-box">
                        <div className="seo-paywall-box__head">
                          <span className="seo-paywall-box__lock">
                            <Lock size={16} aria-hidden="true" />
                          </span>
                          <div>
                            <h3 className="seo-paywall-box__title">
                              Unlock Full SEO Action Plan &amp; Keyword Report
                            </h3>
                            <p className="seo-paywall-box__desc">
                              Includes all 6 prioritized fixes for {auditResult.domain}, schema
                              recommendations, local search keywords &amp; downloadable `.txt` report.
                            </p>
                          </div>
                        </div>

                        <div className="seo-paywall-box__actions">
                          <button
                            type="button"
                            className="btn btn--accent seo-pay-btn"
                            onClick={() => setPaymentModalOpen(true)}
                          >
                            <IndianRupee size={16} aria-hidden="true" />
                            <span>Pay ₹{SEO_REPORT_PRICE_INR} via Razorpay &amp; Unlock Report</span>
                          </button>
                          <span className="seo-paywall-box__mock-note">
                            Simulated mock Razorpay payment (₹{SEO_REPORT_PRICE_INR} INR) — no real money charged.
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  {auditStage === 'unlocked' && (
                    <div className="seo-full-report">
                      <div>
                        <h3 className="seo-section-label">
                          Prioritized Action Plan ({auditResult.actionItems.length} Fixes)
                        </h3>
                        <div className="seo-action-list">
                          {auditResult.actionItems.map((item, idx) => (
                            <div key={item.title} className="seo-action-card">
                              <div className="seo-action-card__head">
                                <span className="seo-action-card__title">
                                  {idx + 1}. {item.title}
                                </span>
                                <span className="card-pill-tag">{item.priority}</span>
                              </div>
                              <p className="seo-action-card__detail">{item.detail}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <h3 className="seo-section-label">
                          Recommended Local Pharmacy Keywords
                        </h3>
                        <div className="seo-keyword-chips">
                          {auditResult.keywordIdeas.map((kw) => (
                            <span key={kw} className="card-pill-tag">
                              {kw}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="seo-report-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={handleDownloadReport}
                        >
                          <Download size={15} aria-hidden="true" />
                          <span>Download Report (.txt)</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={handleCopyReport}
                        >
                          {copiedSummary ? (
                            <>
                              <Check size={15} aria-hidden="true" />
                              <span>Copied Summary</span>
                            </>
                          ) : (
                            <>
                              <Copy size={15} aria-hidden="true" />
                              <span>Copy Summary</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={handleResetAudit}
                        >
                          <RotateCcw size={15} aria-hidden="true" />
                          <span>Audit Another URL</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {paymentModalOpen && auditResult && (
        <div
          className="overlay-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Razorpay Mock Checkout"
          onClick={(e) => {
            if (e.target === e.currentTarget && !paymentProcessing) {
              setPaymentModalOpen(false);
            }
          }}
        >
          <div className="modal-panel seo-rzp-modal">
            <div className="modal-header">
              <div>
                <span className="eyebrow-badge">Razorpay Checkout (Mock)</span>
                <h3 className="modal-title" style={{ marginTop: 6 }}>
                  Unlock Full SEO Report
                </h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close Razorpay Mock Checkout"
                onClick={() => !paymentProcessing && setPaymentModalOpen(false)}
                disabled={paymentProcessing}
              >
                <X size={18} />
              </button>
            </div>

            <div className="seo-rzp-summary">
              <div>
                <div className="seo-rzp-summary__merchant">Medicsys Pharmacy SEO</div>
                <div className="seo-rzp-summary__target">
                  Audit report for <strong>{auditResult.domain}</strong>
                </div>
              </div>
              <div className="seo-rzp-summary__amount">₹{SEO_REPORT_PRICE_INR}.00</div>
            </div>

            <div className="seo-rzp-methods" role="radiogroup" aria-label="Mock Razorpay payment method">
              {MOCK_RAZORPAY_METHODS.map((method) => {
                const isSelected = selectedPayMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`seo-rzp-method-btn ${isSelected ? 'seo-rzp-method-btn--active' : ''}`}
                    onClick={() => setSelectedPayMethod(method.id)}
                    disabled={paymentProcessing}
                  >
                    <span className="seo-rzp-method-btn__radio" aria-hidden="true" />
                    <span className="seo-rzp-method-btn__copy">
                      <span className="seo-rzp-method-btn__title">{method.label}</span>
                      <span className="seo-rzp-method-btn__sub">{method.subtitle}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="demo-notice">
              Mock Razorpay simulation for demo purposes only — clicking Pay immediately unlocks
              your ₹{SEO_REPORT_PRICE_INR} report without charging any real payment method.
            </div>

            <div className="seo-rzp-footer">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setPaymentModalOpen(false)}
                disabled={paymentProcessing}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--accent"
                onClick={handleConfirmMockRazorpay}
                disabled={paymentProcessing}
              >
                {paymentProcessing ? (
                  <>
                    <LoaderCircle size={16} className="seo-spin" aria-hidden="true" />
                    <span>Confirming ₹{SEO_REPORT_PRICE_INR}...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={16} aria-hidden="true" />
                    <span>Pay ₹{SEO_REPORT_PRICE_INR}.00 (Mock Razorpay)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
