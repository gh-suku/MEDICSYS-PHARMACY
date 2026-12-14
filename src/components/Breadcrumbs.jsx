import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AppLink } from '../router/RouterContext';

/**
 * Accessible visible breadcrumb navigation matching BreadcrumbList schema.
 */
export function Breadcrumbs({ items = [] }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <nav className="catalog-breadcrumb" aria-label="Breadcrumb">
      <ol className="catalog-breadcrumb__list">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="catalog-breadcrumb__item">
              {idx > 0 && <ChevronRight size={14} aria-hidden="true" />}
              {!isLast && item.to ? (
                <AppLink to={item.to} className="catalog-breadcrumb__link">
                  {item.label}
                </AppLink>
              ) : (
                <span className="catalog-breadcrumb__current" aria-current={isLast ? 'page' : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
