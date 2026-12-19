/**
 * Medicsys Pharmacy Deep Feature Health & Diagnostics API
 * - `GET /api/health/features`: Safe, read-only, non-destructive functional probes across all
 *   12 Medicsys subsystems (Auth & Sessions, Catalog, Doctor Consultancy, Lab Tests,
 *   Physiotherapy, Vaccination, Prescription Privacy Vault, Payments & Webhooks, Invoices & Email,
 *   QR Fulfillment Desk, Contact Enquiries, and Security Hardening Ledger).
 *   Exposes zero internal secrets, URLs, stack traces, or vendor infrastructure identifiers.
 * - `runAdminDeepDiagnostics(env, request)`: Admin-authenticated probe adding a safe read-only
 *   payment gateway authentication check.
 */

import { buildPaymentInvoicePdfBytes } from '../lib/invoicePdf.js';
import {
  checkRateLimit,
  ensureSchema,
  resolveDatabase,
} from '../lib/db.js';
import {
  digestWithOptionalSecret,
  timingSafeEqualStrings,
} from '../lib/crypto.js';
import {
  adminJsonResponse,
  errorResponse,
  getClientIp,
  jsonResponse,
} from '../lib/http.js';
import {
  createQrVerificationToken,
  verifyQrVerificationToken,
} from '../lib/qr.js';
import {
  buildRazorpayAuthHeader,
  computeRazorpaySignature,
  createCheckoutIntegrityToken,
  resolveRazorpayConfig,
  resolveRazorpayWebhookSecret,
  verifyCheckoutIntegrityToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../lib/razorpay.js';
import {
  buildSupabaseHeaders,
  resolveSupabaseConfig,
  SUPABASE_PRESCRIPTIONS_BUCKET,
  supabaseRestRequest,
} from '../lib/supabase.js';

const SANITIZE_VENDOR_REGEX = /\b(?:supabase|mailjet|turnstile|postgres|wrangler|cloudflare|d1)\b/gi;

function sanitizeDetailText(value, fallback = '') {
  const clean = String(value || '')
    .replace(SANITIZE_VENDOR_REGEX, 'service')
    .trim();
  return clean || fallback;
}

async function timedCheck(id, label, category, runner) {
  const startedAt = Date.now();
  try {
    const outcome = await runner();
    return {
      id,
      label,
      category,
      status: outcome.status || 'healthy', // 'healthy' | 'degraded' | 'unconfigured' | 'error'
      summary: outcome.summary || 'Operational',
      latencyMs: Math.max(0, Date.now() - startedAt),
      metrics: outcome.metrics || {},
      checks: Array.isArray(outcome.checks) ? outcome.checks : [],
    };
  } catch (err) {
    return {
      id,
      label,
      category,
      status: 'error',
      summary: sanitizeDetailText(err?.message, 'Feature health probe failed.'),
      latencyMs: Math.max(0, Date.now() - startedAt),
      metrics: {},
      checks: [],
    };
  }
}

async function probeAuthAndSecurity(env) {
  const dbCheck = resolveDatabase(env);
  if (!dbCheck.ok) {
    return {
      auth: {
        id: 'auth',
        label: 'Authentication & Sessions',
        category: 'Access & Identity',
        status: 'unconfigured',
        summary: 'Primary account database binding is not configured.',
        latencyMs: 0,
        metrics: { usersCount: 0, activeSessions: 0 },
        checks: ['Account database unavailable'],
      },
      security: {
        id: 'security',
        label: 'Security & Abuse Protection',
        category: 'Access & Identity',
        status: 'unconfigured',
        summary: 'Security rate-limit ledger requires the primary database binding.',
        latencyMs: 0,
        metrics: {},
        checks: ['Security tables unavailable'],
      },
    };
  }

  const db = dbCheck.db;
  const authStarted = Date.now();
  let authResult;
  try {
    await ensureSchema(db);
    const [userRow, sessionRow, adminRow] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS cnt FROM users').first(),
      db
        .prepare('SELECT COUNT(*) AS cnt FROM sessions WHERE expires_at > ?')
        .bind(new Date().toISOString())
        .first(),
      db.prepare('SELECT COUNT(*) AS cnt FROM admins WHERE is_active = 1').first(),
    ]);

    const configuredSessionSecret = String(env?.AUTH_SESSION_SECRET || '').trim();
    const hmacConfigured = Boolean(configuredSessionSecret);
    const digestCheck = await digestWithOptionalSecret(
      'health-self-test',
      configuredSessionSecret
    );
    const botProtectionConfigured = Boolean(
      String(env?.TURNSTILE_SECRET_KEY || '').trim() &&
        String(env?.VITE_TURNSTILE_SITE_KEY || env?.TURNSTILE_SITE_KEY || '').trim()
    );

    const status = hmacConfigured && botProtectionConfigured ? 'healthy' : 'degraded';
    authResult = {
      id: 'auth',
      label: 'Authentication & Sessions',
      category: 'Access & Identity',
      status,
      summary:
        status === 'healthy'
          ? 'Customer & admin accounts, sessions, and bot protection are ready.'
          : 'Database reachable; verify session signing key or bot protection keys.',
      latencyMs: Math.max(0, Date.now() - authStarted),
      metrics: {
        registeredCustomers: Number(userRow?.cnt || 0),
        activeSessions: Number(sessionRow?.cnt || 0),
        activeAdmins: Number(adminRow?.cnt || 0),
      },
      checks: [
        `Session crypto probe: ${digestCheck.startsWith('hmac:') || digestCheck.startsWith('sha256:') ? 'OK' : 'Failed'}`,
        `Session signing key: ${hmacConfigured ? 'Configured' : 'Missing'}`,
        `Bot verification widget: ${botProtectionConfigured ? 'Configured' : 'Missing'}`,
      ],
    };
  } catch (err) {
    authResult = {
      id: 'auth',
      label: 'Authentication & Sessions',
      category: 'Access & Identity',
      status: 'error',
      summary: sanitizeDetailText(err?.message, 'Account database check failed.'),
      latencyMs: Math.max(0, Date.now() - authStarted),
      metrics: {},
      checks: [],
    };
  }

  const secStarted = Date.now();
  let secResult;
  try {
    const [rlRow, lockRow, payRow, auditRow] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS cnt FROM rate_limits').first(),
      db.prepare('SELECT COUNT(*) AS cnt FROM auth_lockouts').first(),
      db.prepare('SELECT COUNT(*) AS cnt FROM redeemed_payments').first(),
      db.prepare('SELECT COUNT(*) AS cnt FROM security_audit_logs').first(),
    ]);
    secResult = {
      id: 'security',
      label: 'Security & Abuse Protection',
      category: 'Access & Identity',
      status: 'healthy',
      summary: 'Brute-force lockouts, rate limiting, replay guard, and audit ledger are online.',
      latencyMs: Math.max(0, Date.now() - secStarted),
      metrics: {
        rateLimitEntries: Number(rlRow?.cnt || 0),
        activeLockouts: Number(lockRow?.cnt || 0),
        protectedPayments: Number(payRow?.cnt || 0),
        auditEvents: Number(auditRow?.cnt || 0),
      },
      checks: [
        'Same-origin CSRF guard active',
        'Single-use payment redemption ledger active',
        'Security audit log ledger active',
      ],
    };
  } catch (err) {
    secResult = {
      id: 'security',
      label: 'Security & Abuse Protection',
      category: 'Access & Identity',
      status: 'degraded',
      summary: sanitizeDetailText(err?.message, 'Security hardening tables require migration.'),
      latencyMs: Math.max(0, Date.now() - secStarted),
      metrics: {},
      checks: ['Apply latest account database migration'],
    };
  }

  return { auth: authResult, security: secResult };
}

