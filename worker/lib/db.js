/**
 * Cloudflare D1 access layer.
 * Uses the native `env.DB` binding by default, with an optional REST API adapter
 * when `CLOUDFLARE_D1_USE_REMOTE_API === "true"` or `env.DB` is unavailable.
 */

import { errorResponse } from './http.js';

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    address_line TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    pincode TEXT NOT NULL DEFAULT '',
    order_alerts INTEGER NOT NULL DEFAULT 1,
    health_tips_digest INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  `CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone)`,
  `CREATE TABLE IF NOT EXISTS otp_challenges (
    id TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    email TEXT NOT NULL,
    otp_salt TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    payload_json TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_otp_email_purpose ON otp_challenges(email, purpose, created_at)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL DEFAULT 'Medicsys Admin',
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    is_active INTEGER NOT NULL DEFAULT 1,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admins_email ON admins(email)`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_hash ON admin_sessions(token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_id ON admin_sessions(admin_id)`,
];

const SECURITY_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key TEXT PRIMARY KEY,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    reset_at TEXT NOT NULL,
    blocked_until TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS auth_lockouts (
    lock_key TEXT PRIMARY KEY,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS redeemed_payments (
    payment_id TEXT PRIMARY KEY,
    razorpay_order_id TEXT NOT NULL DEFAULT '',
    entity_type TEXT NOT NULL,
    reference_number TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_redeemed_payments_rzp_order ON redeemed_payments(razorpay_order_id)`,
  `CREATE TABLE IF NOT EXISTS security_audit_logs (
    id TEXT PRIMARY KEY,
    actor_type TEXT NOT NULL,
    actor_id TEXT NOT NULL DEFAULT '',
    actor_email TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    metadata_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_security_audit_created_at ON security_audit_logs(created_at)`,
];

const initializedDbs = new WeakSet();
const securityInitializedDbs = new WeakSet();

/**
 * Lightweight D1 HTTP API adapter implementing `.prepare().bind().first()/.all()/.run()` and `.batch()`.
 */
