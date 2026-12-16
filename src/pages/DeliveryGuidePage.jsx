import React from 'react';
import {
  ArrowRight,
  Clock,
  FlaskConical,
  MapPin,
  Pill,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LocalNapBlock } from '../components/LocalNapBlock';
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

const DISTANCE_SLABS = [
  { distance: 'Store Counter Pickup (0 km)', village: 'Any Customer', fee: '₹0 (Free)' },
  {
    distance: `Up to ${DELIVERY_CONFIG.freeDistanceKm} km Home Delivery`,
    village: 'Satanpur Only',
    fee: '₹0 (First 5 km Free)',
  },
  { distance: '6 km Home Delivery', village: 'Satanpur Only', fee: `₹${calculateDeliveryFeeInr(6)}` },
  { distance: '8 km Home Delivery', village: 'Satanpur Only', fee: `₹${calculateDeliveryFeeInr(8)}` },
  { distance: '10 km Home Delivery', village: 'Satanpur Only', fee: `₹${calculateDeliveryFeeInr(10)}` },
  { distance: '12 km Home Delivery', village: 'Satanpur Only', fee: `₹${calculateDeliveryFeeInr(12)}` },
  {
    distance: `${DELIVERY_CONFIG.maxDistanceKm} km (Max Home Radius)`,
    village: 'Satanpur Only',
    fee: `₹${calculateDeliveryFeeInr(DELIVERY_CONFIG.maxDistanceKm)}`,
  },
];

/**
 * Dedicated Satanpur Delivery & Ordering Summary Page (`/satanpur-delivery`).
 */
export function DeliveryGuidePage() {
  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Satanpur Delivery & Ordering' },
          ]}
        />

        <div className="policy-header">
          <span className="eyebrow-badge">
            <Truck size={15} aria-hidden="true" />
            Satanpur Local Fulfillment
          </span>
          <h1 className="page-title">
            Satanpur <span className="text-accent">Delivery &amp; Ordering Summary</span>
          </h1>
          <p className="section-subtitle">
            Complete guide to free counter pickup, home delivery charges across Ward Number 01,
            Chok NH28, Mahadev Asthan, and Satanpur (up to {DELIVERY_CONFIG.maxDistanceKm} km: first{' '}
            {DELIVERY_CONFIG.freeDistanceKm} km free, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km),
            supported payment methods, and Rx verification.
          </p>
        </div>

        <div className="checkout-layout">
          <div className="checkout-main-col">
            <AeoKeyFacts
              id="satanpur-delivery-summary"
              eyebrow="Satanpur Delivery & Ordering Summary"
              question="Does Medicsys Pharmacy deliver medicines in Satanpur, Samastipur?"
              directAnswer={`Yes. Medicsys Pharmacy offers home delivery of medicines and healthcare essentials strictly within ${DELIVERY_CONFIG.allowedVillage} (up to ${DELIVERY_CONFIG.maxDistanceKm} km from our ${companyInfo.streetAddress} store). The first ${DELIVERY_CONFIG.freeDistanceKm} km is FREE (₹0), and distances beyond 5 km are charged at ₹${DELIVERY_CONFIG.ratePerKmInr} per extra km. Walk-in Store Pickup at our Ward Number 01 counter is always free (₹0) everyday between 8:00 AM and 10:00 PM.`}
              facts={[
                { label: 'Home Delivery Area', value: 'Satanpur village strictly within 15 km radius' },
                { label: 'Delivery Fee', value: 'First 5 km FREE, then ₹20/km beyond 5 km (Pickup is ₹0 Free)' },
                { label: 'Counter Timings', value: 'Everyday 8:00 AM to 10:00 PM (Support 24 x 7)' },
                { label: 'Payment Methods', value: 'Razorpay Online (UPI/Cards) & Offline Cash/UPI' },
              ]}
              stepsHeading="How to Order Medicines Online from Medicsys Pharmacy"
              steps={[
                {
                  title: 'Select Products or Upload Rx',
                  detail: 'Add OTC wellness items from Products or upload your doctor prescription photo.',
                },
                {
                  title: 'Choose Pickup or Delivery',
                  detail: 'Pick Free Store Pickup (₹0) or enter your Satanpur delivery address within 15 km (first 5 km free).',
                },
                {
                  title: 'Pay Online or at Counter',
                  detail: 'Complete Razorpay UPI/card payment or pay cash/UPI upon pickup or delivery.',
                },
                {
                  title: 'Verify Handover with QR',
                  detail: 'Present your invoice verification QR code for fast batch-checked handover.',
                },
              ]}
              collapsible={false}
            />

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                Satanpur Distance-Wise Delivery Fee Schedule
              </h2>
              <p className="policy-clause-card__body">
                Home delivery and home diagnostic sample collection share one transparent distance rate:
                first {DELIVERY_CONFIG.freeDistanceKm} km FREE (₹0), then ₹{DELIVERY_CONFIG.ratePerKmInr}/km
                beyond 5 km up to {DELIVERY_CONFIG.maxDistanceKm} km strictly within {DELIVERY_CONFIG.allowedVillage}{' '}
                (minimum street address length 5 characters). Counter walk-in pickup is ₹0 for every
                order.
              </p>
              <div className="aeo-key-facts__table-wrap" style={{ marginTop: 'var(--space-sm)' }}>
                <table className="aeo-key-facts__table">
                  <thead>
                    <tr>
                      <th>Distance / Option</th>
                      <th>Service Scope</th>
                      <th>Fee</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DISTANCE_SLABS.map((row) => (
                      <tr key={row.distance}>
                        <th scope="row">{row.distance}</th>
                        <td>{row.village}</td>
                        <td>{row.fee}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Store size={14} aria-hidden="true" />
                Pickup &amp; Store Desk
              </span>
              <h2 className="auth-card__title">Ready to Order?</h2>
              <LocalNapBlock compact />
              <div className="aeo-sidebar-actions">
                <AppLink to="/products" className="btn btn--primary btn--sm">
                  <ShoppingBag size={15} aria-hidden="true" />
                  <span>Browse Products</span>
                </AppLink>
                <AppLink to="/prescription-medicines" className="btn btn--accent btn--sm">
                  <Pill size={15} aria-hidden="true" />
                  <span>Upload Prescription (Rx)</span>
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                  <FlaskConical size={15} aria-hidden="true" />
                  <span>Book Lab Home Pickup</span>
                </AppLink>
                <AppLink to="/shipping-policy" className="service-card__link">
                  <span>Shipping &amp; Delivery Policy</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </AppLink>
                <AppLink to="/refund-policy" className="service-card__link">
                  <span>Refund Policy (Razorpay 5–7 Days)</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </AppLink>
              </div>
              <div className="aeo-brief-card__verify" style={{ marginTop: 'var(--space-sm)' }}>
                <Clock size={14} className="text-primary-brand" aria-hidden="true" />
                <span>{companyInfo.openingHours}</span>
              </div>
              <div className="aeo-brief-card__verify">
                <MapPin size={14} className="text-primary-brand" aria-hidden="true" />
                <span>{companyInfo.locality}</span>
              </div>
              <div className="aeo-brief-card__verify">
                <ShieldCheck size={14} className="text-primary-brand" aria-hidden="true" />
                <span>Batch &amp; expiry verified before dispatch</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
