import React, { useState } from 'react';
import { ArrowRight, ChevronDown, HelpCircle } from 'lucide-react';
import { assets } from '../assets/images';
import { faqItems } from '../data/siteData';

/**
 * Section 7 — Frequently Asked Questions (Two-Column Split Layout)
 * Left half: Rounded expandable accordion questions.
 * Right half: Pharmacy support illustration and quick contact card.
 */
export function FAQ({ onOpenContact }) {
  const [openId, setOpenId] = useState(faqItems[0].id);

  const toggleItem = (id) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" className="section section--soft">
      <div className="container">
        <div className="faq-layout">
          <div className="faq-left">
            <div className="section-header">
              <span className="eyebrow-badge">
                <HelpCircle size={15} aria-hidden="true" />
                Got Questions?
              </span>
              <h2 className="section-title">
                Frequently Asked <span className="text-accent">Questions</span>
              </h2>
              <p className="section-subtitle">
                Quick answers about Medicsys Pharmacy services and this frontend experience.
              </p>
            </div>

            <div className="faq-list">
              {faqItems.map((item) => {
                const isOpen = openId === item.id;
                return (
                  <details
                    key={item.id}
                    className={`faq-item ${isOpen ? 'faq-item--open' : ''}`}
                    open={isOpen}
                  >
                    <summary
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={`faq-panel-${item.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        toggleItem(item.id);
                      }}
                    >
                      <span>{item.question}</span>
                      <span className="faq-chevron" aria-hidden="true">
                        <ChevronDown size={18} />
                      </span>
                    </summary>

                    <div id={`faq-panel-${item.id}`} className="faq-panel">
                      {item.answer}
                    </div>
                  </details>
                );
              })}
            </div>
          </div>

          <aside className="faq-right">
            <div className="faq-visual-card">
              <img
                src={assets.faqIllustration}
                width={420}
                height={380}
                alt="Pharmacy care guide checklist, shield badge, and consultation support illustration"
                className="faq-visual-card__img"
                loading="lazy"
                decoding="async"
              />

              <div className="faq-help-box">
                <div>
                  <h3 className="faq-help-box__title">Still need assistance?</h3>
                  <p className="faq-help-box__desc">
                    Connect with our pharmacy support team for general help and guidance.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={onOpenContact}
                >
                  Contact Support
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
