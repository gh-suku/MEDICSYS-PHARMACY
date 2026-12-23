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
  categoriesTotal = null,
  categoriesHasMore = false,
  loadingMoreCategories = false,
  onLoadMoreCategories = null,
  products,
  productsTotal = null,
  productsHasMore = false,
  loadingMoreProducts = false,
  onLoadMoreProducts = null,
  catalogLoading = false,
  catalogError = false,
  cartItems,
  canScanQr = false,
  onRetryCatalog,
  onAddToCart,
  onUpdateQty,
  onSelectCategory,
  onShowAllProducts,
  onSelectTip,
}) {
  return (
    <>
      <Hero />
      <WhyChooseUs />
      <Services canScanQr={canScanQr} />
      <FeaturedProducts
        categories={categories}
        categoriesTotal={categoriesTotal}
        categoriesHasMore={categoriesHasMore}
        loadingMoreCategories={loadingMoreCategories}
        onLoadMoreCategories={onLoadMoreCategories}
        products={products}
        loading={catalogLoading}
        loadError={catalogError}
        onRetry={onRetryCatalog}
        onSelectCategory={onSelectCategory}
        onShowAllProducts={onShowAllProducts}
      />
      <PopularProducts
        products={products}
        productsTotal={productsTotal}
        productsHasMore={productsHasMore}
        loadingMoreProducts={loadingMoreProducts}
        onLoadMoreProducts={onLoadMoreProducts}
        cartItems={cartItems}
        onAddToCart={onAddToCart}
        onUpdateQty={onUpdateQty}
      />
      <HealthTips onSelectTip={onSelectTip} />
      <TrustSection />
      <FAQ />
    </>
  );
}
