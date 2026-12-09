/**
 * Mailjet Send API v3.1 client for Medicsys Pharmacy OTP & Payment Invoice emails.
 */

import { buildPaymentInvoicePdfBytes, uint8ArrayToBase64 } from './invoicePdf.js';

const MAILJET_SEND_URL = 'https://api.mailjet.com/v3.1/send';
const DEFAULT_ACCOUNTS_EMAIL = 'account@medicsyspharmacy.in';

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

/**
 * Send a site-themed Payment Confirmation & PDF Invoice email from `account@medicsyspharmacy.in`
 * whenever a user completes a Razorpay payment (Orders, Doctor Consultancy, or Lab Tests).
 */
export async function sendPaymentInvoiceEmail({
  toEmail,
  toName,
  customerPhone = '',
  invoiceType = 'Pharmacy Order',
  referenceNumber,
  razorpayPaymentId,
  razorpayOrderId = '',
  items = [],
  subtotalInr = 0,
  extraFeeLabel = 'Delivery Fee',
  extraFeeInr = 0,
  totalInr = 0,
  fulfillmentSummary = '',
  qrVerifyUrl = '',
  qrToken = '',
  createdAt = new Date().toISOString(),
  env,
}) {
  const apiKey = String(env?.MAILJET_API_KEY || '').trim();
  const secretKey = String(env?.MAILJET_SECRET_KEY || '').trim();
  const fromEmail = String(env?.MAILJET_ACCOUNT_EMAIL || DEFAULT_ACCOUNTS_EMAIL).trim();
  const fromName = String(env?.MAILJET_ACCOUNT_NAME || 'Medicsys Pharmacy Accounts').trim();

  if (!apiKey || !secretKey) {
    return {
      ok: false,
      status: 503,
      error: 'Mailjet credentials are not configured on the server.',
    };
  }

  if (!toEmail) {
    return {
      ok: false,
      status: 400,
      error: 'Customer email address is required to deliver the payment invoice.',
    };
  }

  const safeName = escapeHtml(toName || 'Medicsys Customer');
  const safeEmail = escapeHtml(toEmail);
  const safePhone = escapeHtml(customerPhone || 'Provided at checkout');
  const safeRef = escapeHtml(referenceNumber);
  const safeType = escapeHtml(invoiceType);
  const safePaymentId = escapeHtml(razorpayPaymentId || 'Verified');
  const safeOrderId = escapeHtml(razorpayOrderId || '');
  const safeFulfillment = escapeHtml(fulfillmentSummary || invoiceType);
  const formattedDate = escapeHtml(String(createdAt).slice(0, 19).replace('T', ' ') + ' UTC');

  const safeItems = Array.isArray(items) && items.length > 0 ? items : [];
  const itemRowsHtml = safeItems
    .map((item) => {
      const name = escapeHtml(item.name || item.productName || 'Item');
      const subtitle = escapeHtml(item.subtitle || item.categoryName || '');
      const qty = Number(item.quantity || 1);
      const unitPrice = Number(item.unitPriceInr ?? item.price ?? 0);
      const lineTotal = Number(item.lineTotalInr ?? unitPrice * qty);
      return `
        <tr>
          <td style="padding:10px 12px; border-bottom:1px solid #dcece0; color:#064b32; font-size:14px;">
            <strong style="display:block;">${name}</strong>
            ${subtitle ? `<span style="font-size:12px; color:#53665b;">${subtitle}</span>` : ''}
          </td>
          <td style="padding:10px 8px; border-bottom:1px solid #dcece0; text-align:center; color:#064b32; font-size:14px;">${qty}</td>
          <td style="padding:10px 8px; border-bottom:1px solid #dcece0; text-align:right; color:#53665b; font-size:14px;">&#8377;${unitPrice.toFixed(2)}</td>
          <td style="padding:10px 12px; border-bottom:1px solid #dcece0; text-align:right; color:#064b32; font-weight:700; font-size:14px;">&#8377;${lineTotal.toFixed(2)}</td>
        </tr>
      `;
    })
    .join('');

  const itemLinesText = safeItems
    .map((item) => {
      const qty = Number(item.quantity || 1);
      const unitPrice = Number(item.unitPriceInr ?? item.price ?? 0);
      const lineTotal = Number(item.lineTotalInr ?? unitPrice * qty);
      return `- ${item.name || item.productName} x${qty} @ Rs.${unitPrice.toFixed(2)} = Rs.${lineTotal.toFixed(2)}`;
    })
    .join('\n');

  const qrBlockHtml = qrVerifyUrl
    ? `
      <div style="background:#eff9f0; border:1px solid #cde5d3; border-radius:14px; padding:16px; margin:18px 0;">
        <div style="font-size:12px; font-weight:700; color:#078a3d; text-transform:uppercase; letter-spacing:0.06em; margin-bottom:6px;">
          QR Verification Pass Included
        </div>
        <p style="margin:0 0 10px; font-size:13px; color:#53665b; line-height:1.5;">
          Present your QR code or Verification ID <strong style="color:#064b32;">${escapeHtml(qrToken || referenceNumber)}</strong> to mark your ${safeType.toLowerCase()} as completed.
        </p>
        <a href="${escapeHtml(qrVerifyUrl)}" style="display:inline-block; background:#ff6b00; color:#ffffff; text-decoration:none; font-weight:700; font-size:13px; padding:10px 18px; border-radius:999px;">
          Open QR Verification Pass
        </a>
      </div>
    `
    : '';

  const textPart = [
    `Thank you for your payment to Medicsys Pharmacy!`,
    '',
    `Invoice / Reference: ${referenceNumber}`,
    `Service Type: ${invoiceType}`,
    `Account Name: ${toName || 'Medicsys Customer'}`,
    `Account Email: ${toEmail}`,
    `Phone: ${customerPhone || 'N/A'}`,
    `Razorpay Payment ID: ${razorpayPaymentId || 'Verified'}`,
    razorpayOrderId ? `Razorpay Order ID: ${razorpayOrderId}` : null,
    `Service Details: ${fulfillmentSummary || invoiceType}`,
    '',
    'Items / Services:',
    itemLinesText,
    '',
    `Subtotal: Rs. ${Number(subtotalInr || 0).toFixed(2)}`,
    `${extraFeeLabel}: ${Number(extraFeeInr) === 0 ? 'FREE' : `Rs. ${Number(extraFeeInr).toFixed(2)}`}`,
    `Total Paid: Rs. ${Number(totalInr || 0).toFixed(2)}`,
    qrVerifyUrl ? `\nQR Verification Pass: ${qrVerifyUrl}` : null,
    '',
    'Thank you for trusting Medicsys Pharmacy — Healthy Life. Happier You.',
    'Accounts Desk: account@medicsyspharmacy.in | Support: support@medicsyspharmacy.in',
  ]
    .filter(Boolean)
    .join('\n');

  const htmlPart = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fcf8; padding:24px; color:#064b32;">
      <div style="max-width:600px; margin:0 auto; background:#ffffff; border:1px solid #dcece0; border-radius:20px; overflow:hidden;">
        <div style="background:linear-gradient(135deg, #064b32 0%, #078a3d 100%); padding:26px 28px; color:#ffffff;">
          <div style="font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#cde5d3; margin-bottom:6px;">
            Medicsys Pharmacy &bull; Accounts &amp; Billing
          </div>
          <h1 style="margin:0 0 6px; font-size:22px; line-height:1.25; color:#ffffff;">
            Payment Confirmed &mdash; Thank You, ${safeName}!
          </h1>
          <p style="margin:0; font-size:14px; color:#eff9f0;">
            Your payment of <strong>&#8377;${Number(totalInr || 0).toFixed(2)}</strong> via Razorpay is verified. Your PDF invoice is attached.
          </p>
        </div>

        <div style="padding:26px 28px;">
          <table style="width:100%; border-collapse:collapse; margin-bottom:18px; background:#f8fcf8; border:1px solid #dcece0; border-radius:12px;">
            <tr>
              <td style="padding:14px 16px; vertical-align:top; width:50%;">
                <div style="font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#078a3d; margin-bottom:6px;">Account &amp; Customer</div>
                <div style="font-size:14px; font-weight:700; color:#064b32;">${safeName}</div>
                <div style="font-size:13px; color:#53665b; margin-top:2px;">${safeEmail}</div>
                <div style="font-size:13px; color:#53665b;">${safePhone}</div>
              </td>
              <td style="padding:14px 16px; vertical-align:top; width:50%; border-left:1px solid #dcece0;">
                <div style="font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#078a3d; margin-bottom:6px;">Invoice &amp; Payment</div>
                <div style="font-size:13px; color:#064b32;"><strong>Ref:</strong> ${safeRef}</div>
                <div style="font-size:12px; color:#53665b; margin-top:2px;"><strong>Type:</strong> ${safeType}</div>
                <div style="font-size:12px; color:#53665b;"><strong>Payment ID:</strong> ${safePaymentId}</div>
                ${safeOrderId ? `<div style="font-size:12px; color:#53665b;"><strong>Order ID:</strong> ${safeOrderId}</div>` : ''}
                <div style="font-size:12px; color:#53665b;"><strong>Date:</strong> ${formattedDate}</div>
              </td>
            </tr>
          </table>

          <div style="background:#eff9f0; border:1px solid #dcece0; border-radius:12px; padding:12px 16px; margin-bottom:18px; font-size:13px; color:#064b32;">
            <strong>Service / Fulfillment:</strong> ${safeFulfillment}
          </div>

          <table style="width:100%; border-collapse:collapse; border:1px solid #dcece0; border-radius:12px; overflow:hidden; margin-bottom:18px;">
            <thead>
              <tr style="background:#eff9f0;">
                <th style="padding:10px 12px; text-align:left; font-size:12px; text-transform:uppercase; color:#064b32; border-bottom:1px solid #dcece0;">Item / Service</th>
                <th style="padding:10px 8px; text-align:center; font-size:12px; text-transform:uppercase; color:#064b32; border-bottom:1px solid #dcece0;">Qty</th>
                <th style="padding:10px 8px; text-align:right; font-size:12px; text-transform:uppercase; color:#064b32; border-bottom:1px solid #dcece0;">Rate</th>
                <th style="padding:10px 12px; text-align:right; font-size:12px; text-transform:uppercase; color:#064b32; border-bottom:1px solid #dcece0;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemRowsHtml}
            </tbody>
          </table>

          <div style="background:#f8fcf8; border:1px solid #dcece0; border-radius:14px; padding:16px; margin-bottom:18px;">
            <table style="width:100%; border-collapse:collapse; font-size:14px;">
              <tr>
                <td style="padding:4px 0; color:#53665b;">Items / Service Subtotal</td>
                <td style="padding:4px 0; text-align:right; color:#064b32; font-weight:600;">&#8377;${Number(subtotalInr || 0).toFixed(2)}</td>
              </tr>
              <tr>
                <td style="padding:4px 0; color:#53665b;">${escapeHtml(extraFeeLabel)}</td>
                <td style="padding:4px 0; text-align:right; color:#064b32; font-weight:600;">${Number(extraFeeInr) === 0 ? 'FREE' : `&#8377;${Number(extraFeeInr).toFixed(2)}`}</td>
              </tr>
              <tr>
                <td style="padding:10px 0 0; border-top:1px solid #dcece0; font-size:16px; font-weight:800; color:#064b32;">Total Paid (Razorpay)</td>
                <td style="padding:10px 0 0; border-top:1px solid #dcece0; text-align:right; font-size:16px; font-weight:800; color:#078a3d;">&#8377;${Number(totalInr || 0).toFixed(2)}</td>
              </tr>
            </table>
          </div>

          ${qrBlockHtml}

          <div style="border-left:4px solid #078a3d; padding:10px 14px; background:#f8fcf8; border-radius:0 12px 12px 0; margin-bottom:18px;">
            <div style="font-size:14px; font-weight:700; color:#064b32; margin-bottom:4px;">
              A Note of Thanks from Medicsys Pharmacy
            </div>
            <p style="margin:0; font-size:13px; line-height:1.6; color:#53665b;">
              Thank you for choosing Medicsys Pharmacy. Your attached PDF payment invoice contains the complete billing breakdown for your records.
            </p>
          </div>

          <hr style="border:none; border-top:1px solid #dcece0; margin:18px 0;" />
          <p style="margin:0; font-size:12px; color:#53665b; line-height:1.6;">
            Medicsys Pharmacy &bull; Healthy Life. Happier You. &bull; Satanpur, Samastipur, Bihar 848132<br />
            Billing: <a href="mailto:account@medicsyspharmacy.in" style="color:#078a3d;">account@medicsyspharmacy.in</a> &bull;
            Support: <a href="mailto:support@medicsyspharmacy.in" style="color:#078a3d;">support@medicsyspharmacy.in</a>
          </p>
        </div>
      </div>
    </div>
  `;

  const pdfBytes = buildPaymentInvoicePdfBytes({
    invoiceType,
    referenceNumber,
    createdAt,
    customerName: toName,
    customerEmail: toEmail,
    customerPhone,
    razorpayPaymentId,
    razorpayOrderId,
    fulfillmentSummary,
    items: safeItems,
    subtotalInr,
    extraFeeLabel,
    extraFeeInr,
    totalInr,
    qrToken: qrToken || (qrVerifyUrl ? referenceNumber : ''),
  });
  const pdfBase64 = uint8ArrayToBase64(pdfBytes);
  const safeFilename = `Medicsys-Invoice-${String(referenceNumber || 'RECEIPT').replace(/[^A-Za-z0-9_-]/g, '')}.pdf`;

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
            ReplyTo: {
              Email: fromEmail,
              Name: fromName,
            },
            To: [
              {
                Email: toEmail,
                Name: toName || toEmail,
              },
            ],
            Subject: `Payment Invoice ${referenceNumber} — Thank You | Medicsys Pharmacy`,
            TextPart: textPart,
            HTMLPart: htmlPart,
            Attachments: [
              {
                ContentType: 'application/pdf',
                Filename: safeFilename,
                Base64Content: pdfBase64,
              },
            ],
          },
        ],
      }),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach Mailjet email service for invoice delivery.',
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
      error: `Failed to deliver invoice email via Mailjet: ${mailjetDetail}`,
    };
  }

  return {
    ok: true,
    fromEmail,
    filename: safeFilename,
    messageId: msgResult?.To?.[0]?.MessageID || null,
  };
}