function createRemoteD1Adapter({ accountId, databaseId, apiToken }) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/d1/database/${encodeURIComponent(databaseId)}/query`;

  async function executeQuery(sql, params) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sql, params }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      const msg =
        data?.errors?.[0]?.message || `Cloudflare D1 HTTP query failed (${response.status}).`;
      throw new Error(msg);
    }

    const firstResult = Array.isArray(data.result) ? data.result[0] : data.result;
    return {
      success: Boolean(firstResult?.success ?? true),
      results: Array.isArray(firstResult?.results) ? firstResult.results : [],
      meta: firstResult?.meta || {},
    };
  }

  function makeStatement(sql, params = []) {
    return {
      sql,
      params,
      bind(...boundParams) {
        return makeStatement(sql, boundParams);
      },
      async first(colName) {
        const res = await executeQuery(sql, params);
        const row = res.results[0] ?? null;
        if (!row) return null;
        return colName ? row[colName] : row;
      },
      async all() {
        return executeQuery(sql, params);
      },
      async run() {
        return executeQuery(sql, params);
      },
    };
  }

  return {
    prepare(sql) {
      return makeStatement(sql);
    },
    async batch(statements) {
      const results = [];
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      return results;
    },
  };
}

/**
 * Resolve the active D1 database handle from Worker env.
 */
export function resolveDatabase(env) {
  const useRemoteApi = String(env?.CLOUDFLARE_D1_USE_REMOTE_API || '').toLowerCase() === 'true';
  const nativeBinding = env?.DB || env?.medicsys_pharmacy_db || null;

  if (useRemoteApi || !nativeBinding) {
    const accountId = env?.CLOUDFLARE_ACCOUNT_ID;
    const databaseId = env?.CLOUDFLARE_D1_DATABASE_ID;
    const apiToken = env?.CLOUDFLARE_API_TOKEN;

    if (accountId && databaseId && apiToken) {
      return {
        ok: true,
        db: createRemoteD1Adapter({ accountId, databaseId, apiToken }),
      };
    }

    if (useRemoteApi) {
      return {
        ok: false,
        response: errorResponse(
          'CLOUDFLARE_D1_USE_REMOTE_API is enabled, but CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, or CLOUDFLARE_API_TOKEN is missing.',
          503
        ),
      };
    }
  }

  if (nativeBinding) {
    return { ok: true, db: nativeBinding };
  }

  return {
    ok: false,
    response: errorResponse(
      'Cloudflare D1 binding (DB) is not configured. Check wrangler.jsonc and D1 setup.',
      503
    ),
  };
}

/**
 * Ensure tables and indexes exist once per D1 database instance.
 */
export async function ensureSchema(db) {
  if (!db) return;
  if (!initializedDbs.has(db)) {
    const allStatements = [...SCHEMA_STATEMENTS, ...SECURITY_SCHEMA_STATEMENTS];
    if (typeof db.batch === 'function') {
      await db.batch(allStatements.map((sql) => db.prepare(sql)));
    } else {
      for (const sql of allStatements) {
        await db.prepare(sql).run();
      }
    }
    initializedDbs.add(db);
    securityInitializedDbs.add(db);
  }
}

/**
 * Lazily ensure security hardening tables exist even when tests only run 0001+0002 migrations.
 */
export async function ensureSecuritySchema(db) {
  if (!db || securityInitializedDbs.has(db)) return;
  if (typeof db.batch === 'function') {
    await db.batch(SECURITY_SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
  } else {
    for (const sql of SECURITY_SCHEMA_STATEMENTS) {
      await db.prepare(sql).run();
    }
  }
  securityInitializedDbs.add(db);
}

/**
 * Fixed-window rate limiter backed by D1 `rate_limits`.
 */
export async function checkRateLimit(
  db,
  { key, limit = 20, windowSeconds = 60, blockSeconds = 300 } = {}
) {
  if (!db || !key) return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
  try {
    await ensureSecuritySchema(db);
  } catch {
    return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existing = await db
    .prepare('SELECT attempt_count, reset_at, blocked_until FROM rate_limits WHERE rate_key = ? LIMIT 1')
    .bind(key)
    .first();

  if (existing?.blocked_until && Date.parse(existing.blocked_until) > nowMs) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((Date.parse(existing.blocked_until) - nowMs) / 1000)),
    };
  }

  if (!existing || Date.parse(existing.reset_at) <= nowMs) {
    const nextResetIso = new Date(nowMs + windowSeconds * 1000).toISOString();
    await db
      .prepare(
        `INSERT INTO rate_limits (rate_key, attempt_count, reset_at, blocked_until)
         VALUES (?, 1, ?, NULL)
         ON CONFLICT(rate_key) DO UPDATE SET
           attempt_count = 1,
           reset_at = excluded.reset_at,
           blocked_until = NULL`
      )
      .bind(key, nextResetIso)
      .run();
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  const nextCount = Number(existing.attempt_count || 0) + 1;
  if (nextCount > limit) {
    const blockedIso = new Date(nowMs + blockSeconds * 1000).toISOString();
    await db
      .prepare('UPDATE rate_limits SET attempt_count = ?, blocked_until = ? WHERE rate_key = ?')
      .bind(nextCount, blockedIso, key)
      .run();
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, blockSeconds),
    };
  }

  await db
    .prepare('UPDATE rate_limits SET attempt_count = ? WHERE rate_key = ?')
    .bind(nextCount, key)
    .run();

  return {
    allowed: true,
    remaining: Math.max(0, limit - nextCount),
    retryAfterSeconds: 0,
    updatedAt: nowIso,
  };
}

/**
 * Check customer/account brute-force lockout state in D1 `auth_lockouts`.
 */
export async function getAuthLockoutState(db, lockKey) {
  if (!db || !lockKey) return { locked: false, failedAttempts: 0, retryAfterSeconds: 0 };
  try {
    await ensureSecuritySchema(db);
  } catch {
    return { locked: false, failedAttempts: 0, retryAfterSeconds: 0 };
  }

  const row = await db
    .prepare('SELECT failed_attempts, locked_until FROM auth_lockouts WHERE lock_key = ? LIMIT 1')
    .bind(lockKey)
    .first();

  if (!row) return { locked: false, failedAttempts: 0, retryAfterSeconds: 0 };

  const nowMs = Date.now();
  if (row.locked_until && Date.parse(row.locked_until) > nowMs) {
    return {
      locked: true,
      failedAttempts: Number(row.failed_attempts || 0),
      retryAfterSeconds: Math.max(1, Math.ceil((Date.parse(row.locked_until) - nowMs) / 1000)),
    };
  }

  if (row.locked_until) {
    await clearAuthFailures(db, lockKey);
    return { locked: false, failedAttempts: 0, retryAfterSeconds: 0 };
  }

  return { locked: false, failedAttempts: Number(row.failed_attempts || 0), retryAfterSeconds: 0 };
}

/**
 * Record failed password attempt and lock account key after `maxAttempts` failures.
 */
export async function recordAuthFailure(
  db,
  { lockKey, maxAttempts = 5, lockoutSeconds = 15 * 60 } = {}
) {
  if (!db || !lockKey) return { locked: false, failedAttempts: 0, retryAfterSeconds: 0 };
  try {
    await ensureSecuritySchema(db);
  } catch {
    return { locked: false, failedAttempts: 0, retryAfterSeconds: 0 };
  }

  const current = await getAuthLockoutState(db, lockKey);
  const nextFailures = Number(current.failedAttempts || 0) + 1;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const locked = nextFailures >= maxAttempts;
  const lockedUntil = locked ? new Date(nowMs + lockoutSeconds * 1000).toISOString() : null;

  await db
    .prepare(
      `INSERT INTO auth_lockouts (lock_key, failed_attempts, locked_until, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(lock_key) DO UPDATE SET
         failed_attempts = excluded.failed_attempts,
         locked_until = excluded.locked_until,
         updated_at = excluded.updated_at`
    )
    .bind(lockKey, nextFailures, lockedUntil, nowIso)
    .run();

  return {
    locked,
    failedAttempts: nextFailures,
    retryAfterSeconds: locked ? lockoutSeconds : 0,
  };
}

export async function clearAuthFailures(db, lockKey) {
  if (!db || !lockKey) return;
  try {
    await ensureSecuritySchema(db);
    await db.prepare('DELETE FROM auth_lockouts WHERE lock_key = ?').bind(lockKey).run();
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Atomically claim a payment ID (and optional Razorpay order ID) so payment callbacks
 * cannot be replayed across multiple orders or service bookings.
 */
export async function claimRedeemedPayment(
  db,
  { paymentId, razorpayOrderId = '', entityType, referenceNumber, amountPaise = 0 } = {}
) {
  if (!db || !paymentId) return { ok: true, skipped: true };
  try {
    await ensureSecuritySchema(db);
  } catch {
    return { ok: true, skipped: true };
  }

  const cleanPaymentId = String(paymentId).trim();
  const cleanOrderId = String(razorpayOrderId || '').trim();
  const nowIso = new Date().toISOString();

  const existingByPayment = await db
    .prepare('SELECT payment_id, reference_number FROM redeemed_payments WHERE payment_id = ? LIMIT 1')
    .bind(cleanPaymentId)
    .first();
  if (existingByPayment) {
    return {
      ok: false,
      status: 409,
      error: 'This payment transaction has already been processed.',
    };
  }

  if (cleanOrderId) {
    const existingByOrder = await db
      .prepare('SELECT payment_id, reference_number FROM redeemed_payments WHERE razorpay_order_id = ? LIMIT 1')
      .bind(cleanOrderId)
      .first();
    if (existingByOrder) {
      return {
        ok: false,
        status: 409,
        error: 'This payment order has already been redeemed.',
      };
    }
  }

  try {
    await db
      .prepare(
        `INSERT INTO redeemed_payments (
           payment_id, razorpay_order_id, entity_type, reference_number, amount_paise, created_at
         ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        cleanPaymentId,
        cleanOrderId,
        String(entityType || 'order'),
        String(referenceNumber || ''),
        Math.round(Number(amountPaise || 0)),
        nowIso
      )
      .run();
    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 409,
      error: 'Duplicate payment verification detected.',
    };
  }
}

