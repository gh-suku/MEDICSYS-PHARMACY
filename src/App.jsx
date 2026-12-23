import React, { Suspense, createContext, lazy, useContext, useEffect, useRef, useState } from 'react';
import { ThemeProvider } from './theme/ThemeProvider';
import { theme } from './theme/theme';
import { LanguageProvider, useLanguage } from './i18n/LanguageProvider';
import { RouterProvider, useRouter } from './router/RouterContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { CookieConsent } from './components/CookieConsent';
import {
  CartDrawer,
  CategoryModal,
  InfoPreviewModal,
  SearchModal,
  TipModal,
} from './components/FrontendOverlays';
import { Home } from './pages/Home';
import { ErrorPage } from './pages/ErrorPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { POLICY_PAGES } from './data/policiesData';
import { SERVICE_GUIDES } from './data/serviceGuidesData';
import { fetchCurrentUser } from './services/authApi';
import { fetchCurrentAdmin } from './services/adminApi';
import {
  fetchHomeCatalog,
  fetchPaginatedCategories,
  fetchPaginatedProducts,
} from './services/catalogApi';
import { CATALOG_PAGE_SIZE } from './data/catalogDefaults';
import { getRouteMeta } from './seo/routeMeta';
import { setupAnalyticsConsentListener, trackEvent } from './utils/analytics';
import {
  invalidateClientCatalogCache,
  readCatalogCache,
  subscribeCatalogCacheInvalidation,
} from './utils/catalogCache';
import {
  CART_CACHE_KEY,
  clearCachedPlacedOrders,
  loadCachedCart,
  saveCachedCart,
} from './utils/localStoreCache';

function safeDecodeSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const lazyNamed = (loader, exportName) =>
  lazy(() => loader().then((mod) => ({ default: mod[exportName] })));

const LoginPage = lazyNamed(() => import('./pages/AuthPages'), 'LoginPage');
const SignupPage = lazyNamed(() => import('./pages/AuthPages'), 'SignupPage');
const AccountSettingsPage = lazyNamed(() => import('./pages/AccountSettingsPage'), 'AccountSettingsPage');
const CheckoutPage = lazyNamed(() => import('./pages/CheckoutPage'), 'CheckoutPage');
const CategoryPage = lazyNamed(() => import('./pages/CategoryPage'), 'CategoryPage');
const ProductDetailPage = lazyNamed(() => import('./pages/ProductDetailPage'), 'ProductDetailPage');
const AdminLoginPage = lazyNamed(() => import('./pages/AdminLoginPage'), 'AdminLoginPage');
const DoctorConsultancyPage = lazyNamed(() => import('./pages/DoctorConsultancyPage'), 'DoctorConsultancyPage');
const LabTestsPage = lazyNamed(() => import('./pages/LabTestsPage'), 'LabTestsPage');
const PhysiotherapyPage = lazyNamed(() => import('./pages/PhysiotherapyPage'), 'PhysiotherapyPage');
const VaccinationPage = lazyNamed(() => import('./pages/VaccinationPage'), 'VaccinationPage');
const PrescriptionMedicinesPage = lazyNamed(() => import('./pages/PrescriptionMedicinesPage'), 'PrescriptionMedicinesPage');
const ServiceGuidePage = lazyNamed(() => import('./pages/ServiceGuidePage'), 'ServiceGuidePage');
const ScanQrPage = lazyNamed(() => import('./pages/ScanQrPage'), 'ScanQrPage');
const SystemStatusPage = lazyNamed(() => import('./pages/SystemStatusPage'), 'SystemStatusPage');
const PolicyPage = lazyNamed(() => import('./pages/PolicyPage'), 'PolicyPage');
const AboutPage = lazyNamed(() => import('./pages/AboutPage'), 'AboutPage');
const ContactPage = lazyNamed(() => import('./pages/ContactPage'), 'ContactPage');
const HealthTipPage = lazyNamed(() => import('./pages/HealthTipPage'), 'HealthTipPage');
const EditorialPolicyPage = lazyNamed(
  () => import('./pages/EditorialPolicyPage'),
  'EditorialPolicyPage'
);
const DeliveryGuidePage = lazyNamed(() => import('./pages/DeliveryGuidePage'), 'DeliveryGuidePage');
const AdminConsolePage = lazy(() => import('./pages/AdminConsolePage'));

