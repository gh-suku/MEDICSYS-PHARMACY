import React, { useEffect, useState } from 'react';
import { ThemeProvider } from './theme/ThemeProvider';
import { theme } from './theme/theme';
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
import { LoginPage, SignupPage } from './pages/AuthPages';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { PolicyPage } from './pages/PolicyPage';
import { ErrorPage } from './pages/ErrorPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { POLICY_PAGES } from './data/policiesData';
import { fetchCurrentUser } from './services/authApi';

function AppShell() {
  const { pathname, navigate } = useRouter();

  useEffect(() => {
    const titles = {
      '/': 'Medicsys Pharmacy — Healthy Life. Happier You.',
      '/login': 'Sign In — Medicsys Pharmacy',
      '/signup': 'Sign Up — Medicsys Pharmacy',
      '/account': 'Account Settings — Medicsys Pharmacy',
      '/profile': 'Account Settings — Medicsys Pharmacy',
      '/privacy-policy': 'Privacy Policy — Medicsys Pharmacy',
      '/terms-and-conditions': 'Terms & Conditions — Medicsys Pharmacy',
      '/cookie-policy': 'Cookie Policy — Medicsys Pharmacy',
      '/refund-policy': 'Refund, Return & Cancellation Policy — Medicsys Pharmacy',
      '/shipping-policy': 'Shipping & Delivery Policy — Medicsys Pharmacy',
      '/error': 'System Error — Medicsys Pharmacy',
      '/error/500': 'System Error — Medicsys Pharmacy',
    };
    document.title = titles[pathname] || 'Page Not Found — Medicsys Pharmacy';
  }, [pathname]);
  const [cartItems, setCartItems] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cookieModalOpen, setCookieModalOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedTipId, setSelectedTipId] = useState(null);
  const [infoModal, setInfoModal] = useState(null);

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

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const handleAddToCart = (product) => {
    setCartItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...product, quantity: 1 }];
    });
    setSelectedCategoryId(null);
    setCartOpen(true);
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

  const renderPage = () => {
    if (pathname === '/') {
      return (
        <Home
          onOpenContact={() => setInfoModal({ mode: 'contact' })}
          onSelectCategory={(id) => setSelectedCategoryId(id)}
          onShowAllProducts={() => setSearchOpen(true)}
          onSelectTip={(id) => setSelectedTipId(id)}
        />
      );
    }

    if (pathname === '/login') {
      return (
        <LoginPage
          currentUser={currentUser}
          onAuthSuccess={(u) => setCurrentUser(u)}
          onLogout={() => setCurrentUser(null)}
        />
      );
    }

    if (pathname === '/signup') {
      return (
        <SignupPage
          currentUser={currentUser}
          onAuthSuccess={(u) => setCurrentUser(u)}
          onLogout={() => setCurrentUser(null)}
        />
      );
    }

    if (pathname === '/account' || pathname === '/profile') {
      return (
        <AccountSettingsPage
          initialUser={currentUser}
          authLoading={authLoading}
          onUserUpdated={(u) => setCurrentUser(u)}
          onLogout={() => setCurrentUser(null)}
          onOpenCookiePrefs={() => setCookieModalOpen(true)}
        />
      );
    }

    if (POLICY_PAGES[pathname]) {
      return (
        <PolicyPage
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

  return (
    <div className="app-shell">
      <Header
        cartCount={totalCartCount}
        currentUser={currentUser}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onSelectCategory={(id) => setSelectedCategoryId(id)}
        onSelectTip={(id) => setSelectedTipId(id)}
      />

      <main>{renderPage()}</main>

      <Footer onOpenCookiePrefs={() => setCookieModalOpen(true)} />

      <CookieConsent
        isOpen={cookieModalOpen}
        onClose={() => setCookieModalOpen(false)}
      />

      {searchOpen && (
        <SearchModal
          onClose={() => setSearchOpen(false)}
          onSelectCategory={(id) => setSelectedCategoryId(id)}
          onSelectTip={(id) => setSelectedTipId(id)}
        />
      )}

      {cartOpen && (
        <CartDrawer
          items={cartItems}
          onUpdateQty={handleUpdateQty}
          onRemoveItem={handleRemoveItem}
          onClearCart={() => setCartItems([])}
          onClose={() => setCartOpen(false)}
        />
      )}

      {selectedCategoryId && (
        <CategoryModal
          categoryId={selectedCategoryId}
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
export function App() {
  return (
    <ThemeProvider theme={theme}>
      <RouterProvider>
        <ErrorBoundary>
          <AppShell />
        </ErrorBoundary>
      </RouterProvider>
    </ThemeProvider>
  );
}

export default App;