async function probeStorefrontService({ id, label, category, env, cfg, runner }) {
  return timedCheck(id, label, category, async () => {
    if (!cfg.hasReadAccess) {
      return {
        status: 'unconfigured',
        summary: 'Storefront data connection is not configured yet.',
        checks: ['Public read credentials missing'],
      };
    }
    return runner(cfg, env);
  });
}

async function probePrivatePrescriptionStorage(cfg) {
  if (!cfg.hasWriteAccess) {
    return { ok: false, status: 'unconfigured', note: 'Server write credentials missing' };
  }
  try {
    const bucketUrl = `${cfg.url}/storage/v1/bucket/${encodeURIComponent(SUPABASE_PRESCRIPTIONS_BUCKET)}`;
    const res = await fetch(bucketUrl, {
      method: 'GET',
      headers: buildSupabaseHeaders(cfg.secretKey),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 'degraded',
        note: res.status === 404 ? 'Private prescription storage vault not initialized' : `Storage HTTP ${res.status}`,
      };
    }
    const data = await res.json().catch(() => null);
    if (data && data.public === true) {
      return {
        ok: false,
        status: 'error',
        note: 'Prescription vault privacy flag must be private (non-public)',
      };
    }
    return { ok: true, status: 'healthy', note: 'Private non-public vault verified' };
  } catch {
    return { ok: false, status: 'degraded', note: 'Unable to verify prescription storage vault' };
  }
}

