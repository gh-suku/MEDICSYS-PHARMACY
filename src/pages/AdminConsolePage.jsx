import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Database,
  ExternalLink,
  FileText,
  FlaskConical,
  FolderPlus,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  PackagePlus,
  Pause,
  Pencil,
  Play,
  QrCode,
  ShieldCheck,
  Stethoscope,
  Store,
  Syringe,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { AdminPaginationBar } from '../components/AdminPaginationBar';
import { QrPassCard } from '../components/QrPassCard';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { AppLink, useRouter } from '../router/RouterContext';
import {
  ALL_CATEGORY_PRESET_URLS,
  DEFAULT_CATEGORY_ICON_PRESETS,
  GENERATED_CATEGORY_IMAGE_PRESETS,
} from '../data/categoryImagePresets';
import {
  addDoctorSlotsInSupabase,
  addLabSlotsInSupabase,
  addPhysioSlotsInSupabase,
  addVaccinationSlotsInSupabase,
  assignDeliveryStaffInSupabase,
  createCategoryInSupabase,
  createDoctorInSupabase,
  createLabTestInSupabase,
  createPhysioServiceInSupabase,
  createProductInSupabase,
  createVaccinationServiceInSupabase,
  deleteCategoryImageInSupabase,
  deleteCategoryInSupabase,
  deleteDeliveryStaffInSupabase,
  deleteDoctorInSupabase,
  deleteDoctorSlotInSupabase,
  deleteLabSlotInSupabase,
  deleteLabTestInSupabase,
  deletePhysioServiceInSupabase,
  deletePhysioSlotInSupabase,
  deletePrescriptionInSupabase,
  deleteProductInSupabase,
  deleteVaccinationServiceInSupabase,
  deleteVaccinationSlotInSupabase,
  fetchAdminCountsOverview,
  fetchAdminList,
  fetchAdminOptions,
  logoutAdmin,
  updateCategoryInSupabase,
  updateDeliveryStaffInSupabase,
  updateOrderDeliveryInSupabase,
  updatePhysioBookingInSupabase,
  updatePhysioServiceInSupabase,
  updatePrescriptionInSupabase,
  updateVaccinationBookingInSupabase,
  updateVaccinationServiceInSupabase,
} from '../services/adminApi';
import { compressImageForUpload, formatByteSize } from '../utils/imageCompression';
import { applySafeImageFallback } from '../utils/catalogCache';

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, route: '/admin' },
  { id: 'categories', label: 'Categories', icon: FolderPlus, route: '/admin/categories' },
  { id: 'products', label: 'Products & Images', icon: PackagePlus, route: '/admin/products' },
  { id: 'prescriptions', label: 'Prescriptions (Rx)', icon: FileText, route: '/admin/prescriptions' },
  { id: 'doctors', label: 'Doctors & Slots', icon: Stethoscope, route: '/admin/doctors' },
  { id: 'lab-tests', label: 'Lab Tests & Slots', icon: FlaskConical, route: '/admin/lab-tests' },
  { id: 'physiotherapy', label: 'Physiotherapy & Slots', icon: Activity, route: '/admin/physiotherapy' },
  { id: 'vaccination', label: 'Vaccination & Slots', icon: Syringe, route: '/admin/vaccination' },
  { id: 'orders', label: 'Orders', icon: ClipboardList, route: '/admin/orders' },
  { id: 'delivery-staff', label: 'Delivery Partners', icon: Truck, route: '/admin/delivery-staff' },
];

const PRESCRIPTION_STATUSES = [
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'ready', label: 'Ready for Pickup / Dispatch' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected / Clarify' },
];

