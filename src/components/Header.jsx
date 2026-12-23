import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Menu, QrCode, Search, ShoppingCart, User, X } from 'lucide-react';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { navigationLinks } from '../data/siteData';
import { LANGUAGE_META, LANGUAGE_OPTIONS } from '../i18n/languages';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink, useRouter } from '../router/RouterContext';
import { BrandLogo } from './BrandLogo';
import { LanguageSwitcher } from './LanguageSwitcher';

const SUBLINK_KEY_BY_ROUTE = {
  '/products': 'nav.allProducts',
  '/prescription-medicines': 'nav.uploadRx',
  '/doctor-consultancy': 'nav.doctorConsultancy',
  '/lab-tests': 'nav.labTests',
  '/physiotherapy': 'nav.physiotherapy',
  '/vaccination': 'nav.vaccination',
  '/satanpur-delivery': 'nav.satanpurDelivery',
  '/#services': 'nav.allServices',
  '/scan-qr': 'nav.qrDesk',
};

const NAV_KEY_BY_ID = {
  home: 'nav.home',
  products: 'nav.products',
  services: 'nav.services',
  'health-tips': 'nav.healthTips',
  about: 'nav.about',
  contact: 'nav.contact',
};

/**
 * Site Navigation Header
 * Includes brand logo, dropdown navigation menus, compact language selector,
 * search trigger, cart badge trigger, Login/Sign Up route button, and mobile drawer.
 */
