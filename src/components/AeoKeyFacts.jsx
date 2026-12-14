import React from 'react';
import { CheckCircle2, ClipboardList, HelpCircle } from 'lucide-react';

/**
 * Reusable Answer Engine Optimization (AEO) Summary Block:
 * Renders a concise question-led H2/H3, a direct 40–60 word plain-text answer,
 * a structured HTML key-facts table (`<table>`), and optional ordered `<ol>` steps.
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
}) {
  return (
    <section id={id} className="card aeo-brief-card" aria-labelledby={id ? `${id}-heading` : undefined}>
      <div className="aeo-brief-card__top">
        <span className="eyebrow-badge">
          <HelpCircle size={14} aria-hidden="true" />
          {eyebrow}
        </span>
        {lastUpdated && (
          <span className="aeo-updated-tag">Last updated: {lastUpdated}</span>
        )}
      </div>

      {question && (
        <h2 id={id ? `${id}-heading` : undefined} className="aeo-brief-card__question">
          {question}
        </h2>
      )}

      {directAnswer && <p className="aeo-brief-card__answer">{directAnswer}</p>}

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

      <div className="aeo-brief-card__verify">
        <CheckCircle2 size={15} className="text-primary-brand" aria-hidden="true" />
        <span>
          Satanpur - Salempur Rd, Ward 01, Samastipur &bull; Everyday 8:00 AM to 10:00 PM
        </span>
      </div>
    </section>
  );
}
