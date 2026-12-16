/**
 * Pure-JS PDF 1.4 Payment Invoice generator for Cloudflare Workers.
 * Generates a styled Medicsys Pharmacy invoice PDF (`Uint8Array` + Base64)
 * with embedded vector QR matrix compatible with Mailjet `Attachments`
 * and all desktop/mobile PDF viewers.
 */

import qrcode from 'qrcode-generator';

function toPdfAscii(value) {
  return String(value ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfText(value) {
  return toPdfAscii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars) {
  const clean = toPdfAscii(text);
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, maxChars);
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatInrPdf(amount) {
  const num = Number(amount || 0);
  return `Rs. ${Number.isFinite(num) ? num.toFixed(2) : '0.00'}`;
}

export function uint8ArrayToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Build a styled single-page PDF 1.4 invoice buffer (`Uint8Array`).
 */
export function buildPaymentInvoicePdfBytes({
  invoiceType = 'Pharmacy Order',
  referenceNumber = '',
  createdAt = new Date().toISOString(),
  customerName = '',
  customerEmail = '',
  customerPhone = '',
  razorpayPaymentId = '',
  razorpayOrderId = '',
  fulfillmentSummary = '',
  items = [],
  subtotalInr = 0,
  extraFeeLabel = 'Delivery / Service Fee',
  extraFeeInr = 0,
  totalInr = 0,
  qrToken = '',
  qrVerifyUrl = '',
}) {
  const ops = [];
  const addText = (x, y, text, { size = 10, bold = false, rgb = '0.024 0.294 0.196' } = {}) => {
    const fontRef = bold ? '/F2' : '/F1';
    ops.push(`BT ${fontRef} ${size} Tf ${rgb} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfText(text)}) Tj ET`);
  };
  const addRect = (x, y, w, h, fillRgb, strokeRgb = null) => {
    if (fillRgb && strokeRgb) {
      ops.push(`${fillRgb} rg ${strokeRgb} RG 0.8 w ${x} ${y} ${w} ${h} re B`);
    } else if (fillRgb) {
      ops.push(`${fillRgb} rg ${x} ${y} ${w} ${h} re f`);
    } else if (strokeRgb) {
      ops.push(`${strokeRgb} RG 0.8 w ${x} ${y} ${w} ${h} re S`);
    }
  };
  const addLine = (x1, y1, x2, y2, strokeRgb = '0.863 0.925 0.878') => {
    ops.push(`${strokeRgb} RG 0.8 w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // Soft page header banner (Medicsys Forest Green #064b32)
  addRect(36, 732, 523, 72, '0.024 0.294 0.196');
  addText(52, 774, 'MEDICSYS PHARMACY', { size: 18, bold: true, rgb: '1 1 1' });
  addText(52, 756, 'Healthy Life. Happier You.  |  Satanpur Ward Number 01, Chok NH28', {
    size: 9,
    bold: false,
    rgb: '0.86 0.96 0.89',
  });
  addText(
    52,
    742,
    'Mahadev Asthan, Post Satanpur, Samastipur 848132  |  account@medicsyspharmacy.in',
    {
      size: 8.2,
      bold: false,
      rgb: '0.78 0.93 0.84',
    }
  );

  // Payment Invoice pill on header right (Tomato Red #F3272F)
  addRect(415, 754, 130, 32, '0.953 0.153 0.184');
  addText(432, 767, 'PAYMENT INVOICE', { size: 10, bold: true, rgb: '1 1 1' });

  // Invoice & Payment metadata boxes
  addRect(36, 622, 255, 96, '0.973 0.988 0.973', '0.863 0.925 0.878');
  addText(48, 699, 'BILLED TO (ACCOUNT DETAILS)', { size: 8.5, bold: true, rgb: '0.027 0.541 0.239' });
  addText(48, 682, customerName || 'Valued Customer', { size: 11, bold: true });
  addText(48, 666, `Email: ${customerEmail || 'N/A'}`, { size: 9, rgb: '0.325 0.400 0.357' });
  addText(48, 652, `Phone: ${customerPhone || 'N/A'}`, { size: 9, rgb: '0.325 0.400 0.357' });
  const fulfillLines = wrapText(`Service: ${fulfillmentSummary || invoiceType}`, 42);
  addText(48, 636, fulfillLines[0] || '', { size: 8.5, rgb: '0.325 0.400 0.357' });

  addRect(304, 622, 255, 96, '0.973 0.988 0.973', '0.863 0.925 0.878');
  addText(316, 699, 'INVOICE & RAZORPAY RECEIPT', { size: 8.5, bold: true, rgb: '0.027 0.541 0.239' });
  addText(316, 682, `Invoice / Ref: ${referenceNumber}`, { size: 10, bold: true });
  addText(316, 666, `Category: ${invoiceType}`, { size: 9, rgb: '0.325 0.400 0.357' });
  addText(316, 652, `Date: ${String(createdAt).slice(0, 19).replace('T', ' ')} UTC`, {
    size: 8.5,
    rgb: '0.325 0.400 0.357',
  });
  addText(316, 638, `Payment ID: ${razorpayPaymentId || 'Verified'}`, { size: 8.5, rgb: '0.325 0.400 0.357' });
  if (razorpayOrderId) {
    addText(316, 626, `Order ID: ${razorpayOrderId} (PAID)`, { size: 8, bold: true, rgb: '0.027 0.541 0.239' });
  } else {
    addText(316, 626, 'Status: PAID IN FULL', { size: 8, bold: true, rgb: '0.027 0.541 0.239' });
  }

  // Table header
  let y = 594;
  addRect(36, y - 6, 523, 24, '0.937 0.976 0.941', '0.804 0.898 0.827');
  addText(46, y + 2, 'ITEM / SERVICE DESCRIPTION', { size: 8.5, bold: true });
  addText(322, y + 2, 'QTY', { size: 8.5, bold: true });
  addText(384, y + 2, 'UNIT PRICE', { size: 8.5, bold: true });
  addText(476, y + 2, 'AMOUNT', { size: 8.5, bold: true });

  y -= 24;
  const maxItems = Math.min(items.length, 14);
  for (let i = 0; i < maxItems; i += 1) {
    const item = items[i] || {};
    const nameLines = wrapText(item.name || item.productName || 'Item', 44);
    const qty = Number(item.quantity || 1);
    const unitPrice = Number(item.unitPriceInr ?? item.price ?? 0);
    const lineTotal = Number(item.lineTotalInr ?? unitPrice * qty);

    addText(46, y, nameLines[0] || 'Item', { size: 9.5, bold: true });
    addText(328, y, String(qty), { size: 9.5 });
    addText(384, y, formatInrPdf(unitPrice), { size: 9.5 });
    addText(476, y, formatInrPdf(lineTotal), { size: 9.5, bold: true });

    if (item.subtitle || item.categoryName) {
      y -= 12;
      addText(46, y, toPdfAscii(item.subtitle || item.categoryName).slice(0, 52), {
        size: 8,
        rgb: '0.325 0.400 0.357',
      });
    }
    y -= 10;
    addLine(36, y, 559, y);
    y -= 14;
  }

  if (items.length > maxItems) {
    addText(46, y, `+ ${items.length - maxItems} additional item(s) included in this invoice`, {
      size: 8.5,
      rgb: '0.325 0.400 0.357',
    });
    y -= 20;
  }

  // Totals Summary Box
  y -= 6;
  const summaryTop = Math.max(y, 175);
  addRect(310, summaryTop - 68, 249, 74, '0.937 0.976 0.941', '0.804 0.898 0.827');
  addText(324, summaryTop - 12, 'Items / Service Subtotal:', { size: 9.5, rgb: '0.325 0.400 0.357' });
  addText(474, summaryTop - 12, formatInrPdf(subtotalInr), { size: 9.5, bold: true });

  addText(324, summaryTop - 28, `${toPdfAscii(extraFeeLabel).slice(0, 26)}:`, {
    size: 9.5,
    rgb: '0.325 0.400 0.357',
  });
  addText(474, summaryTop - 28, Number(extraFeeInr) === 0 ? 'FREE' : formatInrPdf(extraFeeInr), {
    size: 9.5,
    bold: true,
  });

  addLine(324, summaryTop - 38, 545, summaryTop - 38, '0.027 0.541 0.239');
  addText(324, summaryTop - 56, 'TOTAL PAID (INR):', { size: 11, bold: true });
  addText(468, summaryTop - 56, formatInrPdf(totalInr), { size: 11, bold: true, rgb: '0.027 0.541 0.239' });

  // QR Verification Box on left of Totals if present (includes crisp vector QR matrix)
  if (qrToken || qrVerifyUrl) {
    addRect(36, summaryTop - 68, 260, 74, '0.973 0.988 0.973', '0.863 0.925 0.878');
    addText(46, summaryTop - 13, 'VERIFICATION QR CODE REFERENCE', {
      size: 7.5,
      bold: true,
      rgb: '0.027 0.541 0.239',
    });
    if (qrToken) {
      addText(46, summaryTop - 30, `Verification Code: ${qrToken}`, { size: 7.8, bold: true });
    }
    addText(46, summaryTop - 45, 'Present QR pass at delivery / visit', {
      size: 7.8,
      rgb: '0.325 0.400 0.357',
    });
    addText(46, summaryTop - 58, 'Verify: medicsyspharmacy.in/scan-qr', {
      size: 7.5,
      rgb: '0.027 0.541 0.239',
    });

    const qrPayload = String(qrVerifyUrl || qrToken || '').trim();
    if (qrPayload) {
      const qr = qrcode(0, 'M');
      qr.addData(qrPayload);
      qr.make();
      const count = qr.getModuleCount();
      const boxSize = 58;
      const boxX = 231;
      const boxY = summaryTop - 61;
      addRect(boxX, boxY, boxSize, boxSize, '1 1 1', '0.804 0.898 0.827');
      const pad = 4;
      const modSize = (boxSize - pad * 2) / count;
      ops.push('0.024 0.294 0.196 rg');
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.isDark(r, c)) {
            const rx = (boxX + pad + c * modSize).toFixed(2);
            const ry = (boxY + boxSize - pad - (r + 1) * modSize).toFixed(2);
            const rw = modSize.toFixed(2);
            ops.push(`${rx} ${ry} ${rw} ${rw} re f`);
          }
        }
      }
    }
  }

  // Thank You Note & Footer
  addRect(36, 72, 523, 56, '0.973 0.988 0.973', '0.863 0.925 0.878');
  addText(48, 108, 'Thank you for choosing Medicsys Pharmacy!', { size: 11, bold: true });
  addText(
    48,
    92,
    'We sincerely appreciate your trust in our healthcare team. Keep this invoice for your records.',
    { size: 8.5, rgb: '0.325 0.400 0.357' }
  );
  addText(
    48,
    79,
    '24x7 Support: support@medicsyspharmacy.in  |  Accounts: account@medicsyspharmacy.in',
    { size: 8, rgb: '0.027 0.541 0.239' }
  );

  addText(36, 46, 'Computer-generated invoice from Medicsys Pharmacy. No signature required.', {
    size: 8,
    rgb: '0.325 0.400 0.357',
  });

  const streamContent = ops.join('\n');
  const encoder = new TextEncoder();
  const streamByteLen = encoder.encode(streamContent).length;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const chunks = [encoder.encode(header)];
  let offset = chunks[0].length;
  const offsets = [0];

  for (const objStr of objects) {
    offsets.push(offset);
    const bytes = encoder.encode(objStr);
    chunks.push(bytes);
    offset += bytes.length;
  }

  const xrefStart = offset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(encoder.encode(xrefLines.join('') + trailer));

  const totalBytes = chunks.reduce((sum, c) => sum + c.length, 0);
  const pdfBuffer = new Uint8Array(totalBytes);
  let pos = 0;
  for (const chunk of chunks) {
    pdfBuffer.set(chunk, pos);
    pos += chunk.length;
  }
  return pdfBuffer;
}
