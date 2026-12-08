import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Database,
  ExternalLink,
  FolderPlus,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  PackagePlus,
  ShieldCheck,
  Store,
  Trash2,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { AppLink, useRouter } from '../router/RouterContext';
import {
  createCategoryInSupabase,
  createProductInSupabase,
  deleteCategoryInSupabase,
  deleteProductInSupabase,
  fetchAdminOverview,
  logoutAdmin,
} from '../services/adminApi';
import { compressImageForUpload, formatByteSize } from '../utils/imageCompression';

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, route: '/admin' },
  { id: 'categories', label: 'Categories', icon: FolderPlus, route: '/admin/categories' },
  { id: 'products', label: 'Products & Images', icon: PackagePlus, route: '/admin/products' },
  { id: 'orders', label: 'Orders', icon: ClipboardList, route: '/admin/orders' },
];

const DOSAGE_FORMS = [
  'Tablet',
  'Capsule',
  'Syrup / Suspension',
  'Health Supplement',
  'Medical Device',
  'Personal Care',
  'Topical / Gel',
  'First Aid',
];

const DEFAULT_CATEGORY_IMAGES = [
  { label: 'Tablets & Capsules Icon', url: '/images/products/tablets-capsules.svg' },
  { label: 'Syrups & Suspensions Icon', url: '/images/products/syrups-suspensions.svg' },
  { label: 'Health Supplements Icon', url: '/images/products/health-supplements.svg' },
  { label: 'Personal Care Icon', url: '/images/products/personal-care.svg' },
  { label: 'Healthcare Essentials Icon', url: '/images/products/healthcare-essentials.svg' },
  { label: 'Medical Devices Icon', url: '/images/products/medical-devices.svg' },
];

function toSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function getTabFromPath(pathname) {
  if (pathname === '/admin/categories') return 'categories';
  if (pathname === '/admin/products') return 'products';
  if (pathname === '/admin/orders') return 'orders';
  return 'overview';
}

/**
 * Authenticated Medicsys Admin Console (/admin).
 * Lazy-loaded only after `/api/admin/me` confirms an active admin session.
 * Persists categories, product metadata, and product images directly to Supabase
 * Postgres + Supabase Storage bucket (`medicsys-catalog`).
 */
