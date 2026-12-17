import React from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './App';
import { CategoryPage } from './pages/CategoryPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { DoctorConsultancyPage } from './pages/DoctorConsultancyPage';
import { LabTestsPage } from './pages/LabTestsPage';
import { PhysiotherapyPage } from './pages/PhysiotherapyPage';
import { VaccinationPage } from './pages/VaccinationPage';
import { PrescriptionMedicinesPage } from './pages/PrescriptionMedicinesPage';
import { ServiceGuidePage } from './pages/ServiceGuidePage';
import { ScanQrPage } from './pages/ScanQrPage';
import { LoginPage, SignupPage } from './pages/AuthPages';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { PolicyPage } from './pages/PolicyPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { HealthTipPage } from './pages/HealthTipPage';
import { EditorialPolicyPage } from './pages/EditorialPolicyPage';
import { DeliveryGuidePage } from './pages/DeliveryGuidePage';
import { healthTipsList } from './data/siteData';
import { getRouteMeta, normalizePathname } from './seo/routeMeta';

const SSR_PAGES = {
  CategoryPage,
  ProductDetailPage,
  CheckoutPage,
  DoctorConsultancyPage,
  LabTestsPage,
  PhysiotherapyPage,
  VaccinationPage,
  PrescriptionMedicinesPage,
  ServiceGuidePage,
  ScanQrPage,
  LoginPage,
  SignupPage,
  AccountSettingsPage,
  PolicyPage,
  AboutPage,
  ContactPage,
  HealthTipPage,
  EditorialPolicyPage,
  DeliveryGuidePage,
};

/**
 * Renders a deterministic HTML fragment + head metadata for build-time prerendering.
 */
export function renderPrerenderedPage({
  pathname: rawPathname = '/',
  initialCatalog = {
    categories: [],
    products: [],
    doctors: [],
    doctorSlots: [],
    labTests: [],
    labSlots: [],
    physiotherapyServices: [],
    physiotherapySlots: [],
    vaccinationServices: [],
    vaccinationSlots: [],
  },
  statusCode = 200,
} = {}) {
  const pathname = normalizePathname(rawPathname);
  const categories = Array.isArray(initialCatalog?.categories) ? initialCatalog.categories : [];
  const products = Array.isArray(initialCatalog?.products) ? initialCatalog.products : [];

  let activeCategory = null;
  let activeProduct = null;
  let effectiveStatus = statusCode;

  if (pathname.startsWith('/category/')) {
    const slug = decodeURIComponent(pathname.slice('/category/'.length));
    activeCategory = categories.find((c) => c.slug === slug || c.id === slug) || null;
    if (!activeCategory && statusCode === 200) {
      effectiveStatus = 404;
    }
  } else if (pathname.startsWith('/product/')) {
    const slug = decodeURIComponent(pathname.slice('/product/'.length));
    activeProduct = products.find((p) => p.slug === slug || p.id === slug) || null;
    if (!activeProduct && statusCode === 200) {
      effectiveStatus = 404;
    }
  } else if (pathname.startsWith('/health-tips/')) {
    const slug = decodeURIComponent(pathname.slice('/health-tips/'.length));
    const foundTip = healthTipsList.find((t) => t.slug === slug || t.id === slug) || null;
    if (!foundTip && statusCode === 200) {
      effectiveStatus = 404;
    }
  }

  const meta = getRouteMeta({
    pathname,
    category: activeCategory,
    product: activeProduct,
    categories,
    products,
    doctors: Array.isArray(initialCatalog?.doctors) ? initialCatalog.doctors : [],
    labTests: Array.isArray(initialCatalog?.labTests) ? initialCatalog.labTests : [],
    physiotherapyServices: Array.isArray(initialCatalog?.physiotherapyServices)
      ? initialCatalog.physiotherapyServices
      : [],
    vaccinationServices: Array.isArray(initialCatalog?.vaccinationServices)
      ? initialCatalog.vaccinationServices
      : [],
    statusCode: effectiveStatus,
  });

  const appHtml = renderToString(
    <App
      initialPath={pathname}
      initialSearch=""
      initialCatalog={initialCatalog}
      ssrPages={SSR_PAGES}
      statusCode={effectiveStatus}
    />
  );

  return {
    pathname,
    statusCode: effectiveStatus,
    appHtml,
    meta,
    initialData: {
      initialCatalog,
      statusCode: effectiveStatus,
    },
  };
}
