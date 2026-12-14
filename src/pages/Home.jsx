import React from 'react';
import { Hero } from '../components/Hero';
import { WhyChooseUs } from '../components/WhyChooseUs';
import { Services } from '../components/Services';
import { FeaturedProducts } from '../components/FeaturedProducts';
import { PopularProducts } from '../components/PopularProducts';
import { HealthTips } from '../components/HealthTips';
import { TrustSection } from '../components/TrustSection';
import { FAQ } from '../components/FAQ';

/**
 * Medicsys Pharmacy Homepage Sections
 */
export function Home({
  categories,
  products,
  catalogLoading = false,
  catalogError = false,
  cartItems,
  canScanQr = false,
  onRetryCatalog,
  onAddToCart,
  onUpdateQty,
  onOpenContact,
  onSelectCategory,
  onShowAllProducts,
  onSelectTip,
}) {
  return (
    <>
      <Hero />
      <WhyChooseUs onOpenContact={onOpenContact} />
      <Services canScanQr={canScanQr} />
      <FeaturedProducts
        categories={categories}
        products={products}
        loading={catalogLoading}
        loadError={catalogError}
        onRetry={onRetryCatalog}
        onSelectCategory={onSelectCategory}
        onShowAllProducts={onShowAllProducts}
      />
      <PopularProducts
        products={products}
        cartItems={cartItems}
        onAddToCart={onAddToCart}
        onUpdateQty={onUpdateQty}
      />
      <HealthTips onSelectTip={onSelectTip} />
      <TrustSection />
      <FAQ onOpenContact={onOpenContact} />
    </>
  );
}