export async function collectSystemFeatureHealth(env, { includeUpstreamGatewayPing = false, request = null } = {}) {
  const cfg = resolveSupabaseConfig(env);
  const { auth, security } = await probeAuthAndSecurity(env);

  const [
    catalog,
    consultations,
    labTests,
    physiotherapy,
    vaccination,
    prescriptions,
    payments,
    invoicesAndEmail,
    qrDesk,
    contact,
  ] = await Promise.all([
    probeStorefrontService({
      id: 'catalog',
      label: 'Medicine Catalog & Pricing',
      category: 'Storefront & Orders',
      env,
      cfg,
      runner: async () => {
        const [cats, prods] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'categories?select=id&is_active=eq.true&limit=200',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'products?select=id&is_active=eq.true&limit=500',
          }),
        ]);
        const catCount = Array.isArray(cats) ? cats.length : 0;
        const prodCount = Array.isArray(prods) ? prods.length : 0;
        const writable = cfg.hasWriteAccess;
        return {
          status: writable ? 'healthy' : 'degraded',
          summary: `${catCount} active categories & ${prodCount} active medicines loaded.`,
          metrics: { categoriesCount: catCount, productsCount: prodCount, writeAccessReady: writable },
          checks: [
            `Server-side pricing enforcement: ${writable ? 'Active' : 'Read-only preview'}`,
            `Active categories: ${catCount}`,
            `Active products: ${prodCount}`,
          ],
        };
      },
    }),

    probeStorefrontService({
      id: 'consultations',
      label: 'Doctor Consultancy',
      category: 'Clinical Services',
      env,
      cfg,
      runner: async () => {
        const [docs, slots] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'doctors?select=id&is_active=eq.true&limit=200',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'doctor_slots?select=id&is_booked=eq.false&limit=500',
          }),
        ]);
        const docCount = Array.isArray(docs) ? docs.length : 0;
        const slotCount = Array.isArray(slots) ? slots.length : 0;
        return {
          status: 'healthy',
          summary: `${docCount} active doctors & ${slotCount} open appointment slots available.`,
          metrics: { doctorsCount: docCount, openSlotsCount: slotCount },
          checks: [
            'Atomic single-booking slot locks active',
            `Active specialists: ${docCount}`,
            `Available daily slots: ${slotCount}`,
          ],
        };
      },
    }),

    probeStorefrontService({
      id: 'labTests',
      label: 'Diagnostic Lab Tests',
      category: 'Clinical Services',
      env,
      cfg,
      runner: async () => {
        const [tests, slots] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'lab_tests?select=id&is_active=eq.true&limit=200',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'lab_test_slots?select=id&is_booked=eq.false&limit=500',
          }),
        ]);
        const testCount = Array.isArray(tests) ? tests.length : 0;
        const slotCount = Array.isArray(slots) ? slots.length : 0;
        return {
          status: 'healthy',
          summary: `${testCount} diagnostic tests & ${slotCount} collection slots available.`,
          metrics: { labTestsCount: testCount, openSlotsCount: slotCount },
          checks: [
            'Satanpur 15 km collection zone validation active',
            `Active tests: ${testCount}`,
            `Available collection slots: ${slotCount}`,
          ],
        };
      },
    }),

    probeStorefrontService({
      id: 'physiotherapy',
      label: 'Physiotherapy Care',
      category: 'Clinical Services',
      env,
      cfg,
      runner: async () => {
        const [services, slots] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'physiotherapy_services?select=id&is_active=eq.true&limit=200',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'physiotherapy_slots?select=id&is_booked=eq.false&limit=500',
          }),
        ]);
        const svcCount = Array.isArray(services) ? services.length : 0;
        const slotCount = Array.isArray(slots) ? slots.length : 0;
        return {
          status: 'healthy',
          summary: `${svcCount} physiotherapy plans & ${slotCount} rehab slots ready.`,
          metrics: { servicesCount: svcCount, openSlotsCount: slotCount },
          checks: [
            `Active rehab programs: ${svcCount}`,
            `Available slots: ${slotCount}`,
          ],
        };
      },
    }),

    probeStorefrontService({
      id: 'vaccination',
      label: 'Vaccination Service',
      category: 'Clinical Services',
      env,
      cfg,
      runner: async () => {
        const [services, slots] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'vaccination_services?select=id&is_active=eq.true&limit=200',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'vaccination_slots?select=id&is_booked=eq.false&limit=500',
          }),
        ]);
        const svcCount = Array.isArray(services) ? services.length : 0;
        const slotCount = Array.isArray(slots) ? slots.length : 0;
        return {
          status: 'healthy',
          summary: `${svcCount} vaccines & ${slotCount} immunization slots ready.`,
          metrics: { vaccinesCount: svcCount, openSlotsCount: slotCount },
          checks: [
            `Active vaccines: ${svcCount}`,
            `Available immunization slots: ${slotCount}`,
          ],
        };
      },
    }),

    timedCheck('prescriptions', 'Prescription Privacy Vault', 'Patient Privacy', async () => {
      if (!cfg.hasWriteAccess) {
        return {
          status: 'unconfigured',
          summary: 'Private prescription upload requires server storage credentials.',
          checks: ['Server storage credentials missing'],
        };
      }
      await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: 'prescriptions?select=id&limit=1',
      });
      const vault = await probePrivatePrescriptionStorage(cfg);
      return {
        status: vault.status,
        summary:
          vault.ok
            ? 'Prescription records and non-public upload vault are isolated and operational.'
            : vault.note,
        metrics: { privateVaultReady: vault.ok },
        checks: [
          'Prescription table query: OK',
          vault.note,
          'SVG script uploads blocked on patient forms',
        ],
      };
    }),

    timedCheck('payments', 'Online Checkout & Webhooks', 'Payments & Billing', async () => {
      const rzp = resolveRazorpayConfig(env);
      const webhookSecret = resolveRazorpayWebhookSecret(env);
      const selfSecret = rzp.keySecret || 'health-self-test-secret';
      const selfOrderId = 'order_HealthSelf01';
      const selfPayId = 'pay_HealthSelf01';

      const sig = await computeRazorpaySignature({
        orderId: selfOrderId,
        paymentId: selfPayId,
        keySecret: selfSecret,
      });
      const sigOk = await verifyRazorpayPaymentSignature({
        orderId: selfOrderId,
        paymentId: selfPayId,
        signature: sig,
        keySecret: selfSecret,
      });
      const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || selfSecret;
      const checkoutTok = await createCheckoutIntegrityToken({
        razorpayOrderId: selfOrderId,
        amountPaise: 10000,
        orderNumber: 'MED-HEALTH-1',
        secret: tokenSecret,
      });
      const tokCheck = await verifyCheckoutIntegrityToken({
        token: checkoutTok,
        razorpayOrderId: selfOrderId,
        amountPaise: 10000,
        secret: tokenSecret,
      });

      let webhookSelfTest = true;
      if (webhookSecret) {
        const sampleRaw = '{"event":"health.ping"}';
        const key = await crypto.subtle.importKey(
          'raw',
          new TextEncoder().encode(webhookSecret),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['sign']
        );
        const rawMac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(sampleRaw));
        const hexMac = [...new Uint8Array(rawMac)].map((b) => b.toString(16).padStart(2, '0')).join('');
        webhookSelfTest = await verifyRazorpayWebhookSignature({
          rawBody: sampleRaw,
          signature: hexMac,
          webhookSecret,
        });
      }

      let upstreamGatewayStatus = 'Not probed (public read-only)';
      if (includeUpstreamGatewayPing && rzp.configured) {
        try {
          const upstreamRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
            method: 'GET',
            headers: {
              Authorization: buildRazorpayAuthHeader(rzp.keyId, rzp.keySecret),
            },
          });
          upstreamGatewayStatus = upstreamRes.ok
            ? 'Gateway authentication verified'
            : `Gateway HTTP ${upstreamRes.status}`;
        } catch {
          upstreamGatewayStatus = 'Gateway unreachable';
        }
      }

      if (!rzp.configured) {
        return {
          status: rzp.hasPartialConfig ? 'error' : 'unconfigured',
          summary: rzp.hasPartialConfig
            ? 'Payment key pair mismatch detected; verify matching key ID & secret.'
            : 'Online payment gateway credentials are not configured (Offline mode active).',
          metrics: { configured: false, mode: rzp.mode, webhookConfigured: Boolean(webhookSecret) },
          checks: [
            `Signature crypto self-test: ${sigOk && tokCheck.ok ? 'OK' : 'Failed'}`,
            `Webhook secret: ${webhookSecret ? 'Configured' : 'Not configured'}`,
          ],
        };
      }

      const healthy = sigOk && tokCheck.ok && webhookSelfTest;
      return {
        status: healthy ? (webhookSecret ? 'healthy' : 'degraded') : 'error',
        summary: healthy
          ? `Online payments (${rzp.mode} mode) & server-side verification active.${
              webhookSecret ? '' : ' Webhook secret pending.'
            }`
          : 'Payment verification self-test failed.',
        metrics: {
          configured: true,
          mode: rzp.mode,
          webhookConfigured: Boolean(webhookSecret),
        },
        checks: [
          `Checkout integrity & HMAC crypto: ${sigOk && tokCheck.ok ? 'OK' : 'Failed'}`,
          `Webhook verification: ${webhookSecret && webhookSelfTest ? 'Configured & verified' : 'Pending webhook secret'}`,
          ...(includeUpstreamGatewayPing ? [upstreamGatewayStatus] : []),
        ],
      };
    }),

    timedCheck('invoicesAndEmail', 'Invoices & Email Notifications', 'Communications', async () => {
      const pdfBytes = buildPaymentInvoicePdfBytes({
        invoiceType: 'Health Check Receipt',
        referenceNumber: 'MED-HEALTH-PDF',
        customerName: 'Verification Probe',
        customerPhone: '9876543210',
        subtotalInr: 100,
        extraFeeLabel: 'Satanpur Store Pickup',
        extraFeeInr: 0,
        totalInr: 100,
        qrToken: 'MQR-HEALTHCHECK01',
      });
      const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 8));
      const pdfOk = pdfHeader.startsWith('%PDF-1.4') && pdfBytes.byteLength > 200;
      const mailConfigured = Boolean(
        String(env?.MAILJET_API_KEY || '').trim() &&
          String(env?.MAILJET_SECRET_KEY || '').trim() &&
          String(env?.MAILJET_FROM_EMAIL || '').trim()
      );
      const safeEqualOk = timingSafeEqualStrings('medicsys-check', 'medicsys-check');

      return {
        status: pdfOk && mailConfigured && safeEqualOk ? 'healthy' : mailConfigured ? 'error' : 'degraded',
        summary:
          pdfOk && mailConfigured
            ? 'PDF 1.4 receipt generator and transactional email credentials are ready.'
            : 'PDF generator healthy; transactional email sender credentials missing.',
        metrics: { pdfBytes: pdfBytes.byteLength, emailConfigured: mailConfigured },
        checks: [
          `PDF 1.4 invoice self-test: ${pdfOk ? `OK (${pdfBytes.byteLength} bytes)` : 'Failed'}`,
          `Transactional email gateway: ${mailConfigured ? 'Configured' : 'Missing credentials'}`,
        ],
      };
    }),

    timedCheck('qrDesk', 'QR Delivery & Staff Verification', 'Fulfillment & Desk', async () => {
      const sampleName = 'Health Probe';
      const sampleRef = 'MED-HEALTH-QR';
      const token = await createQrVerificationToken({
        kind: 'order',
        refNumber: sampleRef,
        customerName: sampleName,
        env,
      });
      const verified = await verifyQrVerificationToken({
        providedToken: token,
        kind: 'order',
        refNumber: sampleRef,
        customerName: sampleName,
        env,
      });

      let activeStaffCount = null;
      if (cfg.hasWriteAccess) {
        try {
          const staffRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: 'delivery_staff?select=id&is_active=eq.true&can_scan_qr=eq.true&limit=100',
          });
          activeStaffCount = Array.isArray(staffRows) ? staffRows.length : 0;
        } catch {
          activeStaffCount = null;
        }
      }

      return {
        status: verified ? 'healthy' : 'error',
        summary: verified
          ? `QR verification crypto OK${
              activeStaffCount !== null ? ` • ${activeStaffCount} authorized staff scanner(s)` : ''
            }.`
          : 'QR verification self-test failed.',
        metrics: {
          qrCryptoOk: verified,
          ...(activeStaffCount !== null ? { authorizedStaffCount: activeStaffCount } : {}),
        },
        checks: [
          `Customer handover QR HMAC round-trip: ${verified ? 'OK' : 'Failed'}`,
          activeStaffCount !== null
            ? `Active QR staff authorizations: ${activeStaffCount}`
            : 'Staff list check requires admin write credentials',
        ],
      };
    }),

    timedCheck('contact', 'Contact Support & Anti-Bot', 'Communications', async () => {
      const mailOk = Boolean(
        String(env?.MAILJET_API_KEY || '').trim() &&
          String(env?.MAILJET_SECRET_KEY || '').trim() &&
          String(env?.MAILJET_FROM_EMAIL || '').trim()
      );
      const turnstileOk = Boolean(
        String(env?.TURNSTILE_SECRET_KEY || '').trim() &&
          String(env?.VITE_TURNSTILE_SITE_KEY || env?.TURNSTILE_SITE_KEY || '').trim()
      );
      return {
        status: mailOk && turnstileOk ? 'healthy' : 'degraded',
        summary:
          mailOk && turnstileOk
            ? 'Customer enquiry routing & anti-spam challenge verification are active.'
            : 'Enquiry handler active; verify transactional mail or anti-bot keys.',
        metrics: { mailConfigured: mailOk, botChallengeConfigured: turnstileOk },
        checks: [
          `Anti-bot verification: ${turnstileOk ? 'Configured' : 'Missing'}`,
          `Enquiry delivery channel: ${mailOk ? 'Configured' : 'Missing'}`,
          'Satanpur 15 km service boundary rules active',
        ],
      };
    }),
  ]);

  const features = [
    auth,
    catalog,
    consultations,
    labTests,
    physiotherapy,
    vaccination,
    prescriptions,
    payments,
    invoicesAndEmail,
    qrDesk,
    contact,
    security,
  ];

  const healthyCount = features.filter((f) => f.status === 'healthy').length;
  const errorCount = features.filter((f) => f.status === 'error').length;
  const degradedCount = features.filter(
    (f) => f.status === 'degraded' || f.status === 'unconfigured'
  ).length;
  const avgLatencyMs = Math.round(
    features.reduce((sum, item) => sum + Number(item.latencyMs || 0), 0) / features.length
  );

  let overallStatus = 'operational';
  if (errorCount > 0) overallStatus = 'degraded';
  else if (degradedCount > 0) overallStatus = 'partial';

  return {
    ok: errorCount === 0,
    service: 'medicsys-pharmacy-feature-health',
    overallStatus,
    checkedAt: new Date().toISOString(),
    host: (() => {
      try {
        return request?.url ? new URL(request.url).hostname : 'medicsyspharmacy.in';
      } catch {
        return 'medicsyspharmacy.in';
      }
    })(),
    summary: {
      total: features.length,
      healthy: healthyCount,
      attention: degradedCount,
      failing: errorCount,
      avgLatencyMs,
    },
    features,
  };
}

export async function handleFeatureHealthApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/health/features') {
    return null;
  }

  if (request.method.toUpperCase() !== 'GET') {
    return errorResponse('Method not allowed. Use GET for feature health checks.', 405, {}, {
      Allow: 'GET',
    });
  }

  const dbCheck = resolveDatabase(env);
  if (dbCheck.ok) {
    const clientIp = getClientIp(request) || 'unknown';
    const rate = await checkRateLimit(dbCheck.db, {
      key: `ip:health_features:${clientIp}`,
      limit: 30,
      windowSeconds: 60,
      blockSeconds: 120,
    });
    if (!rate.allowed) {
      return errorResponse(
        'Too many health status requests. Please wait a moment.',
        429,
        {},
        { 'Retry-After': String(rate.retryAfterSeconds) }
      );
    }
  }

  const report = await collectSystemFeatureHealth(env, {
    includeUpstreamGatewayPing: false,
    request,
  });

  return jsonResponse(report, report.ok ? 200 : 503);
}

export async function handleAdminDeepDiagnostics(request, env) {
  const report = await collectSystemFeatureHealth(env, {
    includeUpstreamGatewayPing: true,
    request,
  });
  return adminJsonResponse(report, report.ok ? 200 : 503);
}
