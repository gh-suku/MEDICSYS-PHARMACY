import React from 'react';
import ReactDOM from 'react-dom/client';
import './theme/tokens.css';
import './styles/global.css';
import './styles/components.css';
import App from './App';
import { normalizePathname } from './seo/routeMeta';

async function loadPreloadedPagesForPath(pathname) {
  const clean = normalizePathname(pathname);
  if (clean === '/products' || clean.startsWith('/category/')) {
    const mod = await import('./pages/CategoryPage');
    return { CategoryPage: mod.CategoryPage };
  }
  if (clean.startsWith('/product/')) {
    const mod = await import('./pages/ProductDetailPage');
    return { ProductDetailPage: mod.ProductDetailPage };
  }
  if (clean === '/doctor-consultancy') {
    const mod = await import('./pages/DoctorConsultancyPage');
    return { DoctorConsultancyPage: mod.DoctorConsultancyPage };
  }
  if (clean === '/lab-tests') {
    const mod = await import('./pages/LabTestsPage');
    return { LabTestsPage: mod.LabTestsPage };
  }
  if (clean === '/prescription-medicines') {
    const mod = await import('./pages/PrescriptionMedicinesPage');
    return { PrescriptionMedicinesPage: mod.PrescriptionMedicinesPage };
  }
  if (
    clean === '/otc-health-products' ||
    clean === '/wellness-nutrition' ||
    clean === '/baby-care-products'
  ) {
    const mod = await import('./pages/ServiceGuidePage');
    return { ServiceGuidePage: mod.ServiceGuidePage };
  }
  if (clean === '/about') {
    const mod = await import('./pages/AboutPage');
    return { AboutPage: mod.AboutPage };
  }
  if (clean === '/contact') {
    const mod = await import('./pages/ContactPage');
    return { ContactPage: mod.ContactPage };
  }
  if (
    clean === '/privacy-policy' ||
    clean === '/terms-and-conditions' ||
    clean === '/cookie-policy' ||
    clean === '/refund-policy' ||
    clean === '/shipping-policy'
  ) {
    const mod = await import('./pages/PolicyPage');
    return { PolicyPage: mod.PolicyPage };
  }
  return null;
}

function readBootPayload() {
  const scriptEl = document.getElementById('__MEDICSYS_DATA__');
  if (!scriptEl || !scriptEl.textContent) return null;
  try {
    return JSON.parse(scriptEl.textContent);
  } catch {
    return null;
  }
}

async function mountApp() {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;

  const isReactPrerendered = rootEl.dataset.prerendered === 'react';
  const bootData = readBootPayload();
  const initialPath = window.location.pathname || '/';
  const initialSearch = window.location.search || '';

  if (isReactPrerendered && rootEl.firstElementChild) {
    const preloadedPages = await loadPreloadedPagesForPath(initialPath);
    ReactDOM.hydrateRoot(
      rootEl,
      <React.StrictMode>
        <App
          initialPath={initialPath}
          initialSearch={initialSearch}
          initialCatalog={bootData?.initialCatalog ?? null}
          ssrPages={preloadedPages}
          statusCode={bootData?.statusCode || 200}
        />
      </React.StrictMode>
    );
    return;
  }

  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App
        initialPath={initialPath}
        initialSearch={initialSearch}
        initialCatalog={bootData?.initialCatalog ?? null}
        statusCode={bootData?.statusCode || 200}
      />
    </React.StrictMode>
  );
}

mountApp();