export default function AdminConsolePage({ currentAdmin, onAdminLogout, onCatalogChanged }) {
  const { pathname, navigate } = useRouter();
  const [activeTab, setActiveTab] = useState(() => getTabFromPath(pathname));
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [supabaseStatus, setSupabaseStatus] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [successLink, setSuccessLink] = useState(null);

  // Add Category Form State
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catSlugTouched, setCatSlugTouched] = useState(false);
  const [catBadge, setCatBadge] = useState('Essential Care');
  const [catSubtitle, setCatSubtitle] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catOrder, setCatOrder] = useState('17');
  const [catPresetImage, setCatPresetImage] = useState(DEFAULT_CATEGORY_IMAGES[0].url);
  const [catImageFile, setCatImageFile] = useState(null);
  const [catImagePreview, setCatImagePreview] = useState('');
  const [catImageMeta, setCatImageMeta] = useState(null);
  const [compressingCatImage, setCompressingCatImage] = useState(false);
  const [catFileInputKey, setCatFileInputKey] = useState(0);
  const [catActive, setCatActive] = useState(true);
  const [savingCategory, setSavingCategory] = useState(false);

  // Add Product Form State (Name, Price, Image -> Supabase Bucket + DB)
  const [prodName, setProdName] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodMrp, setProdMrp] = useState('');
  const [prodBrand, setProdBrand] = useState('Medicsys Care');
  const [prodSku, setProdSku] = useState('');
  const [prodForm, setProdForm] = useState('Tablet');
  const [prodPackSize, setProdPackSize] = useState('');
  const [prodStock, setProdStock] = useState('25');
  const [prodRx, setProdRx] = useState(false);
  const [prodDescription, setProdDescription] = useState('');
  const [prodImageFile, setProdImageFile] = useState(null);
  const [prodImagePreview, setProdImagePreview] = useState('');
  const [prodImageMeta, setProdImageMeta] = useState(null);
  const [compressingProdImage, setCompressingProdImage] = useState(false);
  const [prodFileInputKey, setProdFileInputKey] = useState(0);
  const [savingProduct, setSavingProduct] = useState(false);

  const catUploadSeqRef = useRef(0);
  const prodUploadSeqRef = useRef(0);

  useEffect(() => {
    setActiveTab(getTabFromPath(pathname));
  }, [pathname]);

  useEffect(() => {
    return () => {
      if (catImagePreview) URL.revokeObjectURL(catImagePreview);
    };
  }, [catImagePreview]);

  useEffect(() => {
    return () => {
      if (prodImagePreview) URL.revokeObjectURL(prodImagePreview);
    };
  }, [prodImagePreview]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetchAdminOverview();
      const loadedCats = Array.isArray(res?.categories) ? res.categories : [];
      const loadedProds = Array.isArray(res?.products) ? res.products : [];
      const loadedOrders = Array.isArray(res?.orders) ? res.orders : [];
      setSupabaseStatus(res?.supabase || null);
      setCategories(loadedCats);
      setProducts(loadedProds);
      setOrders(loadedOrders);
      if (loadedCats.length > 0) {
        setProdCategoryId((prev) =>
          loadedCats.some((c) => c.id === prev) ? prev : loadedCats[0].id
        );
      }
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(err.message);
    } finally {
      setLoadingOverview(false);
    }
  }, [navigate, onAdminLogout]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const switchTab = (tab) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setActiveTab(tab.id);
    if (pathname !== tab.route) {
      navigate(tab.route);
    }
  };

  const handleLogoutClick = async () => {
    try {
      await logoutAdmin();
    } finally {
      onAdminLogout?.();
      navigate('/admin/login');
    }
  };

  const handleCategoryFileChange = async (e) => {
    const rawFile = e.target.files?.[0] || null;
    const seq = ++catUploadSeqRef.current;
    if (catImagePreview) URL.revokeObjectURL(catImagePreview);
    setCatImageFile(null);
    setCatImagePreview('');
    setCatImageMeta(null);
    if (!rawFile) return;

    setErrorMsg('');
    setCompressingCatImage(true);
    try {
      const result = await compressImageForUpload(rawFile, { preset: 'category' });
      if (catUploadSeqRef.current !== seq) return;
      setCatImageFile(result.file);
      setCatImageMeta(result);
      setCatImagePreview(URL.createObjectURL(result.file));
    } catch (err) {
      if (catUploadSeqRef.current !== seq) return;
      e.target.value = '';
      setErrorMsg(err?.message || 'Unable to compress the selected category image.');
    } finally {
      if (catUploadSeqRef.current === seq) {
        setCompressingCatImage(false);
      }
    }
  };

  const handleProductFileChange = async (e) => {
    const rawFile = e.target.files?.[0] || null;
    const seq = ++prodUploadSeqRef.current;
    if (prodImagePreview) URL.revokeObjectURL(prodImagePreview);
    setProdImageFile(null);
    setProdImagePreview('');
    setProdImageMeta(null);
    if (!rawFile) return;

    setErrorMsg('');
    setCompressingProdImage(true);
    try {
      const result = await compressImageForUpload(rawFile, { preset: 'product' });
      if (prodUploadSeqRef.current !== seq) return;
      setProdImageFile(result.file);
      setProdImageMeta(result);
      setProdImagePreview(URL.createObjectURL(result.file));
    } catch (err) {
      if (prodUploadSeqRef.current !== seq) return;
      e.target.value = '';
      setErrorMsg(err?.message || 'Unable to compress the selected product image.');
    } finally {
      if (prodUploadSeqRef.current === seq) {
        setCompressingProdImage(false);
      }
    }
  };

  const handleCategorySubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setSavingCategory(true);

    try {
      const formData = new FormData();
      formData.append('name', catName);
      formData.append('slug', catSlug || toSlug(catName));
      formData.append('badge', catBadge);
      formData.append('subtitle', catSubtitle);
      formData.append('description', catDescription);
      formData.append('displayOrder', String(catOrder || 10));
      formData.append('isActive', String(catActive));
      if (catImageFile) {
        formData.append('imageFile', catImageFile);
      } else {
        formData.append('imageUrl', catPresetImage);
      }

      const res = await createCategoryInSupabase(formData);
      setCategories((prev) => [...prev, res.category]);
      setProdCategoryId((prev) => prev || res.category.id);
      onCatalogChanged?.();
      setSuccessMsg(`Saved category "${res.category.name}" to Supabase.`);
      setSuccessLink({
        label: 'View Category on Storefront',
        to: `/category/${encodeURIComponent(res.category.slug)}`,
      });
      setCatName('');
      setCatSlug('');
      setCatSlugTouched(false);
      setCatSubtitle('');
      setCatDescription('');
      setCatImageFile(null);
      setCatImageMeta(null);
      setCatFileInputKey((k) => k + 1);
      if (catImagePreview) URL.revokeObjectURL(catImagePreview);
      setCatImagePreview('');
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(err.message);
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    try {
      await deleteCategoryInSupabase(cat.id);
      setCategories((prev) => prev.filter((item) => item.id !== cat.id));
      onCatalogChanged?.();
      setSuccessMsg(`Deleted category "${cat.name}" from Supabase.`);
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(err.message);
    }
  };

  const handleProductSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);

    if (!prodImageFile) {
      setErrorMsg('Please select a product image to upload to the Supabase Storage bucket.');
      return;
    }

    setSavingProduct(true);
    try {
      const formData = new FormData();
      formData.append('name', prodName);
      formData.append('categoryId', prodCategoryId);
      formData.append('price', prodPrice);
      if (prodMrp) formData.append('mrp', prodMrp);
      formData.append('brand', prodBrand);
      formData.append('sku', prodSku);
      formData.append('dosageForm', prodForm);
      formData.append('packSize', prodPackSize);
      formData.append('stockCount', String(prodStock || 0));
      formData.append('requiresPrescription', String(prodRx));
      formData.append('description', prodDescription);
      formData.append('isActive', 'true');
      formData.append('imageFile', prodImageFile);

      const res = await createProductInSupabase(formData);
      setProducts((prev) => [res.product, ...prev]);
      onCatalogChanged?.();
      setSuccessMsg(
        `Saved product "${res.product.name}" (₹${res.product.price}) and uploaded image to Supabase bucket "${supabaseStatus?.bucketName || 'medicsys-catalog'}".`
      );
      setSuccessLink({
        label: 'View Product on Storefront',
        to: `/product/${encodeURIComponent(res.product.slug || res.product.id)}`,
      });
      setProdName('');
      setProdPrice('');
      setProdMrp('');
      setProdSku('');
      setProdPackSize('');
      setProdStock('25');
      setProdRx(false);
      setProdDescription('');
      setProdImageFile(null);
      setProdImageMeta(null);
      setProdFileInputKey((k) => k + 1);
      if (prodImagePreview) URL.revokeObjectURL(prodImagePreview);
      setProdImagePreview('');
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(err.message);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (prod) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    try {
      await deleteProductInSupabase(prod.id);
      setProducts((prev) => prev.filter((item) => item.id !== prod.id));
      onCatalogChanged?.();
      setSuccessMsg(`Deleted product "${prod.name}" and cleaned up its image.`);
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(err.message);
    }
  };

  const canWriteSupabase = Boolean(supabaseStatus?.hasWriteAccess && supabaseStatus?.tablesReady);

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="container admin-topbar__inner">
          <div className="admin-topbar__brand">
            <BrandLogo variant="light" />
            <span className="eyebrow-badge">
              <ShieldCheck size={14} aria-hidden="true" />
              Admin Console
            </span>
            <span className={canWriteSupabase ? 'card-pill-tag' : 'admin-badge-dummy'}>
              {canWriteSupabase
                ? 'Supabase Connected'
                : !supabaseStatus?.urlConfigured
                  ? 'Set SUPABASE_URL'
                  : !supabaseStatus?.hasWriteAccess
                    ? 'Set SUPABASE_SECRET_KEY'
                    : 'Run SQL Setup Scripts'}
            </span>
          </div>

          <div className="admin-topbar__actions">
            <AppLink to="/" className="btn btn--secondary btn--sm">
              <Store size={15} aria-hidden="true" />
              <span>Storefront</span>
            </AppLink>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={handleLogoutClick}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <section className="section page-hero-surface">
        <div className="container">
          <div className="section-header" style={{ marginBottom: 'var(--space-xl)' }}>
            <span className="eyebrow-badge">
              <Database size={15} aria-hidden="true" />
              Supabase Catalog &amp; Bucket Manager
            </span>
            <h1 className="page-title">
              Storefront <span className="text-accent">Admin Console</span>
            </h1>
            <p className="section-subtitle">
              Create categories, upload products with images to your Supabase Storage bucket, and
              review Store Pickup &amp; Satanpur Home Delivery orders.
            </p>
          </div>

          {!loadingOverview &&
            (!supabaseStatus?.urlConfigured ||
              !supabaseStatus?.hasWriteAccess ||
              !supabaseStatus?.tablesReady) && (
            <div className="auth-error-box" style={{ marginBottom: 'var(--space-lg)' }} role="alert">
              <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Supabase Setup Needed:</strong>{' '}
                {!supabaseStatus?.urlConfigured
                  ? 'Add SUPABASE_URL="https://<your-project>.supabase.co" to .env for local dev AND run "npx wrangler secret put SUPABASE_URL" for live Cloudflare deployment. '
                  : ''}
                {supabaseStatus?.urlConfigured && !supabaseStatus?.tablesReady
                  ? 'Execute supabase/sql/1_categories.sql through 5_seed_categories_and_products.sql in your Supabase SQL Editor first. '
                  : ''}
                {!supabaseStatus?.hasWriteAccess
                  ? 'Add SUPABASE_SECRET_KEY="sb_secret_..." to .env and run "npx wrangler secret put SUPABASE_SECRET_KEY" so the Worker can write to Supabase Postgres and upload images to medicsys-catalog.'
                  : ''}
                {supabaseStatus?.error ? ` (${supabaseStatus.error})` : ''}
              </div>
            </div>
          )}

          <div className="account-layout">
            <aside className="card account-sidebar">
              <div className="account-avatar-card">
                <span className="icon-circle">
                  <ShieldCheck size={22} aria-hidden="true" />
                </span>
                <div>
                  <div className="tip-row-card__title">
                    {currentAdmin?.fullName || 'Medicsys Admin'}
                  </div>
                  <div className="tip-row-card__desc">{currentAdmin?.email}</div>
                </div>
              </div>

              <nav className="account-nav" aria-label="Admin Console Sections">
                {ADMIN_TABS.map((tab) => {
                  const TabIcon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`account-nav__btn ${isActive ? 'account-nav__btn--active' : ''}`}
                      onClick={() => switchTab(tab)}
                    >
                      <TabIcon size={17} aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="account-sidebar__links">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  style={{ width: '100%' }}
                  onClick={handleLogoutClick}
                >
                  <LogOut size={15} aria-hidden="true" />
                  End Admin Session
                </button>
              </div>
            </aside>

            <div className="card account-panel">
              {errorMsg && (
                <div className="auth-error-box" role="alert">
                  <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="auth-success-box" role="status">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={17} className="text-primary-brand" aria-hidden="true" />
                    <span>{successMsg}</span>
                  </span>
                  {successLink && (
                    <AppLink to={successLink.to} className="btn btn--secondary btn--sm">
                      <span>{successLink.label}</span>
                      <ExternalLink size={14} aria-hidden="true" />
                    </AppLink>
                  )}
                </div>
              )}

              {activeTab === 'overview' && (
                <div className="auth-form">
                  <h2 className="auth-card__title">Supabase Storefront Overview</h2>

                  <div className="admin-kpi-grid">
                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Supabase Categories</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : categories.length}
                      </strong>
                      <span className="card-pill-tag">Live Table</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Supabase Products</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : products.length}
                      </strong>
                      <span className="card-pill-tag">Bucket Images</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Orders Logged</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : orders.length}
                      </strong>
                      <span className="card-pill-tag">Satanpur &amp; Pickup</span>
                    </div>
                  </div>

                  <div className="admin-quick-actions">
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => switchTab(ADMIN_TABS[1])}
                    >
                      <FolderPlus size={17} aria-hidden="true" />
                      <span>Create New Category</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--accent"
                      onClick={() => switchTab(ADMIN_TABS[2])}
                    >
                      <PackagePlus size={17} aria-hidden="true" />
                      <span>Add Product + Upload Image</span>
                    </button>
                  </div>

                  <div className="admin-security-checklist">
                    <h3 className="tip-row-card__title">Connected Infrastructure</h3>
                    <div className="auth-trust-row">
                      <span className="card-pill-tag">
                        Bucket: {supabaseStatus?.bucketName || 'medicsys-catalog'}
                      </span>
                      <span className="card-pill-tag">Turnstile Login Verified</span>
                      <span className="card-pill-tag">Edge `/admin` URL Guard</span>
                      <span className="card-pill-tag">Isolated D1 Admin Session</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'categories' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Create New Category</h2>
                      <p className="benefit-card__desc">
                        Adds a category directly to Supabase <code>public.categories</code>.
                      </p>
                    </div>
                    <span className="card-pill-tag">Supabase Postgres</span>
                  </div>

                  <form className="auth-form" onSubmit={handleCategorySubmit}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Category Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Orthopedic Care"
                          minLength={2}
                          maxLength={80}
                          value={catName}
                          onChange={(e) => {
                            const nextName = e.target.value;
                            setCatName(nextName);
                            if (!catSlugTouched) {
                              setCatSlug(toSlug(nextName));
                            }
                          }}
                          required
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">URL Slug</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="orthopedic-care"
                          value={catSlug}
                          onChange={(e) => {
                            setCatSlugTouched(true);
                            setCatSlug(toSlug(e.target.value));
                          }}
                          required
                        />
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Badge Label</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Support Care"
                          maxLength={40}
                          value={catBadge}
                          onChange={(e) => setCatBadge(e.target.value)}
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">Display Order</span>
                        <input
                          type="number"
                          className="form-input"
                          min={0}
                          max={9999}
                          value={catOrder}
                          onChange={(e) => setCatOrder(e.target.value)}
                        />
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Subtitle</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Short category tagline shown on homepage cards"
                        maxLength={120}
                        value={catSubtitle}
                        onChange={(e) => setCatSubtitle(e.target.value)}
                      />
                    </label>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Default Icon Preset</span>
                        <select
                          className="form-input"
                          value={catPresetImage}
                          onChange={(e) => setCatPresetImage(e.target.value)}
                          disabled={Boolean(catImageFile)}
                        >
                          {DEFAULT_CATEGORY_IMAGES.map((item) => (
                            <option key={item.url} value={item.url}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field-group">
                        <span className="field-label">Or Upload Custom Image (Auto-Compressed, Full Aspect)</span>
                        <input
                          key={catFileInputKey}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="form-input"
                          onChange={handleCategoryFileChange}
                        />
                      </label>
                    </div>

                    {compressingCatImage && (
                      <div className="demo-notice">
                        Compressing category image while preserving full aspect ratio...
                      </div>
                    )}

                    {catImagePreview && (
                      <div className="admin-upload-preview">
                        <img src={catImagePreview} alt="Category preview" />
                        <div>
                          <div className="tip-row-card__title">{catImageFile?.name}</div>
                          <div className="benefit-card__desc">
                            {catImageMeta?.compressed
                              ? `${formatByteSize(catImageMeta.originalBytes)} → ${formatByteSize(
                                  catImageMeta.compressedBytes
                                )} (${catImageMeta.savedPercent}% smaller)`
                              : formatByteSize(catImageFile?.size)}
                            {catImageMeta?.width && catImageMeta?.height
                              ? ` • ${catImageMeta.width}×${catImageMeta.height}px`
                              : ''}
                          </div>
                        </div>
                      </div>
                    )}

                    <label className="field-group">
                      <span className="field-label">Description</span>
                      <textarea
                        rows={2}
                        className="form-input"
                        placeholder="Optional description"
                        maxLength={400}
                        value={catDescription}
                        onChange={(e) => setCatDescription(e.target.value)}
                      />
                    </label>

                    <label className="cookie-inline-toggle">
                      <input
                        type="checkbox"
                        className="consent-checkbox"
                        checked={catActive}
                        onChange={(e) => setCatActive(e.target.checked)}
                      />
                      <span>Active on storefront homepage</span>
                    </label>

                    <div>
                      <button
                        type="submit"
                        className="btn btn--primary"
                        disabled={savingCategory || compressingCatImage}
                      >
                        <FolderPlus size={17} aria-hidden="true" />
                        <span>
                          {compressingCatImage
                            ? 'Compressing Image...'
                            : savingCategory
                              ? 'Saving to Supabase...'
                              : 'Create Category'}
                        </span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Supabase Categories ({categories.length})
                    </h3>
                    {categories.length === 0 ? (
                      <p className="benefit-card__desc">
                        No categories loaded from Supabase yet. Run{' '}
                        <code>supabase/sql/5_seed_categories_and_products.sql</code> or create one
                        above.
                      </p>
                    ) : (
                      <div className="admin-item-list">
                        {categories.map((cat) => (
                          <div key={cat.id} className="cart-item-row">
                            <div className="admin-row-with-thumb">
                              <img
                                src={cat.imageUrl}
                                alt={cat.name}
                                className="admin-item-thumb"
                              />
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{cat.name}</span>
                                  <span className="card-pill-tag">{cat.badge}</span>
                                </div>
                                <div className="tip-row-card__desc">
                                  <code>/{cat.slug}</code> &bull; Order: {cat.displayOrder}
                                  {cat.subtitle ? ` • ${cat.subtitle}` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="qty-controls">
                              <AppLink
                                to={`/category/${encodeURIComponent(cat.slug)}`}
                                className="btn btn--secondary btn--sm"
                                aria-label={`View ${cat.name} on storefront`}
                              >
                                <ExternalLink size={14} aria-hidden="true" />
                                <span>View</span>
                              </AppLink>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Delete ${cat.name}`}
                                onClick={() => handleDeleteCategory(cat)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'products' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Add New Product</h2>
                      <p className="benefit-card__desc">
                        Enter product name, price, and upload an image to the Supabase{' '}
                        <code>medicsys-catalog</code> bucket.
                      </p>
                    </div>
                    <span className="card-pill-tag">Supabase Storage + DB</span>
                  </div>

                  <form className="auth-form" onSubmit={handleProductSubmit}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Product Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Medicsys Vitamin D3 60K"
                          minLength={2}
                          maxLength={120}
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          required
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">Category</span>
                        <select
                          className="form-input"
                          value={prodCategoryId}
                          onChange={(e) => setProdCategoryId(e.target.value)}
                          required
                        >
                          {categories.length === 0 ? (
                            <option value="">Create or seed Supabase categories first</option>
                          ) : (
                            categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                    </div>

                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Price (₹)</span>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          className="form-input"
                          placeholder="199.00"
                          value={prodPrice}
                          onChange={(e) => setProdPrice(e.target.value)}
                          required
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">MRP (₹, Optional)</span>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          className="form-input"
                          placeholder="249.00"
                          value={prodMrp}
                          onChange={(e) => setProdMrp(e.target.value)}
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">Initial Stock</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          className="form-input"
                          value={prodStock}
                          onChange={(e) => setProdStock(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">
                        Product Image (Auto-Compressed, Zero Cropping → Supabase Bucket)
                      </span>
                      <div className="admin-upload-box">
                        <ImagePlus size={20} className="text-primary-brand" aria-hidden="true" />
                        <input
                          key={prodFileInputKey}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="form-input"
                          onChange={handleProductFileChange}
                          required
                        />
                      </div>
                    </label>

                    {compressingProdImage && (
                      <div className="demo-notice">
                        Compressing product image while preserving aspect ratio and transparency...
                      </div>
                    )}

                    {prodImagePreview && (
                      <div className="admin-upload-preview">
                        <img src={prodImagePreview} alt="Selected product preview" />
                        <div>
                          <div className="tip-row-card__title">{prodImageFile?.name}</div>
                          <div className="benefit-card__desc">
                            {prodImageMeta?.compressed
                              ? `${formatByteSize(prodImageMeta.originalBytes)} → ${formatByteSize(
                                  prodImageMeta.compressedBytes
                                )} (${prodImageMeta.savedPercent}% smaller)`
                              : formatByteSize(prodImageFile?.size)}
                            {prodImageMeta?.width && prodImageMeta?.height
                              ? ` • ${prodImageMeta.width}×${prodImageMeta.height}px`
                              : ''}{' '}
                            &bull; Ready for <code>medicsys-catalog/products/...</code>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Brand / Manufacturer</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Medicsys Care"
                          maxLength={80}
                          value={prodBrand}
                          onChange={(e) => setProdBrand(e.target.value)}
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">Pack Size</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Strip of 10 Capsules"
                          maxLength={40}
                          value={prodPackSize}
                          onChange={(e) => setProdPackSize(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Dosage Form</span>
                        <select
                          className="form-input"
                          value={prodForm}
                          onChange={(e) => setProdForm(e.target.value)}
                        >
                          {DOSAGE_FORMS.map((form) => (
                            <option key={form} value={form}>
                              {form}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field-group">
                        <span className="field-label">SKU (Optional)</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Auto-generated if blank"
                          maxLength={40}
                          value={prodSku}
                          onChange={(e) => setProdSku(e.target.value)}
                        />
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Description</span>
                      <textarea
                        rows={2}
                        className="form-input"
                        placeholder="Key benefits, composition, or usage instructions"
                        maxLength={500}
                        value={prodDescription}
                        onChange={(e) => setProdDescription(e.target.value)}
                      />
                    </label>

                    <label className="cookie-inline-toggle">
                      <input
                        type="checkbox"
                        className="consent-checkbox"
                        checked={prodRx}
                        onChange={(e) => setProdRx(e.target.checked)}
                      />
                      <span>Prescription Required (Rx)</span>
                    </label>

                    <div>
                      <button
                        type="submit"
                        className="btn btn--accent"
                        disabled={savingProduct || compressingProdImage || categories.length === 0}
                      >
                        <PackagePlus size={17} aria-hidden="true" />
                        <span>
                          {compressingProdImage
                            ? 'Compressing Image...'
                            : savingProduct
                              ? 'Uploading Image & Saving...'
                              : 'Save Product to Supabase'}
                        </span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">Supabase Products ({products.length})</h3>
                    {products.length === 0 ? (
                      <p className="benefit-card__desc">
                        No products in Supabase yet. Add a product above or run{' '}
                        <code>5_seed_categories_and_products.sql</code>.
                      </p>
                    ) : (
                      <div className="admin-item-list">
                        {products.map((prod) => (
                          <div key={prod.id} className="cart-item-row">
                            <div className="admin-row-with-thumb">
                              <img
                                src={prod.imageUrl}
                                alt={prod.name}
                                className="admin-item-thumb"
                              />
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{prod.name}</span>
                                  {prod.categoryName && (
                                    <span className="card-pill-tag">{prod.categoryName}</span>
                                  )}
                                  {prod.requiresPrescription && (
                                    <span className="admin-badge-dummy">Rx Required</span>
                                  )}
                                </div>
                                <div className="tip-row-card__desc">
                                  <strong>₹{prod.price}</strong>
                                  {prod.mrp > prod.price ? ` (MRP ₹${prod.mrp})` : ''} &bull; SKU:{' '}
                                  <code>{prod.sku}</code> &bull; Stock: {prod.stockCount}
                                </div>
                              </div>
                            </div>
                            <div className="qty-controls">
                              <AppLink
                                to={`/product/${encodeURIComponent(prod.slug || prod.id)}`}
                                className="btn btn--secondary btn--sm"
                                aria-label={`View ${prod.name} on storefront`}
                              >
                                <ExternalLink size={14} aria-hidden="true" />
                                <span>View</span>
                              </AppLink>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Delete ${prod.name}`}
                                onClick={() => handleDeleteProduct(prod)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'orders' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Recent Storefront Orders</h2>
                      <p className="benefit-card__desc">
                        Store Pickup &amp; Satanpur Home Delivery orders saved in Supabase.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={loadOverview}
                    >
                      Refresh
                    </button>
                  </div>

                  {orders.length === 0 ? (
                    <p className="benefit-card__desc">
                      No orders saved in Supabase yet.
                    </p>
                  ) : (
                    <div className="admin-item-list">
                      {orders.map((order) => (
                        <div key={order.id} className="cart-item-row">
                          <div>
                            <div className="admin-item-row__title">
                              <span className="tip-row-card__title">{order.order_number}</span>
                              <span className="card-pill-tag">
                                {order.fulfillment_type === 'pickup'
                                  ? 'Store Pickup'
                                  : `Satanpur (${order.distance_km} km)`}
                              </span>
                              <span className="card-pill-tag">
                                {order.payment_method === 'upi_razorpay_mock'
                                  ? 'UPI Razorpay (Mock)'
                                  : 'Offline'}
                              </span>
                            </div>
                            <div className="tip-row-card__desc">
                              {order.customer_name} ({order.customer_phone}) &bull; Total:{' '}
                              <strong>₹{order.total_inr}</strong> (Delivery ₹
                              {order.delivery_fee_inr})
                            </div>
                            {order.address_line && (
                              <div className="tip-row-card__desc">{order.address_line}</div>
                            )}
                          </div>
                          <span className="eyebrow-badge">{order.payment_status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