const ORDER_STATUS_OPTIONS = [
  { value: 'placed', label: 'Placed' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'ready_for_pickup', label: 'Ready for Pickup' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const DOCTOR_SLOT_PRESETS = [
  '09:00 AM - 09:30 AM',
  '09:30 AM - 10:00 AM',
  '10:00 AM - 10:30 AM',
  '10:30 AM - 11:00 AM',
  '11:00 AM - 11:30 AM',
  '04:00 PM - 04:30 PM',
  '05:00 PM - 05:30 PM',
  '06:00 PM - 06:30 PM',
];

const LAB_SLOT_PRESETS = [
  '07:00 AM - 07:30 AM',
  '07:30 AM - 08:00 AM',
  '08:00 AM - 08:30 AM',
  '09:00 AM - 09:30 AM',
  '10:00 AM - 10:30 AM',
  '11:00 AM - 11:30 AM',
  '04:00 PM - 04:30 PM',
];

const PHYSIO_SLOT_PRESETS = [
  '08:00 AM - 08:45 AM',
  '09:00 AM - 09:45 AM',
  '10:00 AM - 10:45 AM',
  '11:00 AM - 11:45 AM',
  '04:00 PM - 04:45 PM',
  '05:00 PM - 05:45 PM',
  '06:00 PM - 06:45 PM',
];

const VACCINATION_SLOT_PRESETS = [
  '09:00 AM - 09:30 AM',
  '09:30 AM - 10:00 AM',
  '10:00 AM - 10:30 AM',
  '11:00 AM - 11:30 AM',
  '04:00 PM - 04:30 PM',
  '05:00 PM - 05:30 PM',
  '06:00 PM - 06:30 PM',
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
  if (pathname === '/admin/prescriptions') return 'prescriptions';
  if (pathname === '/admin/doctors') return 'doctors';
  if (pathname === '/admin/lab-tests') return 'lab-tests';
  if (pathname === '/admin/physiotherapy') return 'physiotherapy';
  if (pathname === '/admin/vaccination') return 'vaccination';
  if (pathname === '/admin/orders') return 'orders';
  if (pathname === '/admin/delivery-staff') return 'delivery-staff';
  return 'overview';
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatAdminError(err) {
  const msg = String(err?.message || 'Unable to complete admin action.');
  if (err?.status === 503 || /supabase|medicsys-catalog|wrangler/i.test(msg)) {
    return 'Catalog storage is not ready yet. Please contact your site administrator.';
  }
  return msg;
}

/**
 * Authenticated Medicsys Admin Console (/admin).
 * Lazy-loaded only after `/api/admin/me` confirms an active admin session.
 * Persists categories, product metadata, and product images directly to Supabase
 * Postgres + Supabase Storage bucket (`medicsys-catalog`).
 */
const ADMIN_EMPTY_COUNTS = {
  categories: 0,
  products: 0,
  orders: 0,
  doctors: 0,
  doctorSlots: 0,
  doctorBookings: 0,
  labTests: 0,
  labSlots: 0,
  labBookings: 0,
  physiotherapyServices: 0,
  physiotherapySlots: 0,
  physiotherapyBookings: 0,
  vaccinationServices: 0,
  vaccinationSlots: 0,
  vaccinationBookings: 0,
  prescriptions: 0,
  prescriptionsNew: 0,
  deliveryStaff: 0,
  deliveryStaffActive: 0,
  registeredUsers: 0,
};

const EMPTY_META = { total: 0, hasMore: false, loading: false, loadingMore: false, loaded: false };

export default function AdminConsolePage({ currentAdmin, onAdminLogout, onCatalogChanged }) {
  const { pathname, navigate } = useRouter();
  const [activeTab, setActiveTab] = useState(() => getTabFromPath(pathname));
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [supabaseStatus, setSupabaseStatus] = useState(null);
  const [counts, setCounts] = useState(ADMIN_EMPTY_COUNTS);
  const [pageMeta, setPageMeta] = useState({});
  const [searchTerms, setSearchTerms] = useState({});
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [doctorOptions, setDoctorOptions] = useState([]);
  const [labTestOptions, setLabTestOptions] = useState([]);
  const [physioOptions, setPhysioOptions] = useState([]);
  const [vacOptions, setVacOptions] = useState([]);
  const [userOptions, setUserOptions] = useState([]);

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [doctorSlots, setDoctorSlots] = useState([]);
  const [doctorBookings, setDoctorBookings] = useState([]);
  const [labTests, setLabTests] = useState([]);
  const [labSlots, setLabSlots] = useState([]);
  const [labBookings, setLabBookings] = useState([]);
  const [physioServices, setPhysioServices] = useState([]);
  const [physioSlots, setPhysioSlots] = useState([]);
  const [physioBookings, setPhysioBookings] = useState([]);
  const [vacServices, setVacServices] = useState([]);
  const [vacSlots, setVacSlots] = useState([]);
  const [vacBookings, setVacBookings] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [deliveryStaff, setDeliveryStaff] = useState([]);
  const [registeredUsers, setRegisteredUsers] = useState([]);
  const [rxEdits, setRxEdits] = useState({});
  const [previewRx, setPreviewRx] = useState(null);
  const [savingRxId, setSavingRxId] = useState('');

  // Delivery Staff Form State
  const [selectedUserId, setSelectedUserId] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState('delivery_partner');
  const [staffNotes, setStaffNotes] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);
  const [savingOrderId, setSavingOrderId] = useState('');
  const [openQrOrderId, setOpenQrOrderId] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [successLink, setSuccessLink] = useState(null);

  // Add / Edit Category Form State
  const [editingCategoryId, setEditingCategoryId] = useState('');
  const [editingCategoryImageUrl, setEditingCategoryImageUrl] = useState('');
  const [editingCategoryImagePath, setEditingCategoryImagePath] = useState('');
  const [confirmDeleteCatImage, setConfirmDeleteCatImage] = useState(false);
  const [deletingCatImage, setDeletingCatImage] = useState(false);
  const [togglingCategoryId, setTogglingCategoryId] = useState('');
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catSlugTouched, setCatSlugTouched] = useState(false);
  const [catBadge, setCatBadge] = useState('Essential Care');
  const [catSubtitle, setCatSubtitle] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catOrder, setCatOrder] = useState('17');
  const [catPresetImage, setCatPresetImage] = useState(DEFAULT_CATEGORY_ICON_PRESETS[0].url);
  const [catImageFile, setCatImageFile] = useState(null);
  const [catImagePreview, setCatImagePreview] = useState('');
  const [catImageMeta, setCatImageMeta] = useState(null);
  const [compressingCatImage, setCompressingCatImage] = useState(false);
  const [catFileInputKey, setCatFileInputKey] = useState(0);
  const [catActive, setCatActive] = useState(true);
  const [savingCategory, setSavingCategory] = useState(false);
  const catFormRef = useRef(null);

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

  // Doctor & Daily Slot Form State
  const [docName, setDocName] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('General Physician');
  const [docQual, setDocQual] = useState('MBBS');
  const [docExp, setDocExp] = useState('5');
  const [docFee, setDocFee] = useState('300');
  const [docScope, setDocScope] = useState('both');
  const [docBio, setDocBio] = useState('');
  const [docImageFile, setDocImageFile] = useState(null);
  const [docFileKey, setDocFileKey] = useState(0);
  const [savingDoctor, setSavingDoctor] = useState(false);

  const [slotDoctorId, setSlotDoctorId] = useState('');
  const [slotDate, setSlotDate] = useState(() => getTodayIso());
  const [slotSelectedTimes, setSlotSelectedTimes] = useState(['10:00 AM - 10:30 AM']);
  const [slotCustomTime, setSlotCustomTime] = useState('');
  const [savingDocSlots, setSavingDocSlots] = useState(false);

  // Lab Test & Daily Slot Form State
  const [testName, setTestName] = useState('');
  const [testCategory, setTestCategory] = useState('Blood Test');
  const [testSample, setTestSample] = useState('Blood Sample');
  const [testPrice, setTestPrice] = useState('');
  const [testMrp, setTestMrp] = useState('');
  const [testReportTime, setTestReportTime] = useState('Same Day (6-8 hrs)');
  const [testPrep, setTestPrep] = useState('No special preparation required');
  const [testDoctorId, setTestDoctorId] = useState('');
  const [testDesc, setTestDesc] = useState('');
  const [savingLabTest, setSavingLabTest] = useState(false);

  const [labSlotTestId, setLabSlotTestId] = useState('');
  const [labSlotDoctorId, setLabSlotDoctorId] = useState('');
  const [labSlotDate, setLabSlotDate] = useState(() => getTodayIso());
  const [labSlotSelectedTimes, setLabSlotSelectedTimes] = useState(['08:00 AM - 08:30 AM']);
  const [labSlotCustomTime, setLabSlotCustomTime] = useState('');
  const [savingLabSlots, setSavingLabSlots] = useState(false);

  // Physiotherapy Service & Daily Slot Form State (Create + Edit + Toggle + Bookings)
  const [editingPhysioId, setEditingPhysioId] = useState('');
  const [physioName, setPhysioName] = useState('');
  const [physioCategory, setPhysioCategory] = useState('Orthopedic Rehab');
  const [physioTherapist, setPhysioTherapist] = useState('Certified Physiotherapist');
  const [physioDuration, setPhysioDuration] = useState('45 mins');
  const [physioPrice, setPhysioPrice] = useState('');
  const [physioMrp, setPhysioMrp] = useState('');
  const [physioPrep, setPhysioPrep] = useState('Wear comfortable clothing');
  const [physioDoctorId, setPhysioDoctorId] = useState('');
  const [physioDesc, setPhysioDesc] = useState('');
  const [physioActive, setPhysioActive] = useState(true);
  const [physioImageFile, setPhysioImageFile] = useState(null);
  const [physioFileKey, setPhysioFileKey] = useState(0);
  const [savingPhysio, setSavingPhysio] = useState(false);
  const [togglingPhysioId, setTogglingPhysioId] = useState('');

  const [physioSlotServiceId, setPhysioSlotServiceId] = useState('');
  const [physioSlotDoctorId, setPhysioSlotDoctorId] = useState('');
  const [physioSlotDate, setPhysioSlotDate] = useState(() => getTodayIso());
  const [physioSlotSelectedTimes, setPhysioSlotSelectedTimes] = useState(['09:00 AM - 09:45 AM']);
  const [physioSlotCustomTime, setPhysioSlotCustomTime] = useState('');
  const [savingPhysioSlots, setSavingPhysioSlots] = useState(false);
  const [savingPhysioBookingId, setSavingPhysioBookingId] = useState('');

  // Vaccination Service & Daily Slot Form State (Create + Edit + Toggle + Bookings)
  const [editingVacId, setEditingVacId] = useState('');
  const [vacName, setVacName] = useState('');
  const [vacCategory, setVacCategory] = useState('Adult Vaccination');
  const [vacAgeGroup, setVacAgeGroup] = useState('All Ages');
  const [vacDoseInfo, setVacDoseInfo] = useState('Single Dose');
  const [vacPrice, setVacPrice] = useState('');
  const [vacMrp, setVacMrp] = useState('');
  const [vacPrep, setVacPrep] = useState('Carry previous immunization card if available');
  const [vacDoctorId, setVacDoctorId] = useState('');
  const [vacDesc, setVacDesc] = useState('');
  const [vacActive, setVacActive] = useState(true);
  const [vacImageFile, setVacImageFile] = useState(null);
  const [vacFileKey, setVacFileKey] = useState(0);
  const [savingVac, setSavingVac] = useState(false);
  const [togglingVacId, setTogglingVacId] = useState('');

  const [vacSlotServiceId, setVacSlotServiceId] = useState('');
  const [vacSlotDoctorId, setVacSlotDoctorId] = useState('');
  const [vacSlotDate, setVacSlotDate] = useState(() => getTodayIso());
  const [vacSlotSelectedTimes, setVacSlotSelectedTimes] = useState(['09:00 AM - 09:30 AM']);
  const [vacSlotCustomTime, setVacSlotCustomTime] = useState('');
  const [savingVacSlots, setSavingVacSlots] = useState(false);
  const [savingVacBookingId, setSavingVacBookingId] = useState('');

  const catUploadSeqRef = useRef(0);
  const prodUploadSeqRef = useRef(0);
  const onAdminLogoutRef = useRef(onAdminLogout);
  const navigateRef = useRef(navigate);
  const loadedOptionsRef = useRef(new Set());
  const loadedTabsRef = useRef(new Set());
  const listReqSeqRef = useRef({});
  const searchTimersRef = useRef({});

  useEffect(() => {
    onAdminLogoutRef.current = onAdminLogout;
  }, [onAdminLogout]);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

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

  useEffect(
    () => () => {
      Object.values(searchTimersRef.current).forEach((timerId) => clearTimeout(timerId));
    },
    []
  );

  const handleAdminAuthError = useCallback((err) => {
    if (err?.status === 401) {
      onAdminLogoutRef.current?.();
      navigateRef.current('/admin/login');
      return true;
    }
    return false;
  }, []);

  const bumpCount = useCallback((key, delta) => {
    setCounts((prev) => ({
      ...prev,
      [key]: Math.max(0, Number(prev[key] || 0) + delta),
    }));
  }, []);

  const applyResourceItems = useCallback((resource, items, { append = false } = {}) => {
    const mergeUnique = (prev, next) => {
      if (!append) return next;
      const seen = new Set(prev.map((x) => x.id));
      return [...prev, ...next.filter((x) => !seen.has(x.id))];
    };

    switch (resource) {
      case 'categories':
        setCategories((prev) => mergeUnique(prev, items));
        break;
      case 'products':
        setProducts((prev) => mergeUnique(prev, items));
        break;
      case 'orders':
        setOrders((prev) => mergeUnique(prev, items));
        break;
      case 'doctors':
        setDoctors((prev) => mergeUnique(prev, items));
        break;
      case 'doctor-slots':
        setDoctorSlots((prev) => mergeUnique(prev, items));
        break;
      case 'doctor-bookings':
        setDoctorBookings((prev) => mergeUnique(prev, items));
        break;
      case 'lab-tests':
        setLabTests((prev) => mergeUnique(prev, items));
        break;
      case 'lab-slots':
        setLabSlots((prev) => mergeUnique(prev, items));
        break;
      case 'lab-bookings':
        setLabBookings((prev) => mergeUnique(prev, items));
        break;
      case 'physiotherapy':
        setPhysioServices((prev) => mergeUnique(prev, items));
        break;
      case 'physiotherapy-slots':
        setPhysioSlots((prev) => mergeUnique(prev, items));
        break;
      case 'physiotherapy-bookings':
        setPhysioBookings((prev) => mergeUnique(prev, items));
        break;
      case 'vaccination':
        setVacServices((prev) => mergeUnique(prev, items));
        break;
      case 'vaccination-slots':
        setVacSlots((prev) => mergeUnique(prev, items));
        break;
      case 'vaccination-bookings':
        setVacBookings((prev) => mergeUnique(prev, items));
        break;
      case 'prescriptions':
        setPrescriptions((prev) => mergeUnique(prev, items));
        setRxEdits((prev) => {
          const next = { ...prev };
          for (const rx of items) {
            if (!next[rx.id]) {
              next[rx.id] = {
                status: rx.status || 'submitted',
                quotedTotalInr:
                  rx.quotedTotalInr !== null && rx.quotedTotalInr !== undefined
                    ? String(rx.quotedTotalInr)
                    : '',
                adminNotes: rx.adminNotes || '',
              };
            }
          }
          return next;
        });
        break;
      case 'delivery-staff':
        setDeliveryStaff((prev) => mergeUnique(prev, items));
        break;
      case 'users':
        setRegisteredUsers((prev) => mergeUnique(prev, items));
        break;
      default:
        break;
    }
  }, []);

  const loadResource = useCallback(
    async (resource, { offset = 0, append = false, q = '', limit = CATALOG_PAGE_SIZE } = {}) => {
      const seq = (listReqSeqRef.current[resource] || 0) + 1;
      listReqSeqRef.current[resource] = seq;
      setPageMeta((prev) => ({
        ...prev,
        [resource]: {
          ...(prev[resource] || EMPTY_META),
          loading: !append,
          loadingMore: append,
        },
      }));
      try {
        const res = await fetchAdminList(resource, { offset, limit, q });
        if (listReqSeqRef.current[resource] !== seq) return;
        const items = Array.isArray(res?.items) ? res.items : [];
        applyResourceItems(resource, items, { append });
        setPageMeta((prev) => ({
          ...prev,
          [resource]: {
            total: Number(res?.total ?? offset + items.length),
            hasMore: Boolean(res?.hasMore),
            loading: false,
            loadingMore: false,
            loaded: true,
          },
        }));
      } catch (err) {
        if (handleAdminAuthError(err)) return;
        if (listReqSeqRef.current[resource] !== seq) return;
        setPageMeta((prev) => ({
          ...prev,
          [resource]: {
            ...(prev[resource] || EMPTY_META),
            loading: false,
            loadingMore: false,
            loaded: true,
          },
        }));
        setErrorMsg(formatAdminError(err));
      }
    },
    [applyResourceItems, handleAdminAuthError]
  );

  const loadOptionsOnce = useCallback(
    async (resource, force = false) => {
      if (!force && loadedOptionsRef.current.has(resource)) return;
      loadedOptionsRef.current.add(resource);
      try {
        const res = await fetchAdminOptions(resource, { limit: 50 });
        const opts = Array.isArray(res?.options) ? res.options : [];
        if (resource === 'categories') {
          setCategoryOptions(opts);
          if (opts.length > 0) {
            setProdCategoryId((prev) => (opts.some((c) => c.id === prev) ? prev : opts[0].id));
          }
        } else if (resource === 'doctors') {
          setDoctorOptions(opts);
          if (opts.length > 0) {
            setSlotDoctorId((prev) => (opts.some((d) => d.id === prev) ? prev : opts[0].id));
          }
        } else if (resource === 'lab-tests') {
          setLabTestOptions(opts);
          if (opts.length > 0) {
            setLabSlotTestId((prev) => (opts.some((t) => t.id === prev) ? prev : opts[0].id));
          }
        } else if (resource === 'physiotherapy') {
          setPhysioOptions(opts);
          if (opts.length > 0) {
            setPhysioSlotServiceId((prev) => (opts.some((s) => s.id === prev) ? prev : opts[0].id));
          }
        } else if (resource === 'vaccination') {
          setVacOptions(opts);
          if (opts.length > 0) {
            setVacSlotServiceId((prev) => (opts.some((s) => s.id === prev) ? prev : opts[0].id));
          }
        } else if (resource === 'users') {
          setUserOptions(opts);
          setRegisteredUsers((prev) => (prev.length > 0 ? prev : opts));
        }
      } catch {
        loadedOptionsRef.current.delete(resource);
      }
    },
    []
  );

  // Ultra-lightweight count-only KPI overview — transfers 0 table rows and 0 images!
  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetchAdminCountsOverview();
      setSupabaseStatus(res?.supabase || null);
      if (res?.counts && typeof res.counts === 'object') {
        setCounts((prev) => ({ ...prev, ...res.counts }));
      }
    } catch (err) {
      if (handleAdminAuthError(err)) return;
      setErrorMsg(formatAdminError(err));
    } finally {
      setLoadingOverview(false);
    }
  }, [handleAdminAuthError]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Lazy tab-scoped loading: ONLY fetch the active tab's 3-item page (cached after first visit)
  useEffect(() => {
    if (activeTab === 'overview' || loadedTabsRef.current.has(activeTab)) return;
    loadedTabsRef.current.add(activeTab);

    if (activeTab === 'categories') {
      loadResource('categories');
    } else if (activeTab === 'products') {
      loadResource('products');
      loadOptionsOnce('categories');
    } else if (activeTab === 'prescriptions') {
      loadResource('prescriptions');
    } else if (activeTab === 'doctors') {
      loadResource('doctors');
      loadResource('doctor-slots');
      loadResource('doctor-bookings');
      loadOptionsOnce('doctors');
    } else if (activeTab === 'lab-tests') {
      loadResource('lab-tests');
      loadResource('lab-slots');
      loadResource('lab-bookings');
      loadOptionsOnce('lab-tests');
      loadOptionsOnce('doctors');
    } else if (activeTab === 'physiotherapy') {
      loadResource('physiotherapy');
      loadResource('physiotherapy-slots');
      loadResource('physiotherapy-bookings');
      loadOptionsOnce('physiotherapy');
      loadOptionsOnce('doctors');
    } else if (activeTab === 'vaccination') {
      loadResource('vaccination');
      loadResource('vaccination-slots');
      loadResource('vaccination-bookings');
      loadOptionsOnce('vaccination');
      loadOptionsOnce('doctors');
    } else if (activeTab === 'orders') {
      loadResource('orders');
      loadResource('delivery-staff', { limit: 15 });
      loadOptionsOnce('users');
    } else if (activeTab === 'delivery-staff') {
      loadResource('delivery-staff');
      loadOptionsOnce('users');
    }
  }, [activeTab, loadResource, loadOptionsOnce]);

  const handleResourceSearchChange = (resource, nextValue) => {
    setSearchTerms((prev) => ({ ...prev, [resource]: nextValue }));
    if (searchTimersRef.current[resource]) {
      clearTimeout(searchTimersRef.current[resource]);
    }
    searchTimersRef.current[resource] = setTimeout(() => {
      loadResource(resource, { offset: 0, append: false, q: nextValue.trim() });
    }, 300);
  };

  const getMeta = (resource) => pageMeta[resource] || EMPTY_META;

  const refreshResource = (resource) => {
    loadResource(resource, {
      offset: 0,
      append: false,
      q: String(searchTerms[resource] || '').trim(),
    });
  };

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

  const resetCategoryForm = () => {
    setEditingCategoryId('');
    setEditingCategoryImageUrl('');
    setEditingCategoryImagePath('');
    setConfirmDeleteCatImage(false);
    setCatName('');
    setCatSlug('');
    setCatSlugTouched(false);
    setCatBadge('Essential Care');
    setCatSubtitle('');
    setCatDescription('');
    setCatOrder('17');
    setCatPresetImage(DEFAULT_CATEGORY_ICON_PRESETS[0].url);
    setCatActive(true);
    setCatImageFile(null);
    setCatImageMeta(null);
    setCatFileInputKey((k) => k + 1);
    if (catImagePreview) URL.revokeObjectURL(catImagePreview);
    setCatImagePreview('');
  };

  const startEditCategory = (cat) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setConfirmDeleteCatImage(false);
    setEditingCategoryId(cat.id);
    setEditingCategoryImageUrl(cat.imageUrl || '/images/products/tablets-capsules.svg');
    setEditingCategoryImagePath(cat.imagePath || '');
    setCatName(cat.name || '');
    setCatSlug(cat.slug || '');
    setCatSlugTouched(true);
    setCatBadge(cat.badge || 'Essential Care');
    setCatSubtitle(cat.subtitle || '');
    setCatDescription(cat.description || '');
    setCatOrder(String(cat.displayOrder ?? 10));
    setCatActive(cat.isActive !== false);
    setCatPresetImage(ALL_CATEGORY_PRESET_URLS.has(cat.imageUrl) ? cat.imageUrl : '');
    setCatImageFile(null);
    setCatImageMeta(null);
    setCatFileInputKey((k) => k + 1);
    if (catImagePreview) URL.revokeObjectURL(catImagePreview);
    setCatImagePreview('');
    catFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      } else if (catPresetImage) {
        formData.append('imageUrl', catPresetImage);
      }

      if (editingCategoryId) {
        const res = await updateCategoryInSupabase(editingCategoryId, formData);
        setCategories((prev) =>
          prev
            .map((item) => (item.id === editingCategoryId ? res.category : item))
            .sort((a, b) => (a.displayOrder ?? 10) - (b.displayOrder ?? 10))
        );
        onCatalogChanged?.();
        let cleanupNote = '';
        if (res.previousImageDeleted) {
          cleanupNote = ' Previous unused image was deleted.';
        } else if (res.imageCleanupStatus === 'still_in_use') {
          cleanupNote = ' Previous image was kept because another item still uses it.';
        }
        setSuccessMsg(`Category "${res.category.name}" has been updated.${cleanupNote}`);
        setSuccessLink({
          label: 'View Category on Storefront',
          to: `/category/${encodeURIComponent(res.category.slug)}`,
        });
        resetCategoryForm();
      } else {
        const res = await createCategoryInSupabase(formData);
        setCategories((prev) =>
          [res.category, ...prev].sort((a, b) => (a.displayOrder ?? 10) - (b.displayOrder ?? 10))
        );
        setCategoryOptions((prev) => [
          ...prev.filter((c) => c.id !== res.category.id),
          { id: res.category.id, name: res.category.name, slug: res.category.slug },
        ]);
        bumpCount('categories', 1);
        setProdCategoryId((prev) => prev || res.category.id);
        onCatalogChanged?.();
        setSuccessMsg(`Category "${res.category.name}" has been added.`);
        setSuccessLink({
          label: 'View Category on Storefront',
          to: `/category/${encodeURIComponent(res.category.slug)}`,
        });
        resetCategoryForm();
      }
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategoryImage = async () => {
    if (!editingCategoryId) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setDeletingCatImage(true);
    try {
      const res = await deleteCategoryImageInSupabase(editingCategoryId);
      setCategories((prev) =>
        prev.map((item) => (item.id === editingCategoryId ? res.category : item))
      );
      setEditingCategoryImageUrl(res.category.imageUrl || '/images/products/tablets-capsules.svg');
      setEditingCategoryImagePath(res.category.imagePath || '');
      setCatPresetImage(
        ALL_CATEGORY_PRESET_URLS.has(res.category.imageUrl)
          ? res.category.imageUrl
          : DEFAULT_CATEGORY_ICON_PRESETS[0].url
      );
      setConfirmDeleteCatImage(false);
      onCatalogChanged?.();
      if (res.previousImageDeleted) {
        setSuccessMsg(
          `Previous image for "${res.category.name}" was deleted. You can now upload or select a new image.`
        );
      } else if (res.imageCleanupStatus === 'still_in_use') {
        setSuccessMsg(
          `Image detached from "${res.category.name}". The stored file was kept because another item still uses it.`
        );
      } else {
        setSuccessMsg(`Image for "${res.category.name}" was reset to the default icon.`);
      }
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(formatAdminError(err));
    } finally {
      setDeletingCatImage(false);
    }
  };

  const handleToggleCategoryActive = async (cat) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setTogglingCategoryId(cat.id);
    try {
      const nextActive = !(cat.isActive !== false);
      const res = await updateCategoryInSupabase(cat.id, { isActive: nextActive });
      setCategories((prev) =>
        prev.map((item) => (item.id === cat.id ? res.category : item))
      );
      if (editingCategoryId === cat.id) {
        setCatActive(nextActive);
      }
      onCatalogChanged?.();
      setSuccessMsg(
        `${nextActive ? 'Activated' : 'Hidden'} category "${cat.name}" on storefront.`
      );
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(formatAdminError(err));
    } finally {
      setTogglingCategoryId('');
    }
  };

  const handleDeleteCategory = async (cat) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    try {
      const res = await deleteCategoryInSupabase(cat.id);
      setCategories((prev) => prev.filter((item) => item.id !== cat.id));
      setCategoryOptions((prev) => prev.filter((item) => item.id !== cat.id));
      bumpCount('categories', -1);
      if (editingCategoryId === cat.id) {
        resetCategoryForm();
      }
      onCatalogChanged?.();
      setSuccessMsg(
        `Category "${cat.name}" has been removed.${
          res?.previousImageDeleted ? ' Its unused image was also deleted.' : ''
        }`
      );
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(formatAdminError(err));
    }
  };

  const handleProductSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);

    if (!prodImageFile) {
      setErrorMsg('Please select a product image to upload.');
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
      bumpCount('products', 1);
      onCatalogChanged?.();
      setSuccessMsg(
        `Saved product "${res.product.name}" (₹${res.product.price}) to your catalog.`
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
      setErrorMsg(formatAdminError(err));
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
      bumpCount('products', -1);
      onCatalogChanged?.();
      setSuccessMsg(`Deleted product "${prod.name}" and cleaned up its image.`);
    } catch (err) {
      if (err.status === 401) {
        onAdminLogout?.();
        navigate('/admin/login');
        return;
      }
      setErrorMsg(formatAdminError(err));
    }
  };

  const handleDoctorSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setSavingDoctor(true);
    try {
      const formData = new FormData();
      formData.append('fullName', docName);
      formData.append('specialty', docSpecialty);
      formData.append('qualification', docQual);
      formData.append('experienceYears', String(docExp || 0));
      formData.append('consultationFeeInr', docFee);
      formData.append('serviceScope', docScope);
      formData.append('bio', docBio);
      formData.append('isActive', 'true');
      if (docImageFile) {
        formData.append('imageFile', docImageFile);
      }
      const res = await createDoctorInSupabase(formData);
      setDoctors((prev) => [res.doctor, ...prev]);
      setDoctorOptions((prev) => [
        { id: res.doctor.id, fullName: res.doctor.fullName, name: res.doctor.fullName, specialty: res.doctor.specialty || '' },
        ...prev.filter((d) => d.id !== res.doctor.id),
      ]);
      bumpCount('doctors', 1);
      setSlotDoctorId((prev) => prev || res.doctor.id);
      onCatalogChanged?.();
      setSuccessMsg(`Added doctor "${res.doctor.fullName}". Now add daily available time slots below.`);
      setSuccessLink({ label: 'View Doctor Consultancy Page', to: '/doctor-consultancy' });
      setDocName('');
      setDocBio('');
      setDocImageFile(null);
      setDocFileKey((k) => k + 1);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingDoctor(false);
    }
  };

  const handleDeleteDoctor = async (doc) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteDoctorInSupabase(doc.id);
      setDoctors((prev) => prev.filter((d) => d.id !== doc.id));
      setDoctorOptions((prev) => prev.filter((d) => d.id !== doc.id));
      setDoctorSlots((prev) => prev.filter((s) => s.doctorId !== doc.id));
      bumpCount('doctors', -1);
      onCatalogChanged?.();
      setSuccessMsg(`Removed doctor "${doc.fullName}".`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const toggleDocPreset = (timeLabel) => {
    setSlotSelectedTimes((prev) =>
      prev.includes(timeLabel) ? prev.filter((t) => t !== timeLabel) : [...prev, timeLabel]
    );
  };

  const handleAddDoctorSlots = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const times = [...slotSelectedTimes];
    if (slotCustomTime.trim()) times.push(slotCustomTime.trim());
    if (!slotDoctorId || times.length === 0) {
      setErrorMsg('Please select a doctor and at least one time slot.');
      return;
    }
    setSavingDocSlots(true);
    try {
      const res = await addDoctorSlotsInSupabase({
        doctorId: slotDoctorId,
        slotDate,
        slotTimes: times,
      });
      setDoctorSlots((prev) => [...(res.slots || []), ...prev]);
      bumpCount('doctorSlots', res.slots?.length || 0);
      setSlotCustomTime('');
      setSuccessMsg(`Added ${res.slots?.length || 0} available time slot(s) for ${slotDate}.`);
      setSuccessLink({ label: 'View Booking Page', to: '/doctor-consultancy' });
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingDocSlots(false);
    }
  };

  const handleDeleteDoctorSlot = async (slotId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteDoctorSlotInSupabase(slotId);
      setDoctorSlots((prev) => prev.filter((s) => s.id !== slotId));
      bumpCount('doctorSlots', -1);
      setSuccessMsg('Removed unbooked doctor slot.');
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const handleLabTestSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setSavingLabTest(true);
    try {
      const res = await createLabTestInSupabase({
        name: testName,
        category: testCategory,
        sampleType: testSample,
        priceInr: testPrice,
        mrpInr: testMrp || testPrice,
        reportTime: testReportTime,
        preparation: testPrep,
        doctorId: testDoctorId || undefined,
        description: testDesc,
        isActive: true,
      });
      setLabTests((prev) => [res.labTest, ...prev]);
      setLabTestOptions((prev) => [
        { id: res.labTest.id, name: res.labTest.name, category: res.labTest.category || '' },
        ...prev.filter((t) => t.id !== res.labTest.id),
      ]);
      bumpCount('labTests', 1);
      setLabSlotTestId((prev) => prev || res.labTest.id);
      onCatalogChanged?.();
      setSuccessMsg(`Added lab test "${res.labTest.name}". Now add daily available time slots below.`);
      setSuccessLink({ label: 'View Lab Tests Page', to: '/lab-tests' });
      setTestName('');
      setTestPrice('');
      setTestMrp('');
      setTestDesc('');
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingLabTest(false);
    }
  };

  const handleDeleteLabTest = async (testItem) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteLabTestInSupabase(testItem.id);
      setLabTests((prev) => prev.filter((t) => t.id !== testItem.id));
      setLabTestOptions((prev) => prev.filter((t) => t.id !== testItem.id));
      setLabSlots((prev) => prev.filter((s) => s.labTestId !== testItem.id));
      bumpCount('labTests', -1);
      onCatalogChanged?.();
      setSuccessMsg(`Removed lab test "${testItem.name}".`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const toggleLabPreset = (timeLabel) => {
    setLabSlotSelectedTimes((prev) =>
      prev.includes(timeLabel) ? prev.filter((t) => t !== timeLabel) : [...prev, timeLabel]
    );
  };

  const handleAddLabSlots = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const times = [...labSlotSelectedTimes];
    if (labSlotCustomTime.trim()) times.push(labSlotCustomTime.trim());
    if (!labSlotTestId || times.length === 0) {
      setErrorMsg('Please select a lab test and at least one time slot.');
      return;
    }
    setSavingLabSlots(true);
    try {
      const res = await addLabSlotsInSupabase({
        labTestId: labSlotTestId,
        doctorId: labSlotDoctorId || undefined,
        slotDate: labSlotDate,
        slotTimes: times,
      });
      setLabSlots((prev) => [...(res.slots || []), ...prev]);
      bumpCount('labSlots', res.slots?.length || 0);
      setLabSlotCustomTime('');
      setSuccessMsg(`Added ${res.slots?.length || 0} lab time slot(s) for ${labSlotDate}.`);
      setSuccessLink({ label: 'View Lab Tests Page', to: '/lab-tests' });
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingLabSlots(false);
    }
  };

  const handleDeleteLabSlot = async (slotId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteLabSlotInSupabase(slotId);
      setLabSlots((prev) => prev.filter((s) => s.id !== slotId));
      bumpCount('labSlots', -1);
      setSuccessMsg('Removed unbooked lab slot.');
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const resetPhysioForm = () => {
    setEditingPhysioId('');
    setPhysioName('');
    setPhysioCategory('Orthopedic Rehab');
    setPhysioTherapist('Certified Physiotherapist');
    setPhysioDuration('45 mins');
    setPhysioPrice('');
    setPhysioMrp('');
    setPhysioPrep('Wear comfortable clothing');
    setPhysioDoctorId('');
    setPhysioDesc('');
    setPhysioActive(true);
    setPhysioImageFile(null);
    setPhysioFileKey((k) => k + 1);
  };

  const startEditPhysioService = (service) => {
    setErrorMsg('');
    setSuccessMsg('');
    setEditingPhysioId(service.id);
    setPhysioName(service.name || '');
    setPhysioCategory(service.category || 'Orthopedic Rehab');
    setPhysioTherapist(service.therapistName || 'Certified Physiotherapist');
    setPhysioDuration(service.sessionDuration || '45 mins');
    setPhysioPrice(String(service.priceInr ?? ''));
    setPhysioMrp(String(service.mrpInr ?? service.priceInr ?? ''));
    setPhysioPrep(service.preparation || 'Wear comfortable clothing');
    setPhysioDoctorId(service.doctorId || '');
    setPhysioDesc(service.description || '');
    setPhysioActive(service.isActive !== false);
    setPhysioImageFile(null);
    setPhysioFileKey((k) => k + 1);
  };

  const handlePhysioSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setSavingPhysio(true);
    try {
      const formData = new FormData();
      formData.append('name', physioName);
      formData.append('category', physioCategory);
      formData.append('therapistName', physioTherapist);
      formData.append('sessionDuration', physioDuration);
      formData.append('priceInr', physioPrice);
      formData.append('mrpInr', physioMrp || physioPrice);
      formData.append('preparation', physioPrep);
      if (physioDoctorId) formData.append('doctorId', physioDoctorId);
      else formData.append('doctorId', '');
      formData.append('description', physioDesc);
      formData.append('isActive', String(physioActive));
      if (physioImageFile) {
        formData.append('imageFile', physioImageFile);
      }

      if (editingPhysioId) {
        const res = await updatePhysioServiceInSupabase(editingPhysioId, formData);
        setPhysioServices((prev) =>
          prev.map((item) => (item.id === editingPhysioId ? res.physiotherapyService : item))
        );
        onCatalogChanged?.();
        setSuccessMsg(`Updated physiotherapy session "${res.physiotherapyService.name}".`);
        setSuccessLink({ label: 'View Physiotherapy Page', to: '/physiotherapy' });
        resetPhysioForm();
      } else {
        const res = await createPhysioServiceInSupabase(formData);
        setPhysioServices((prev) => [res.physiotherapyService, ...prev]);
        setPhysioOptions((prev) => [
          { id: res.physiotherapyService.id, name: res.physiotherapyService.name, category: res.physiotherapyService.category || '' },
          ...prev.filter((s) => s.id !== res.physiotherapyService.id),
        ]);
        bumpCount('physiotherapyServices', 1);
        setPhysioSlotServiceId((prev) => prev || res.physiotherapyService.id);
        onCatalogChanged?.();
        setSuccessMsg(
          `Added physiotherapy session "${res.physiotherapyService.name}". Now publish daily time slots below.`
        );
        setSuccessLink({ label: 'View Physiotherapy Page', to: '/physiotherapy' });
        resetPhysioForm();
      }
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingPhysio(false);
    }
  };

  const handleTogglePhysioActive = async (service) => {
    setErrorMsg('');
    setSuccessMsg('');
    setTogglingPhysioId(service.id);
    try {
      const nextActive = !(service.isActive !== false);
      const res = await updatePhysioServiceInSupabase(service.id, { isActive: nextActive });
      setPhysioServices((prev) =>
        prev.map((item) => (item.id === service.id ? res.physiotherapyService : item))
      );
      onCatalogChanged?.();
      setSuccessMsg(
        `${nextActive ? 'Activated' : 'Paused'} physiotherapy session "${service.name}".`
      );
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setTogglingPhysioId('');
    }
  };

  const handleDeletePhysioService = async (service) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deletePhysioServiceInSupabase(service.id);
      setPhysioServices((prev) => prev.filter((item) => item.id !== service.id));
      setPhysioOptions((prev) => prev.filter((item) => item.id !== service.id));
      setPhysioSlots((prev) => prev.filter((s) => s.physiotherapyServiceId !== service.id));
      bumpCount('physiotherapyServices', -1);
      if (editingPhysioId === service.id) resetPhysioForm();
      onCatalogChanged?.();
      setSuccessMsg(`Removed physiotherapy session "${service.name}".`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const togglePhysioPreset = (timeLabel) => {
    setPhysioSlotSelectedTimes((prev) =>
      prev.includes(timeLabel) ? prev.filter((t) => t !== timeLabel) : [...prev, timeLabel]
    );
  };

  const handleAddPhysioSlots = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const times = [...physioSlotSelectedTimes];
    if (physioSlotCustomTime.trim()) times.push(physioSlotCustomTime.trim());
    if (!physioSlotServiceId || times.length === 0) {
      setErrorMsg('Please select a physiotherapy session and at least one time slot.');
      return;
    }
    setSavingPhysioSlots(true);
    try {
      const res = await addPhysioSlotsInSupabase({
        physiotherapyServiceId: physioSlotServiceId,
        doctorId: physioSlotDoctorId || undefined,
        slotDate: physioSlotDate,
        slotTimes: times,
      });
      setPhysioSlots((prev) => [...(res.slots || []), ...prev]);
      bumpCount('physiotherapySlots', res.slots?.length || 0);
      setPhysioSlotCustomTime('');
      setSuccessMsg(`Added ${res.slots?.length || 0} physiotherapy slot(s) for ${physioSlotDate}.`);
      setSuccessLink({ label: 'View Physiotherapy Page', to: '/physiotherapy' });
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingPhysioSlots(false);
    }
  };

  const handleDeletePhysioSlot = async (slotId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deletePhysioSlotInSupabase(slotId);
      setPhysioSlots((prev) => prev.filter((s) => s.id !== slotId));
      bumpCount('physiotherapySlots', -1);
      setSuccessMsg('Removed unbooked physiotherapy slot.');
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const handlePhysioBookingStatusChange = async (booking, nextStatus) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSavingPhysioBookingId(booking.id);
    try {
      const res = await updatePhysioBookingInSupabase(booking.id, { bookingStatus: nextStatus });
      setPhysioBookings((prev) =>
        prev.map((item) => (item.id === booking.id ? { ...item, ...res.booking } : item))
      );
      setSuccessMsg(`Updated booking ${booking.bookingNumber} status to ${nextStatus}.`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingPhysioBookingId('');
    }
  };

  const resetVacForm = () => {
    setEditingVacId('');
    setVacName('');
    setVacCategory('Adult Vaccination');
    setVacAgeGroup('All Ages');
    setVacDoseInfo('Single Dose');
    setVacPrice('');
    setVacMrp('');
    setVacPrep('Carry previous immunization card if available');
    setVacDoctorId('');
    setVacDesc('');
    setVacActive(true);
    setVacImageFile(null);
    setVacFileKey((k) => k + 1);
  };

  const startEditVacService = (service) => {
    setErrorMsg('');
    setSuccessMsg('');
    setEditingVacId(service.id);
    setVacName(service.name || '');
    setVacCategory(service.category || 'Adult Vaccination');
    setVacAgeGroup(service.ageGroup || 'All Ages');
    setVacDoseInfo(service.doseInfo || 'Single Dose');
    setVacPrice(String(service.priceInr ?? ''));
    setVacMrp(String(service.mrpInr ?? service.priceInr ?? ''));
    setVacPrep(service.preparation || 'Carry previous immunization card if available');
    setVacDoctorId(service.doctorId || '');
    setVacDesc(service.description || '');
    setVacActive(service.isActive !== false);
    setVacImageFile(null);
    setVacFileKey((k) => k + 1);
  };

  const handleVacSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSuccessLink(null);
    setSavingVac(true);
    try {
      const formData = new FormData();
      formData.append('name', vacName);
      formData.append('category', vacCategory);
      formData.append('ageGroup', vacAgeGroup);
      formData.append('doseInfo', vacDoseInfo);
      formData.append('priceInr', vacPrice);
      formData.append('mrpInr', vacMrp || vacPrice);
      formData.append('preparation', vacPrep);
      if (vacDoctorId) formData.append('doctorId', vacDoctorId);
      else formData.append('doctorId', '');
      formData.append('description', vacDesc);
      formData.append('isActive', String(vacActive));
      if (vacImageFile) {
        formData.append('imageFile', vacImageFile);
      }

      if (editingVacId) {
        const res = await updateVaccinationServiceInSupabase(editingVacId, formData);
        setVacServices((prev) =>
          prev.map((item) => (item.id === editingVacId ? res.vaccinationService : item))
        );
        onCatalogChanged?.();
        setSuccessMsg(`Updated vaccination service "${res.vaccinationService.name}".`);
        setSuccessLink({ label: 'View Vaccination Page', to: '/vaccination' });
        resetVacForm();
      } else {
        const res = await createVaccinationServiceInSupabase(formData);
        setVacServices((prev) => [res.vaccinationService, ...prev]);
        setVacOptions((prev) => [
          { id: res.vaccinationService.id, name: res.vaccinationService.name, category: res.vaccinationService.category || '' },
          ...prev.filter((s) => s.id !== res.vaccinationService.id),
        ]);
        bumpCount('vaccinationServices', 1);
        setVacSlotServiceId((prev) => prev || res.vaccinationService.id);
        onCatalogChanged?.();
        setSuccessMsg(
          `Added vaccination service "${res.vaccinationService.name}". Now publish daily time slots below.`
        );
        setSuccessLink({ label: 'View Vaccination Page', to: '/vaccination' });
        resetVacForm();
      }
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingVac(false);
    }
  };

  const handleToggleVacActive = async (service) => {
    setErrorMsg('');
    setSuccessMsg('');
    setTogglingVacId(service.id);
    try {
      const nextActive = !(service.isActive !== false);
      const res = await updateVaccinationServiceInSupabase(service.id, { isActive: nextActive });
      setVacServices((prev) =>
        prev.map((item) => (item.id === service.id ? res.vaccinationService : item))
      );
      onCatalogChanged?.();
      setSuccessMsg(
        `${nextActive ? 'Activated' : 'Paused'} vaccination service "${service.name}".`
      );
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setTogglingVacId('');
    }
  };

  const handleDeleteVacService = async (service) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteVaccinationServiceInSupabase(service.id);
      setVacServices((prev) => prev.filter((item) => item.id !== service.id));
      setVacOptions((prev) => prev.filter((item) => item.id !== service.id));
      setVacSlots((prev) => prev.filter((s) => s.vaccinationServiceId !== service.id));
      bumpCount('vaccinationServices', -1);
      if (editingVacId === service.id) resetVacForm();
      onCatalogChanged?.();
      setSuccessMsg(`Removed vaccination service "${service.name}".`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const toggleVacPreset = (timeLabel) => {
    setVacSlotSelectedTimes((prev) =>
      prev.includes(timeLabel) ? prev.filter((t) => t !== timeLabel) : [...prev, timeLabel]
    );
  };

  const handleAddVacSlots = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const times = [...vacSlotSelectedTimes];
    if (vacSlotCustomTime.trim()) times.push(vacSlotCustomTime.trim());
    if (!vacSlotServiceId || times.length === 0) {
      setErrorMsg('Please select a vaccination service and at least one time slot.');
      return;
    }
    setSavingVacSlots(true);
    try {
      const res = await addVaccinationSlotsInSupabase({
        vaccinationServiceId: vacSlotServiceId,
        doctorId: vacSlotDoctorId || undefined,
        slotDate: vacSlotDate,
        slotTimes: times,
      });
      setVacSlots((prev) => [...(res.slots || []), ...prev]);
      bumpCount('vaccinationSlots', res.slots?.length || 0);
      setVacSlotCustomTime('');
      setSuccessMsg(`Added ${res.slots?.length || 0} vaccination slot(s) for ${vacSlotDate}.`);
      setSuccessLink({ label: 'View Vaccination Page', to: '/vaccination' });
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingVacSlots(false);
    }
  };

  const handleDeleteVacSlot = async (slotId) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteVaccinationSlotInSupabase(slotId);
      setVacSlots((prev) => prev.filter((s) => s.id !== slotId));
      bumpCount('vaccinationSlots', -1);
      setSuccessMsg('Removed unbooked vaccination slot.');
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const handleVacBookingStatusChange = async (booking, nextStatus) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSavingVacBookingId(booking.id);
    try {
      const res = await updateVaccinationBookingInSupabase(booking.id, { bookingStatus: nextStatus });
      setVacBookings((prev) =>
        prev.map((item) => (item.id === booking.id ? { ...item, ...res.booking } : item))
      );
      setSuccessMsg(`Updated booking ${booking.bookingNumber} status to ${nextStatus}.`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingVacBookingId('');
    }
  };

  const handleSavePrescriptionReview = async (rx) => {
    const draft = rxEdits[rx.id] || {
      status: rx.status,
      quotedTotalInr: rx.quotedTotalInr ?? '',
      adminNotes: rx.adminNotes || '',
    };
    setErrorMsg('');
    setSuccessMsg('');
    setSavingRxId(rx.id);
    try {
      const res = await updatePrescriptionInSupabase(rx.id, {
        status: draft.status,
        quotedTotalInr: draft.quotedTotalInr === '' ? null : Number(draft.quotedTotalInr),
        adminNotes: draft.adminNotes,
      });
      setPrescriptions((prev) => prev.map((item) => (item.id === rx.id ? res.prescription : item)));
      const wasSubmitted = rx.status === 'submitted';
      const isNowSubmitted = res.prescription.status === 'submitted';
      if (wasSubmitted && !isNowSubmitted) bumpCount('prescriptionsNew', -1);
      if (!wasSubmitted && isNowSubmitted) bumpCount('prescriptionsNew', 1);
      setSuccessMsg(`Updated prescription ${rx.referenceNumber} to "${res.prescription.status}".`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingRxId('');
    }
  };

  const handleDeletePrescription = async (rx) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deletePrescriptionInSupabase(rx.id);
      setPrescriptions((prev) => prev.filter((item) => item.id !== rx.id));
      bumpCount('prescriptions', -1);
      if (rx.status === 'submitted') bumpCount('prescriptionsNew', -1);
      if (previewRx?.id === rx.id) setPreviewRx(null);
      setSuccessMsg(`Removed prescription ${rx.referenceNumber}.`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const handlePickRegisteredUser = (userId) => {
    setSelectedUserId(userId);
    const matched = (userOptions.length > 0 ? userOptions : registeredUsers).find((u) => u.id === userId);
    if (matched) {
      setStaffEmail(matched.email || '');
      setStaffName(matched.fullName || '');
      setStaffPhone(matched.phone || '');
    }
  };

  const handleAssignDeliveryStaff = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSavingStaff(true);
    try {
      const res = await assignDeliveryStaffInSupabase({
        userId: selectedUserId || undefined,
        email: staffEmail,
        fullName: staffName,
        phone: staffPhone,
        role: staffRole,
        notes: staffNotes,
      });
      setDeliveryStaff((prev) => {
        const exists = prev.some((item) => item.id === res.staff.id);
        if (!exists) bumpCount('deliveryStaff', 1);
        if (!exists && res.staff.isActive && res.staff.canScanQr) bumpCount('deliveryStaffActive', 1);
        return exists
          ? prev.map((item) => (item.id === res.staff.id ? res.staff : item))
          : [res.staff, ...prev];
      });
      setSuccessMsg(
        `Assigned Delivery Partner access to ${res.staff.fullName} (${res.staff.email}).`
      );
      setSelectedUserId('');
      setStaffEmail('');
      setStaffName('');
      setStaffPhone('');
      setStaffNotes('');
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (staffItem) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const nextActive = !staffItem.isActive;
      const res = await updateDeliveryStaffInSupabase(staffItem.id, {
        isActive: nextActive,
        canScanQr: nextActive,
      });
      setDeliveryStaff((prev) => prev.map((item) => (item.id === staffItem.id ? res.staff : item)));
      const wasActiveQr = Boolean(staffItem.isActive && staffItem.canScanQr);
      const isNowActiveQr = Boolean(res.staff?.isActive && res.staff?.canScanQr);
      if (wasActiveQr !== isNowActiveQr) {
        bumpCount('deliveryStaffActive', isNowActiveQr ? 1 : -1);
      }
      setSuccessMsg(
        `${staffItem.fullName} delivery partner access ${nextActive ? 'enabled' : 'paused'}.`
      );
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const handleDeleteStaff = async (staffItem) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteDeliveryStaffInSupabase(staffItem.id);
      setDeliveryStaff((prev) => prev.filter((item) => item.id !== staffItem.id));
      bumpCount('deliveryStaff', -1);
      if (staffItem.isActive && staffItem.canScanQr) bumpCount('deliveryStaffActive', -1);
      setSuccessMsg(`Revoked Delivery Partner access for ${staffItem.email}.`);
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    }
  };

  const handleOrderDeliveryUpdate = async (order, nextStatus, nextEmail, nextUserId = '') => {
    setErrorMsg('');
    setSuccessMsg('');
    setSavingOrderId(order.id);
    const lowerNext = String(nextEmail || '').toLowerCase();
    const matchedStaff = deliveryStaff.find((s) => s.email.toLowerCase() === lowerNext);
    const matchedUser =
      (nextUserId && registeredUsers.find((u) => u.id === nextUserId)) ||
      registeredUsers.find((u) => u.email.toLowerCase() === lowerNext);
    try {
      const res = await updateOrderDeliveryInSupabase(order.id, {
        orderStatus: nextStatus,
        assignedDeliveryEmail: nextEmail,
        assignedDeliveryName: matchedStaff?.fullName || matchedUser?.fullName || '',
        assignedDeliveryUserId: matchedUser?.id || '',
      });
      setOrders((prev) => prev.map((item) => (item.id === order.id ? res.order : item)));
      if (nextEmail && nextEmail !== (order.assigned_delivery_email || '')) {
        setSuccessMsg(
          `Assigned ${
            res.order.assigned_delivery_name || nextEmail
          } to ${order.order_number}${
            res.order.order_status === 'out_for_delivery' ? ' (Out for Delivery)' : ''
          }.`
        );
      } else {
        setSuccessMsg(`Updated delivery assignment for order ${order.order_number}.`);
      }
    } catch (err) {
      setErrorMsg(formatAdminError(err));
    } finally {
      setSavingOrderId('');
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
              {canWriteSupabase ? 'Catalog Connected' : 'Setup Incomplete'}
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
              Catalog &amp; Order Manager
            </span>
            <h1 className="page-title">
              Storefront <span className="text-accent">Admin Console</span>
            </h1>
            <p className="section-subtitle">
              Create categories, add products with images, and review Store Pickup &amp; Satanpur
              Home Delivery orders.
            </p>
          </div>

          {!loadingOverview &&
            (!supabaseStatus?.urlConfigured ||
              !supabaseStatus?.hasWriteAccess ||
              !supabaseStatus?.tablesReady) && (
            <div className="auth-error-box" style={{ marginBottom: 'var(--space-lg)' }} role="alert">
              <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Store Catalog Setup Incomplete:</strong> Live catalog saving is currently
                unavailable. Please contact your site administrator to finish server configuration.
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
                  <h2 className="auth-card__title">Storefront Overview</h2>

                  <div className="admin-kpi-grid">
                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Active Categories</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : counts.categories}
                      </strong>
                      <span className="card-pill-tag">Storefront</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Catalog Products</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : counts.products}
                      </strong>
                      <span className="card-pill-tag">With Images</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Recent Orders</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : counts.orders}
                      </strong>
                      <span className="card-pill-tag">Satanpur &amp; Pickup</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Doctors &amp; Consults</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : `${counts.doctors} / ${counts.doctorBookings}`}
                      </strong>
                      <span className="card-pill-tag">Daily Schedules</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Lab Tests &amp; Bookings</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : `${counts.labTests} / ${counts.labBookings}`}
                      </strong>
                      <span className="card-pill-tag">Diagnostics</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Physiotherapy &amp; Bookings</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : `${counts.physiotherapyServices} / ${counts.physiotherapyBookings}`}
                      </strong>
                      <span className="card-pill-tag">Rehab &amp; Home Visits</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Vaccination &amp; Bookings</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : `${counts.vaccinationServices} / ${counts.vaccinationBookings}`}
                      </strong>
                      <span className="card-pill-tag">Immunization</span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Prescriptions (Rx)</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : counts.prescriptions}
                      </strong>
                      <span className="card-pill-tag">
                        {counts.prescriptionsNew} New
                      </span>
                    </div>

                    <div className="admin-kpi-card">
                      <span className="benefit-card__desc">Delivery Partners</span>
                      <strong className="admin-kpi-card__value">
                        {loadingOverview ? '...' : counts.deliveryStaffActive}
                      </strong>
                      <span className="card-pill-tag">Active Partners</span>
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
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => switchTab(ADMIN_TABS[3])}
                    >
                      <FileText size={17} aria-hidden="true" />
                      <span>Review Prescriptions ({counts.prescriptions})</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => switchTab(ADMIN_TABS[4])}
                    >
                      <Stethoscope size={17} aria-hidden="true" />
                      <span>Manage Doctors &amp; Slots</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => switchTab(ADMIN_TABS.find((t) => t.id === 'lab-tests'))}
                    >
                      <FlaskConical size={17} aria-hidden="true" />
                      <span>Manage Lab Tests &amp; Slots</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => switchTab(ADMIN_TABS.find((t) => t.id === 'physiotherapy'))}
                    >
                      <Activity size={17} aria-hidden="true" />
                      <span>Manage Physiotherapy &amp; Slots</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => switchTab(ADMIN_TABS.find((t) => t.id === 'vaccination'))}
                    >
                      <Syringe size={17} aria-hidden="true" />
                      <span>Manage Vaccination &amp; Slots</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => switchTab(ADMIN_TABS.find((t) => t.id === 'delivery-staff'))}
                    >
                      <Truck size={17} aria-hidden="true" />
                      <span>Manage Delivery Partners</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'categories' && (
                <div className="auth-form" ref={catFormRef}>
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">
                        {editingCategoryId
                          ? `Edit Category: ${catName || 'Selected Category'}`
                          : 'Create New Category'}
                      </h2>
                      <p className="benefit-card__desc">
                        {editingCategoryId
                          ? 'Update details, delete the previous image, or upload a new image. Unused previous images are automatically cleaned up.'
                          : 'Adds a new category directly to your pharmacy storefront.'}
                      </p>
                    </div>
                    <span className={editingCategoryId ? 'admin-badge-dummy' : 'card-pill-tag'}>
                      {editingCategoryId ? 'Editing Mode' : 'Storefront Catalog'}
                    </span>
                  </div>

                  {editingCategoryId && (
                    <div className="admin-upload-preview" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
                      <div className="admin-row-with-thumb">
                        <img
                          src={editingCategoryImageUrl || '/images/products/tablets-capsules.svg'}
                          alt={catName || 'Current category'}
                        />
                        <div>
                          <div className="tip-row-card__title">Current Category Image</div>
                          <div className="benefit-card__desc">
                            {editingCategoryImagePath
                              ? 'Custom uploaded image (auto-deleted if unused when replaced or removed)'
                              : 'Preset / default artwork icon'}
                          </div>
                        </div>
                      </div>
                      <div className="services-cta-group">
                        {!confirmDeleteCatImage ? (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={
                              deletingCatImage ||
                              (!editingCategoryImagePath &&
                                editingCategoryImageUrl === '/images/products/tablets-capsules.svg')
                            }
                            onClick={() => setConfirmDeleteCatImage(true)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            <span>Delete Previous Image</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn--primary btn--sm"
                              disabled={deletingCatImage}
                              onClick={handleDeleteCategoryImage}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              <span>{deletingCatImage ? 'Deleting...' : 'Confirm Delete Image'}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              disabled={deletingCatImage}
                              onClick={() => setConfirmDeleteCatImage(false)}
                            >
                              <X size={14} aria-hidden="true" />
                              <span>Keep</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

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
                        <span className="field-label">
                          {editingCategoryId ? 'Replace with Preset Artwork' : 'Default Icon Preset'}
                        </span>
                        <select
                          className="form-input"
                          value={catPresetImage}
                          onChange={(e) => setCatPresetImage(e.target.value)}
                          disabled={Boolean(catImageFile)}
                        >
                          {editingCategoryId && (
                            <option value="">Keep current uploaded image</option>
                          )}
                          <optgroup label={`3D Category Artwork (${GENERATED_CATEGORY_IMAGE_PRESETS.length})`}>
                            {GENERATED_CATEGORY_IMAGE_PRESETS.map((item) => (
                              <option key={item.url} value={item.url}>
                                {item.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Classic SVG Icons">
                            {DEFAULT_CATEGORY_ICON_PRESETS.map((item) => (
                              <option key={item.url} value={item.url}>
                                {item.label}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </label>

                      <label className="field-group">
                        <span className="field-label">
                          {editingCategoryId
                            ? 'Or Upload New Image (Replaces Previous)'
                            : 'Or Upload Custom Image (Auto-Compressed, Full Aspect)'}
                        </span>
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

                    {!catImagePreview && catPresetImage && editingCategoryId && catPresetImage !== editingCategoryImageUrl && (
                      <div className="admin-upload-preview">
                        <img src={catPresetImage} alt="Selected replacement preset" />
                        <div>
                          <div className="tip-row-card__title">New Selected Preset Preview</div>
                          <div className="benefit-card__desc">
                            Saving will replace the current image and delete the previous unused stored file.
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

                    <div className="services-cta-group">
                      <button
                        type="submit"
                        className="btn btn--primary"
                        disabled={savingCategory || compressingCatImage || deletingCatImage}
                      >
                        <FolderPlus size={17} aria-hidden="true" />
                        <span>
                          {compressingCatImage
                            ? 'Compressing Image...'
                            : savingCategory
                              ? editingCategoryId
                                ? 'Saving Changes...'
                                : 'Saving Category...'
                              : editingCategoryId
                                ? 'Save Category Changes'
                                : 'Create Category'}
                        </span>
                      </button>
                      {editingCategoryId && (
                        <button
                          type="button"
                          className="btn btn--secondary"
                          onClick={resetCategoryForm}
                        >
                          <X size={16} aria-hidden="true" />
                          <span>Cancel Edit</span>
                        </button>
                      )}
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <div className="admin-list-toolbar">
                      <h3 className="tip-row-card__title">
                        Categories ({getMeta('categories').loaded ? getMeta('categories').total : counts.categories})
                      </h3>
                      <input
                        type="search"
                        className="form-input admin-search-input"
                        aria-label="Search categories"
                        placeholder="Search categories..."
                        value={searchTerms.categories || ''}
                        onChange={(e) => handleResourceSearchChange('categories', e.target.value)}
                      />
                    </div>
                    {getMeta('categories').loading && categories.length === 0 ? (
                      <p className="benefit-card__desc">Loading categories...</p>
                    ) : categories.length === 0 ? (
                      <p className="benefit-card__desc">
                        No categories added yet. Create your first category above.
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
                                loading="lazy"
                                decoding="async"
                                onError={(e) => applySafeImageFallback(e)}
                              />
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{cat.name}</span>
                                  <span className="card-pill-tag">{cat.badge}</span>
                                  <span
                                    className={
                                      cat.isActive !== false ? 'card-pill-tag' : 'admin-badge-dummy'
                                    }
                                  >
                                    {cat.isActive !== false ? 'Active' : 'Hidden'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">
                                  <code>/{cat.slug}</code> &bull; Order: {cat.displayOrder}
                                  {cat.subtitle ? ` • ${cat.subtitle}` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="services-cta-group">
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                aria-label={`Edit ${cat.name}`}
                                onClick={() => startEditCategory(cat)}
                              >
                                <Pencil size={14} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                disabled={togglingCategoryId === cat.id}
                                aria-label={`${cat.isActive !== false ? 'Hide' : 'Activate'} ${cat.name}`}
                                onClick={() => handleToggleCategoryActive(cat)}
                              >
                                {cat.isActive !== false ? (
                                  <>
                                    <Pause size={14} aria-hidden="true" />
                                    <span>Hide</span>
                                  </>
                                ) : (
                                  <>
                                    <Play size={14} aria-hidden="true" />
                                    <span>Activate</span>
                                  </>
                                )}
                              </button>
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
                    <AdminPaginationBar
                      shown={categories.length}
                      total={getMeta('categories').total || counts.categories}
                      hasMore={getMeta('categories').hasMore}
                      loading={getMeta('categories').loading || getMeta('categories').loadingMore}
                      onLoadMore={() =>
                        loadResource('categories', {
                          offset: categories.length,
                          append: true,
                          q: String(searchTerms.categories || '').trim(),
                        })
                      }
                      onRefresh={() => refreshResource('categories')}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'products' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Add New Product</h2>
                      <p className="benefit-card__desc">
                        Enter product details, pricing, and upload a product photo.
                      </p>
                    </div>
                    <span className="card-pill-tag">Storefront Product</span>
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
                          {(categoryOptions.length > 0 ? categoryOptions : categories).length === 0 ? (
                            <option value="">Create a category first</option>
                          ) : (
                            (categoryOptions.length > 0 ? categoryOptions : categories).map((cat) => (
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
                        Product Image (Auto-Compressed, Zero Cropping)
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
                              : ''}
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
                        disabled={savingProduct || compressingProdImage || (categoryOptions.length === 0 && categories.length === 0)}
                      >
                        <PackagePlus size={17} aria-hidden="true" />
                        <span>
                          {compressingProdImage
                            ? 'Compressing Image...'
                            : savingProduct
                              ? 'Uploading Image & Saving...'
                              : 'Save Product'}
                        </span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <div className="admin-list-toolbar">
                      <h3 className="tip-row-card__title">
                        Products ({getMeta('products').loaded ? getMeta('products').total : counts.products})
                      </h3>
                      <input
                        type="search"
                        className="form-input admin-search-input"
                        aria-label="Search products"
                        placeholder="Search products, brand, SKU..."
                        value={searchTerms.products || ''}
                        onChange={(e) => handleResourceSearchChange('products', e.target.value)}
                      />
                    </div>
                    {getMeta('products').loading && products.length === 0 ? (
                      <p className="benefit-card__desc">Loading products...</p>
                    ) : products.length === 0 ? (
                      <p className="benefit-card__desc">
                        No products added yet. Add your first product above.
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
                                loading="lazy"
                                decoding="async"
                                onError={(e) => applySafeImageFallback(e)}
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
                    <AdminPaginationBar
                      shown={products.length}
                      total={getMeta('products').total || counts.products}
                      hasMore={getMeta('products').hasMore}
                      loading={getMeta('products').loading || getMeta('products').loadingMore}
                      onLoadMore={() =>
                        loadResource('products', {
                          offset: products.length,
                          append: true,
                          q: String(searchTerms.products || '').trim(),
                        })
                      }
                      onRefresh={() => refreshResource('products')}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'doctors' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Step 1: Add Doctor</h2>
                      <p className="benefit-card__desc">
                        Add doctors first, then publish their daily available consultation slots below.
                      </p>
                    </div>
                    <span className="card-pill-tag">Doctor Consultancy</span>
                  </div>

                  <form className="auth-form" onSubmit={handleDoctorSubmit}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Doctor Full Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Dr. Ankit Verma"
                          minLength={2}
                          value={docName}
                          onChange={(e) => setDocName(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Specialty</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. General Physician"
                          value={docSpecialty}
                          onChange={(e) => setDocSpecialty(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Qualification</span>
                        <input
                          type="text"
                          className="form-input"
                          value={docQual}
                          onChange={(e) => setDocQual(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Experience (Years)</span>
                        <input
                          type="number"
                          min={0}
                          max={80}
                          className="form-input"
                          value={docExp}
                          onChange={(e) => setDocExp(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Consultation Fee (₹)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          value={docFee}
                          onChange={(e) => setDocFee(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Service Scope</span>
                        <select
                          className="form-input"
                          value={docScope}
                          onChange={(e) => setDocScope(e.target.value)}
                        >
                          <option value="both">Consultations &amp; Lab Tests</option>
                          <option value="consultation">Doctor Consultancy Only</option>
                          <option value="lab_test">Lab Tests Supervision Only</option>
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Doctor Photo (Optional)</span>
                        <input
                          key={docFileKey}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="form-input"
                          onChange={(e) => setDocImageFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Doctor Bio / Clinic Notes</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Short consultation focus or clinic timing note"
                        value={docBio}
                        onChange={(e) => setDocBio(e.target.value)}
                      />
                    </label>

                    <div>
                      <button type="submit" className="btn btn--primary" disabled={savingDoctor}>
                        <Stethoscope size={17} aria-hidden="true" />
                        <span>{savingDoctor ? 'Adding Doctor...' : 'Add Doctor'}</span>
                      </button>
                    </div>
                  </form>

                  <hr className="admin-section-divider" />

                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Step 2: Add Daily Available Time Slots</h2>
                      <p className="benefit-card__desc">
                        Once booked by one patient, the time slot is automatically blocked.
                      </p>
                    </div>
                    <span className="card-pill-tag">Daily Schedule</span>
                  </div>

                  <form className="auth-form" onSubmit={handleAddDoctorSlots}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Select Doctor</span>
                        <select
                          className="form-input"
                          value={slotDoctorId}
                          onChange={(e) => setSlotDoctorId(e.target.value)}
                          required
                        >
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).length === 0 ? (
                            <option value="">Add a doctor first</option>
                          ) : (
                            (doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.fullName} ({d.specialty})
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Available Date</span>
                        <input
                          type="date"
                          className="form-input"
                          value={slotDate}
                          onChange={(e) => setSlotDate(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <div>
                      <span className="field-label" style={{ display: 'block', marginBottom: '6px' }}>
                        Select Time Slots for {slotDate}
                      </span>
                      <div className="checkout-distance-pills">
                        {DOCTOR_SLOT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`policy-pill-link ${
                              slotSelectedTimes.includes(preset) ? 'policy-pill-link--active' : ''
                            }`}
                            onClick={() => toggleDocPreset(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Or Custom Time Slot (Optional)</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 07:00 PM - 07:30 PM"
                        value={slotCustomTime}
                        onChange={(e) => setSlotCustomTime(e.target.value)}
                      />
                    </label>

                    <div>
                      <button
                        type="submit"
                        className="btn btn--accent"
                        disabled={savingDocSlots || doctors.length === 0}
                      >
                        <CalendarPlus size={17} aria-hidden="true" />
                        <span>{savingDocSlots ? 'Saving Slots...' : 'Publish Daily Time Slots'}</span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Doctors ({getMeta('doctors').loaded ? getMeta('doctors').total : counts.doctors})
                    </h3>
                    {doctors.length === 0 ? (
                      <p className="benefit-card__desc">No doctors added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {doctors.map((doc) => (
                          <div key={doc.id} className="cart-item-row">
                            <div className="admin-row-with-thumb">
                              <img
                                src={doc.imageUrl}
                                alt={doc.fullName}
                                className="admin-item-thumb"
                                loading="lazy"
                                decoding="async"
                                onError={(e) => applySafeImageFallback(e, '/images/doctor.png')}
                              />
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{doc.fullName}</span>
                                  <span className="card-pill-tag">{doc.specialty}</span>
                                </div>
                                <div className="tip-row-card__desc">
                                  {doc.qualification} &bull; Fee: <strong>₹{doc.consultationFeeInr}</strong>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Delete ${doc.fullName}`}
                              onClick={() => handleDeleteDoctor(doc)}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={doctors.length}
                      total={getMeta('doctors').total || counts.doctors}
                      hasMore={getMeta('doctors').hasMore}
                      loading={getMeta('doctors').loading || getMeta('doctors').loadingMore}
                      onLoadMore={() => loadResource('doctors', { offset: doctors.length, append: true })}
                      onRefresh={() => refreshResource('doctors')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Daily Time Slots ({getMeta('doctor-slots').loaded ? getMeta('doctor-slots').total : counts.doctorSlots})
                    </h3>
                    {doctorSlots.length === 0 ? (
                      <p className="benefit-card__desc">No daily slots added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {doctorSlots.map((slot) => {
                          const doc = doctors.find((d) => d.id === slot.doctorId);
                          return (
                            <div key={slot.id} className="cart-item-row">
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">
                                    {doc?.fullName || 'Doctor'} &bull; {slot.slotDate}
                                  </span>
                                  <span className={slot.isBooked ? 'admin-badge-dummy' : 'card-pill-tag'}>
                                    {slot.isBooked ? 'Booked (Blocked)' : 'Available'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">{slot.slotTime}</div>
                              </div>
                              {!slot.isBooked && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Delete slot ${slot.slotTime}`}
                                  onClick={() => handleDeleteDoctorSlot(slot.id)}
                                >
                                  <Trash2 size={16} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={doctorSlots.length}
                      total={getMeta('doctor-slots').total || counts.doctorSlots}
                      hasMore={getMeta('doctor-slots').hasMore}
                      loading={getMeta('doctor-slots').loading || getMeta('doctor-slots').loadingMore}
                      onLoadMore={() => loadResource('doctor-slots', { offset: doctorSlots.length, append: true })}
                      onRefresh={() => refreshResource('doctor-slots')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Consultation Bookings ({getMeta('doctor-bookings').loaded ? getMeta('doctor-bookings').total : counts.doctorBookings})
                    </h3>
                    {doctorBookings.length === 0 ? (
                      <p className="benefit-card__desc">No doctor bookings yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {doctorBookings.map((b) => (
                          <div key={b.id} className="cart-item-row">
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{b.bookingNumber}</span>
                                <span className="card-pill-tag">{b.bookingStatus}</span>
                                <span className="card-pill-tag">{b.paymentStatus}</span>
                              </div>
                              <div className="tip-row-card__desc">
                                {b.patientName} ({b.patientPhone}) &bull; {b.doctorName} &bull;{' '}
                                {b.slotDate} {b.slotTime} &bull; <strong>₹{b.feeInr}</strong>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={doctorBookings.length}
                      total={getMeta('doctor-bookings').total || counts.doctorBookings}
                      hasMore={getMeta('doctor-bookings').hasMore}
                      loading={getMeta('doctor-bookings').loading || getMeta('doctor-bookings').loadingMore}
                      onLoadMore={() => loadResource('doctor-bookings', { offset: doctorBookings.length, append: true })}
                      onRefresh={() => refreshResource('doctor-bookings')}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'lab-tests' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Step 1: Add Lab Test</h2>
                      <p className="benefit-card__desc">
                        Create diagnostic lab tests (optionally supervised by a Doctor) and manage daily slots.
                      </p>
                    </div>
                    <span className="card-pill-tag">Diagnostic Lab</span>
                  </div>

                  <form className="auth-form" onSubmit={handleLabTestSubmit}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Lab Test Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Complete Blood Count (CBC)"
                          minLength={2}
                          value={testName}
                          onChange={(e) => setTestName(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Category</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Blood Test"
                          value={testCategory}
                          onChange={(e) => setTestCategory(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Price (₹)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          placeholder="350"
                          value={testPrice}
                          onChange={(e) => setTestPrice(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">MRP (₹, Optional)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          placeholder="450"
                          value={testMrp}
                          onChange={(e) => setTestMrp(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Sample Type</span>
                        <input
                          type="text"
                          className="form-input"
                          value={testSample}
                          onChange={(e) => setTestSample(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Report Turnaround</span>
                        <input
                          type="text"
                          className="form-input"
                          value={testReportTime}
                          onChange={(e) => setTestReportTime(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Assigned Doctor / Pathologist (Optional)</span>
                        <select
                          className="form-input"
                          value={testDoctorId}
                          onChange={(e) => setTestDoctorId(e.target.value)}
                        >
                          <option value="">No specific doctor assigned</option>
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName} ({d.specialty})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Preparation / Fasting Instructions</span>
                      <input
                        type="text"
                        className="form-input"
                        value={testPrep}
                        onChange={(e) => setTestPrep(e.target.value)}
                      />
                    </label>

                    <div>
                      <button type="submit" className="btn btn--primary" disabled={savingLabTest}>
                        <FlaskConical size={17} aria-hidden="true" />
                        <span>{savingLabTest ? 'Saving Lab Test...' : 'Add Lab Test'}</span>
                      </button>
                    </div>
                  </form>

                  <hr className="admin-section-divider" />

                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Step 2: Add Daily Lab Test Time Slots</h2>
                      <p className="benefit-card__desc">
                        Booked lab slots are locked automatically after one patient reserves them.
                      </p>
                    </div>
                    <span className="card-pill-tag">Daily Lab Schedule</span>
                  </div>

                  <form className="auth-form" onSubmit={handleAddLabSlots}>
                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Select Lab Test</span>
                        <select
                          className="form-input"
                          value={labSlotTestId}
                          onChange={(e) => setLabSlotTestId(e.target.value)}
                          required
                        >
                          {(labTestOptions.length > 0 ? labTestOptions : labTests).length === 0 ? (
                            <option value="">Add a lab test first</option>
                          ) : (
                            (labTestOptions.length > 0 ? labTestOptions : labTests).map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}{t.priceInr !== undefined ? ` (₹${t.priceInr})` : ''}
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Supervising Doctor (Optional)</span>
                        <select
                          className="form-input"
                          value={labSlotDoctorId}
                          onChange={(e) => setLabSlotDoctorId(e.target.value)}
                        >
                          <option value="">Default / Any</option>
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Available Date</span>
                        <input
                          type="date"
                          className="form-input"
                          value={labSlotDate}
                          onChange={(e) => setLabSlotDate(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <div>
                      <span className="field-label" style={{ display: 'block', marginBottom: '6px' }}>
                        Select Lab Time Slots for {labSlotDate}
                      </span>
                      <div className="checkout-distance-pills">
                        {LAB_SLOT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`policy-pill-link ${
                              labSlotSelectedTimes.includes(preset)
                                ? 'policy-pill-link--active'
                                : ''
                            }`}
                            onClick={() => toggleLabPreset(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Or Custom Time Slot (Optional)</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 05:30 PM - 06:00 PM"
                        value={labSlotCustomTime}
                        onChange={(e) => setLabSlotCustomTime(e.target.value)}
                      />
                    </label>

                    <div>
                      <button
                        type="submit"
                        className="btn btn--accent"
                        disabled={savingLabSlots || labTests.length === 0}
                      >
                        <CalendarPlus size={17} aria-hidden="true" />
                        <span>{savingLabSlots ? 'Saving Lab Slots...' : 'Publish Lab Time Slots'}</span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Lab Tests ({getMeta('lab-tests').loaded ? getMeta('lab-tests').total : counts.labTests})
                    </h3>
                    {labTests.length === 0 ? (
                      <p className="benefit-card__desc">No lab tests added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {labTests.map((t) => (
                          <div key={t.id} className="cart-item-row">
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{t.name}</span>
                                <span className="card-pill-tag">{t.category}</span>
                              </div>
                              <div className="tip-row-card__desc">
                                <strong>₹{t.priceInr}</strong> &bull; {t.sampleType} &bull; {t.reportTime}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Delete ${t.name}`}
                              onClick={() => handleDeleteLabTest(t)}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={labTests.length}
                      total={getMeta('lab-tests').total || counts.labTests}
                      hasMore={getMeta('lab-tests').hasMore}
                      loading={getMeta('lab-tests').loading || getMeta('lab-tests').loadingMore}
                      onLoadMore={() => loadResource('lab-tests', { offset: labTests.length, append: true })}
                      onRefresh={() => refreshResource('lab-tests')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Daily Lab Slots ({getMeta('lab-slots').loaded ? getMeta('lab-slots').total : counts.labSlots})
                    </h3>
                    {labSlots.length === 0 ? (
                      <p className="benefit-card__desc">No lab slots added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {labSlots.map((slot) => {
                          const t = labTests.find((item) => item.id === slot.labTestId);
                          return (
                            <div key={slot.id} className="cart-item-row">
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">
                                    {t?.name || 'Lab Test'} &bull; {slot.slotDate}
                                  </span>
                                  <span className={slot.isBooked ? 'admin-badge-dummy' : 'card-pill-tag'}>
                                    {slot.isBooked ? 'Booked (Blocked)' : 'Available'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">{slot.slotTime}</div>
                              </div>
                              {!slot.isBooked && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Delete lab slot ${slot.slotTime}`}
                                  onClick={() => handleDeleteLabSlot(slot.id)}
                                >
                                  <Trash2 size={16} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={labSlots.length}
                      total={getMeta('lab-slots').total || counts.labSlots}
                      hasMore={getMeta('lab-slots').hasMore}
                      loading={getMeta('lab-slots').loading || getMeta('lab-slots').loadingMore}
                      onLoadMore={() => loadResource('lab-slots', { offset: labSlots.length, append: true })}
                      onRefresh={() => refreshResource('lab-slots')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Lab Test Bookings ({getMeta('lab-bookings').loaded ? getMeta('lab-bookings').total : counts.labBookings})
                    </h3>
                    {labBookings.length === 0 ? (
                      <p className="benefit-card__desc">No lab bookings yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {labBookings.map((b) => (
                          <div key={b.id} className="cart-item-row">
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{b.bookingNumber}</span>
                                <span className="card-pill-tag">{b.bookingStatus}</span>
                                <span className="card-pill-tag">{b.paymentStatus}</span>
                              </div>
                              <div className="tip-row-card__desc">
                                {b.patientName} ({b.patientPhone}) &bull; {b.labTestName} &bull;{' '}
                                {b.slotDate} {b.slotTime} &bull; <strong>₹{b.totalInr}</strong>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={labBookings.length}
                      total={getMeta('lab-bookings').total || counts.labBookings}
                      hasMore={getMeta('lab-bookings').hasMore}
                      loading={getMeta('lab-bookings').loading || getMeta('lab-bookings').loadingMore}
                      onLoadMore={() => loadResource('lab-bookings', { offset: labBookings.length, append: true })}
                      onRefresh={() => refreshResource('lab-bookings')}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'physiotherapy' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">
                        {editingPhysioId
                          ? 'Edit Physiotherapy Session'
                          : 'Step 1: Add Physiotherapy Session'}
                      </h2>
                      <p className="benefit-card__desc">
                        Add and manage physiotherapy rehab programs, therapist details, home visit
                        pricing, active visibility, and daily appointment slots.
                      </p>
                    </div>
                    <span className="card-pill-tag">Physiotherapy &amp; Rehab</span>
                  </div>

                  {!loadingOverview && supabaseStatus && !supabaseStatus.physiotherapyTablesReady && (
                    <div className="demo-notice">
                      Physiotherapy database tables are not initialized yet. Ask your site
                      administrator to run the Physiotherapy SQL setup file in the SQL editor.
                    </div>
                  )}

                  <form className="auth-form" onSubmit={handlePhysioSubmit}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Physiotherapy Service Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Orthopedic Knee & Back Rehab"
                          minLength={2}
                          value={physioName}
                          onChange={(e) => setPhysioName(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Category</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Orthopedic Rehab"
                          value={physioCategory}
                          onChange={(e) => setPhysioCategory(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Session Fee (₹)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          placeholder="450"
                          value={physioPrice}
                          onChange={(e) => setPhysioPrice(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">MRP (₹, Optional)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          placeholder="600"
                          value={physioMrp}
                          onChange={(e) => setPhysioMrp(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Session Duration</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="45 mins"
                          value={physioDuration}
                          onChange={(e) => setPhysioDuration(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Therapist / Specialist Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Dr. Anjali Kumari (BPT)"
                          value={physioTherapist}
                          onChange={(e) => setPhysioTherapist(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Supervising Doctor (Optional)</span>
                        <select
                          className="form-input"
                          value={physioDoctorId}
                          onChange={(e) => setPhysioDoctorId(e.target.value)}
                        >
                          <option value="">No specific supervising doctor</option>
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName} ({d.specialty})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Preparation / Clothing Instructions</span>
                        <input
                          type="text"
                          className="form-input"
                          value={physioPrep}
                          onChange={(e) => setPhysioPrep(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Service Photo (Optional)</span>
                        <input
                          key={physioFileKey}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/svg+xml"
                          className="form-input"
                          onChange={(e) => setPhysioImageFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Therapy Description (Optional)</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Joint mobilization, ultrasound pain therapy, posture exercises..."
                        value={physioDesc}
                        onChange={(e) => setPhysioDesc(e.target.value)}
                      />
                    </label>

                    <label className="admin-checkbox-row">
                      <input
                        type="checkbox"
                        checked={physioActive}
                        onChange={(e) => setPhysioActive(e.target.checked)}
                      />
                      <span>Visible on customer Physiotherapy page (Active)</span>
                    </label>

                    <div className="services-cta-group">
                      <button type="submit" className="btn btn--primary" disabled={savingPhysio}>
                        <Activity size={17} aria-hidden="true" />
                        <span>
                          {savingPhysio
                            ? 'Saving Physiotherapy...'
                            : editingPhysioId
                              ? 'Update Physiotherapy Session'
                              : 'Add Physiotherapy Session'}
                        </span>
                      </button>
                      {editingPhysioId && (
                        <button
                          type="button"
                          className="btn btn--secondary"
                          onClick={resetPhysioForm}
                        >
                          <X size={16} aria-hidden="true" />
                          <span>Cancel Edit</span>
                        </button>
                      )}
                    </div>
                  </form>

                  <hr className="admin-section-divider" />

                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Step 2: Add Daily Physiotherapy Time Slots</h2>
                      <p className="benefit-card__desc">
                        Booked therapy slots lock automatically once reserved by a patient.
                      </p>
                    </div>
                    <span className="card-pill-tag">Daily Therapy Schedule</span>
                  </div>

                  <form className="auth-form" onSubmit={handleAddPhysioSlots}>
                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Select Physiotherapy Session</span>
                        <select
                          className="form-input"
                          value={physioSlotServiceId}
                          onChange={(e) => setPhysioSlotServiceId(e.target.value)}
                          required
                        >
                          {(physioOptions.length > 0 ? physioOptions : physioServices).length === 0 ? (
                            <option value="">Add a physiotherapy session first</option>
                          ) : (
                            (physioOptions.length > 0 ? physioOptions : physioServices).map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}{s.priceInr !== undefined ? ` (₹${s.priceInr})` : ''}
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Supervising Doctor (Optional)</span>
                        <select
                          className="form-input"
                          value={physioSlotDoctorId}
                          onChange={(e) => setPhysioSlotDoctorId(e.target.value)}
                        >
                          <option value="">Default / Any</option>
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Available Date</span>
                        <input
                          type="date"
                          className="form-input"
                          value={physioSlotDate}
                          onChange={(e) => setPhysioSlotDate(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <div>
                      <span className="field-label" style={{ display: 'block', marginBottom: '6px' }}>
                        Select Physiotherapy Time Slots for {physioSlotDate}
                      </span>
                      <div className="checkout-distance-pills">
                        {PHYSIO_SLOT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`policy-pill-link ${
                              physioSlotSelectedTimes.includes(preset)
                                ? 'policy-pill-link--active'
                                : ''
                            }`}
                            onClick={() => togglePhysioPreset(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Or Custom Time Slot (Optional)</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 07:00 PM - 07:45 PM"
                        value={physioSlotCustomTime}
                        onChange={(e) => setPhysioSlotCustomTime(e.target.value)}
                      />
                    </label>

                    <div>
                      <button
                        type="submit"
                        className="btn btn--accent"
                        disabled={savingPhysioSlots || physioServices.length === 0}
                      >
                        <CalendarPlus size={17} aria-hidden="true" />
                        <span>
                          {savingPhysioSlots ? 'Saving Therapy Slots...' : 'Publish Physiotherapy Slots'}
                        </span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Manage Physiotherapy Sessions ({getMeta('physiotherapy').loaded ? getMeta('physiotherapy').total : counts.physiotherapyServices})
                    </h3>
                    {physioServices.length === 0 ? (
                      <p className="benefit-card__desc">No physiotherapy sessions added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {physioServices.map((item) => (
                          <div key={item.id} className="cart-item-row">
                            <div className="admin-row-with-thumb">
                              <img
                                src={item.imageUrl || '/images/products/medical-devices.svg'}
                                alt={item.name}
                                className="admin-item-thumb"
                                loading="lazy"
                                decoding="async"
                                onError={(e) => applySafeImageFallback(e, '/images/products/medical-devices.svg')}
                              />
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{item.name}</span>
                                  <span className="card-pill-tag">{item.category}</span>
                                  <span
                                    className={item.isActive !== false ? 'card-pill-tag' : 'admin-badge-dummy'}
                                  >
                                    {item.isActive !== false ? 'Active' : 'Paused'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">
                                  <strong>₹{item.priceInr}</strong> &bull; {item.therapistName} &bull;{' '}
                                  {item.sessionDuration}
                                </div>
                              </div>
                            </div>
                            <div className="services-cta-group">
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => startEditPhysioService(item)}
                              >
                                <Pencil size={14} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                disabled={togglingPhysioId === item.id}
                                onClick={() => handleTogglePhysioActive(item)}
                              >
                                {item.isActive !== false ? (
                                  <>
                                    <Pause size={14} aria-hidden="true" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play size={14} aria-hidden="true" />
                                    <span>Activate</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Delete ${item.name}`}
                                onClick={() => handleDeletePhysioService(item)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={physioServices.length}
                      total={getMeta('physiotherapy').total || counts.physiotherapyServices}
                      hasMore={getMeta('physiotherapy').hasMore}
                      loading={getMeta('physiotherapy').loading || getMeta('physiotherapy').loadingMore}
                      onLoadMore={() => loadResource('physiotherapy', { offset: physioServices.length, append: true })}
                      onRefresh={() => refreshResource('physiotherapy')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Daily Physiotherapy Slots ({getMeta('physiotherapy-slots').loaded ? getMeta('physiotherapy-slots').total : counts.physiotherapySlots})
                    </h3>
                    {physioSlots.length === 0 ? (
                      <p className="benefit-card__desc">No physiotherapy slots added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {physioSlots.map((slot) => {
                          const s = physioServices.find((item) => item.id === slot.physiotherapyServiceId);
                          return (
                            <div key={slot.id} className="cart-item-row">
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">
                                    {s?.name || 'Physiotherapy'} &bull; {slot.slotDate}
                                  </span>
                                  <span className={slot.isBooked ? 'admin-badge-dummy' : 'card-pill-tag'}>
                                    {slot.isBooked ? 'Booked (Blocked)' : 'Available'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">{slot.slotTime}</div>
                              </div>
                              {!slot.isBooked && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Delete physiotherapy slot ${slot.slotTime}`}
                                  onClick={() => handleDeletePhysioSlot(slot.id)}
                                >
                                  <Trash2 size={16} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={physioSlots.length}
                      total={getMeta('physiotherapy-slots').total || counts.physiotherapySlots}
                      hasMore={getMeta('physiotherapy-slots').hasMore}
                      loading={getMeta('physiotherapy-slots').loading || getMeta('physiotherapy-slots').loadingMore}
                      onLoadMore={() => loadResource('physiotherapy-slots', { offset: physioSlots.length, append: true })}
                      onRefresh={() => refreshResource('physiotherapy-slots')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Physiotherapy Bookings ({getMeta('physiotherapy-bookings').loaded ? getMeta('physiotherapy-bookings').total : counts.physiotherapyBookings})
                    </h3>
                    {physioBookings.length === 0 ? (
                      <p className="benefit-card__desc">No physiotherapy bookings yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {physioBookings.map((b) => (
                          <div key={b.id} className="cart-item-row">
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{b.bookingNumber}</span>
                                <span className="card-pill-tag">{b.bookingStatus}</span>
                                <span className="card-pill-tag">{b.paymentStatus}</span>
                                <span className="card-pill-tag">
                                  {b.visitMode === 'home_visit'
                                    ? `Home Visit (${b.distanceKm} km)`
                                    : 'In-Clinic'}
                                </span>
                              </div>
                              <div className="tip-row-card__desc">
                                {b.patientName} ({b.patientPhone}) &bull; {b.serviceName} &bull;{' '}
                                {b.slotDate} {b.slotTime} &bull; <strong>₹{b.totalInr}</strong>
                                {b.visitMode === 'home_visit' && b.addressLine ? ` • ${b.addressLine}` : ''}
                              </div>
                            </div>
                            <div className="services-cta-group">
                              <select
                                className="form-input"
                                aria-label={`Update booking status for ${b.bookingNumber}`}
                                disabled={savingPhysioBookingId === b.id}
                                value={b.bookingStatus}
                                onChange={(e) => handlePhysioBookingStatusChange(b, e.target.value)}
                              >
                                <option value="confirmed">Confirmed</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={physioBookings.length}
                      total={getMeta('physiotherapy-bookings').total || counts.physiotherapyBookings}
                      hasMore={getMeta('physiotherapy-bookings').hasMore}
                      loading={getMeta('physiotherapy-bookings').loading || getMeta('physiotherapy-bookings').loadingMore}
                      onLoadMore={() => loadResource('physiotherapy-bookings', { offset: physioBookings.length, append: true })}
                      onRefresh={() => refreshResource('physiotherapy-bookings')}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'vaccination' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">
                        {editingVacId
                          ? 'Edit Vaccination Service'
                          : 'Step 1: Add Vaccination Service'}
                      </h2>
                      <p className="benefit-card__desc">
                        Add and manage adult, pediatric, and seasonal vaccines, dose schedules,
                        home visit availability, active visibility, and daily appointment slots.
                      </p>
                    </div>
                    <span className="card-pill-tag">Vaccination &amp; Immunization</span>
                  </div>

                  {!loadingOverview && supabaseStatus && !supabaseStatus.vaccinationTablesReady && (
                    <div className="demo-notice">
                      Vaccination database tables are not initialized yet. Ask your site
                      administrator to run the Vaccination SQL setup file in the SQL editor.
                    </div>
                  )}

                  <form className="auth-form" onSubmit={handleVacSubmit}>
                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Vaccine / Service Name</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Influenza (Flu) Vaccine"
                          minLength={2}
                          value={vacName}
                          onChange={(e) => setVacName(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Category</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Adult Vaccination"
                          value={vacCategory}
                          onChange={(e) => setVacCategory(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Vaccine Fee (₹)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          placeholder="850"
                          value={vacPrice}
                          onChange={(e) => setVacPrice(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">MRP (₹, Optional)</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          className="form-input"
                          placeholder="1000"
                          value={vacMrp}
                          onChange={(e) => setVacMrp(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Dose Info</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Single Dose / Booster"
                          value={vacDoseInfo}
                          onChange={(e) => setVacDoseInfo(e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Recommended Age Group</span>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. Adults & Seniors (18+)"
                          value={vacAgeGroup}
                          onChange={(e) => setVacAgeGroup(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Supervising Doctor (Optional)</span>
                        <select
                          className="form-input"
                          value={vacDoctorId}
                          onChange={(e) => setVacDoctorId(e.target.value)}
                        >
                          <option value="">No specific supervising doctor</option>
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName} ({d.specialty})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="auth-two-col">
                      <label className="field-group">
                        <span className="field-label">Preparation Instructions</span>
                        <input
                          type="text"
                          className="form-input"
                          value={vacPrep}
                          onChange={(e) => setVacPrep(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Vaccine Photo (Optional)</span>
                        <input
                          key={vacFileKey}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/svg+xml"
                          className="form-input"
                          onChange={(e) => setVacImageFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Vaccine Details / Notes (Optional)</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Cold-chain stored vaccine, annual protection, etc."
                        value={vacDesc}
                        onChange={(e) => setVacDesc(e.target.value)}
                      />
                    </label>

                    <label className="admin-checkbox-row">
                      <input
                        type="checkbox"
                        checked={vacActive}
                        onChange={(e) => setVacActive(e.target.checked)}
                      />
                      <span>Visible on customer Vaccination page (Active)</span>
                    </label>

                    <div className="services-cta-group">
                      <button type="submit" className="btn btn--primary" disabled={savingVac}>
                        <Syringe size={17} aria-hidden="true" />
                        <span>
                          {savingVac
                            ? 'Saving Vaccination...'
                            : editingVacId
                              ? 'Update Vaccination Service'
                              : 'Add Vaccination Service'}
                        </span>
                      </button>
                      {editingVacId && (
                        <button
                          type="button"
                          className="btn btn--secondary"
                          onClick={resetVacForm}
                        >
                          <X size={16} aria-hidden="true" />
                          <span>Cancel Edit</span>
                        </button>
                      )}
                    </div>
                  </form>

                  <hr className="admin-section-divider" />

                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Step 2: Add Daily Vaccination Time Slots</h2>
                      <p className="benefit-card__desc">
                        Booked immunization slots lock automatically once reserved by a patient.
                      </p>
                    </div>
                    <span className="card-pill-tag">Daily Immunization Schedule</span>
                  </div>

                  <form className="auth-form" onSubmit={handleAddVacSlots}>
                    <div className="admin-three-col">
                      <label className="field-group">
                        <span className="field-label">Select Vaccine</span>
                        <select
                          className="form-input"
                          value={vacSlotServiceId}
                          onChange={(e) => setVacSlotServiceId(e.target.value)}
                          required
                        >
                          {(vacOptions.length > 0 ? vacOptions : vacServices).length === 0 ? (
                            <option value="">Add a vaccination service first</option>
                          ) : (
                            (vacOptions.length > 0 ? vacOptions : vacServices).map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}{s.priceInr !== undefined ? ` (₹${s.priceInr})` : ''}
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Supervising Doctor (Optional)</span>
                        <select
                          className="form-input"
                          value={vacSlotDoctorId}
                          onChange={(e) => setVacSlotDoctorId(e.target.value)}
                        >
                          <option value="">Default / Any</option>
                          {(doctorOptions.length > 0 ? doctorOptions : doctors).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field-group">
                        <span className="field-label">Available Date</span>
                        <input
                          type="date"
                          className="form-input"
                          value={vacSlotDate}
                          onChange={(e) => setVacSlotDate(e.target.value)}
                          required
                        />
                      </label>
                    </div>

                    <div>
                      <span className="field-label" style={{ display: 'block', marginBottom: '6px' }}>
                        Select Vaccination Time Slots for {vacSlotDate}
                      </span>
                      <div className="checkout-distance-pills">
                        {VACCINATION_SLOT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`policy-pill-link ${
                              vacSlotSelectedTimes.includes(preset)
                                ? 'policy-pill-link--active'
                                : ''
                            }`}
                            onClick={() => toggleVacPreset(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="field-group">
                      <span className="field-label">Or Custom Time Slot (Optional)</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 07:00 PM - 07:30 PM"
                        value={vacSlotCustomTime}
                        onChange={(e) => setVacSlotCustomTime(e.target.value)}
                      />
                    </label>

                    <div>
                      <button
                        type="submit"
                        className="btn btn--accent"
                        disabled={savingVacSlots || vacServices.length === 0}
                      >
                        <CalendarPlus size={17} aria-hidden="true" />
                        <span>
                          {savingVacSlots ? 'Saving Slots...' : 'Publish Vaccination Slots'}
                        </span>
                      </button>
                    </div>
                  </form>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Manage Vaccination Services ({getMeta('vaccination').loaded ? getMeta('vaccination').total : counts.vaccinationServices})
                    </h3>
                    {vacServices.length === 0 ? (
                      <p className="benefit-card__desc">No vaccination services added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {vacServices.map((item) => (
                          <div key={item.id} className="cart-item-row">
                            <div className="admin-row-with-thumb">
                              <img
                                src={item.imageUrl || '/images/products/medical-devices.svg'}
                                alt={item.name}
                                className="admin-item-thumb"
                                loading="lazy"
                                decoding="async"
                                onError={(e) => applySafeImageFallback(e, '/images/products/medical-devices.svg')}
                              />
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{item.name}</span>
                                  <span className="card-pill-tag">{item.category}</span>
                                  <span
                                    className={item.isActive !== false ? 'card-pill-tag' : 'admin-badge-dummy'}
                                  >
                                    {item.isActive !== false ? 'Active' : 'Paused'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">
                                  <strong>₹{item.priceInr}</strong> &bull; {item.ageGroup} &bull;{' '}
                                  {item.doseInfo}
                                </div>
                              </div>
                            </div>
                            <div className="services-cta-group">
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => startEditVacService(item)}
                              >
                                <Pencil size={14} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                disabled={togglingVacId === item.id}
                                onClick={() => handleToggleVacActive(item)}
                              >
                                {item.isActive !== false ? (
                                  <>
                                    <Pause size={14} aria-hidden="true" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play size={14} aria-hidden="true" />
                                    <span>Activate</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Delete ${item.name}`}
                                onClick={() => handleDeleteVacService(item)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={vacServices.length}
                      total={getMeta('vaccination').total || counts.vaccinationServices}
                      hasMore={getMeta('vaccination').hasMore}
                      loading={getMeta('vaccination').loading || getMeta('vaccination').loadingMore}
                      onLoadMore={() => loadResource('vaccination', { offset: vacServices.length, append: true })}
                      onRefresh={() => refreshResource('vaccination')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Daily Vaccination Slots ({getMeta('vaccination-slots').loaded ? getMeta('vaccination-slots').total : counts.vaccinationSlots})
                    </h3>
                    {vacSlots.length === 0 ? (
                      <p className="benefit-card__desc">No vaccination slots added yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {vacSlots.map((slot) => {
                          const s = vacServices.find((item) => item.id === slot.vaccinationServiceId);
                          return (
                            <div key={slot.id} className="cart-item-row">
                              <div>
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">
                                    {s?.name || 'Vaccination'} &bull; {slot.slotDate}
                                  </span>
                                  <span className={slot.isBooked ? 'admin-badge-dummy' : 'card-pill-tag'}>
                                    {slot.isBooked ? 'Booked (Blocked)' : 'Available'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">{slot.slotTime}</div>
                              </div>
                              {!slot.isBooked && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Delete vaccination slot ${slot.slotTime}`}
                                  onClick={() => handleDeleteVacSlot(slot.id)}
                                >
                                  <Trash2 size={16} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={vacSlots.length}
                      total={getMeta('vaccination-slots').total || counts.vaccinationSlots}
                      hasMore={getMeta('vaccination-slots').hasMore}
                      loading={getMeta('vaccination-slots').loading || getMeta('vaccination-slots').loadingMore}
                      onLoadMore={() => loadResource('vaccination-slots', { offset: vacSlots.length, append: true })}
                      onRefresh={() => refreshResource('vaccination-slots')}
                    />
                  </div>

                  <div className="admin-list-section">
                    <h3 className="tip-row-card__title">
                      Vaccination Bookings ({getMeta('vaccination-bookings').loaded ? getMeta('vaccination-bookings').total : counts.vaccinationBookings})
                    </h3>
                    {vacBookings.length === 0 ? (
                      <p className="benefit-card__desc">No vaccination bookings yet.</p>
                    ) : (
                      <div className="admin-item-list">
                        {vacBookings.map((b) => (
                          <div key={b.id} className="cart-item-row">
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{b.bookingNumber}</span>
                                <span className="card-pill-tag">{b.bookingStatus}</span>
                                <span className="card-pill-tag">{b.paymentStatus}</span>
                                <span className="card-pill-tag">
                                  {b.visitMode === 'home_visit'
                                    ? `Home Visit (${b.distanceKm} km)`
                                    : 'In-Clinic'}
                                </span>
                              </div>
                              <div className="tip-row-card__desc">
                                {b.patientName} ({b.patientPhone}) &bull; {b.serviceName} &bull;{' '}
                                {b.slotDate} {b.slotTime} &bull; <strong>₹{b.totalInr}</strong>
                                {b.visitMode === 'home_visit' && b.addressLine ? ` • ${b.addressLine}` : ''}
                              </div>
                            </div>
                            <div className="services-cta-group">
                              <select
                                className="form-input"
                                aria-label={`Update booking status for ${b.bookingNumber}`}
                                disabled={savingVacBookingId === b.id}
                                value={b.bookingStatus}
                                onChange={(e) => handleVacBookingStatusChange(b, e.target.value)}
                              >
                                <option value="confirmed">Confirmed</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={vacBookings.length}
                      total={getMeta('vaccination-bookings').total || counts.vaccinationBookings}
                      hasMore={getMeta('vaccination-bookings').hasMore}
                      loading={getMeta('vaccination-bookings').loading || getMeta('vaccination-bookings').loadingMore}
                      onLoadMore={() => loadResource('vaccination-bookings', { offset: vacBookings.length, append: true })}
                      onRefresh={() => refreshResource('vaccination-bookings')}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'prescriptions' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Customer Prescriptions (Rx)</h2>
                      <p className="benefit-card__desc">
                        Inspect uploaded prescription images, verify medicines, quote billing, and
                        update fulfillment status.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => refreshResource('prescriptions')}
                    >
                      Refresh
                    </button>
                  </div>

                  <div className="admin-list-toolbar">
                    <span className="load-more-meta">
                      Showing {prescriptions.length} of{' '}
                      {getMeta('prescriptions').loaded ? getMeta('prescriptions').total : counts.prescriptions}
                    </span>
                    <input
                      type="search"
                      className="form-input admin-search-input"
                      aria-label="Search prescriptions"
                      placeholder="Search ref, patient, phone..."
                      value={searchTerms.prescriptions || ''}
                      onChange={(e) => handleResourceSearchChange('prescriptions', e.target.value)}
                    />
                  </div>

                  {!loadingOverview && supabaseStatus && !supabaseStatus.prescriptionsTablesReady && (
                    <div className="demo-notice">
                      Prescription storage tables are not initialized yet. Contact your site
                      administrator to run the latest database setup script.
                    </div>
                  )}

                  {prescriptions.length === 0 ? (
                    <p className="benefit-card__desc">
                      No customer prescriptions have been uploaded yet.
                    </p>
                  ) : (
                    <div className="admin-item-list">
                      {prescriptions.map((rx) => {
                        const draft = rxEdits[rx.id] || {
                          status: rx.status,
                          quotedTotalInr: rx.quotedTotalInr ?? '',
                          adminNotes: rx.adminNotes || '',
                        };
                        const imgSrc = `/api/admin/prescriptions/${encodeURIComponent(rx.id)}/image`;
                        return (
                          <div key={rx.id} className="card admin-rx-card">
                            <div className="admin-rx-card__top">
                              <button
                                type="button"
                                className="admin-rx-thumb-btn"
                                onClick={() => setPreviewRx(rx)}
                                aria-label={`View full prescription ${rx.referenceNumber}`}
                              >
                                <img
                                  src={imgSrc}
                                  alt={`Prescription ${rx.referenceNumber}`}
                                  className="admin-rx-thumb-img"
                                  loading="lazy"
                                  decoding="async"
                                />
                              </button>

                              <div className="admin-rx-card__meta">
                                <div className="admin-item-row__title">
                                  <span className="tip-row-card__title">{rx.referenceNumber}</span>
                                  <span className="card-pill-tag">{rx.status}</span>
                                  <span className="card-pill-tag">
                                    {rx.fulfillmentType === 'delivery'
                                      ? `Satanpur (${rx.distanceKm} km)`
                                      : 'Store Pickup'}
                                  </span>
                                </div>
                                <div className="tip-row-card__desc">
                                  <strong>{rx.patientName}</strong> ({rx.patientPhone})
                                  {rx.patientEmail ? ` • ${rx.patientEmail}` : ''}
                                </div>
                                {rx.addressLine && (
                                  <div className="benefit-card__desc">Address: {rx.addressLine}</div>
                                )}
                                {rx.notes && (
                                  <div className="benefit-card__desc">
                                    Customer Notes: {rx.notes}
                                  </div>
                                )}
                                <div className="services-cta-group" style={{ marginTop: '6px' }}>
                                  <button
                                    type="button"
                                    className="btn btn--secondary btn--sm"
                                    onClick={() => setPreviewRx(rx)}
                                  >
                                    <ExternalLink size={14} aria-hidden="true" />
                                    <span>View Full Prescription</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    aria-label={`Delete prescription ${rx.referenceNumber}`}
                                    onClick={() => handleDeletePrescription(rx)}
                                  >
                                    <Trash2 size={16} aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="admin-three-col">
                              <label className="field-group">
                                <span className="field-label">Review Status</span>
                                <select
                                  className="form-input"
                                  value={draft.status}
                                  onChange={(e) =>
                                    setRxEdits((prev) => ({
                                      ...prev,
                                      [rx.id]: { ...draft, status: e.target.value },
                                    }))
                                  }
                                >
                                  {PRESCRIPTION_STATUSES.map((st) => (
                                    <option key={st.value} value={st.value}>
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="field-group">
                                <span className="field-label">Quoted Total (₹, Optional)</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  className="form-input"
                                  placeholder="e.g. 420.00"
                                  value={draft.quotedTotalInr}
                                  onChange={(e) =>
                                    setRxEdits((prev) => ({
                                      ...prev,
                                      [rx.id]: { ...draft, quotedTotalInr: e.target.value },
                                    }))
                                  }
                                />
                              </label>

                              <label className="field-group">
                                <span className="field-label">Pharmacist Note</span>
                                <input
                                  type="text"
                                  className="form-input"
                                  placeholder="Availability, substitutes, or pickup note"
                                  value={draft.adminNotes}
                                  onChange={(e) =>
                                    setRxEdits((prev) => ({
                                      ...prev,
                                      [rx.id]: { ...draft, adminNotes: e.target.value },
                                    }))
                                  }
                                />
                              </label>
                            </div>

                            <div>
                              <button
                                type="button"
                                className="btn btn--primary btn--sm"
                                disabled={savingRxId === rx.id}
                                onClick={() => handleSavePrescriptionReview(rx)}
                              >
                                <CheckCircle2 size={15} aria-hidden="true" />
                                <span>
                                  {savingRxId === rx.id ? 'Saving...' : 'Save Pharmacist Review'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <AdminPaginationBar
                    shown={prescriptions.length}
                    total={getMeta('prescriptions').total || counts.prescriptions}
                    hasMore={getMeta('prescriptions').hasMore}
                    loading={getMeta('prescriptions').loading || getMeta('prescriptions').loadingMore}
                    onLoadMore={() =>
                      loadResource('prescriptions', {
                        offset: prescriptions.length,
                        append: true,
                        q: String(searchTerms.prescriptions || '').trim(),
                      })
                    }
                  />
                </div>
              )}

              {activeTab === 'orders' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Recent Storefront Orders</h2>
                      <p className="benefit-card__desc">
                        Store Pickup &amp; Satanpur Home Delivery orders. Assign delivery staff and
                        update delivery status.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => refreshResource('orders')}
                    >
                      Refresh
                    </button>
                  </div>

                  <div className="admin-list-toolbar">
                    <span className="load-more-meta">
                      Showing {orders.length} of{' '}
                      {getMeta('orders').loaded ? getMeta('orders').total : counts.orders}
                    </span>
                    <input
                      type="search"
                      className="form-input admin-search-input"
                      aria-label="Search orders"
                      placeholder="Search order #, customer, phone..."
                      value={searchTerms.orders || ''}
                      onChange={(e) => handleResourceSearchChange('orders', e.target.value)}
                    />
                  </div>

                  {orders.length === 0 ? (
                    <p className="benefit-card__desc">
                      No orders placed yet.
                    </p>
                  ) : (
                    <div className="admin-item-list">
                      {orders.map((order) => (
                        <div key={order.id} className="card admin-rx-card">
                          <div className="cart-item-row" style={{ border: 'none', padding: 0, background: 'transparent' }}>
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">{order.order_number}</span>
                                <span className="card-pill-tag">
                                  {order.fulfillment_type === 'pickup'
                                    ? 'Store Pickup'
                                    : `Satanpur (${order.distance_km} km)`}
                                </span>
                                <span className="card-pill-tag">
                                  {order.payment_method === 'razorpay' ||
                                  order.payment_method === 'upi_razorpay_mock'
                                    ? 'Razorpay'
                                    : 'Offline'}
                                </span>
                              </div>
                              <div className="tip-row-card__desc">
                                {order.customer_name} ({order.customer_phone}) &bull; Total:{' '}
                                <strong>₹{order.total_inr}</strong> (Delivery ₹
                                {order.delivery_fee_inr})
                                {order.payment_reference ? (
                                  <>
                                    {' '}
                                    &bull; Ref: <code>{order.payment_reference}</code>
                                  </>
                                ) : null}
                              </div>
                              {order.address_line && (
                                <div className="tip-row-card__desc">{order.address_line}</div>
                              )}
                              {order.assigned_delivery_email && (
                                <div className="benefit-card__desc">
                                  Assigned Rider: <strong>{order.assigned_delivery_name || order.assigned_delivery_email}</strong> ({order.assigned_delivery_email})
                                </div>
                              )}
                            </div>
                            <div className="qty-controls">
                              <span className="eyebrow-badge">
                                {order.order_status === 'completed' ? 'done' : order.order_status || order.payment_status}
                              </span>
                              {order.fulfillment_type === 'delivery' &&
                                order.order_status !== 'completed' &&
                                order.order_status !== 'cancelled' &&
                                Boolean(order.dispatch_qr_token) && (
                                  <button
                                    type="button"
                                    className="btn btn--secondary btn--sm"
                                    onClick={() =>
                                      setOpenQrOrderId((prev) =>
                                        prev === order.id ? '' : order.id
                                      )
                                    }
                                  >
                                    <QrCode size={14} aria-hidden="true" />
                                    <span>
                                      {openQrOrderId === order.id ? 'Hide Pickup QR' : 'Pickup QR'}
                                    </span>
                                  </button>
                                )}
                            </div>
                          </div>

                          {order.fulfillment_type === 'delivery' && (
                            <>
                              <div className="auth-two-col">
                                <label className="field-group">
                                  <span className="field-label">Assign Delivery Partner</span>
                                  <select
                                    className="form-input"
                                    disabled={savingOrderId === order.id}
                                    value={order.assigned_delivery_email || ''}
                                    onChange={(e) => {
                                      const pickedEmail = e.target.value;
                                      const matchedReg = registeredUsers.find(
                                        (u) =>
                                          u.email.toLowerCase() === pickedEmail.toLowerCase()
                                      );
                                      const currentStatus = order.order_status || 'placed';
                                      const nextStatus = pickedEmail
                                        ? ['completed', 'cancelled'].includes(currentStatus)
                                          ? currentStatus
                                          : 'out_for_delivery'
                                        : currentStatus === 'out_for_delivery'
                                          ? 'confirmed'
                                          : currentStatus;
                                      handleOrderDeliveryUpdate(
                                        order,
                                        nextStatus,
                                        pickedEmail,
                                        matchedReg?.id || ''
                                      );
                                    }}
                                  >
                                    <option value="">Any Active Delivery Partner</option>
                                    {deliveryStaff
                                      .filter((s) => s.isActive && s.canScanQr)
                                      .map((s) => (
                                        <option key={`staff-${s.id}`} value={s.email}>
                                          {s.fullName} {s.phone ? `(${s.phone})` : `(${s.email})`}
                                        </option>
                                      ))}
                                    {registeredUsers
                                      .filter(
                                        (u) =>
                                          !deliveryStaff.some(
                                            (s) =>
                                              s.isActive &&
                                              s.canScanQr &&
                                              s.email.toLowerCase() === u.email.toLowerCase()
                                          )
                                      )
                                      .map((u) => (
                                        <option key={`user-${u.id}`} value={u.email}>
                                          {u.fullName} (Auto-enable Partner)
                                        </option>
                                      ))}
                                  </select>
                                </label>

                                <label className="field-group">
                                  <span className="field-label">Order Status</span>
                                  <select
                                    className="form-input"
                                    disabled={savingOrderId === order.id}
                                    value={order.order_status || 'placed'}
                                    onChange={(e) =>
                                      handleOrderDeliveryUpdate(
                                        order,
                                        e.target.value,
                                        order.assigned_delivery_email || ''
                                      )
                                    }
                                  >
                                    {ORDER_STATUS_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              </div>

                              {openQrOrderId === order.id &&
                                order.order_status !== 'completed' &&
                                order.order_status !== 'cancelled' &&
                                Boolean(order.dispatch_qr_token) && (
                                  <QrPassCard
                                    kind="order"
                                    refNumber={order.order_number}
                                    customerName={order.customer_name}
                                    qrToken={order.dispatch_qr_token || ''}
                                    qrVerifyUrl={order.dispatch_qr_url || ''}
                                    stage="dispatch"
                                    title="Delivery Partner Pickup QR"
                                    subtitle="Delivery partner scans this QR at pharmacy dispatch to put the order in their bag and mark it Out for Delivery."
                                  />
                                )}
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <AdminPaginationBar
                    shown={orders.length}
                    total={getMeta('orders').total || counts.orders}
                    hasMore={getMeta('orders').hasMore}
                    loading={getMeta('orders').loading || getMeta('orders').loadingMore}
                    onLoadMore={() =>
                      loadResource('orders', {
                        offset: orders.length,
                        append: true,
                        q: String(searchTerms.orders || '').trim(),
                      })
                    }
                  />
                </div>
              )}

              {activeTab === 'delivery-staff' && (
                <div className="auth-form">
                  <div className="auth-row-between">
                    <div>
                      <h2 className="auth-card__title">Delivery Partners</h2>
                      <p className="benefit-card__desc">
                        Assign registered users here as active Delivery Partners so they can collect
                        orders by scanning the Pickup QR or receiving direct assignments, and mark
                        Satanpur deliveries complete by scanning the customer&apos;s QR pass.
                      </p>
                    </div>
                    <span className="card-pill-tag">Role-Based Access</span>
                  </div>

                  {!loadingOverview && supabaseStatus && !supabaseStatus.deliveryStaffTablesReady && (
                    <div className="demo-notice">
                      Delivery staff table is not initialized yet. Contact your site administrator
                      to run the latest database setup script.
                    </div>
                  )}

                  <form className="auth-form" onSubmit={handleAssignDeliveryStaff}>
                    {registeredUsers.length > 0 && (
                      <label className="field-group">
                        <span className="field-label">
                          Pick Registered User by Name ({registeredUsers.length})
                        </span>
                        <select
                          className="form-input"
                          value={selectedUserId}
                          onChange={(e) => handlePickRegisteredUser(e.target.value)}
                        >
                          <option value="">Select partner name...</option>
                          {registeredUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.fullName} ({u.phone || u.email})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {staffName && staffEmail && (
                      <div className="benefit-card">
                        <strong>{staffName}</strong> &mdash; {staffEmail}
                        {staffPhone ? ` (${staffPhone})` : ''}
                      </div>
                    )}

                    <div className="hero-cta-group">
                      <button
                        type="submit"
                        className="btn btn--primary"
                        disabled={savingStaff || (!staffEmail && !selectedUserId)}
                      >
                        <UserCheck size={17} aria-hidden="true" />
                        <span>
                          {savingStaff ? 'Assigning Partner...' : 'Assign as Delivery Partner'}
                        </span>
                      </button>
                    </div>

                    <details
                      className="benefit-card"
                      {...(registeredUsers.length === 0 ? { open: true } : {})}
                    >
                      <summary className="field-label">
                        Or enter / customize partner details manually
                      </summary>
                      <div className="auth-form" style={{ marginTop: 'var(--space-sm)' }}>
                        <div className="auth-two-col">
                          <label className="field-group">
                            <span className="field-label">User Email</span>
                            <input
                              type="email"
                              className="form-input"
                              placeholder="staff@example.com"
                              value={staffEmail}
                              onChange={(e) => setStaffEmail(e.target.value)}
                              required
                            />
                          </label>

                          <label className="field-group">
                            <span className="field-label">Full Name</span>
                            <input
                              type="text"
                              className="form-input"
                              placeholder="Delivery Partner Name"
                              value={staffName}
                              onChange={(e) => setStaffName(e.target.value)}
                            />
                          </label>
                        </div>

                        <div className="auth-two-col">
                          <label className="field-group">
                            <span className="field-label">Phone (Optional)</span>
                            <input
                              type="tel"
                              className="form-input"
                              placeholder="+91 98XXXXXXXX"
                              value={staffPhone}
                              onChange={(e) => setStaffPhone(e.target.value)}
                            />
                          </label>

                          <label className="field-group">
                            <span className="field-label">Assigned Role</span>
                            <select
                              className="form-input"
                              value={staffRole}
                              onChange={(e) => setStaffRole(e.target.value)}
                            >
                              <option value="delivery_partner">Delivery Partner</option>
                              <option value="clinic_staff">Clinic / Lab Staff</option>
                              <option value="manager">Store Manager</option>
                            </select>
                          </label>
                        </div>

                        <label className="field-group">
                          <span className="field-label">Assignment Notes (Optional)</span>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. Satanpur East Ward morning route"
                            value={staffNotes}
                            onChange={(e) => setStaffNotes(e.target.value)}
                          />
                        </label>
                      </div>
                    </details>
                  </form>

                  <div className="admin-list-section">
                    <div className="admin-list-toolbar">
                      <h3 className="tip-row-card__title">
                        Assigned Delivery Partners ({getMeta('delivery-staff').loaded ? getMeta('delivery-staff').total : counts.deliveryStaff})
                      </h3>
                      <input
                        type="search"
                        className="form-input admin-search-input"
                        aria-label="Search delivery partners"
                        placeholder="Search partner name or email..."
                        value={searchTerms['delivery-staff'] || ''}
                        onChange={(e) => handleResourceSearchChange('delivery-staff', e.target.value)}
                      />
                    </div>
                    {deliveryStaff.length === 0 ? (
                      <p className="benefit-card__desc">
                        No partners assigned yet. Assign a registered user above so they can handle
                        Satanpur deliveries.
                      </p>
                    ) : (
                      <div className="admin-item-list">
                        {deliveryStaff.map((staff) => (
                          <div key={staff.id} className="cart-item-row">
                            <div>
                              <div className="admin-item-row__title">
                                <span className="tip-row-card__title">
                                  {staff.fullName || staff.email}
                                </span>
                                <span className="card-pill-tag">{staff.role}</span>
                                <span
                                  className={
                                    staff.isActive && staff.canScanQr
                                      ? 'eyebrow-badge'
                                      : 'admin-badge-dummy'
                                  }
                                >
                                  {staff.isActive && staff.canScanQr ? 'QR Enabled' : 'Paused'}
                                </span>
                              </div>
                              <div className="tip-row-card__desc">
                                {staff.email}
                                {staff.phone ? ` • ${staff.phone}` : ''}
                                {staff.notes ? ` • ${staff.notes}` : ''}
                              </div>
                            </div>
                            <div className="qty-controls">
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => handleToggleStaffActive(staff)}
                              >
                                {staff.isActive ? 'Pause' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Remove ${staff.email}`}
                                onClick={() => handleDeleteStaff(staff)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <AdminPaginationBar
                      shown={deliveryStaff.length}
                      total={getMeta('delivery-staff').total || counts.deliveryStaff}
                      hasMore={getMeta('delivery-staff').hasMore}
                      loading={getMeta('delivery-staff').loading || getMeta('delivery-staff').loadingMore}
                      onLoadMore={() =>
                        loadResource('delivery-staff', {
                          offset: deliveryStaff.length,
                          append: true,
                          q: String(searchTerms['delivery-staff'] || '').trim(),
                        })
                      }
                      onRefresh={() => refreshResource('delivery-staff')}
                    />
                  </div>
                </div>
              )}

              {previewRx && (
                <div
                  className="overlay-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Prescription ${previewRx.referenceNumber}`}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setPreviewRx(null);
                  }}
                >
                  <div className="modal-panel">
                    <div className="modal-header">
                      <h3 className="modal-title">
                        {previewRx.referenceNumber} &mdash; {previewRx.patientName}
                      </h3>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Close prescription preview"
                        onClick={() => setPreviewRx(null)}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    <img
                      src={`/api/admin/prescriptions/${encodeURIComponent(previewRx.id)}/image`}
                      alt={`Full prescription ${previewRx.referenceNumber}`}
                      className="admin-rx-full-img"
                    />
                    <div className="cart-summary-box">
                      <div className="tip-row-card__desc">
                        Phone: <strong>{previewRx.patientPhone}</strong> &bull; Mode:{' '}
                        <strong>
                          {previewRx.fulfillmentType === 'delivery'
                            ? `Satanpur Delivery (${previewRx.distanceKm} km)`
                            : 'Store Pickup'}
                        </strong>
                      </div>
                      {previewRx.addressLine && (
                        <div className="benefit-card__desc">{previewRx.addressLine}</div>
                      )}
                      {previewRx.notes && (
                        <div className="benefit-card__desc">Notes: {previewRx.notes}</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