export function Header({
  cartCount,
  currentUser,
  categories = [],
  products = [],
  onOpenSearch,
  onOpenCart,
  onSelectCategory,
  onSelectTip,
}) {
  const { pathname } = useRouter();
  const { language, setLanguage, t } = useLanguage();
  const [activeNav, setActiveNav] = useState('home');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [pinnedDropdown, setPinnedDropdown] = useState(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef(null);
  const closeTimerRef = useRef(null);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const closeAllMenus = () => {
    cancelCloseTimer();
    setOpenDropdown(null);
    setPinnedDropdown(null);
    setLangMenuOpen(false);
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        closeAllMenus();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeAllMenus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelCloseTimer();
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleOpenOnHover = (itemId) => {
    cancelCloseTimer();
    setLangMenuOpen(false);
    setOpenDropdown(itemId);
    setPinnedDropdown((prev) => (prev && prev !== itemId ? null : prev));
  };

  const handleScheduleHoverClose = (itemId) => {
    cancelCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpenDropdown((current) => (current === itemId ? null : current));
    }, 150);
  };

  const handleTriggerClick = (itemId) => {
    cancelCloseTimer();
    setLangMenuOpen(false);
    const currentlyVisible = openDropdown === itemId || pinnedDropdown === itemId;
    if (currentlyVisible) {
      if (pinnedDropdown === itemId) {
        setPinnedDropdown(null);
        setOpenDropdown(null);
      } else {
        setPinnedDropdown(itemId);
        setOpenDropdown(itemId);
      }
    } else {
      setPinnedDropdown(itemId);
      setOpenDropdown(itemId);
    }
  };

  const handleDropdownItemClick = (item, parentId) => {
    setActiveNav(parentId);
    closeAllMenus();
    if (item.categoryId && onSelectCategory) {
      onSelectCategory(item.categoryId);
    } else if (item.tipId && onSelectTip) {
      onSelectTip(item.tipId);
    }
  };

  const canScanQr = Boolean(currentUser?.canScanQr);

  const translateSubItem = (sub) => {
    if (sub.tipId) {
      return { ...sub, label: t(`tip.${sub.tipId}.title`) };
    }
    const routeKey = SUBLINK_KEY_BY_ROUTE[sub.routeTo || sub.href];
    if (routeKey) {
      return { ...sub, label: t(routeKey) };
    }
    return sub;
  };

  const liveNavLinks = navigationLinks.map((item) => {
    const navLabel = NAV_KEY_BY_ID[item.id] ? t(NAV_KEY_BY_ID[item.id]) : item.label;
    if (item.id === 'services') {
      return {
        ...item,
        label: navLabel,
        dropdown: [
          ...item.dropdown.map(translateSubItem),
          ...(canScanQr
            ? [{ label: t('nav.qrDesk'), href: '/scan-qr', routeTo: '/scan-qr' }]
            : []),
        ],
      };
    }
    if (item.id !== 'products') {
      return {
        ...item,
        label: navLabel,
        dropdown: item.dropdown ? item.dropdown.map(translateSubItem) : item.dropdown,
      };
    }
    const prodList = Array.isArray(products)
      ? products.filter((p) => p && p.isActive !== false && p.slug)
      : [];
    void categories;
    return {
      ...item,
      label: navLabel,
      dropdown: [
        { label: t('nav.allProducts'), href: '/products', routeTo: '/products' },
        ...prodList.slice(0, CATALOG_PAGE_SIZE).map((prod) => ({
          label: prod.name || prod.title || prod.slug,
          href: `/product/${encodeURIComponent(prod.slug)}`,
          routeTo: `/product/${encodeURIComponent(prod.slug)}`,
        })),
      ],
    };
  });

  const profileFullName = currentUser?.fullName?.trim() || t('common.account');
  const profileFirstName = profileFullName.split(/\s+/)[0] || t('common.account');
  const isAccountRoute = pathname === '/account' || pathname === '/profile';
  const activeLangMeta = LANGUAGE_META[language] || LANGUAGE_META.en;

  return (
    <header
      ref={headerRef}
      className={`site-header ${scrolled ? 'site-header--scrolled' : ''}`}
    >
      <div className="container">
        <div className="header-bar">
          <BrandLogo variant="light" />

          <nav className="header-nav" aria-label={t('nav.primaryAria')}>
            {liveNavLinks.map((item) => {
              const hasDropdown = Boolean(item.dropdown?.length);
              const isOpen = openDropdown === item.id || pinnedDropdown === item.id;
              const isRouteActive =
                (item.id === 'products' &&
                  (pathname === '/products' ||
                    pathname.startsWith('/category/') ||
                    pathname.startsWith('/product/'))) ||
                (item.id === 'services' &&
                  (pathname === '/doctor-consultancy' ||
                    pathname === '/lab-tests' ||
                    pathname === '/physiotherapy' ||
                    pathname === '/vaccination' ||
                    pathname === '/satanpur-delivery' ||
                    pathname === '/scan-qr' ||
                    pathname === '/prescription-medicines' ||
                    pathname === '/otc-health-products' ||
                    pathname === '/wellness-nutrition' ||
                    pathname === '/baby-care-products' ||
                    pathname === '/personal-care' ||
                    pathname === '/health-devices')) ||
                (item.id === 'about' && pathname === '/about') ||
                (item.id === 'contact' && pathname === '/contact') ||
                (pathname === '/' && activeNav === item.id);
              const isActive = isRouteActive;

              return (
                <div
                  key={item.id}
                  className="nav-item"
                  onMouseEnter={() => hasDropdown && handleOpenOnHover(item.id)}
                  onMouseLeave={() => hasDropdown && handleScheduleHoverClose(item.id)}
                >
                  {hasDropdown ? (
                    <button
                      type="button"
                      className={`nav-link ${isActive ? 'nav-link--active' : ''}`}
                      aria-expanded={isOpen}
                      aria-haspopup="menu"
                      onClick={() => handleTriggerClick(item.id)}
                    >
                      {item.label}
                      <ChevronDown size={15} aria-hidden="true" />
                    </button>
                  ) : (
                    <AppLink
                      to={item.href}
                      className={`nav-link ${isActive ? 'nav-link--active' : ''}`}
                      onClick={() => {
                        setActiveNav(item.id);
                        setOpenDropdown(null);
                      }}
                    >
                      {item.label}
                    </AppLink>
                  )}

                  {hasDropdown && isOpen && (
                    <div
                      className="nav-dropdown-wrap"
                      onMouseEnter={() => handleOpenOnHover(item.id)}
                      onMouseLeave={() => handleScheduleHoverClose(item.id)}
                    >
                      <div className="nav-dropdown" role="menu">
                        {item.dropdown.map((sub) => (
                          <AppLink
                            key={sub.href || sub.label}
                            to={sub.href}
                            role="menuitem"
                            className="nav-dropdown__link"
                            onClick={(e) => {
                              if (sub.routeTo || (!sub.categoryId && !sub.tipId)) {
                                setActiveNav(item.id);
                                closeAllMenus();
                                return;
                              }
                              e.preventDefault();
                              handleDropdownItemClick(sub, item.id);
                            }}
                          >
                            <span>{sub.label}</span>
                          </AppLink>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="header-actions">
            <div className="nav-item header-lang-menu">
              <button
                type="button"
                className={`header-lang-trigger ${langMenuOpen ? 'header-lang-trigger--active' : ''}`}
                aria-label={`${t('lang.switchAria')} (${activeLangMeta.label})`}
                aria-expanded={langMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setOpenDropdown(null);
                  setPinnedDropdown(null);
                  setLangMenuOpen((prev) => !prev);
                }}
              >
                <Globe size={15} aria-hidden="true" />
                <span className="header-lang-trigger__code">{activeLangMeta.shortLabel}</span>
                <ChevronDown size={12} aria-hidden="true" className="header-lang-trigger__chev" />
              </button>

              {langMenuOpen && (
                <div className="nav-dropdown-wrap nav-dropdown-wrap--end">
                  <div className="nav-dropdown header-lang-dropdown" role="menu" aria-label={t('lang.switchAria')}>
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const active = language === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`nav-dropdown__link ${active ? 'header-lang-opt--active' : ''}`}
                          lang={opt.htmlLang}
                          onClick={async () => {
                            await setLanguage(opt.code);
                            setLangMenuOpen(false);
                          }}
                        >
                          <span>{opt.label}</span>
                          {active && <Check size={14} className="text-primary-brand" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="icon-btn"
              aria-label={t('header.searchAria')}
              onClick={onOpenSearch}
            >
              <Search size={18} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label={t('header.cartAria', { count: cartCount })}
              onClick={onOpenCart}
            >
              <ShoppingCart size={18} aria-hidden="true" />
              <span className="cart-badge">{cartCount}</span>
            </button>

            {canScanQr && (
              <AppLink
                to="/scan-qr"
                className="btn btn--secondary btn--sm header-auth-desktop"
                aria-label={t('nav.qrDesk')}
              >
                <QrCode size={15} aria-hidden="true" />
                <span>{t('nav.qrDeskShort')}</span>
              </AppLink>
            )}

            {currentUser ? (
              <AppLink
                to="/account"
                className={`header-profile-btn header-auth-desktop ${
                  isAccountRoute ? 'header-profile-btn--active' : ''
                }`}
                aria-label={t('header.profileAria', { name: profileFullName })}
                title={t('header.profileAria', { name: profileFullName })}
              >
                <span className="header-profile-btn__avatar" aria-hidden="true">
                  <User size={14} />
                </span>
                <span className="header-profile-btn__caption">{profileFirstName}</span>
              </AppLink>
            ) : (
              <AppLink
                to="/login"
                className="btn btn--primary btn--sm header-auth-desktop header-login-btn"
                aria-label={t('header.loginSignup')}
                title={t('header.loginSignup')}
              >
                <User size={14} aria-hidden="true" />
                <span className="header-login-btn__full">{t('header.loginSignup')}</span>
                <span className="header-login-btn__short">{t('header.login')}</span>
              </AppLink>
            )}

            <button
              type="button"
              className="icon-btn mobile-toggle"
              aria-label={mobileMenuOpen ? t('header.closeMenu') : t('header.openMenu')}
              aria-expanded={mobileMenuOpen}
              onClick={() => {
                setLangMenuOpen(false);
                setMobileMenuOpen((prev) => !prev);
              }}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="mobile-drawer" role="region" aria-label={t('nav.mobileAria')}>
            <div className="mobile-lang-bar">
              <span className="mobile-lang-bar__label">{t('lang.label')}</span>
              <LanguageSwitcher variant="panel" showIcon={false} />
            </div>

            {liveNavLinks.map((item) => {
              const hasDropdown = Boolean(item.dropdown?.length);
              const isExpanded = mobileExpanded === item.id;

              return (
                <div key={item.id} className="mobile-nav-group">
                  {hasDropdown ? (
                    <>
                      <button
                        type="button"
                        className="mobile-nav-link"
                        aria-expanded={isExpanded}
                        onClick={() => setMobileExpanded(isExpanded ? null : item.id)}
                      >
                        <span>{item.label}</span>
                        <ChevronDown size={16} />
                      </button>
                      {isExpanded && (
                        <div className="mobile-sublinks">
                          {item.dropdown.map((sub) => (
                            <AppLink
                              key={sub.href || sub.label}
                              to={sub.href}
                              className="nav-dropdown__link"
                              onClick={(e) => {
                                if (sub.routeTo || (!sub.categoryId && !sub.tipId)) {
                                  setActiveNav(item.id);
                                  closeAllMenus();
                                  return;
                                }
                                e.preventDefault();
                                handleDropdownItemClick(sub, item.id);
                              }}
                            >
                              {sub.label}
                            </AppLink>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <AppLink
                      to={item.href}
                      className="mobile-nav-link"
                      onClick={() => {
                        setActiveNav(item.id);
                        setMobileMenuOpen(false);
                      }}
                    >
                      {item.label}
                    </AppLink>
                  )}
                </div>
              );
            })}

            <div className="mobile-auth-actions">
              {canScanQr && (
                <AppLink
                  to="/scan-qr"
                  className="btn btn--accent btn--sm"
                  style={{ marginBottom: 'var(--space-sm)' }}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <QrCode size={15} aria-hidden="true" />
                  <span>{t('nav.qrDesk')}</span>
                </AppLink>
              )}
              {currentUser ? (
                <AppLink
                  to="/account"
                  className="mobile-profile-card"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span className="mobile-profile-card__avatar" aria-hidden="true">
                    <User size={18} />
                  </span>
                  <span className="mobile-profile-card__meta">
                    <span className="mobile-profile-card__name">{profileFullName}</span>
                    <span className="mobile-profile-card__caption">{t('header.profileCaption')}</span>
                  </span>
                </AppLink>
              ) : (
                <div className="mobile-auth-grid">
                  <AppLink
                    to="/login"
                    className="btn btn--primary"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {t('header.login')}
                  </AppLink>
                  <AppLink
                    to="/signup"
                    className="btn btn--secondary"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {t('header.signup')}
                  </AppLink>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
