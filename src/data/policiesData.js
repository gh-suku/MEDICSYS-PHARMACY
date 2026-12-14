import { companyInfo } from './siteData.js';

export const POLICY_PAGES = {
  '/privacy-policy': {
    id: 'privacy',
    badge: 'Privacy & Data Protection',
    titleLead: 'Privacy',
    titleAccent: 'Policy',
    subtitle:
      'How Medicsys Pharmacy handles personal details, browsing preferences, and grievance inquiries.',
    sections: [
      {
        heading: '1. Scope & Privacy Notice',
        body: `This Privacy Policy explains how ${companyInfo.brandName} (${companyInfo.domain}) handles your personal details across our online pharmacy storefront. Preferences such as shopping cart items and cookie choices may also be stored locally in your browser.`,
      },
      {
        heading: '2. Information We Collect',
        body: 'When you create an account or place an order, we collect contact details (name, email, phone number), delivery addresses, prescription details when required for regulated dispensing, and support messages needed to fulfill your request.',
      },
      {
        heading: '3. How Information Is Used',
        body: 'Information is used solely to deliver requested pharmacy services, coordinate order fulfillment and support, respond to customer inquiries, maintain account security, and comply with applicable healthcare and commercial regulations.',
      },
      {
        heading: '4. Data Security & Retention',
        body: 'We prioritize strong access controls, encrypted transport, and minimal data retention. Sensitive medical or prescription documents will only be reviewed by authorized pharmacy personnel once live services launch.',
      },
      {
        heading: '5. Your Rights & Grievance Redressal',
        body: `You may request access, correction, or deletion of personal data or raise any privacy concern 24 x 7 by writing to ${companyInfo.supportEmail} or directly to our Grievance Officer, ${companyInfo.grievanceOfficer.name}, at ${companyInfo.grievanceOfficer.email}.`,
      },
    ],
  },
  '/terms-and-conditions': {
    id: 'terms',
    badge: 'Platform Usage Rules',
    titleLead: 'Terms &',
    titleAccent: 'Conditions',
    subtitle:
      'Guidelines governing the use of the Medicsys Pharmacy website and storefront services.',
    sections: [
      {
        heading: '1. Acceptance of Terms',
        body: `By accessing ${companyInfo.domain}, you agree to follow these Terms & Conditions and applicable Indian laws. If you do not agree with any provision, please discontinue using the platform.`,
      },
      {
        heading: '2. Healthcare Information Disclaimer',
        body: 'Content displayed on Medicsys Pharmacy — including health tips, product categories, and wellness guides — is intended for general informational purposes only and does not substitute professional medical advice, diagnosis, or treatment from a licensed physician.',
      },
      {
        heading: '3. Account Responsibilities',
        body: 'When user accounts are active, account holders are responsible for keeping login credentials confidential and ensuring accurate delivery and prescription details.',
      },
      {
        heading: '4. Prescription & Regulated Products',
        body: 'Prescription medicines require a valid medical prescription verified by a qualified pharmacist before dispensing.',
      },
      {
        heading: '5. Support & Dispute Contact',
        body: `For questions regarding these terms, reach our 24 x 7 support team at ${companyInfo.supportEmail} or Grievance Officer ${companyInfo.grievanceOfficer.name} (${companyInfo.grievanceOfficer.email}) at ${companyInfo.address}.`,
      },
    ],
  },
  '/cookie-policy': {
    id: 'cookies',
    badge: 'Browser Storage & Preferences',
    titleLead: 'Cookie',
    titleAccent: 'Policy',
    subtitle:
      'Transparent overview of essential browser storage and optional cookie preferences on Medicsys Pharmacy.',
    hasConsentTrigger: true,
    sections: [
      {
        heading: '1. What Cookies & Local Storage Are Used For',
        body: 'Cookies and local browser storage help remember your shopping cart items, cookie consent selections, and UI preferences so the website functions smoothly across page visits.',
      },
      {
        heading: '2. Essential Storage (Always Active)',
        body: 'Strictly essential storage keeps navigation state, shopping cart state, and your consent record working reliably. Disabling essential browser storage may prevent core site interactions from persisting.',
      },
      {
        heading: '3. Functional Preferences',
        body: 'Optional functional storage remembers interface convenience preferences and saved profile settings across visits.',
      },
      {
        heading: '4. Analytics & Performance',
        body: 'Optional analytics tools, when enabled with your explicit consent, help measure aggregated storefront usability without tracking personal medical details.',
      },
      {
        heading: '5. Managing Your Consent',
        body: 'You can review, customize, or withdraw non-essential cookie consent at any time using the Cookie Consent Settings button below or from the website footer.',
      },
    ],
  },
  '/refund-policy': {
    id: 'refund',
    badge: 'Returns & Cancellations',
    titleLead: 'Refund, Return &',
    titleAccent: 'Cancellation Policy',
    subtitle:
      'Clear guidelines for order cancellations, eligible returns, and refund timelines once live ordering launches.',
    sections: [
      {
        heading: '1. Order Cancellation',
        body: 'Orders may be cancelled prior to pharmacy dispatch through your account order panel or by contacting our 24 x 7 support desk. Once an order is packed or dispatched, cancellation eligibility depends on shipment status.',
      },
      {
        heading: '2. Eligible Returns',
        body: 'Items delivered damaged, expired, tampered with, or different from what was ordered qualify for a return or replacement request when reported promptly with original packaging and batch labels intact.',
      },
      {
        heading: '3. Non-Returnable Healthcare Items',
        body: 'To maintain patient safety and cold-chain integrity, opened consumables, temperature-sensitive formulations, personal hygiene items, and unsealed medical devices cannot be returned unless defective or wrongly delivered.',
      },
      {
        heading: '4. Refund Processing',
        body: 'Approved refunds for eligible returns or cancelled prepaid orders are processed through Razorpay back to your original payment method (UPI, card, netbanking, or wallet) within 5–7 business days per standard Razorpay banking timelines, or settled at the pharmacy counter for eligible offline orders.',
      },
      {
        heading: '5. Escalations & Support',
        body: `For return assistance 24 x 7, email ${companyInfo.supportEmail}. Unresolved concerns may be escalated to Grievance Officer ${companyInfo.grievanceOfficer.name} at ${companyInfo.grievanceOfficer.email}.`,
      },
    ],
  },
  '/shipping-policy': {
    id: 'shipping',
    badge: 'Delivery & Dispatch',
    titleLead: 'Shipping &',
    titleAccent: 'Delivery Policy',
    subtitle:
      'How Medicsys Pharmacy approaches safe handling, packaging, and doorstep delivery.',
    sections: [
      {
        heading: '1. Order Verification & Packaging',
        body: 'Every healthcare order goes through batch verification and protective tamper-evident packaging before dispatch to safeguard product integrity during transit.',
      },
      {
        heading: '2. Serviceable Locations & Delivery Fee',
        body: `Orders are fulfilled from ${companyInfo.address}. You can choose free Store Pickup or Home Delivery exclusively in Satanpur village within 15 km (first 5 km FREE, then ₹20 per km beyond 5 km).`,
      },
      {
        heading: '3. Prescription Verification Prior to Dispatch',
        body: 'Orders containing prescription-only medicines are held until a valid prescription is verified. Our 24 x 7 support team will notify customers if clarification is needed.',
      },
      {
        heading: '4. Undelivered or Delayed Shipments',
        body: `If a shipment faces unexpected transit delays or cannot be delivered due to an unreachable address, contact ${companyInfo.supportEmail} for immediate coordination.`,
      },
      {
        heading: '5. Delivery Assistance & Grievance Desk',
        body: `Need shipping help anytime? Contact our 24 x 7 support desk at ${companyInfo.supportEmail} or Grievance Officer ${companyInfo.grievanceOfficer.name} at ${companyInfo.grievanceOfficer.email}.`,
      },
    ],
  },
};
