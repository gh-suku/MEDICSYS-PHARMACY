import React, { useState } from 'react';
import { ArrowRight, ChevronDown, HelpCircle } from 'lucide-react';
import { assets } from '../assets/images';
import { expandedFaqItems, faqTopics } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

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
 */
export function FAQ() {
  const { t } = useLanguage();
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
          <span>{t(`faq.${item.id}.q`)}</span>
          <span className="faq-chevron" aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </summary>

        <div id={`faq-panel-${item.id}`} className="faq-panel">
          {t(`faq.${item.id}.a`)}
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
                {t('faq.badge')}
              </span>
              <h2 className="section-title">
                {t('faq.titleLead')} <span className="text-accent">{t('faq.titleAccent')}</span>
              </h2>
              <p className="section-subtitle">{t('faq.subtitle')}</p>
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
                        ? t('faq.showFewer')
                        : t('faq.seeMore', { count: REMAINING_FAQ_COUNT })}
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
                      <h3 className="faq-topic-heading">{t(`faq.topic.${group.id}`)}</h3>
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
                alt={t('faq.imgAlt')}
                className="faq-visual-card__img"
                loading="lazy"
                decoding="async"
              />

              <div className="faq-help-box">
                <div>
                  <h3 className="faq-help-box__title">{t('faq.helpTitle')}</h3>
                  <p className="faq-help-box__desc">{t('faq.helpDesc')}</p>
                </div>
                <AppLink to="/contact" className="btn btn--primary btn--sm">
                  {t('faq.contactSupport')}
                  <ArrowRight size={15} aria-hidden="true" />
                </AppLink>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
