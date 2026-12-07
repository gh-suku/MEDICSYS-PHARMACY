import React from 'react';
import { ArrowRight } from 'lucide-react';
import { productCategories } from '../data/siteData';

/**
 * Section 4 — Featured Products & Categories
 * Six product category cards with centralized placeholder assets and
 * interactive category preview triggers.
 */
export function FeaturedProducts({ onSelectCategory, onShowAllProducts }) {
  return (
    <section id="products" className="section">
      <div className="container">
        <div className="products-top-row">
          <div className="section-header">
            <span className="eyebrow-badge">Featured Products</span>
            <h2 className="section-title">
              Trusted by <span className="text-accent">Millions</span>
            </h2>
            <p className="section-subtitle">
              High-quality medicines and wellness products.
            </p>
          </div>

          <button
            type="button"
            className="btn btn--primary"
            onClick={onShowAllProducts}
          >
            Shop All Products
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="products-grid">
          {productCategories.map((category) => (
            <article
              key={category.id}
              className="card product-card"
              role="button"
              tabIndex={0}
              onClick={() => onSelectCategory(category.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectCategory(category.id);
                }
              }}
            >
              <div className="product-card__visual">
                <span className="product-card__badge">{category.badge}</span>
                <span className="product-card__ring" aria-hidden="true" />
                <img
                  src={category.image}
                  alt={category.title}
                  className="product-card__img"
                />
              </div>

              <div className="product-card__body">
                <h3 className="product-card__title">{category.title}</h3>
                <p className="product-card__subtitle">{category.subtitle}</p>
              </div>

              <div className="product-card__footer">
                <span className="card-pill-tag">
                  {category.sampleItems.length} Sample Items
                </span>
                <span className="product-card__cta">
                  Browse
                  <ArrowRight size={15} aria-hidden="true" />
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
