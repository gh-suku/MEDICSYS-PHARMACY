import React from 'react';
import { Hero } from '../components/Hero';
import { WhyChooseUs } from '../components/WhyChooseUs';
import { Services } from '../components/Services';
import { FeaturedProducts } from '../components/FeaturedProducts';
import { HealthTips } from '../components/HealthTips';
import { TrustSection } from '../components/TrustSection';
import { FAQ } from '../components/FAQ';

/**
 * Medicsys Pharmacy Homepage Sections
 */
export function Home({
  onOpenContact,
  onSelectCategory,
  onShowAllProducts,
  onSelectTip,
}) {
  return (
    <>
      <Hero />
      <WhyChooseUs onOpenContact={onOpenContact} />
      <Services />
      <FeaturedProducts
        onSelectCategory={onSelectCategory}
        onShowAllProducts={onShowAllProducts}
      />
      <HealthTips onSelectTip={onSelectTip} />
      <TrustSection />
      <FAQ onOpenContact={onOpenContact} />
    </>
  );
}
