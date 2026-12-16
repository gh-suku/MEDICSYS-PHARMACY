import React, { useId, useState } from 'react';
import { CheckCircle2, ChevronDown, ClipboardList, HelpCircle } from 'lucide-react';
import { companyInfo } from '../data/siteData';

/**
 * Reusable Answer Engine Optimization (AEO) Summary Block:
 * Renders a concise question-led H2, a compact summary preview with an optional
 * "See more" toggle so forms & cards stay compact on desktop and mobile while
 * keeping the full answer, structured HTML key-facts table (`<table>`), and
 * ordered `<ol>` steps intact in server HTML for search & AI crawlers.
 */
export function AeoKeyFacts({
  id,
  eyebrow = 'Quick Answers & Facts',
  question,
  directAnswer,
  facts = [],
  stepsHeading = '',
  steps = [],
  lastUpdated = 'December 14, 2026',
  collapsible = true,
}) {
  const [expanded, setExpanded] = useState(!collapsible);
  const autoId = useId();
  const detailsId = `${id || autoId}-details`;
  const hasExtraDetails = facts.length > 0 || steps.length > 0;

  return (
    <section
      id={id}
      className={`card aeo-brief-card ${collapsible ? 'aeo-brief-card--compact' : ''}`}
      aria-labelledby={id ? `${id}-heading` : undefined}
    >
      <div className="aeo-brief-card__top">
        <span className="eyebrow-badge">
          <HelpCircle size={14} aria-hidden="true" />
          {eyebrow}
        </span>
        {lastUpdated && <span className="aeo-updated-tag">Last updated: {lastUpdated}</span>}
      </div>

      {question && (
        <h2 id={id ? `${id}-heading` : undefined} className="aeo-brief-card__question">
          {question}
        </h2>
      )}

      {directAnswer && (
        <p
          className={`aeo-brief-card__answer ${
            collapsible && !expanded ? 'aeo-brief-card__answer--clamped' : ''
          }`}
        >
          {directAnswer}
        </p>
      )}

      {collapsible && (
        <div className="aeo-brief-card__toggle-row">
          <button
            type="button"
            className="btn btn--secondary btn--sm aeo-see-more-btn"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((prev) => !prev)}
          >
            <span>{expanded ? 'Show less' : 'See more'}</span>
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={expanded ? 'faq-chevron-flip' : ''}
            />
          </button>
        </div>
      )}

      {hasExtraDetails && (
        <div id={detailsId} className="aeo-brief-card__details" hidden={collapsible && !expanded}>
          {Array.isArray(facts) && facts.length > 0 && (
            <div className="aeo-key-facts__table-wrap">
              <table className="aeo-key-facts__table">
                <tbody>
                  {facts.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      <td>{row.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {Array.isArray(steps) && steps.length > 0 && (
            <div className="aeo-steps-block">
              {stepsHeading && (
                <h3 className="aeo-steps-block__title">
                  <ClipboardList size={16} aria-hidden="true" />
                  <span>{stepsHeading}</span>
                </h3>
              )}
              <ol className="aeo-steps-list">
                {steps.map((step) => (
                  <li key={step.title || step} className="aeo-steps-list__item">
                    {typeof step === 'string' ? (
                      <span>{step}</span>
                    ) : (
                      <>
                        <strong>{step.title}: </strong>
                        <span>{step.detail}</span>
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      <div className="aeo-brief-card__verify">
        <CheckCircle2 size={15} className="text-primary-brand" aria-hidden="true" />
        <span>
          {companyInfo.address} &bull; {companyInfo.openingHours}
        </span>
      </div>
    </section>
  );
}
