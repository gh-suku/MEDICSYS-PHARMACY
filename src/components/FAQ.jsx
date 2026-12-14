import React, { useState } from 'react';
import { ArrowRight, ChevronDown, HelpCircle } from 'lucide-react';
import { assets } from '../assets/images';
import { expandedFaqItems, faqTopics } from '../data/siteData';

const TOP_FAQ_COUNT = 5;
const INITIAL_FAQ_ITEMS = expandedFaqItems.slice(0, TOP_FAQ_COUNT);
const TOP_FAQ_IDS = new Set(INITIAL_FAQ_ITEMS.map((item) => item.id));
const REMAINING_FAQ_GROUPS = faqTopics
  .map((topic) => ({
    ...topic,
    items: topic.items.filter((item) => !TOP_FAQ_IDS.has(item.id)),
  }))
  .filter((topic) => topic.items.length > 0);
const REMAINING_FAQ_COUNT = expandedFaqItems.length - INITIAL_FAQ_ITEMS.length;

/**
 * Section 7 — Frequently Asked Questions (Two-Column Split Layout)
 * Displays the top 5 questions prominently by default with a "See more" toggle
 * revealing the remaining topic-grouped Q&As while keeping all answers in HTML for crawlers.
 */
export function FAQ({ onOpenContact }) {
  const [openId, setOpenId] = useState(INITIAL_FAQ_ITEMS[0]?.id || null);
  const [showAll, setShowAll] = useState(false);

  const toggleItem = (id) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  const renderFaqCard = (item) => {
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
                Direct answers on Satanpur delivery, prescriptions (Rx), Razorpay refunds, doctor
                consultations, and home lab sample pickup.
              </p>
            </div>

            <div className="faq-list">
              {INITIAL_FAQ_ITEMS.map((item) => renderFaqCard(item))}
            </div>

            {REMAINING_FAQ_COUNT > 0 && (
              <>
                <div className="faq-see-more-row">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm faq-toggle-more-btn"
                    aria-expanded={showAll}
                    aria-controls="faq-more-topics"
                    onClick={() => setShowAll((prev) => !prev)}
                  >
                    <span>
                      {showAll
                        ? 'Show Fewer Questions'
                        : `See More FAQs (${REMAINING_FAQ_COUNT} more topics)`}
                    </span>
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className={showAll ? 'faq-chevron-flip' : ''}
                    />
                  </button>
                </div>

                <div
                  id="faq-more-topics"
                  className="faq-more-topics"
                  hidden={!showAll}
                >
                  {REMAINING_FAQ_GROUPS.map((group) => (
                    <div key={group.id} className="faq-topic-group">
                      <h3 className="faq-topic-heading">{group.title}</h3>
                      <div className="faq-list">
                        {group.items.map((item) => renderFaqCard(item))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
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
                    Call or WhatsApp our Satanpur pharmacy desk from 8 AM to 10 PM daily.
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
