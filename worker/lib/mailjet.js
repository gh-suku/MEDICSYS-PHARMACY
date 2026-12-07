/**
 * Mailjet Send API v3.1 client for Medicsys Pharmacy OTP verification emails.
 */

const MAILJET_SEND_URL = 'https://api.mailjet.com/v3.1/send';

/**
 * UTF-8 safe Base64 encoder compatible with Cloudflare Workers.
 */
function encodeBasicAuth(username, password) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `Basic ${btoa(binary)}`;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getOtpCopy(purpose) {
  if (purpose === 'signup') {
    return {
      subject: 'Verify your Medicsys Pharmacy account — OTP Code',
      heading: 'Verify your email address',
      intro:
        'Thank you for registering with Medicsys Pharmacy. Enter the verification code below to activate your account:',
    };
  }
  if (purpose === 'reset_password') {
    return {
      subject: 'Reset your Medicsys Pharmacy password — OTP Code',
      heading: 'Password reset verification',
      intro:
        'We received a request to reset your Medicsys Pharmacy account password. Use the verification code below to proceed:',
    };
  }
  return {
    subject: 'Your Medicsys Pharmacy sign-in OTP code',
    heading: 'Sign in with one-time verification code',
    intro:
      'Use the one-time verification code below to sign in to your Medicsys Pharmacy account:',
  };
}

/**
 * Send a 6-digit OTP email through Mailjet v3.1.
 */
export async function sendOtpEmail({
  toEmail,
  toName,
  otpCode,
  purpose,
  expiresMinutes = 10,
  env,
}) {
  const apiKey = String(env?.MAILJET_API_KEY || '').trim();
  const secretKey = String(env?.MAILJET_SECRET_KEY || '').trim();
  const fromEmail = String(env?.MAILJET_FROM_EMAIL || '').trim();
  const fromName = String(env?.MAILJET_FROM_NAME || 'Medicsys Pharmacy').trim();

  if (!apiKey || !secretKey) {
    return {
      ok: false,
      status: 503,
      error:
        'Mailjet credentials (MAILJET_API_KEY / MAILJET_SECRET_KEY) are not configured on the server.',
    };
  }

  if (!fromEmail) {
    return {
      ok: false,
      status: 503,
      error:
        'Mailjet sender address (MAILJET_FROM_EMAIL) is not configured on the server.',
    };
  }

  const copy = getOtpCopy(purpose);
  const safeName = escapeHtml(toName || 'Medicsys Customer');
  const safeOtp = escapeHtml(otpCode);

  const textPart = [
    `Hello ${toName || 'Medicsys Customer'},`,
    '',
    copy.intro,
    '',
    `Your verification code: ${otpCode}`,
    `This code expires in ${expiresMinutes} minutes.`,
    '',
    'If you did not request this code, you can safely ignore this email. Never share your OTP with anyone.',
    '',
    '— Medicsys Pharmacy (medicsyspharmacy.in)',
    'Support: support@medicsyspharmacy.in',
  ].join('\n');

  const htmlPart = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fcf8; padding:24px; color:#064b32;">
      <div style="max-width:520px; margin:0 auto; background:#ffffff; border:1px solid #dcece0; border-radius:20px; padding:28px;">
        <div style="font-size:13px; font-weight:700; color:#078a3d; letter-spacing:0.04em; text-transform:uppercase; margin-bottom:8px;">
          Medicsys Pharmacy
        </div>
        <h2 style="margin:0 0 12px; font-size:22px; color:#064b32;">${escapeHtml(copy.heading)}</h2>
        <p style="margin:0 0 18px; font-size:15px; line-height:1.6; color:#53665b;">
          Hello ${safeName},<br />${escapeHtml(copy.intro)}
        </p>
        <div style="background:#eff9f0; border:1px solid #cde5d3; border-radius:14px; padding:18px; text-align:center; margin-bottom:18px;">
          <div style="font-size:12px; color:#53665b; margin-bottom:6px; text-transform:uppercase; letter-spacing:0.08em;">
            One-Time Verification Code
          </div>
          <div style="font-size:32px; font-weight:800; letter-spacing:0.22em; color:#075c35;">
            ${safeOtp}
          </div>
        </div>
        <p style="margin:0 0 10px; font-size:13px; line-height:1.6; color:#53665b;">
          This code expires in <strong>${expiresMinutes} minutes</strong>. Never share this OTP with anyone — Medicsys Pharmacy staff will never ask for it.
        </p>
        <hr style="border:none; border-top:1px solid #dcece0; margin:18px 0;" />
        <p style="margin:0; font-size:12px; color:#53665b;">
          Medicsys Pharmacy &bull; Healthy Life. Happier You.<br />
          Need help? Contact <a href="mailto:support@medicsyspharmacy.in" style="color:#078a3d;">support@medicsyspharmacy.in</a>
        </p>
      </div>
    </div>
  `;

  let mjRes;
  try {
    mjRes = await fetch(MAILJET_SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: encodeBasicAuth(apiKey, secretKey),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        Messages: [
          {
            From: {
              Email: fromEmail,
              Name: fromName,
            },
            To: [
              {
                Email: toEmail,
                Name: toName || toEmail,
              },
            ],
            Subject: copy.subject,
            TextPart: textPart,
            HTMLPart: htmlPart,
          },
        ],
      }),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to connect to Mailjet email service. Please try again shortly.',
    };
  }

  const data = await mjRes.json().catch(() => null);
  const msgResult = data?.Messages?.[0];
  if (!mjRes.ok || msgResult?.Status !== 'success') {
    const mailjetDetail =
      msgResult?.Errors?.[0]?.ErrorMessage ||
      data?.ErrorMessage ||
      `Mailjet request failed with status ${mjRes.status}.`;
    return {
      ok: false,
      status: 502,
      error: `Failed to deliver OTP email via Mailjet: ${mailjetDetail}`,
    };
  }

  return {
    ok: true,
    messageId: msgResult?.To?.[0]?.MessageID || null,
  };
}