function RouteLoadingFallback() {
  const { t } = useLanguage();
  return (
    <section className="section page-hero-surface" data-route-loading="true">
      <div className="container">
        <div className="card admin-loading-card">
          <span className="eyebrow-badge">Medicsys Pharmacy</span>
          <h1 className="auth-card__title">{t('common.loadingPage')}</h1>
        </div>
      </div>
    </section>
  );
}

function isAdminPath(path) {
  return path === '/admin' || path.startsWith('/admin/');
}

function upsertHeadMeta(attrKey, attrVal, content) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attrKey}="${attrVal}"]`);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrKey, attrVal);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function syncClientDocumentHead(meta) {
  if (typeof document === 'undefined' || !meta) return;
  document.title = meta.title;
  upsertHeadMeta('name', 'description', meta.description);
  upsertHeadMeta('name', 'robots', meta.robots);
  upsertHeadMeta('property', 'og:title', meta.title);
  upsertHeadMeta('property', 'og:description', meta.description);
  upsertHeadMeta('property', 'og:url', meta.canonical);
  upsertHeadMeta('property', 'og:type', meta.ogType || 'website');
  upsertHeadMeta('property', 'og:locale', meta.ogLocale || 'en_IN');
  upsertHeadMeta('property', 'og:image', meta.ogImage);
  upsertHeadMeta('property', 'og:image:width', meta.ogImageWidth ? String(meta.ogImageWidth) : '');
  upsertHeadMeta('property', 'og:image:height', meta.ogImageHeight ? String(meta.ogImageHeight) : '');
  upsertHeadMeta('property', 'og:image:alt', meta.ogImageAlt || meta.title);
  upsertHeadMeta('name', 'twitter:card', meta.twitterCard || 'summary_large_image');
  upsertHeadMeta('name', 'twitter:title', meta.title);
  upsertHeadMeta('name', 'twitter:description', meta.description);
  upsertHeadMeta('name', 'twitter:image', meta.ogImage);

  let canonicalEl = document.head.querySelector('link[rel="canonical"]');
  if (meta.canonical) {
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', meta.canonical);
  }

  const existingLd = document.getElementById('medicsys-jsonld');
  if (meta.jsonLd) {
    const jsonText = JSON.stringify(meta.jsonLd);
    if (existingLd) {
      existingLd.textContent = jsonText;
    } else {
      const script = document.createElement('script');
      script.id = 'medicsys-jsonld';
      script.type = 'application/ld+json';
      script.textContent = jsonText;
      document.head.appendChild(script);
    }
  } else if (existingLd) {
    existingLd.remove();
  }
}

const AppBootContext = createContext({
  initialCatalog: null,
  ssrPages: null,
  statusCode: 200,
});

function AppShell() {
  const { initialCatalog = null, ssrPages = null, statusCode = 200 } = useContext(AppBootContext);
  const { pathname, navigate } = useRouter();
  const isAdminRoute = isAdminPath(pathname);

  const [cartItems, setCartItems] = useState([]);
  const isFirstCartPersistRef = useRef(true);
  const [catalogCategories, setCatalogCategories] = useState(() =>
    Array.isArray(initialCatalog?.categories) ? initialCatalog.categories : []
  );
  const [categoriesTotal, setCategoriesTotal] = useState(() =>
    Number.isFinite(Number(initialCatalog?.categoriesTotal))
      ? Number(initialCatalog.categoriesTotal)
      : Array.isArray(initialCatalog?.categories)
        ? initialCatalog.categories.length
        : 0
  );
  const [categoriesHasMore, setCategoriesHasMore] = useState(() =>
    Boolean(initialCatalog?.categoriesHasMore)
  );
  const [loadingMoreCategories, setLoadingMoreCategories] = useState(false);

  const [catalogProducts, setCatalogProducts] = useState(() =>
    Array.isArray(initialCatalog?.products) ? initialCatalog.products : []
  );
  const [productsTotal, setProductsTotal] = useState(() =>
    Number.isFinite(Number(initialCatalog?.productsTotal))
      ? Number(initialCatalog.productsTotal)
      : Array.isArray(initialCatalog?.products)
        ? initialCatalog.products.length
        : 0
  );
  const [productsHasMore, setProductsHasMore] = useState(() =>
    Boolean(initialCatalog?.productsHasMore)
  );
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [catalogDoctors, setCatalogDoctors] = useState(() =>
    Array.isArray(initialCatalog?.doctors) ? initialCatalog.doctors : []
  );
  const [catalogLabTests, setCatalogLabTests] = useState(() =>
    Array.isArray(initialCatalog?.labTests) ? initialCatalog.labTests : []
  );
  const [catalogPhysioServices, setCatalogPhysioServices] = useState(() =>
    Array.isArray(initialCatalog?.physiotherapyServices) ? initialCatalog.physiotherapyServices : []
  );
  const [catalogVaccinationServices, setCatalogVaccinationServices] = useState(() =>
    Array.isArray(initialCatalog?.vaccinationServices) ? initialCatalog.vaccinationServices : []
  );
  const [catalogLoading, setCatalogLoading] = useState(() => !initialCatalog);
  const [catalogError, setCatalogError] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [currentAdmin, setCurrentAdmin] = useState(null);
  const [adminAuthLoading, setAdminAuthLoading] = useState(() => isAdminPath(pathname));
  const [searchOpen, setSearchOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cookieModalOpen, setCookieModalOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedTipId, setSelectedTipId] = useState(null);
  const [infoModal, setInfoModal] = useState(null);

  useEffect(() => {
    let activeCategory = null;
    let activeProduct = null;
    if (pathname.startsWith('/category/')) {
      const slug = safeDecodeSegment(pathname.slice('/category/'.length));
      activeCategory =
        catalogCategories.find((c) => c.slug === slug || c.id === slug) || null;
    } else if (pathname.startsWith('/product/')) {
      const slug = safeDecodeSegment(pathname.slice('/product/'.length));
      activeProduct =
        catalogProducts.find((p) => p.slug === slug || p.id === slug) || null;
    }
    const meta = getRouteMeta({
      pathname,
      category: activeCategory,
      product: activeProduct,
      categories: catalogCategories,
      products: catalogProducts,
      doctors: catalogDoctors,
      labTests: catalogLabTests,
      physiotherapyServices: catalogPhysioServices,
      vaccinationServices: catalogVaccinationServices,
      statusCode,
    });
    syncClientDocumentHead(meta);
  }, [
    pathname,
    catalogCategories,
    catalogProducts,
    catalogDoctors,
    catalogLabTests,
    catalogPhysioServices,
    catalogVaccinationServices,
    statusCode,
  ]);

  const loadCatalog = React.useCallback(({ silent = false, forceRefresh = false } = {}) => {
    if (!silent) {
      setCatalogLoading(true);
    }
    setCatalogError(false);
    fetchHomeCatalog({
      catLimit: CATALOG_PAGE_SIZE,
      prodLimit: CATALOG_PAGE_SIZE,
      forceRefresh,
    })
      .then((res) => {
        const isEmptyUnconfigured =
          silent && (res?.catalogUnavailable || res?.source === 'unconfigured');
        if (!isEmptyUnconfigured) {
          if (Array.isArray(res?.categories)) {
            setCatalogCategories(res.categories);
            setCategoriesTotal(Number(res?.categoriesTotal ?? res.categories.length));
            setCategoriesHasMore(Boolean(res?.categoriesHasMore));
          }
          if (Array.isArray(res?.products)) {
            setCatalogProducts(res.products);
            setProductsTotal(Number(res?.productsTotal ?? res.products.length));
            setProductsHasMore(Boolean(res?.productsHasMore));
          }
        }
        if (res?.paymentConfig) {
          setPaymentConfig(res.paymentConfig);
        }
        if (res?.catalogUnavailable && !silent) {
          setCatalogError(true);
        }
      })
      .catch(() => {
        if (!silent) {
          setCatalogError(true);
        }
      })
      .finally(() => {
        setCatalogLoading(false);
      });
  }, []);

  const loadMoreCategories = React.useCallback(async () => {
    if (loadingMoreCategories || !categoriesHasMore) return;
    setLoadingMoreCategories(true);
    try {
      const res = await fetchPaginatedCategories({
        offset: catalogCategories.length,
        limit: CATALOG_PAGE_SIZE,
      });
      const nextBatch = Array.isArray(res?.categories) ? res.categories : [];
      setCatalogCategories((prev) => {
        const seen = new Set(prev.map((c) => c.id || c.slug));
        return [...prev, ...nextBatch.filter((c) => !seen.has(c.id || c.slug))];
      });
      setCategoriesTotal(Number(res?.total ?? catalogCategories.length + nextBatch.length));
      setCategoriesHasMore(Boolean(res?.hasMore));
    } catch {
      // Keep already-loaded categories intact
    } finally {
      setLoadingMoreCategories(false);
    }
  }, [loadingMoreCategories, categoriesHasMore, catalogCategories.length]);

  const loadMoreProducts = React.useCallback(async () => {
    if (loadingMoreProducts || !productsHasMore) return;
    setLoadingMoreProducts(true);
    try {
      const res = await fetchPaginatedProducts({
        offset: catalogProducts.length,
        limit: CATALOG_PAGE_SIZE,
      });
      const nextBatch = Array.isArray(res?.products) ? res.products : [];
      setCatalogProducts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...nextBatch.filter((p) => !seen.has(p.id))];
      });
      setProductsTotal(Number(res?.total ?? catalogProducts.length + nextBatch.length));
      setProductsHasMore(Boolean(res?.hasMore));
    } catch {
      // Keep already-loaded products intact
    } finally {
      setLoadingMoreProducts(false);
    }
  }, [loadingMoreProducts, productsHasMore, catalogProducts.length]);

  // Stable callbacks passed to AdminConsolePage so switching admin tabs NEVER triggers refetch loops
  const handleAdminLogout = React.useCallback(() => {
    setCurrentAdmin(null);
  }, []);

  const handleCatalogChanged = React.useCallback(() => {
    invalidateClientCatalogCache();
    catalogDirtyRef.current = true;
  }, []);

  const wasAdminRouteRef = useRef(isAdminRoute);
  const catalogDirtyRef = useRef(false);

  useEffect(() => {
    if (isAdminRoute) return;
    const cachedHome = readCatalogCache(`home:${CATALOG_PAGE_SIZE}:${CATALOG_PAGE_SIZE}`);
    const hasInitialItems =
      Array.isArray(initialCatalog?.categories) && initialCatalog.categories.length > 0;
    if (cachedHome && cachedHome.source === 'supabase' && !catalogDirtyRef.current) {
      setCatalogCategories(Array.isArray(cachedHome.categories) ? cachedHome.categories : []);
      setCategoriesTotal(Number(cachedHome.categoriesTotal ?? cachedHome.categories?.length ?? 0));
      setCategoriesHasMore(Boolean(cachedHome.categoriesHasMore));
      setCatalogProducts(Array.isArray(cachedHome.products) ? cachedHome.products : []);
      setProductsTotal(Number(cachedHome.productsTotal ?? cachedHome.products?.length ?? 0));
      setProductsHasMore(Boolean(cachedHome.productsHasMore));
      if (cachedHome.paymentConfig) setPaymentConfig(cachedHome.paymentConfig);
      setCatalogLoading(false);
      return;
    }
    loadCatalog({ silent: hasInitialItems });
  }, [loadCatalog, initialCatalog, isAdminRoute]);

  useEffect(
    () =>
      subscribeCatalogCacheInvalidation(() => {
        catalogDirtyRef.current = true;
        if (!isAdminRoute) {
          loadCatalog({ silent: true, forceRefresh: true });
        }
      }),
    [isAdminRoute, loadCatalog]
  );

  useEffect(() => setupAnalyticsConsentListener(), []);

  useEffect(() => {
    const cached = loadCachedCart();
    if (cached.length > 0) {
      setCartItems(cached);
    }
    const handleStorage = (event) => {
      if (event.key === CART_CACHE_KEY) {
        setCartItems(loadCachedCart());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    if (isFirstCartPersistRef.current) {
      isFirstCartPersistRef.current = false;
      return;
    }
    saveCachedCart(cartItems);
  }, [cartItems]);

  useEffect(() => {
    if (wasAdminRouteRef.current && !isAdminRoute && catalogDirtyRef.current) {
      catalogDirtyRef.current = false;
      loadCatalog({ forceRefresh: true });
    }
    wasAdminRouteRef.current = isAdminRoute;
  }, [isAdminRoute, loadCatalog]);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((res) => {
        if (!active) return;
        setCurrentUser(res?.user || null);
      })
      .catch(() => {
        if (!active) return;
        setCurrentUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAdminRoute) return undefined;
    let active = true;
    setAdminAuthLoading(true);
    fetchCurrentAdmin()
      .then((res) => {
        if (!active) return;
        setCurrentAdmin(res?.authenticated ? res.admin : null);
      })
      .catch(() => {
        if (!active) return;
        setCurrentAdmin(null);
      })
      .finally(() => {
        if (active) setAdminAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (!isAdminRoute || adminAuthLoading) return;
    if (!currentAdmin && pathname !== '/admin/login') {
      navigate('/admin/login');
    } else if (currentAdmin && pathname === '/admin/login') {
      navigate('/admin');
    }
  }, [isAdminRoute, adminAuthLoading, currentAdmin, pathname, navigate]);

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const handleAddToCart = (product, quantity = 1, { openDrawer = true } = {}) => {
    const qtyToAdd = Math.max(1, Number(quantity) || 1);
    setCartItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + qtyToAdd } : item
        );
      }
      return [...prev, { ...product, quantity: qtyToAdd }];
    });
    trackEvent('add_to_cart', {
      currency: 'INR',
      value: Number(product.price || 0) * qtyToAdd,
      items: [
        {
          item_id: product.id || product.slug,
          item_name: product.name,
          quantity: qtyToAdd,
          price: Number(product.price || 0),
        },
      ],
    });
    setSelectedCategoryId(null);
    if (openDrawer) {
      setCartOpen(true);
    }
  };

  const handleBuyNow = (product, quantity = 1) => {
    handleAddToCart(product, quantity, { openDrawer: false });
    navigate('/checkout');
  };

  const handleOpenCategory = (slugOrId) => {
    const matched = catalogCategories.find(
      (c) => c.slug === slugOrId || c.id === slugOrId
    );
    const targetSlug = matched?.slug || slugOrId;
    navigate(`/category/${encodeURIComponent(targetSlug)}`);
  };

  const handleUpdateQty = (id, delta) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.id === id ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (id) => {
    setCartItems((prev) => prev.filter((item) => item.id !== id));
  };

  const ActiveCategoryPage = ssrPages?.CategoryPage || CategoryPage;
  const ActiveProductDetailPage = ssrPages?.ProductDetailPage || ProductDetailPage;
  const ActiveCheckoutPage = ssrPages?.CheckoutPage || CheckoutPage;
  const ActiveDoctorConsultancyPage = ssrPages?.DoctorConsultancyPage || DoctorConsultancyPage;
  const ActiveLabTestsPage = ssrPages?.LabTestsPage || LabTestsPage;
  const ActivePhysiotherapyPage = ssrPages?.PhysiotherapyPage || PhysiotherapyPage;
  const ActiveVaccinationPage = ssrPages?.VaccinationPage || VaccinationPage;
  const ActivePrescriptionMedicinesPage =
    ssrPages?.PrescriptionMedicinesPage || PrescriptionMedicinesPage;
  const ActiveServiceGuidePage = ssrPages?.ServiceGuidePage || ServiceGuidePage;
  const ActiveScanQrPage = ssrPages?.ScanQrPage || ScanQrPage;
  const ActiveLoginPage = ssrPages?.LoginPage || LoginPage;
  const ActiveSignupPage = ssrPages?.SignupPage || SignupPage;
  const ActiveAccountSettingsPage = ssrPages?.AccountSettingsPage || AccountSettingsPage;
  const ActivePolicyPage = ssrPages?.PolicyPage || PolicyPage;
  const ActiveAboutPage = ssrPages?.AboutPage || AboutPage;
  const ActiveContactPage = ssrPages?.ContactPage || ContactPage;
  const ActiveHealthTipPage = ssrPages?.HealthTipPage || HealthTipPage;
  const ActiveEditorialPolicyPage = ssrPages?.EditorialPolicyPage || EditorialPolicyPage;
  const ActiveDeliveryGuidePage = ssrPages?.DeliveryGuidePage || DeliveryGuidePage;

  const renderPage = () => {
    if (pathname === '/') {
      return (
        <Home
          categories={catalogCategories}
          categoriesTotal={categoriesTotal}
          categoriesHasMore={categoriesHasMore}
          loadingMoreCategories={loadingMoreCategories}
          onLoadMoreCategories={loadMoreCategories}
          products={catalogProducts}
          productsTotal={productsTotal}
          productsHasMore={productsHasMore}
          loadingMoreProducts={loadingMoreProducts}
          onLoadMoreProducts={loadMoreProducts}
          catalogLoading={catalogLoading}
          catalogError={catalogError}
          cartItems={cartItems}
          canScanQr={Boolean(currentUser?.canScanQr)}
          onRetryCatalog={() => loadCatalog({ forceRefresh: true })}
          onAddToCart={handleAddToCart}
          onUpdateQty={handleUpdateQty}
          onSelectCategory={handleOpenCategory}
          onShowAllProducts={() => navigate('/products')}
          onSelectTip={(id) => setSelectedTipId(id)}
        />
      );
    }

    if (pathname === '/products' || pathname.startsWith('/category/')) {
      const categorySlug = pathname.startsWith('/category/')
        ? safeDecodeSegment(pathname.slice('/category/'.length))
        : '';
      return (
        <ActiveCategoryPage
          categorySlug={categorySlug}
          categories={catalogCategories}
          categoriesTotal={categoriesTotal}
          categoriesHasMore={categoriesHasMore}
          loadingMoreCategories={loadingMoreCategories}
          onLoadMoreCategories={loadMoreCategories}
          products={catalogProducts}
          catalogLoading={catalogLoading}
          catalogError={catalogError}
          onRetryCatalog={() => loadCatalog({ forceRefresh: true })}
          cartItems={cartItems}
          onAddToCart={(prod) => handleAddToCart(prod, 1, { openDrawer: false })}
          onUpdateQty={handleUpdateQty}
        />
      );
    }

    if (pathname.startsWith('/product/')) {
      const productSlug = safeDecodeSegment(pathname.slice('/product/'.length));
      return (
        <ActiveProductDetailPage
          productSlug={productSlug}
          categories={catalogCategories}
          products={catalogProducts}
          catalogLoading={catalogLoading}
          catalogError={catalogError}
          onRetryCatalog={loadCatalog}
          cartItems={cartItems}
          onAddToCart={(prod, qty) => handleAddToCart(prod, qty, { openDrawer: true })}
          onUpdateQty={handleUpdateQty}
          onBuyNow={handleBuyNow}
        />
      );
    }

    if (pathname === '/checkout') {
      return (
        <ActiveCheckoutPage
          cartItems={cartItems}
          currentUser={currentUser}
          paymentConfig={paymentConfig}
          onUpdateQty={handleUpdateQty}
          onClearCart={() => setCartItems([])}
        />
      );
    }

    if (pathname === '/doctor-consultancy') {
      return (
        <ActiveDoctorConsultancyPage
          currentUser={currentUser}
          initialDoctors={initialCatalog?.doctors}
          initialSlots={initialCatalog?.doctorSlots}
          onDoctorsLoaded={setCatalogDoctors}
        />
      );
    }

    if (pathname === '/lab-tests') {
      return (
        <ActiveLabTestsPage
          currentUser={currentUser}
          initialLabTests={initialCatalog?.labTests}
          initialSlots={initialCatalog?.labSlots}
          onLabTestsLoaded={setCatalogLabTests}
        />
      );
    }

    if (pathname === '/physiotherapy') {
      return (
        <ActivePhysiotherapyPage
          currentUser={currentUser}
          initialPhysioServices={initialCatalog?.physiotherapyServices}
          initialSlots={initialCatalog?.physiotherapySlots}
          onPhysioServicesLoaded={setCatalogPhysioServices}
        />
      );
    }

    if (pathname === '/vaccination') {
      return (
        <ActiveVaccinationPage
          currentUser={currentUser}
          initialVaccinationServices={initialCatalog?.vaccinationServices}
          initialSlots={initialCatalog?.vaccinationSlots}
          onVaccinationServicesLoaded={setCatalogVaccinationServices}
        />
      );
    }

    if (pathname === '/prescription-medicines') {
      return <ActivePrescriptionMedicinesPage currentUser={currentUser} />;
    }

    if (SERVICE_GUIDES[pathname]) {
      return (
        <ActiveServiceGuidePage
          routePath={pathname}
          products={catalogProducts}
          cartItems={cartItems}
          onAddToCart={handleAddToCart}
          onUpdateQty={handleUpdateQty}
        />
      );
    }

    if (pathname === '/scan-qr') {
      return <ActiveScanQrPage currentUser={currentUser} />;
    }

    if (pathname === '/status') {
      return <SystemStatusPage />;
    }

    const handleUserLogout = () => {
      setCurrentUser(null);
      clearCachedPlacedOrders();
    };

    if (pathname === '/login') {
      return (
        <ActiveLoginPage
          currentUser={currentUser}
          onAuthSuccess={(u) => setCurrentUser(u)}
          onLogout={handleUserLogout}
        />
      );
    }

    if (pathname === '/signup') {
      return (
        <ActiveSignupPage
          currentUser={currentUser}
          onAuthSuccess={(u) => setCurrentUser(u)}
          onLogout={handleUserLogout}
        />
      );
    }

    if (pathname === '/account' || pathname === '/profile') {
      return (
        <ActiveAccountSettingsPage
          initialUser={currentUser}
          authLoading={authLoading}
          onUserUpdated={(u) => setCurrentUser(u)}
          onLogout={handleUserLogout}
          onOpenCookiePrefs={() => setCookieModalOpen(true)}
        />
      );
    }

    if (pathname === '/about') {
      return <ActiveAboutPage />;
    }

    if (pathname === '/contact') {
      return <ActiveContactPage />;
    }

    if (pathname === '/satanpur-delivery') {
      return <ActiveDeliveryGuidePage />;
    }

    if (pathname === '/editorial-policy') {
      return <ActiveEditorialPolicyPage />;
    }

    if (pathname === '/health-tips' || pathname.startsWith('/health-tips/')) {
      const tipSlug = pathname.startsWith('/health-tips/')
        ? safeDecodeSegment(pathname.slice('/health-tips/'.length))
        : '';
      return <ActiveHealthTipPage slug={tipSlug} />;
    }

    if (POLICY_PAGES[pathname]) {
      return (
        <ActivePolicyPage
          routePath={pathname}
          onOpenCookiePrefs={() => setCookieModalOpen(true)}
        />
      );
    }

    if (pathname === '/error' || pathname === '/error/500') {
      return (
        <ErrorPage
          code="500"
          title="Custom System Error"
          onRetry={() => navigate('/')}
        />
      );
    }

    return <NotFoundPage onOpenSearch={() => setSearchOpen(true)} />;
  };

  if (isAdminRoute) {
    if (adminAuthLoading) {
      return (
        <div className="admin-shell">
          <section className="section page-hero-surface">
            <div className="container">
              <div className="card admin-loading-card">
                <span className="eyebrow-badge">Medicsys Admin Security</span>
                <h1 className="auth-card__title">Verifying Administrator Session...</h1>
                <p className="benefit-card__desc">
                  Checking your administrator sign-in session.
                </p>
              </div>
            </div>
          </section>
        </div>
      );
    }

    if (!currentAdmin) {
      return (
        <Suspense fallback={<RouteLoadingFallback />}>
          <AdminLoginPage
            currentAdmin={currentAdmin}
            onAdminLoginSuccess={(admin) => setCurrentAdmin(admin)}
          />
        </Suspense>
      );
    }

    return (
      <Suspense
        fallback={
          <div className="admin-shell">
            <section className="section page-hero-surface">
              <div className="container">
                <div className="card admin-loading-card">
                  <span className="eyebrow-badge">Medicsys Admin Console</span>
                  <h1 className="auth-card__title">Loading Admin Workspace...</h1>
                </div>
              </div>
            </section>
          </div>
        }
      >
        <AdminConsolePage
          currentAdmin={currentAdmin}
          onAdminLogout={handleAdminLogout}
          onCatalogChanged={handleCatalogChanged}
        />
      </Suspense>
    );
  }

  return (
    <div className="app-shell">
      <Header
        cartCount={totalCartCount}
        currentUser={currentUser}
        categories={catalogCategories}
        products={catalogProducts}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onSelectCategory={handleOpenCategory}
        onSelectTip={(id) => setSelectedTipId(id)}
      />

      <main>
        {pathname === '/' ? (
          renderPage()
        ) : (
          <Suspense fallback={<RouteLoadingFallback />}>{renderPage()}</Suspense>
        )}
      </main>

      <Footer onOpenCookiePrefs={() => setCookieModalOpen(true)} />

      <CookieConsent
        isOpen={cookieModalOpen}
        onClose={() => setCookieModalOpen(false)}
      />

      {searchOpen && (
        <SearchModal
          categories={catalogCategories}
          products={catalogProducts}
          onClose={() => setSearchOpen(false)}
          onSelectCategory={handleOpenCategory}
          onSelectTip={(id) => setSelectedTipId(id)}
          onAddToCart={(prod) => handleAddToCart(prod, 1, { openDrawer: true })}
        />
      )}

      {cartOpen && (
        <CartDrawer
          items={cartItems}
          onUpdateQty={handleUpdateQty}
          onRemoveItem={handleRemoveItem}
          onClearCart={() => setCartItems([])}
          onProceedToCheckout={() => {
            setCartOpen(false);
            navigate('/checkout');
          }}
          onClose={() => setCartOpen(false)}
        />
      )}

      {selectedCategoryId && (
        <CategoryModal
          categoryId={selectedCategoryId}
          categories={catalogCategories}
          products={catalogProducts}
          onAddToCart={handleAddToCart}
          onClose={() => setSelectedCategoryId(null)}
        />
      )}

      {selectedTipId && (
        <TipModal
          tipId={selectedTipId}
          onClose={() => setSelectedTipId(null)}
        />
      )}

      {infoModal && (
        <InfoPreviewModal
          mode={infoModal.mode}
          detailLabel={infoModal.detailLabel}
          onClose={() => setInfoModal(null)}
        />
      )}
    </div>
  );
}

/**
 * Root Application Entry
 * Wraps routes inside ThemeProvider (design tokens) and ErrorBoundary (custom error fallback).
 */
export function App({
  initialPath = '/',
  initialSearch = '',
  initialCatalog = null,
  ssrPages = null,
  statusCode = 200,
} = {}) {
  return (
    <ThemeProvider theme={theme}>
      <LanguageProvider>
        <RouterProvider initialPath={initialPath} initialSearch={initialSearch}>
          <AppBootContext.Provider value={{ initialCatalog, ssrPages, statusCode }}>
            <ErrorBoundary>
              <AppShell />
            </ErrorBoundary>
          </AppBootContext.Provider>
        </RouterProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
