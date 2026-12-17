import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, QrCode, Search, ShoppingCart, User, X } from 'lucide-react';
import { navigationLinks } from '../data/siteData';
import { AppLink, useRouter } from '../router/RouterContext';
import { BrandLogo } from './BrandLogo';

/**
 * Site Navigation Header
 * Includes brand logo, dropdown navigation menus, search trigger,
 * cart badge trigger, dedicated Login/Sign Up route button, and mobile drawer.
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
  const [activeNav, setActiveNav] = useState('home');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [pinnedDropdown, setPinnedDropdown] = useState(null);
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

  const liveNavLinks = navigationLinks.map((item) => {
    if (item.id === 'services') {
      return {
        ...item,
        dropdown: [
          ...item.dropdown,
          ...(canScanQr
            ? [{ label: 'Delivery & QR Desk', href: '/scan-qr', routeTo: '/scan-qr' }]
            : []),
        ],
      };
    }
    if (item.id !== 'products') return item;
    const prodList = Array.isArray(products)
      ? products.filter((p) => p && p.isActive !== false && p.slug)
      : [];
    void categories;
    return {
      ...item,
      dropdown: [
        { label: 'All Pharmacy Products', href: '/products', routeTo: '/products' },
        ...prodList.slice(0, 12).map((prod) => ({
          label: prod.name || prod.title || prod.slug,
          href: `/product/${encodeURIComponent(prod.slug)}`,
          routeTo: `/product/${encodeURIComponent(prod.slug)}`,
        })),
      ],
    };
  });

  const profileFullName = currentUser?.fullName?.trim() || 'Account';
  const profileFirstName = profileFullName.split(/\s+/)[0] || 'Account';
  const isAccountRoute = pathname === '/account' || pathname === '/profile';

  return (
    <header
      ref={headerRef}
      className={`site-header ${scrolled ? 'site-header--scrolled' : ''}`}
    >
      <div className="container">
        <div className="header-bar">
          <BrandLogo variant="light" />

          <nav className="header-nav" aria-label="Primary Navigation">
            {liveNavLinks.map((item) => {
              const hasDropdown = Boolean(item.dropdown?.length);
              const isOpen = openDropdown === item.id || pinnedDropdown === item.id;
              const isRouteActive =
                (item.id === 'products' && (pathname === '/products' || pathname.startsWith('/category/') || pathname.startsWith('/product/'))) ||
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
            <button
              type="button"
              className="icon-btn"
              aria-label="Search medicines and tips"
              onClick={onOpenSearch}
            >
              <Search size={18} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label={`Shopping cart (${cartCount} items)`}
              onClick={onOpenCart}
            >
              <ShoppingCart size={18} aria-hidden="true" />
              <span className="cart-badge">{cartCount}</span>
            </button>

            {canScanQr && (
              <AppLink
                to="/scan-qr"
                className="btn btn--secondary btn--sm header-auth-desktop"
                aria-label="Delivery & QR Verification Desk"
              >
                <QrCode size={15} aria-hidden="true" />
                <span>QR Desk</span>
              </AppLink>
            )}

            {currentUser ? (
              <AppLink
                to="/account"
                className={`header-profile-btn header-auth-desktop ${
                  isAccountRoute ? 'header-profile-btn--active' : ''
                }`}
                aria-label={`${profileFullName} — Profile & Account Settings`}
                title={`${profileFullName} — Profile & Account Settings`}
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
              >
                <User size={15} aria-hidden="true" />
                <span>Login / Sign Up</span>
              </AppLink>
            )}

            <button
              type="button"
              className="icon-btn mobile-toggle"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="mobile-drawer" role="region" aria-label="Mobile Navigation">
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
                  <span>Delivery &amp; QR Desk</span>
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
                    <span className="mobile-profile-card__caption">Profile &amp; Account Settings</span>
                  </span>
                </AppLink>
              ) : (
                <div className="mobile-auth-grid">
                  <AppLink
                    to="/login"
                    className="btn btn--primary"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Login
                  </AppLink>
                  <AppLink
                    to="/signup"
                    className="btn btn--secondary"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Sign Up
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
