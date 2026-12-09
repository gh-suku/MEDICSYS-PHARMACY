/**
 * Client-side loader and modal launcher for Razorpay Standard Checkout (`checkout.js`).
 */

const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

let razorpayScriptPromise = null;

/**
 * Load Razorpay's official browser checkout SDK once on demand.
 */
export function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment.'));
  }
  if (typeof window.Razorpay === 'function') {
    return Promise.resolve(window.Razorpay);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => {
        if (typeof window.Razorpay === 'function') {
          resolve(window.Razorpay);
        } else {
          razorpayScriptPromise = null;
          reject(new Error('Razorpay checkout failed to initialize. Please retry.'));
        }
      });
      existing.addEventListener('error', () => {
        razorpayScriptPromise = null;
        reject(new Error('Unable to load Razorpay payment window. Check your connection.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => {
      if (typeof window.Razorpay === 'function') {
        resolve(window.Razorpay);
      } else {
        razorpayScriptPromise = null;
        reject(new Error('Razorpay checkout failed to initialize. Please retry.'));
      }
    };
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Unable to load Razorpay payment gateway. Please check your connection.'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

/**
 * Open Razorpay Standard Checkout and await either confirmed payment or cancellation/failure.
 */
export async function openRazorpayCheckout({
  keyId,
  amountPaise,
  currency = 'INR',
  orderId,
  orderNumber,
  customerName,
  customerPhone,
  customerEmail,
  fulfillmentType,
  themeColor,
}) {
  const RazorpayConstructor = await loadRazorpayCheckoutScript();

  return new Promise((resolve, reject) => {
    let settled = false;
    let lastFailure = null;

    const rzp = new RazorpayConstructor({
      key: keyId,
      amount: amountPaise,
      currency,
      name: 'Medicsys Pharmacy',
      description: `Order ${orderNumber}`,
      order_id: orderId,
      prefill: {
        name: customerName || '',
        contact: customerPhone || '',
        ...(customerEmail ? { email: customerEmail } : {}),
      },
      notes: {
        order_number: orderNumber,
        fulfillment_type: fulfillmentType,
      },
      theme: themeColor ? { color: themeColor } : undefined,
      handler: (response) => {
        if (settled) return;
        settled = true;
        resolve({
          status: 'paid',
          response,
        });
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          if (lastFailure) {
            reject(
              new Error(
                lastFailure.description ||
                  lastFailure.reason ||
                  'Razorpay payment was not completed. Please try again.'
              )
            );
            return;
          }
          resolve({ status: 'cancelled' });
        },
      },
    });

    if (typeof rzp.on === 'function') {
      rzp.on('payment.failed', (failure) => {
        lastFailure = failure?.error || { description: 'Payment failed. Please try again.' };
      });
    }

    rzp.open();
  });
}