export async function releaseRedeemedPayment(db, paymentId) {
  if (!db || !paymentId) return;
  try {
    await ensureSecuritySchema(db);
    await db.prepare('DELETE FROM redeemed_payments WHERE payment_id = ?').bind(String(paymentId).trim()).run();
  } catch {
    // Non-fatal rollback
  }
}

/**
 * Append a redacted audit event to `security_audit_logs` (never logs secrets/tokens/passwords).
 */
export async function recordSecurityAuditLog(
  db,
  {
    actorType = 'system',
    actorId = '',
    actorEmail = '',
    action = '',
    targetType = '',
    targetId = '',
    ipAddress = '',
    metadata = null,
  } = {}
) {
  if (!db || !action) return;
  try {
    await ensureSecuritySchema(db);
    const metaJson = metadata ? JSON.stringify(metadata).slice(0, 1000) : null;
    await db
      .prepare(
        `INSERT INTO security_audit_logs (
           id, actor_type, actor_id, actor_email, action, target_type, target_id, ip_address, metadata_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        crypto.randomUUID(),
        String(actorType).slice(0, 40),
        String(actorId || '').slice(0, 120),
        String(actorEmail || '').slice(0, 200),
        String(action).slice(0, 80),
        String(targetType || '').slice(0, 60),
        String(targetId || '').slice(0, 120),
        String(ipAddress || '').slice(0, 80),
        metaJson,
        new Date().toISOString()
      )
      .run();
  } catch {
    // Audit log failure must not crash primary workflow
  }
}

/**
 * Convert a D1 `users` row into a safe client-facing user object (never includes password_hash).
 */
export function serializeUser(row, deliveryAccess = null) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    emailVerified: Boolean(row.email_verified),
    addressLine: row.address_line || '',
    city: row.city || '',
    state: row.state || '',
    pincode: row.pincode || '',
    orderAlerts: Boolean(row.order_alerts),
    healthTipsDigest: Boolean(row.health_tips_digest),
    canScanQr: Boolean(deliveryAccess?.canScanQr),
    deliveryRole: deliveryAccess?.deliveryRole || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findUserByEmail(db, email) {
  return db.prepare('SELECT * FROM users WHERE email = ? LIMIT 1').bind(email).first();
}

export async function findUserByPhone(db, phone) {
  return db.prepare('SELECT * FROM users WHERE phone = ? LIMIT 1').bind(phone).first();
}

export async function findUserById(db, id) {
  return db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').bind(id).first();
}

/**
 * Convert a D1 `admins` row into a safe client-facing admin object (never includes password_hash).
 */
export function serializeAdmin(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name || 'Medicsys Admin',
    email: row.email,
    role: row.role || 'admin',
    isActive: Boolean(row.is_active),
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
  };
}

export async function findAdminByEmail(db, email) {
  return db.prepare('SELECT * FROM admins WHERE email = ? LIMIT 1').bind(email).first();
}

export async function findAdminById(db, id) {
  return db.prepare('SELECT * FROM admins WHERE id = ? LIMIT 1').bind(id).first();
}
