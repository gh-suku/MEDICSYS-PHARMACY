import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { AppLink } from '../router/RouterContext';

/**
 * Shared 1mg-inspired Pharmacy Product Card.
 * Displays product image, discount % badge, Rx/OTC label, pack size,
 * price/MRP comparison, product page link, and inline ADD / qty stepper.
 */
export function ProductCard({
  product,
  cartQuantity = 0,
  onAddToCart,
  onUpdateQty,
  fallbackImage = '/images/products/tablets-capsules.svg',
}) {
  const price = Number(product.price || 0);
  const mrp = Number(product.mrp ?? price);
  const hasDiscount = mrp > price && price > 0;
  const discountPct = hasDiscount ? Math.round(((mrp - price) / mrp) * 100) : 0;
  const productSlug = product.slug || product.id;
  const productUrl = `/product/${encodeURIComponent(productSlug)}`;
  const imageSrc = product.imageUrl || fallbackImage;

  return (
    <article className="card sku-card">
      <AppLink to={productUrl} className="sku-card__media" aria-label={product.name}>
        {!product.requiresPrescription && discountPct > 0 && (
          <span className="sku-card__discount">{discountPct}% OFF</span>
        )}
        {product.requiresPrescription && <span className="sku-card__rx">Rx</span>}
        <img
          src={imageSrc}
          width={120}
          height={120}
          alt={product.name}
          className="sku-card__img"
          loading="lazy"
          decoding="async"
        />
      </AppLink>

      <div className="sku-card__body">
        <div className="sku-card__meta">
          {product.packSize || product.dosageForm || product.categoryName}
        </div>

        <AppLink to={productUrl} className="sku-card__title">
          {product.name}
        </AppLink>

        {product.brand && <div className="sku-card__brand">by {product.brand}</div>}
      </div>

      <div className="sku-card__footer">
        <div className="sku-card__pricing">
          <span className="sku-card__price">₹{price.toFixed(0)}</span>
          {hasDiscount && <span className="sku-card__mrp">₹{mrp.toFixed(0)}</span>}
        </div>

        {cartQuantity > 0 && onUpdateQty ? (
          <div className="sku-card__stepper" aria-label={`Quantity of ${product.name}`}>
            <button
              type="button"
              className="sku-card__step-btn"
              aria-label={`Decrease ${product.name} quantity`}
              onClick={() => onUpdateQty(product.id, -1)}
            >
              <Minus size={13} aria-hidden="true" />
            </button>
            <span className="sku-card__step-val">{cartQuantity}</span>
            <button
              type="button"
              className="sku-card__step-btn"
              aria-label={`Increase ${product.name} quantity`}
              onClick={() => onUpdateQty(product.id, 1)}
            >
              <Plus size={13} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--primary btn--sm sku-card__add-btn"
            onClick={() =>
              onAddToCart?.({
                id: product.id,
                name: product.name,
                category: product.categoryName || 'Pharmacy',
                price,
                mrp,
                imageUrl: imageSrc,
              })
            }
          >
            <Plus size={14} aria-hidden="true" />
            <span>ADD</span>
          </button>
        )}
      </div>
    </article>
  );
}
