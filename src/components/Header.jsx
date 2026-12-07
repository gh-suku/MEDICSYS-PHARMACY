import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, Search, ShoppingCart, User, X } from 'lucide-react';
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
  onOpenSearch,
  onOpenCart,
  onSelectCategory,
  onSelectTip,
}) {
  const { pathname, navigate } = useRouter();
  const [activeNav, setActiveNav] = useState('home');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef(null);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleDropdownItemClick = (item, parentId) => {
    setActiveNav(parentId);
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    if (item.categoryId && onSelectCategory) {
      onSelectCategory(item.categoryId);
    } else if (item.tipId && onSelectTip) {
      onSelectTip(item.tipId);
    }
  };

  const authRoute = currentUser ? '/account' : '/login';
  const authLabel = currentUser
    ? currentUser.fullName?.split(' ')[0] || 'Account'
    : 'Login / Sign Up';

  return (
    <header
      ref={headerRef}
      className={`site-header ${scrolled ? 'site-header--scrolled' : ''}`}
    >
      <div className="container">
        <div className="header-bar">
          <BrandLogo variant="light" />

          <nav className="header-nav" aria-label="Primary Navigation">
            {navigationLinks.map((item) => {
              const hasDropdown = Boolean(item.dropdown?.length);
              const isOpen = openDropdown === item.id;
              const isActive = pathname === '/' && activeNav === item.id;

              return (
                <div
                  key={item.id}
                  className="nav-item"
                  onMouseLeave={() => hasDropdown && setOpenDropdown(null)}
                >
                  {hasDropdown ? (
                    <button
                      type="button"
                      className={`nav-link ${isActive ? 'nav-link--active' : ''}`}
                      aria-expanded={isOpen}
                      aria-haspopup="menu"
                      onClick={() => setOpenDropdown(isOpen ? null : item.id)}
                      onMouseEnter={() => setOpenDropdown(item.id)}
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
                    <div className="nav-dropdown" role="menu">
                      {item.dropdown.map((sub) => (
                        <AppLink
                          key={sub.label}
                          to={sub.href}
                          role="menuitem"
                          className="nav-dropdown__link"
                          onClick={(e) => {
                            e.preventDefault();
                            handleDropdownItemClick(sub, item.id);
                          }}
                        >
                          <span>{sub.label}</span>
                        </AppLink>
                      ))}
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

            <AppLink
              to="/account"
              className="icon-btn header-auth-desktop"
              aria-label="User Profile & Account Settings"
              title="User Profile & Account Settings"
            >
              <User size={18} aria-hidden="true" />
            </AppLink>

            <button
              type="button"
              className="btn btn--primary btn--sm header-auth-desktop"
              onClick={() => navigate(authRoute)}
            >
              {authLabel}
            </button>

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
            {navigationLinks.map((item) => {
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
                              key={sub.label}
                              to={sub.href}
                              className="nav-dropdown__link"
                              onClick={(e) => {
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
              <AppLink
                to="/account"
                className="btn btn--secondary"
                onClick={() => setMobileMenuOpen(false)}
              >
                Profile &amp; Settings
              </AppLink>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
