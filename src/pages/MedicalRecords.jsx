import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import CustomSelect from './CustomSelect';
import CalendarDay from './CalendarDay';
import { unlockAudio, playCardBeep, rAFThrottle, formatDate, formatDateTime, formatStatNumber, getDynamicTextSize, parsePatientName, getPatientFullName, generateNextHN, getAgeString, getPatientId, useModal, useSwipeDown, getPatientLastVisitStr, formatCurPrint, bahtTextPrint, globalGenerateInformedConsentHtml, globalGenerateRecordHtml, globalGenerateOpdHtml, globalGenerateMedicalCertificateHtml, globalGenerateReceiptHtml, getEffectiveApptStatus, getEffectiveApptDatetimeStr, getEffectiveApptIsoDate, parseThaiDateToISO, parseAnyDate, isSameDay, formatFinTime, formatFinCurrency, getFinDynamicTextClass, buildRecordPrintUrl, openExternalPrint, cachePrintPayload, sanitizeStaffForPrint } from '../global/helpers';
import { 
  LayoutDashboard, Users, CalendarRange, Calculator, 
  Package, BarChart3, Settings, Building2, Search, 
  Plus, X, CheckCircle2, AlertCircle, MapPin, Phone,
  Clock, Stethoscope, FileText, Pill, CreditCard, ShieldCheck, AlertOctagon,
  Pencil, Trash2, AlertTriangle, Calendar as CalendarIcon, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, ArrowUpDown, Loader2,
  User, Briefcase, Table as TableIcon, CalendarDays, LayoutList, List, Truck,
  ShoppingCart, Tag, Minus, Banknote, QrCode, Receipt, ScanText, Camera, Upload, History, Activity,
  TrendingUp, TrendingDown, Download, Filter, Printer, ShoppingBag, XCircle,
  UserCog, BadgeCheck, Wallet, CalendarClock, DollarSign, Award, CalendarX2, HeartPulse, UserPlus, Mail, CheckSquare, Volume2, Megaphone, Link, ExternalLink, LogOut,
  Lock, Home, Save, UserCheck, Key, RotateCcw, Crown, Ticket, Sparkles, Eye, Copy
} from 'lucide-react';
import { theme } from '../global/theme';
import { supabase } from '../lib/supabase';
import { subscribeStoreUpdates } from '../lib/offlineStore';
import { dispatchClinicNotification } from '../lib/notificationHub';
import { isPatientVipActive, getPatientVipStatus, calculateVipExpiry } from '../utils/couponHelpers';
import IdCardScannerModal from '../components/IdCardScannerModal';
import PatientVirtualList from '../components/PatientVirtualList';
import usePatientPagination from '../hooks/usePatientPagination';

const formatCitizenId = (id) => {
  if (!id) return '-';
  const digits = String(id).replace(/\D/g, '');
  if (digits.length === 13) {
    return `${digits[0]}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits[12]}`;
  }
  return id;
};

const MedicalRecords = ({ patientsData, setPatientsData, patientCoursesData = [], setPatientCoursesData, couponsData = [], setCouponsData, currentBranch, branchesData = [], staffData = [], callAppScript, showToast, isGlobalLoading, posProducts = [], showGlobalAlert, globalAlert, setPdpaQrModal, currentUser, fetchPatientTreatments, fetchPatientsPaginated, fetchPatientStats, integrationTokens = {}, targetRecordKey = null, viewStateRef, onQueryChange }) => {
  // --- 1. State Declarations ---
  const { search, setSearch, sortConfig, setSortConfig, listedPatients, hasMore,
    totalCount: totalServerPatients, isServerSearching, isLoadingMore, pageError,
    loadMore, retry, includePatient, queryKey } = usePatientPagination({
      patientsData, setPatientsData, fetchPatientsPaginated, isGlobalLoading, viewStateRef, onQueryChange
    });
  const listCacheKey = JSON.stringify([queryKey, currentBranch]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isReadingCard, setIsReadingCard] = useState(false);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [smartCardInspectData, setSmartCardInspectData] = useState(null);
  const [showCardInspectModal, setShowCardInspectModal] = useState(false);
  const autoCardInsertedRef = useRef(false);
  const isAutoReadingRef = useRef(false);

  const handleDownloadApk = async (e, filename = 'AnpingClinic.apk') => {
    if (e) e.preventDefault();
    try {
      showToast(`กำลังดาวน์โหลด ${filename}...`, 'info');
      const res = await fetch(`/${filename}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const apkBlob = new Blob([blob], { type: 'application/vnd.android.package-archive' });
      const downloadUrl = window.URL.createObjectURL(apkBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 5000);
      showToast('ดาวน์โหลดเสร็จสมบูรณ์ กรุณากดติดตั้งไฟล์ APK', 'success');
    } catch (err) {
      console.warn('Fallback direct download', err);
      window.location.href = `/${filename}`;
    }
  };
  const [processingPdpaHn, setProcessingPdpaHn] = useState(null);
  const medModal = useModal();
  const [editingId, setEditingId] = useState(null);
  const [isViewMode, setIsViewMode] = useState(false);
  const [serverStats, setServerStats] = useState(null);

  // --- States สำหรับระบบสแกนบัตร ปชช. ---
  const scannerModal = useModal();
  const isScannerOpen = scannerModal.isOpen && !scannerModal.isClosing;
  const setIsScannerOpen = scannerModal.setIsOpen;
  const [isScanning, setIsScanning] = useState(false);
  const videoRef = React.useRef(null);

  const [showPrefixDropdown, setShowPrefixDropdown] = useState(false); // State ควบคุม Dropdown คำนำหน้า
  const [showDoctorSuggest, setShowDoctorSuggest] = useState(false); // State ควบคุม Dropdown ค้นหาแพทย์

  // --- [NEW] State สำหรับระบบจดจำแพทย์ที่เลือกล่าสุด (Recent Doctors) ---
  const [recentDoctors, setRecentDoctors] = useState(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem('clinic_recent_doctors');
        if (saved) return JSON.parse(saved);
    }
    return [];
  });

  // บันทึก Recent Doctors ลง Local Storage เมื่อมีการเปลี่ยนแปลง
  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('clinic_recent_doctors', JSON.stringify(recentDoctors));
    }
  }, [recentDoctors]);

  // --- [NEW] State สำหรับระบบจดจำการรักษาล่าสุด (Recent Treatments) ---
  const [recentTreatments, setRecentTreatments] = useState(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const saved = localStorage.getItem('clinic_recent_treatments');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return parsed.map(item => typeof item === 'string' ? item : (item?.name || String(item || ''))).filter(Boolean);
          }
        }
      } catch (e) {}
    }
    return [];
  });

  // บันทึก Recent Treatments ลง Local Storage เมื่อมีการเปลี่ยนแปลง
  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('clinic_recent_treatments', JSON.stringify(recentTreatments));
    }
  }, [recentTreatments]);

  // --- รายชื่อแพทย์ทั้งหมดสำหรับค้นหา/เลือกในใบ OPD ---
  const allDocs = useMemo(() => {
    const map = new Map();
    (staffData || []).forEach(s => {
      if (!s || !s.name) return;
      const isDoc = s.role === 'doctor' || s.category === 'doctor' || s.position?.includes('แพทย์') || s.employmentType === 'doctor';
      if (isDoc) {
        map.set(s.name.trim(), { id: s.id || s.name, name: s.name.trim() });
      }
    });

    // ถ้าผู้ใช้ปัจจุบันเป็นแพทย์ ให้ใส่ชื่อลงในรายการด้วยเสมอ
    if (currentUser?.name && (currentUser.role === 'doctor' || currentUser.category === 'doctor' || currentUser.position?.includes('แพทย์'))) {
      map.set(currentUser.name.trim(), { id: currentUser.id || currentUser.name, name: currentUser.name.trim() });
    }

    // Fallback: หากยังไม่ได้ระบุตำแหน่งแพทย์ในระบบ ให้แสดงรายชื่อพนักงานทั้งหมดเพื่อไม่ให้ dropdown ว่าง
    if (map.size === 0 && Array.isArray(staffData) && staffData.length > 0) {
      staffData.forEach(s => {
        if (s?.name) map.set(s.name.trim(), { id: s.id || s.name, name: s.name.trim() });
      });
    }

    return Array.from(map.values());
  }, [staffData, currentUser]);

  // ฟังก์ชันจัดการเมื่อเลือกแพทย์
  const handleSelectDoctor = (doctorName) => {
    setNewOpdRecord({...newOpdRecord, doctor: doctorName});
    setShowDoctorSuggest(false);
    
    // อัปเดตรายชื่อแพทย์ล่าสุด (เอาไปไว้บนสุด และจำกัดแค่ 3 ชื่อ)
    setRecentDoctors(prev => {
        const newRecents = [doctorName, ...prev.filter(name => name !== doctorName)].slice(0, 3);
        return newRecents;
    });
  };

  // ฟังก์ชันจัดการเมื่อเลือกการรักษา
  const handleSelectTreatment = (treatmentName, txIndex) => {
    const cleanName = typeof treatmentName === 'string' ? treatmentName : (treatmentName?.name || String(treatmentName || ''));
    const updatedTx = [...(newOpdRecord.tx || [])];
    updatedTx[txIndex] = cleanName;
    setNewOpdRecord({...newOpdRecord, tx: updatedTx, prescription: updatedTx});
    setOpenTxDropdownIndex(null);
    
    // อัปเดตรายการรักษาล่าสุด (เอาไปไว้บนสุด และจำกัดแค่ 5 ชื่อ)
    if (cleanName && cleanName.trim()) {
      setRecentTreatments(prev => {
        const list = Array.isArray(prev) ? prev : [];
        const cleanList = list.map(item => typeof item === 'string' ? item : (item?.name || String(item || ''))).filter(name => name !== cleanName && name.trim());
        return [cleanName, ...cleanList].slice(0, 5);
      });
    }
  };

  // --- จำลองระบบ Login User (ดึงจาก Auth Context ในระบบจริง) ---
  // ทดสอบระบบ: หากต้องการทดสอบว่าเป็นแพทย์ ให้เปลี่ยน role เป็น 'doctor', name: 'พญ. ใจดี'
  // currentUser ถูกส่งมาจาก props ในคอมโพเนนต์หลักแล้ว 

  const headerRef = React.useRef(null);
  const loadMoreRef = React.useRef(null);
  const filterRef = React.useRef(null); // --- [NEW] เพิ่ม Ref สำหรับ Filter เพื่อให้มันขยายตัวได้ ---

  // --- State สำหรับเก็บจำนวนประวัติการรักษาทั้งหมดจากตาราง treatments (อ่านจาก Cache ทันทีที่โหลดแอป) ---
  const [treatmentCounts, setTreatmentCounts] = useState(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const saved = localStorage.getItem('clinic_treatment_counts');
        if (saved) return JSON.parse(saved);
      } catch (e) {}
    }
    return {};
  });

  const fetchCounts = React.useCallback(async () => {
    try {
      if (callAppScript) {
        const res = await callAppScript('GET_TREATMENT_COUNTS', 'Treatments');
        if (res?.status === 'success' && res.data) {
          setTreatmentCounts(res.data);
        }
      }
    } catch (err) {
      console.error("Error fetching treatment counts:", err);
    }
  }, [callAppScript]);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts, patientsData]);

  const normalizeId = (str) => String(str || '').trim().toLowerCase().replace(/o/g, '0');

  const getPatientTreatmentCount = React.useCallback((patient) => {
    if (!patient) return 0;
    if (Array.isArray(patient.opdRecords)) {
      return patient.opdRecords.length;
    }
    if (patient.treatment_count !== undefined && patient.treatment_count !== null && patient.treatment_count !== '') {
      return Number(patient.treatment_count) || 0;
    }
    if (patient.treatmentCount !== undefined && patient.treatmentCount !== null && patient.treatmentCount !== '') {
      return Number(patient.treatmentCount) || 0;
    }

    const keysToTry = [
      patient.hn,
      patient.id,
      getPatientId(patient),
      patient.patient_id,
      patient.patientId
    ];

    for (const key of keysToTry) {
      if (!key || key === '-') continue;
      const strKey = String(key).trim();
      if (treatmentCounts[strKey] !== undefined) {
        return treatmentCounts[strKey];
      }
      const lowerKey = strKey.toLowerCase();
      if (treatmentCounts[lowerKey] !== undefined) {
        return treatmentCounts[lowerKey];
      }
      const normKey = normalizeId(strKey);
      if (treatmentCounts[normKey] !== undefined) {
        return treatmentCounts[normKey];
      }
    }
    return 0;
  }, [treatmentCounts]);

  useEffect(() => {
    if (fetchPatientStats) {
      fetchPatientStats().then(res => {
        if (res) {
          setServerStats(res);

        }
      }).catch(err => console.error(err));
    }
  }, [fetchPatientStats]);

  // --- 2. Derived State (Memos & Filtering) ---
  const stats = useMemo(() => {
    if (serverStats) {
      return {
        total: totalServerPatients !== null ? totalServerPatients : (serverStats.total || 0),
        male: serverStats.male || 0,
        female: serverStats.female || 0,
        totalTreatments: serverStats.totalTreatments || 0
      };
    }

    let total = totalServerPatients !== null ? totalServerPatients : patientsData.length;
    let male = 0;
    let female = 0;
    let totalTreatments = 0;

    patientsData.forEach(p => {
      if (p.gender === 'ชาย') male++;
      else if (p.gender === 'หญิง') female++;
      totalTreatments += getPatientTreatmentCount(p);
    });

    return { total, male, female, totalTreatments };
  }, [patientsData, totalServerPatients, serverStats, getPatientTreatmentCount]);

  const filteredPatients = useMemo(() => {
    if (!search || !search.trim()) return listedPatients;
    return listedPatients.filter(p => {
      const s = search.toLowerCase();
      const fn = String(p.first_name || p.firstName || '').toLowerCase();
      const ln = String(p.last_name || p.lastName || '').toLowerCase();
      const fullName = `${fn} ${ln}`.trim();
      const nick = String(p.nickname || p.nickName || '').toLowerCase();
      const hn = String(p.id || p.hn || '').toLowerCase();
      const idCard = String(p.idCard || p.id_card || '').toLowerCase();
      const phone = String(p.phone || p.phone1 || '').toLowerCase();
      return fullName.includes(s) || fn.includes(s) || ln.includes(s) || nick.includes(s) || hn.includes(s) || idCard.includes(s) || phone.includes(s);
    });
  }, [listedPatients, search]);

  const sortedPatients = useMemo(() => {
    let sortableItems = [...filteredPatients];
    if (sortConfig !== null) {
      sortableItems.sort((a, b) => {
        let aValue = a[sortConfig.key] || '', bValue = b[sortConfig.key] || '';
        if (sortConfig.key === 'id') {
            aValue = a.id || a.hn || '';
            bValue = b.id || b.hn || '';
        }
        if (sortConfig.key === 'age') {
            aValue = a.dob ? a.dob.split('/').reverse().join('') : '';
            bValue = b.dob ? b.dob.split('/').reverse().join('') : '';
        }
        if (sortConfig.key === 'lastVisit') {
            const getIsoDateStr = (p) => {
                const dt = p.opdRecords && p.opdRecords.length > 0 ? p.opdRecords[0].datetime : (p.lastVisit || '');
                if (!dt) return '';
                const parts = dt.split(' ')[0].split('/');
                return parts.length === 3 ? `${parts[2]}${parts[1]}${parts[0]}` : dt;
            };
            aValue = getIsoDateStr(a);
            bValue = getIsoDateStr(b);
        }
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortableItems;
  }, [filteredPatients, sortConfig]);

  // จัดการกล้องสแกนบัตรประชาชนผ่าน IdCardScannerModal (Full HD 1080p + Autofocus + Fullscreen)

  const initialFormState = {
    hn: '', prefix: '', firstName: '', lastName: '', nickname: '', dob: '', gender: '', idCard: '', nationality: 'ไทย', ethnicity: 'ไทย', religion: 'พุทธ', occupation: '',
    address: '', moo: '', road: '', subDistrict: '', district: '', province: '', zipcode: '', 
    curAddress: '', curMoo: '', curRoad: '', curSubDistrict: '', curDistrict: '', curProvince: '', curZipcode: '', 
    phones: [''], emName: '', emRelation: '', emPhone: '', emAddress: '', 
    bloodGroup: '', chiefComplaint: '', allergies: '', underlyingDisease: '', createdAt: '', opdRecords: [],
    courses: [],
    isVip: false, vipStartDate: '', vipExpireDate: '', vipTier: 'VIP', vipNotes: ''
  };
  
  const [formData, setFormData] = useState(initialFormState);
  
  const initialOpdState = { datetime: '', doctor: '', branchId: '', temp: '', pulse: '', bp: '', weight: '', height: '', cc: '', dx: '', tx: [''], advice: '', note: '' };
  
  const getSortedOpdRecords = (records = []) => {
    if (!Array.isArray(records) || records.length === 0) return [];
    return [...records].sort((a, b) => {
      const parseDateVal = (item) => {
        const str = item?.datetime || `${item?.date || ''} ${item?.time || ''}`.trim();
        if (!str) return 0;
        if (str.includes('/')) {
          const parts = str.split(' ');
          const dateParts = parts[0].split('/');
          const timeStr = parts[1] || '00:00';
          if (dateParts.length === 3) {
            let day = parseInt(dateParts[0], 10);
            let month = parseInt(dateParts[1], 10) - 1;
            let year = parseInt(dateParts[2], 10);
            if (year > 2500) year -= 543;
            const [h, m] = timeStr.split(':').map(n => parseInt(n, 10) || 0);
            return new Date(year, month, day, h, m).getTime();
          }
        }
        const t = new Date(str).getTime();
        return isNaN(t) ? 0 : t;
      };
      return parseDateVal(b) - parseDateVal(a);
    });
  };

  const [showOpdForm, setShowOpdForm] = useState(false);
  const [isClosingOpdForm, setIsClosingOpdForm] = useState(false);
  const [newOpdRecord, setNewOpdRecord] = useState(initialOpdState);
  const [editingOpdIndex, setEditingOpdIndex] = useState(null);
  const [openTxDropdownIndex, setOpenTxDropdownIndex] = useState(null); 

  // --- States และ Functions สำหรับจัดการคอร์สย้อนหลัง / แก้ไขจำนวนครั้ง ---
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  
  const getTodayThaiDateStr = () => {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear() + 543}`;
  };

  const getDefaultExpireThaiDateStr = (baseDateStr, addMonths = 12) => {
    let d = new Date();
    if (baseDateStr && baseDateStr.includes('/')) {
      const parts = baseDateStr.split('/');
      if (parts.length === 3) {
        let day = parseInt(parts[0], 10) || 1;
        let month = (parseInt(parts[1], 10) || 1) - 1;
        let year = parseInt(parts[2], 10) || (new Date().getFullYear() + 543);
        if (year > 2500) year -= 543;
        d = new Date(year, month, day);
      }
    } else if (baseDateStr) {
      const parsed = new Date(baseDateStr);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
    d.setMonth(d.getMonth() + addMonths);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 543}`;
  };

  const parseToThaiDateStr = (dateInput) => {
    if (!dateInput) return '';
    if (typeof dateInput === 'string' && dateInput.includes('/')) return dateInput;
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 543}`;
  };

  const parseThaiDateToIso = (thaiDateStr) => {
    if (!thaiDateStr) return new Date().toISOString();
    if (thaiDateStr.includes('/')) {
      const parts = thaiDateStr.split('/');
      if (parts.length === 3) {
        let d = parseInt(parts[0], 10) || 1;
        let m = (parseInt(parts[1], 10) || 1) - 1;
        let y = parseInt(parts[2], 10) || (new Date().getFullYear() + 543);
        if (y > 2500) y -= 543;
        return new Date(y, m, d, 12, 0, 0).toISOString();
      }
    }
    const d = new Date(thaiDateStr);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  };

  const parseThaiDateToIsoDateOnly = (thaiDateStr) => {
    if (!thaiDateStr) return null;
    if (thaiDateStr.includes('/')) {
      const parts = thaiDateStr.split('/');
      if (parts.length === 3) {
        let d = String(parseInt(parts[0], 10) || 1).padStart(2, '0');
        let m = String(parseInt(parts[1], 10) || 1).padStart(2, '0');
        let y = parseInt(parts[2], 10) || (new Date().getFullYear() + 543);
        if (y > 2500) y -= 543;
        return `${y}-${m}-${d}`;
      }
    }
    const d = new Date(thaiDateStr);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
    return null;
  };

  const [courseFormData, setCourseFormData] = useState({
    courseName: '',
    productId: '',
    totalSessions: 10,
    usedSessions: 0,
    remainingSessions: 10,
    price: 0,
    notes: '',
    isShareable: true,
    purchasedAt: getTodayThaiDateStr(),
    expireDate: getDefaultExpireThaiDateStr(getTodayThaiDateStr(), 12)
  });

  // States สำหรับปฏิทินของคอร์ส (Thai Buddhist Date Picker)
  const [showCourseCalendar, setShowCourseCalendar] = useState(false);
  const [courseCalTarget, setCourseCalTarget] = useState('purchasedAt'); // 'purchasedAt' | 'expireDate'
  const [courseCalDate, setCourseCalDate] = useState(new Date());
  const [courseCalView, setCourseCalView] = useState('days'); // 'days', 'months', 'years'
  const [courseYearPageStart, setCourseYearPageStart] = useState(() => Math.floor((new Date().getFullYear() + 543) / 12) * 12);
  const [isCourseCalendarClosing, setIsCourseCalendarClosing] = useState(false);
  const courseWrapperRef = React.useRef(null);
  const courseExpireWrapperRef = React.useRef(null);

  const openCourseCalendar = (target = 'purchasedAt') => {
    setCourseCalTarget(target);
    const dateVal = target === 'expireDate' ? courseFormData.expireDate : courseFormData.purchasedAt;
    if (dateVal?.length === 10) {
      const parts = dateVal.split('/');
      const y = parseInt(parts[2], 10) - 543;
      if (!isNaN(y)) setCourseCalDate(new Date(y, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10)));
      else setCourseCalDate(new Date());
    } else {
      setCourseCalDate(new Date());
    }
    setCourseCalView('days');
    setShowCourseCalendar(true);
  };

  const closeCourseCalendar = () => {
    setIsCourseCalendarClosing(true);
    setTimeout(() => {
      setShowCourseCalendar(false);
      setIsCourseCalendarClosing(false);
    }, 200);
  };

  const handleSelectCourseDate = (day) => {
    const formatted = `${String(day).padStart(2, '0')}/${String(courseCalDate.getMonth() + 1).padStart(2, '0')}/${courseCalDate.getFullYear() + 543}`;
    if (courseCalTarget === 'expireDate') {
      setCourseFormData(prev => ({
        ...prev,
        expireDate: formatted
      }));
    } else {
      setCourseFormData(prev => ({
        ...prev,
        purchasedAt: formatted
      }));
    }
    closeCourseCalendar();
  };

  const handlePurchasedAtInputChange = (e) => {
    if (e.nativeEvent && e.nativeEvent.inputType && e.nativeEvent.inputType.includes('delete')) {
      setCourseFormData({ ...courseFormData, purchasedAt: e.target.value });
      return;
    }
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 8) value = value.slice(0, 8);
    if (value.length > 4) value = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    else if (value.length > 2) value = `${value.slice(0, 2)}/${value.slice(2)}`;
    setCourseFormData({ ...courseFormData, purchasedAt: value });
  };

  const handleExpireDateInputChange = (e) => {
    if (e.nativeEvent && e.nativeEvent.inputType && e.nativeEvent.inputType.includes('delete')) {
      setCourseFormData({ ...courseFormData, expireDate: e.target.value });
      return;
    }
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 8) value = value.slice(0, 8);
    if (value.length > 4) value = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    else if (value.length > 2) value = `${value.slice(0, 2)}/${value.slice(2)}`;
    setCourseFormData({ ...courseFormData, expireDate: value });
  };

  const handleOpenAddCourse = () => {
    setEditingCourse(null);
    const today = getTodayThaiDateStr();
    setCourseFormData({
      courseName: '',
      productId: '',
      totalSessions: 10,
      usedSessions: 0,
      remainingSessions: 10,
      price: 0,
      notes: '',
      isShareable: true,
      purchasedAt: today,
      expireDate: getDefaultExpireThaiDateStr(today, 12) // ค่าเริ่มต้น 1 ปี
    });
    setIsCourseModalOpen(true);
  };

  const handleOpenEditCourse = (course) => {
    setEditingCourse(course);
    const total = Number(course.totalSessions ?? course.total_sessions) || 1;
    const used = Number(course.usedSessions ?? course.used_sessions) || 0;
    const rem = Number(course.remainingSessions ?? course.remaining_sessions) || 0;
    const rawDate = course.purchasedAt || course.purchased_at;
    const rawExpire = course.expireDate || course.expire_date;
    setCourseFormData({
      courseName: course.courseName || course.course_name || course.name || '',
      productId: course.productId || course.product_id || '',
      totalSessions: total,
      usedSessions: used,
      remainingSessions: rem,
      price: Number(course.price) || 0,
      notes: course.notes || '',
      isShareable: course.isShareable !== false && course.is_shareable !== false,
      purchasedAt: parseToThaiDateStr(rawDate) || getTodayThaiDateStr(),
      expireDate: rawExpire ? parseToThaiDateStr(rawExpire) : ''
    });
    setIsCourseModalOpen(true);
  };

  const handleSaveCourse = async (e) => {
    if (e) e.preventDefault();
    if (!courseFormData.courseName || !courseFormData.courseName.trim()) {
      showToast('กรุณาระบุชื่อคอร์ส', 'warning');
      return;
    }
    const patientId = formData.id || formData.hn || editingId;
    if (!patientId) {
      showToast('ไม่พบรหัสคนไข้', 'error');
      return;
    }

    const total = Math.max(1, Number(courseFormData.totalSessions) || 1);
    const used = Math.max(0, Number(courseFormData.usedSessions) || 0);
    const rem = Math.max(0, Number(courseFormData.remainingSessions) ?? (total - used));
    const courseId = editingCourse?.id || `CRS${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const patientName = `${formData.prefix || ''}${formData.firstName || ''} ${formData.lastName || ''}`.trim() || formData.name || editingCourse?.patientName || editingCourse?.patient_name || 'คนไข้';
    const isoPurchasedAt = parseThaiDateToIso(courseFormData.purchasedAt);
    const isoExpireDate = courseFormData.expireDate ? parseThaiDateToIsoDateOnly(courseFormData.expireDate) : null;
    const finalProductId = courseFormData.productId || editingCourse?.productId || editingCourse?.product_id || (posProducts.find(p => p.name === courseFormData.courseName)?.id) || 'cour_manual';

    const payload = {
      ...(editingCourse || {}),
      id: courseId,
      patientId: patientId,
      patient_id: patientId,
      patientName: patientName,
      patient_name: patientName,
      productId: finalProductId,
      product_id: finalProductId,
      courseName: courseFormData.courseName.trim(),
      course_name: courseFormData.courseName.trim(),
      totalSessions: total,
      total_sessions: total,
      usedSessions: used,
      used_sessions: used,
      remainingSessions: rem,
      remaining_sessions: rem,
      price: Number(courseFormData.price) || 0,
      notes: courseFormData.notes || '',
      branchId: formData.branchId || (currentBranch === 'all' ? 'b1' : currentBranch),
      branch_id: formData.branchId || (currentBranch === 'all' ? 'b1' : currentBranch),
      status: rem === 0 ? 'completed' : 'active',
      isShareable: Boolean(courseFormData.isShareable),
      is_shareable: Boolean(courseFormData.isShareable),
      purchasedAt: isoPurchasedAt || null,
      purchased_at: isoPurchasedAt || null,
      expireDate: isoExpireDate,
      expire_date: isoExpireDate,
      posTransactionId: editingCourse?.posTransactionId || editingCourse?.pos_transaction_id || null,
      pos_transaction_id: editingCourse?.pos_transaction_id || editingCourse?.posTransactionId || null,
      receiptNo: editingCourse?.receiptNo || editingCourse?.receipt_no || null,
      receipt_no: editingCourse?.receipt_no || editingCourse?.receiptNo || null,
      updated_at: new Date().toISOString()
    };
    if (payload.expireDate === '') payload.expireDate = null;
    if (payload.expire_date === '') payload.expire_date = null;
    if (payload.posTransactionId === '') payload.posTransactionId = null;
    if (payload.pos_transaction_id === '') payload.pos_transaction_id = null;
    if (payload.receiptNo === '') payload.receiptNo = null;
    if (payload.receipt_no === '') payload.receipt_no = null;

    try {
      await callAppScript('SAVE_DATA', 'PatientCourses', payload);
      
      // อัปเดต React State ให้แสดงผลทันที
      if (setPatientCoursesData) {
        setPatientCoursesData(prev => {
          const idx = prev.findIndex(c => c.id === courseId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], ...payload };
            return next;
          }
          return [payload, ...prev];
        });
      }

      setFormData(prev => {
        const existingCourses = prev.courses || [];
        const idx = existingCourses.findIndex(c => c.id === courseId);
        let nextCourses = [...existingCourses];
        if (idx >= 0) {
          nextCourses[idx] = { ...nextCourses[idx], ...payload };
        } else {
          nextCourses = [payload, ...nextCourses];
        }
        return { ...prev, courses: nextCourses };
      });

      setIsCourseModalOpen(false);
      showToast(editingCourse ? 'แก้ไขข้อมูลคอร์สสำเร็จ' : 'เพิ่มคอร์สใหม่สำเร็จ', 'success');
    } catch (err) {
      console.error('Save course error:', err);
      showToast(err?.message || 'เกิดข้อผิดพลาดในการบันทึกคอร์ส', 'error');
    }
  };

  const handleQuickUseSession = async (course) => {
    if (!course) return;
    const currentUsed = Number(course.usedSessions ?? course.used_sessions) || 0;
    const currentTotal = Number(course.totalSessions ?? course.total_sessions) || 1;
    const currentRem = Number(course.remainingSessions ?? course.remaining_sessions) ?? Math.max(0, currentTotal - currentUsed);
    
    if (currentRem <= 0) {
      showToast('คอร์สนี้ใช้ครบจำนวนครั้งแล้ว', 'warning');
      return;
    }

    const newUsed = currentUsed + 1;
    const newRem = Math.max(0, currentTotal - newUsed);
    const courseId = course.id;

    const payload = {
      ...course,
      totalSessions: currentTotal,
      total_sessions: currentTotal,
      usedSessions: newUsed,
      used_sessions: newUsed,
      remainingSessions: newRem,
      remaining_sessions: newRem,
      status: newRem === 0 ? 'completed' : 'active',
      updated_at: new Date().toISOString()
    };

    // เก็บ snapshot ข้อมูลเดิมไว้ rollback กรณี network error
    const prevCourseSnapshot = { ...course };

    // 1. Optimistic Update (อัปเดต State ทันที 0ms เพื่อให้ Animation 60fps+ ทำงานทันทีโดยไม่สะดุด)
    if (setPatientCoursesData) {
      setPatientCoursesData(prev => {
        const idx = prev.findIndex(c => c.id === courseId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], ...payload };
          return next;
        }
        return [payload, ...prev];
      });
    }

    setFormData(prev => {
      const existing = prev.courses || [];
      const idx = existing.findIndex(c => c.id === courseId);
      let nextCourses = [...existing];
      if (idx >= 0) {
        nextCourses[idx] = { ...nextCourses[idx], ...payload };
      } else {
        nextCourses = [payload, ...nextCourses];
      }
      return { ...prev, courses: nextCourses };
    });

    try {
      await callAppScript('SAVE_DATA', 'PatientCourses', payload);
      showToast(`บันทึกการใช้คอร์สสำเร็จ (คงเหลือ ${newRem} ครั้ง)`, 'success');

      // 📢 ยิงแจ้งเตือน LINE & Discord (Dual Broadcast)
      const pName = `${formData.firstName || ''} ${formData.lastName || ''}`.trim() || formData.name || 'คนไข้';
      const pHn = formData.hn || formData.id || '-';
      const cName = course.courseName || course.course_name || 'คอร์สการรักษา';
      dispatchClinicNotification({
        eventType: 'mr',
        settings: integrationTokens,
        title: '📁 มีการตัดรอบคอร์สคนไข้',
        message: `คนไข้ "${pName}" เข้าใช้บริการคอร์สเรียบร้อยแล้ว`,
        fields: [
          { name: '👤 คนไข้', value: `${pName} (HN: ${pHn})`, inline: true },
          { name: '🏷️ ชื่อคอร์ส', value: cName, inline: true },
          { name: '⚡ การใช้งาน', value: `ครั้งที่ ${newUsed}/${currentTotal} ครั้ง`, inline: true },
          { name: '🎯 จำนวนคงเหลือ', value: `${newRem} ครั้ง`, inline: true },
          { name: '📌 สถานะ', value: newRem === 0 ? 'จบคอร์สแล้ว' : 'ยังเหลือรอบ', inline: true },
          { name: '👩‍💼 ผู้ทำรายการ', value: currentUser?.name || 'เจ้าหน้าที่คลินิก', inline: true }
        ],
        rawPayload: {
          patientName: pName,
          hn: pHn,
          phone: formData.phone || formData.tel || '',
          courseName: cName,
          newUsed,
          currentTotal,
          newRem,
          status: newRem === 0 ? 'จบคอร์สแล้ว 🎉' : `คงเหลือ ${newRem} ครั้ง ⏳`,
          staff: currentUser?.name || 'เจ้าหน้าที่คลินิก',
          branch: currentBranch?.name || 'สาขาหลัก',
          date: new Date().toLocaleDateString('th-TH'),
          datetime: new Date().toISOString()
        },
        discordColor: 0xd97706,
        callAppScript
      }).catch((err) => console.error('[MR Notification Error]:', err));
    } catch (err) {
      console.error('Quick use course error:', err);
      // Rollback ข้อมูลเดิมกรณี error
      if (setPatientCoursesData) {
        setPatientCoursesData(prev => {
          const idx = prev.findIndex(c => c.id === courseId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], ...prevCourseSnapshot };
            return next;
          }
          return prev;
        });
      }
      setFormData(prev => {
        const existing = prev.courses || [];
        const idx = existing.findIndex(c => c.id === courseId);
        if (idx >= 0) {
          const nextCourses = [...existing];
          nextCourses[idx] = { ...nextCourses[idx], ...prevCourseSnapshot };
          return { ...prev, courses: nextCourses };
        }
        return prev;
      });
      showToast(err?.message || 'เกิดข้อผิดพลาดในการบันทึกคอร์ส', 'error');
    }
  };

  const handleDeleteCourse = async (courseId) => {
    if (!window.confirm('คุณแน่ใจหรือไม่ว่าต้องการลบคอร์สนี้?')) return;
    try {
      await callAppScript('DELETE_DATA', 'PatientCourses', { id: courseId });
      if (setPatientCoursesData) {
        setPatientCoursesData(prev => prev.filter(c => c.id !== courseId));
      }
      setFormData(prev => ({
        ...prev,
        courses: (prev.courses || []).filter(c => c.id !== courseId)
      }));
      showToast('ลบคอร์สเรียบร้อยแล้ว', 'success');
    } catch (err) {
      console.error(err);
      showToast('เกิดข้อผิดพลาดในการลบคอร์ส', 'error');
    }
  }; 

  const [showCalendar, setShowCalendar] = useState(false);
  const [calDate, setCalDate] = useState(new Date());
  const [calView, setCalView] = useState('days'); 
  const [yearPageStart, setYearPageStart] = useState(0);
  const [calendarPos, setCalendarPos] = useState({ top: 0, left: 0 });

  const [showOpdCalendar, setShowOpdCalendar] = useState(false);
  const [opdCalDate, setOpdCalDate] = useState(new Date());
  const [opdCalView, setOpdCalView] = useState('days');
  const [opdYearPageStart, setOpdYearPageStart] = useState(0);
  const [opdTime, setOpdTime] = useState({ h: '08', m: '00' });
  const [opdCalendarPos, setOpdCalendarPos] = useState({ top: 0, left: 0 });

  const [isModalClosing, setIsModalClosing] = useState(false);
  const [isCalendarClosing, setIsCalendarClosing] = useState(false);
  const [isOpdCalendarClosing, setIsOpdCalendarClosing] = useState(false);
      // Fix: Use refs instead of direct DOM manipulation
  const dobWrapperRef = React.useRef(null);
  const opdWrapperRef = React.useRef(null);
  const opdSectionRef = React.useRef(null);
  const opdFormSectionRef = React.useRef(null);

  const closeMedModal = () => { 
    if (showOpdForm) {
        showGlobalAlert({
            type: 'warning',
            title: 'ยืนยันการปิดหน้าต่าง',
            text: 'คุณมีประวัติการรักษาที่กำลังเพิ่ม/แก้ไขค้างอยู่ ข้อมูลที่กรอกไว้จะไม่ถูกบันทึก ต้องการปิดหรือไม่?',
            onConfirm: () => {
                globalAlert.setIsOpen(false);
                medModal.close();
            }
        });
        return;
    }
    medModal.close(); 
  };
  const closeMedCalendar = () => { setIsCalendarClosing(true); setTimeout(() => { setShowCalendar(false); setIsCalendarClosing(false); }, 300); };
  useEffect(() => {
    if (medModal.isOpen) return;
    setShowCalendar(false);
    setShowOpdCalendar(false);
    setShowCourseCalendar(false);
    setIsCourseModalOpen(false);
    setShowOpdForm(false);
    setIsClosingOpdForm(false);
    setEditingOpdIndex(null);
  }, [medModal.isOpen]);
  const closeMedOpdCalendar = () => { setIsOpdCalendarClosing(true); setTimeout(() => { setShowOpdCalendar(false); setIsOpdCalendarClosing(false); }, 300); };
    const medCalSwipeProps = useSwipeDown(closeMedCalendar);
  const medOpdCalSwipeProps = useSwipeDown(closeMedOpdCalendar);
  const medCourseCalSwipeProps = useSwipeDown(closeCourseCalendar);

  // --- ฟังก์ชันจัดการเบอร์โทรศัพท์แบบไดนามิก ---
  const handlePatientPhoneChange = (index, value) => {
    const newPhones = [...formData.phones];
    newPhones[index] = value;
    setFormData({ ...formData, phones: newPhones });
  };
  const addPatientPhone = () => setFormData({ ...formData, phones: [...formData.phones, ''] });
  const removePatientPhone = (index) => setFormData({ ...formData, phones: formData.phones.filter((_, i) => i !== index) });

  // --- ฟังก์ชันคัดลอกที่อยู่ ---
  const copyAddressToCurrent = () => {
    setFormData({
      ...formData,
      curAddress: formData.address,
      curMoo: formData.moo,
      curRoad: formData.road,
      curSubDistrict: formData.subDistrict,
      curDistrict: formData.district,
      curProvince: formData.province,
      curZipcode: formData.zipcode
    });
  };

  // --- ฟังก์ชันเชื่อมต่อ Google Cloud Vision API (OCR) ของจริง ---
  const captureImageToBase64 = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;
    // สร้าง Canvas จำลองเพื่อแคปภาพจากวิดีโอ
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    // แปลงเป็น Base64
    const dataUrl = canvas.toDataURL('image/jpeg');
    return dataUrl.split(',')[1]; // ตัดส่วน header data:image/jpeg;base64, ออก
  };

  const parseIdCardText = (text) => {
    const lines = text.split('\n').map(line => line.trim());
    
    // เตรียมตัวแปรให้ครบทุกช่องตามที่คุณต้องการ (เพิ่ม gender และ road)
    let extractedData = { idCard: '', prefix: '', firstName: '', lastName: '', dob: '', gender: '', address: '', moo: '', road: '', subDistrict: '', district: '', province: '' };

    // 1. หาเลขบัตรประชาชน 13 หลัก
    const idMatch = text.replace(/\s/g, '').match(/\d{13}/);
    if (idMatch) extractedData.idCard = idMatch[0];

    // 2. หาชื่อ-นามสกุลไทย และ วิเคราะห์เพศ
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes('ชื่อตัวและชื่อสกุล') || line.match(/^(นาย|นาง|นางสาว|น\.ส\.|ด\.ช\.|ด\.ญ\.)/)) {
            let nameLine = line.replace('ชื่อตัวและชื่อสกุล', '').trim();
            if (!nameLine && i + 1 < lines.length) nameLine = lines[i+1].trim();
            
            const prefixMatch = nameLine.match(/^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.)/);
            if (prefixMatch) {
                let rawPrefix = prefixMatch[1];
                // แปลงตัวย่อ น.ส. เป็นคำเต็ม
                if (rawPrefix === 'น.ส.') rawPrefix = 'นางสาว';
                extractedData.prefix = rawPrefix;

                // กำหนดเพศอัตโนมัติจากคำนำหน้า
                if (['นาย', 'ด.ช.'].includes(rawPrefix)) {
                    extractedData.gender = 'ชาย';
                } else if (['นาง', 'นางสาว', 'ด.ญ.'].includes(rawPrefix)) {
                    extractedData.gender = 'หญิง';
                }

                const nameParts = nameLine.substring(prefixMatch[0].length).trim().split(/\s+/);
                if (nameParts.length >= 1) extractedData.firstName = nameParts[0];
                if (nameParts.length >= 2) extractedData.lastName = nameParts.slice(1).join(' ');
            }
            break;
        }
    }

    // 3. หาวันเกิด
    const dobMatch = text.match(/(?:เกิดวันที่|Date of Birth|เกิด)\s*(\d{1,2})\s+([ก-๙a-zA-Z.]+)\s+(\d{4})/);
    if (dobMatch) {
        const day = dobMatch[1].padStart(2, '0');
        const monthStr = dobMatch[2];
        const year = dobMatch[3];
        const thaiMonthsMap = {
            'ม.ค.': '01', 'มกราคม': '01', 'ก.พ.': '02', 'กุมภาพันธ์': '02', 'มี.ค.': '03', 'มีนาคม': '03', 'เม.ย.': '04', 'เมษายน': '04',
            'พ.ค.': '05', 'พฤษภาคม': '05', 'มิ.ย.': '06', 'มิถุนายน': '06', 'ก.ค.': '07', 'กรกฎาคม': '07', 'ส.ค.': '08', 'สิงหาคม': '08',
            'ก.ย.': '09', 'กันยายน': '09', 'ต.ค.': '10', 'ตุลาคม': '10', 'พ.ย.': '11', 'พฤศจิกายน': '11', 'ธ.ค.': '12', 'ธันวาคม': '12'
        };
        let month = '01';
        for (const [key, value] of Object.entries(thaiMonthsMap)) {
            if (monthStr.includes(key)) { month = value; break; }
        }
        extractedData.dob = `${day}/${month}/${year}`;
    }

    // 4. หาศาสนาและสัญชาติ (เพิ่มระบบสแกนข้อมูลส่วนนี้)
    const religionMatch = text.match(/ศาสนา\s*([ก-๙]+)/);
    if (religionMatch) {
        extractedData.religion = religionMatch[1].trim();
    }
    
    const nationalityMatch = text.match(/สัญชาติ\s*([ก-๙]+)/);
    if (nationalityMatch) {
        extractedData.nationality = nationalityMatch[1].trim();
    }

    // 5. หาที่อยู่แบบแม่นยำสูง (แยกส่วนด้วย Regex)
    const addressIndex = lines.findIndex(line => line.includes('ที่อยู่') || line.includes('Address'));
    if (addressIndex !== -1) {
        // รวบรวมข้อความที่อยู่ทั้งหมดเข้าด้วยกันก่อน
        let addressText = lines[addressIndex].replace(/ที่อยู่|Address/g, '').trim();
        let lineOffset = 1;
        while (addressIndex + lineOffset < lines.length) {
            const nextLine = lines[addressIndex + lineOffset];
            // หยุดเมื่อเจอฟิลด์อื่นที่ไม่ใช่ที่อยู่
            if (nextLine.includes('ศาสนา') || nextLine.match(/\d{13}/) || nextLine.includes('วันออกบัตร') || nextLine.includes('Date of Issue')) {
                break;
            }
            addressText += ' ' + nextLine.trim();
            lineOffset++;
        }
        
        // ลบช่องว่างส่วนเกิน
        addressText = addressText.replace(/\s+/g, ' ').trim();

        // สกัดข้อมูลแต่ละส่วน
        let provMatch = addressText.match(/(?:จังหวัด|จ\.)\s*([^\s]+)/);
        if (provMatch) extractedData.province = provMatch[1];

        let distMatch = addressText.match(/(?:อำเภอ|เขต|อ\.)\s*([^\s]+)/);
        if (distMatch) extractedData.district = distMatch[1];

        let subDistMatch = addressText.match(/(?:ตำบล|แขวง|ต\.)\s*([^\s]+)/);
        if (subDistMatch) extractedData.subDistrict = subDistMatch[1];

        // เพิ่มการหา "ถนน"
        let roadMatch = addressText.match(/(?:ถนน|ถ\.)\s*([^\s]+)/);
        if (roadMatch) extractedData.road = roadMatch[1];

        let mooMatch = addressText.match(/หมู่(?:ที่)?\s*([^\s]+)/);
        if (mooMatch) extractedData.moo = mooMatch[1];

        // "บ้านเลขที่" คือส่วนแรกสุดก่อนที่จะถึงคำระบุโซน
        let houseMatch = addressText.split(/\s+(หมู่|ซอย|ตรอก|ถนน|ตำบล|แขวง|อำเภอ|เขต|จังหวัด)/)[0];
        if (houseMatch) {
            extractedData.address = houseMatch.replace(/^ที่อยู่\s*/, '').trim();
        }
    }

    setIsScannerOpen(false);
    setTimeout(() => {
        setFormData(prev => ({ ...prev, ...extractedData }));
        showToast('ดึงข้อมูลจากบัตรประชาชน (OCR) สำเร็จ', 'success');
    }, 300);
  };

  const handleRealScan = async () => {

    const base64Image = captureImageToBase64();
    if (!base64Image) {
        showToast('ไม่สามารถจับภาพจากกล้องได้', 'warning');
        return;
    }

    // Freeze the video frame to prevent GPU compositing flickers on mobile
    if (videoRef.current) {
        try { videoRef.current.pause(); } catch (e) { console.log(e); }
    }

    setIsScanning(true);

    try {
        const response = await fetch('/api/vision', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                requests: [{
                    image: { content: base64Image },
                    features: [{ type: 'DOCUMENT_TEXT_DETECTION' }]
                }]
            })
        });
        const data = await response.json();
        
        if (data.error) {
            showToast(`API Error: ${data.error.message}`, 'danger');
            if (videoRef.current) { try { videoRef.current.play(); } catch (e) {} }
        } else if (data.responses && data.responses[0] && data.responses[0].fullTextAnnotation) {
            parseIdCardText(data.responses[0].fullTextAnnotation.text);
        } else {
            showToast('ไม่พบข้อความ กรุณาจัดบัตรให้ชัดเจนและสแกนใหม่', 'warning');
            if (videoRef.current) { try { videoRef.current.play(); } catch (e) {} }
        }
    } catch (error) {
        showToast('ไม่สามารถเชื่อมต่อระบบสแกนได้ กรุณาลองใหม่อีกครั้ง', 'danger');
        if (videoRef.current) { try { videoRef.current.play(); } catch (e) {} }
    } finally {
        setIsScanning(false);
    }
  };

  // --- ฟังก์ชันเชื่อมต่อกับโปรแกรมตัวกลางอ่านบัตร (Smart Card Reader) บน Localhost ---
  const handleSmartCardRead = async (isAuto = false) => {
    const isAutoMode = isAuto === true;
    unlockAudio();
    setIsReadingCard(true);
    const isMobileDevice = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

    try {
        let statusRes;
        try {
            statusRes = await fetch('http://127.0.0.1:8181/api/status', { 
                method: 'GET', 
                headers: { 'Content-Type': 'application/json' }, 
                signal: AbortSignal.timeout(2000) 
            }).catch(() => fetch('http://localhost:8181/api/status', { 
                method: 'GET', 
                headers: { 'Content-Type': 'application/json' }, 
                signal: AbortSignal.timeout(2000) 
            }));
        } catch (agentErr) {
            if (!isAutoMode) {
                if (isMobileDevice) {
                    setShowAgentModal(true);
                } else {
                    showToast('เชื่อมต่อเครื่องอ่านไม่ได้: ตรวจสอบว่าเปิดโปรแกรมอ่านบัตร (Agent) บนคอมพิวเตอร์แล้วหรือยัง', 'danger');
                }
            }
            return;
        }

        if (!statusRes || !statusRes.ok) {
            if (!isAutoMode) showToast('เซิร์ฟเวอร์อ่านบัตรขัดข้อง กรุณาลองใหม่อีกครั้ง', 'warning');
            return;
        }

        const statusData = await statusRes.json().catch(() => ({}));

        if (statusData.deviceConnected === false) {
            if (!isAutoMode) showToast('ไม่พบอุปกรณ์อ่านบัตร: กรุณาเสียบสายเครื่องอ่านบัตรประชาชน (USB OTG)', 'warning');
            return;
        }

        const readRes = await fetch('http://127.0.0.1:8181/api/read-card?photo=true', { 
            method: 'GET', 
            headers: { 'Content-Type': 'application/json' }, 
            signal: AbortSignal.timeout(4000) 
        }).catch(() => fetch('http://localhost:8181/api/read-card?photo=true', { 
            method: 'GET', 
            headers: { 'Content-Type': 'application/json' }, 
            signal: AbortSignal.timeout(4000) 
        }));

        if (!readRes || !readRes.ok) {
            const errData = readRes ? await readRes.json().catch(() => ({})) : {};
            const errMsg = errData.error || errData.message || '';
            if (!isAutoMode) {
                if ((readRes && readRes.status === 404) || errMsg.includes('ไม่พบบัตร')) {
                    showToast('กรุณาเสียบบัตรประชาชนให้แน่น แล้วกดอ่านใหม่อีกครั้ง', 'warning');
                } else {
                    showToast(errMsg || 'ไม่สามารถอ่านบัตรได้ กรุณาลองใหม่', 'warning');
                }
            }
            return;
        }

        const data = await readRes.json();
        setSmartCardInspectData(data);
        populateFormFromCard(data, isAutoMode);
    } catch (error) {
        console.error("Smart Card Reader Error:", error);
        if (!isAutoMode) {
            if (error.name === 'TimeoutError' || error.message === 'Failed to fetch') {
                showToast('เชื่อมต่อเครื่องอ่านไม่ได้: ตรวจสอบว่าเปิดโปรแกรมอ่านบัตร (Agent) แล้วหรือยัง', 'danger');
            } else {
                showToast(`ไม่สามารถอ่านบัตรได้: ${error.message}`, 'warning');
            }
        }
    } finally {
        setIsReadingCard(false);
    }
  };

  // แยกฟังก์ชันกรอกข้อมูลลงแบบฟอร์มคนไข้จากบัตรประชาชน (Smart Card Auto Populate)
  const populateFormFromCard = (data, isAutoMode = true) => {
    if (!data) return;
    let gender = 'ไม่ระบุ';
    const rawGender = String(data.gender || data.sex || '').toLowerCase().trim();
    const rawPrefix = String(data.titleName || data.titleTH || data.prefix || data.prefixTh || '').trim();
    const prefixLower = rawPrefix.toLowerCase();
    const malePrefixes = ['นาย', 'นพ.', 'ด.ช.', 'เด็กชาย', 'พระ', 'ม.ร.ว.', 'mr.', 'mr', 'master'];
    const femalePrefixes = ['นาง', 'นางสาว', 'ด.ญ.', 'เด็กหญิง', 'น.ส.', 'พญ.', 'mrs.', 'mrs', 'miss', 'ms.', 'ms'];

    if (['1', 'ชาย', 'male', 'm'].includes(rawGender) || malePrefixes.some(p => prefixLower.includes(p))) {
        gender = 'ชาย';
    } else if (['2', 'หญิง', 'female', 'f'].includes(rawGender) || femalePrefixes.some(p => prefixLower.includes(p))) {
        gender = 'หญิง';
    }

    let prefix = rawPrefix;
    if (prefix === 'น.ส.' || prefix === 'น.ส') prefix = 'นางสาว';
    if (prefix === 'ด.ช.' || prefix === 'ด.ช') prefix = 'ด.ช.';
    if (prefix === 'ด.ญ.' || prefix === 'ด.ญ') prefix = 'ด.ญ.';

    let dob = '';
    if (data.dob) {
        const dobStr = String(data.dob).trim();
        if (dobStr.includes('/')) {
            const parts = dobStr.split('/');
            if (parts.length === 3) {
                const d = parts[0].padStart(2, '0');
                const m = parts[1].padStart(2, '0');
                let y = parseInt(parts[2], 10);
                if (y < 2400) y += 543;
                dob = `${d}/${m}/${y}`;
            }
        } else if (dobStr.includes('-')) {
            const parts = dobStr.split('-');
            if (parts.length === 3) {
                let y = parseInt(parts[0], 10);
                if (y < 2400) y += 543;
                const m = parts[1].padStart(2, '0');
                const d = parts[2].padStart(2, '0');
                dob = `${d}/${m}/${y}`;
            }
        } else if (dobStr.length === 8 && /^\d+$/.test(dobStr)) {
            let y = parseInt(dobStr.substring(0, 4), 10);
            if (y < 2400) y += 543;
            const m = dobStr.substring(4, 6);
            const d = dobStr.substring(6, 8);
            dob = `${d}/${m}/${y}`;
        } else {
            dob = dobStr;
        }
    }

    let religion = data.religion || data.faith || '';
    religion = religion.replace(/^ศาสนา\s*/, '').trim();

    const cid = String(data.pid || data.citizenId || data.idCard || '').replace(/\D/g, '').trim();
    const isNonThaiCid = /^[067]/.test(cid);
    const nationality = (data.nationality || (isNonThaiCid ? '' : 'ไทย')).trim();
    const ethnicity = (data.ethnicity || (isNonThaiCid ? '' : 'ไทย')).trim();

    let address = (data.address || data.houseNo || data.homeNo || '').replace(/^ที่อยู่\s*/, '').replace(/^บ้านเลขที่\s*/, '').trim();
    let moo = String(data.moo || '').replace(/[^0-9]/g, '').trim();
    let road = (data.road || data.soi || data.trok || '').trim();
    let subDistrict = (data.subDistrict || data.tumbol || '').replace(/^(?:ตำบล|แขวง|ต\.)\s*/, '').trim();
    let district = (data.district || data.amphur || '').replace(/^(?:อำเภอ|เขต|อ\.)\s*/, '').trim();
    let province = (data.province || '').replace(/^(?:จังหวัด|จ\.)\s*/, '').trim();
    let zipcode = (data.zipcode || data.postcode || '').trim();

    setFormData(prev => ({
        ...prev,
        idCard: cid || prev.idCard,
        prefix: prefix || prev.prefix,
        firstName: (data.fname || data.firstNameTH || data.firstNameTh || data.firstName || prev.firstName || '').trim(),
        lastName: (data.lname || data.lastNameTH || data.lastNameTh || data.lastName || prev.lastName || '').trim(),
        dob: dob || prev.dob,
        gender: gender !== 'ไม่ระบุ' ? gender : (prev.gender || ''),
        religion: religion || prev.religion || '',
        nationality: nationality || prev.nationality || (isNonThaiCid ? '' : 'ไทย'),
        ethnicity: ethnicity || prev.ethnicity || (isNonThaiCid ? '' : 'ไทย'),
        address: address || prev.address,
        moo: moo || prev.moo,
        road: road || prev.road,
        subDistrict: subDistrict || prev.subDistrict,
        district: district || prev.district,
        province: province || prev.province,
        zipcode: zipcode || prev.zipcode,
    }));

    playCardBeep();
    showToast(isAutoMode ? 'ดึงข้อมูลจากบัตรประชาชนอัตโนมัติสำเร็จ' : 'ดึงข้อมูลจากบัตรประชาชนครบถ้วนทุกช่อง', 'success');
  };

  // --- ระบบตรวจจับและซิงค์ข้อมูลบัตรประชาชนแบบ Real-Time (Auto-read / Auto-reset เมื่อเสียบหรือถอดบัตร) ---
  useEffect(() => {
    // 1. รับ Event จาก Android Full App (ทำงานแบบ Native USB Push)
    const handleNativeSmartCard = (e) => {
      if (e.detail) {
        setSmartCardInspectData(e.detail);
        if (medModal.isOpen && !isViewMode) {
          populateFormFromCard(e.detail, true);
        }
      }
    };

    const handleNativeCardRemoved = () => {
      setSmartCardInspectData(null);
      autoCardInsertedRef.current = false;
    };

    const handleOpenInspector = () => {
      if (typeof window !== 'undefined' && window.AndroidCardBridge && window.AndroidCardBridge.getLatestCard) {
        try {
          const raw = window.AndroidCardBridge.getLatestCard();
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && (parsed.citizenId || parsed.pid)) {
              setSmartCardInspectData(parsed);
            }
          }
        } catch (_) {}
      }
      setShowCardInspectModal(true);
    };

    window.addEventListener('smartcard-read', handleNativeSmartCard);
    window.addEventListener('smartcard-removed', handleNativeCardRemoved);
    window.addEventListener('open-card-inspector', handleOpenInspector);

    // ถ้าทำงานบน Native Android App ให้ใช้ Native Events เท่านั้น (ไม่เปลือง CPU Polling)
    if (typeof window !== 'undefined' && window.AndroidCardBridge) {
      return () => {
        window.removeEventListener('smartcard-read', handleNativeSmartCard);
        window.removeEventListener('smartcard-removed', handleNativeCardRemoved);
        window.removeEventListener('open-card-inspector', handleOpenInspector);
      };
    }

    // 2. HTTP Polling สำหรับ Browser + Smart Card Agent PC (Port 8181)
    let isMounted = true;
    const checkCardStatus = async () => {
      if (isAutoReadingRef.current) return;
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1200);
        const res = await fetch('http://127.0.0.1:8181/api/status', { signal: controller.signal })
          .catch(() => fetch('http://localhost:8181/api/status', { signal: controller.signal }))
          .catch(() => null);
        clearTimeout(timeoutId);

        if (!isMounted || !res || !res.ok) {
          return;
        }

        const status = await res.json().catch(() => null);
        if (!status || !status.deviceConnected) {
          if (autoCardInsertedRef.current) {
            autoCardInsertedRef.current = false;
            setSmartCardInspectData(null);
          }
          return;
        }

        if (status.hasCard) {
          if (!autoCardInsertedRef.current) {
            autoCardInsertedRef.current = true;
            isAutoReadingRef.current = true;
            try {
              const readRes = await fetch('http://127.0.0.1:8181/api/read-card?photo=true', {
                signal: AbortSignal.timeout(4000)
              }).catch(() => fetch('http://localhost:8181/api/read-card?photo=true', {
                signal: AbortSignal.timeout(4000)
              }));

              if (readRes && readRes.ok) {
                const data = await readRes.json();
                setSmartCardInspectData(data);
                if (medModal.isOpen && !isViewMode) {
                  populateFormFromCard(data, true);
                }
              }
            } finally {
              isAutoReadingRef.current = false;
            }
          }
        } else {
          // เมื่อถอดบัตรออกจากเครื่องอ่าน รีเซ็ตข้อมูลฉบับเต็มทันทีแบบ Real-Time
          if (autoCardInsertedRef.current) {
            autoCardInsertedRef.current = false;
            setSmartCardInspectData(null);
          }
        }
      } catch (_) {
        // silent
      }
    };

    const interval = setInterval(checkCardStatus, 1500);
    checkCardStatus();

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('smartcard-read', handleNativeSmartCard);
      window.removeEventListener('smartcard-removed', handleNativeCardRemoved);
      window.removeEventListener('open-card-inspector', handleOpenInspector);
    };
  }, [medModal.isOpen, isViewMode]);

  // --- Constants ---
  const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const thaiMonthsShort = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  // --- 2. Helper Functions ---
  const handleDobChange = (e) => {
    // Fix: Prevent cursor jump on delete
    if (e.nativeEvent && e.nativeEvent.inputType && e.nativeEvent.inputType.includes('delete')) {
        setFormData({ ...formData, dob: e.target.value });
        return;
    }
    let value = e.target.value.replace(/\D/g, ''); 
    if (value.length > 8) value = value.slice(0, 8);
    if (value.length > 4) value = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    else if (value.length > 2) value = `${value.slice(0, 2)}/${value.slice(2)}`;
    setFormData({ ...formData, dob: value });
  };

  const requestSort = (key) => setSortConfig({ key, direction: sortConfig.key === key && sortConfig.direction === 'asc' ? 'desc' : 'asc' });

  // เพิ่มฟังก์ชันพิมพ์เวชระเบียนเพื่อให้สามารถเรียกใช้งานได้ทั้งบน Desktop และ Mobile (รองรับ External Browser บน APK)
  const handlePrintRecord = (patient) => {
    cachePrintPayload('record', patient?.hn || patient?.id, { patient, branches: branchesData, staff: sanitizeStaffForPrint(staffData) });
    const url = buildRecordPrintUrl(patient, 0);
    openExternalPrint(url, () => {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showToast('เบราว์เซอร์บล็อกการเปิดหน้าต่างพิมพ์ กรุณาอนุญาต Pop-ups', 'warning');
            return;
        }
        try {
            const html = globalGenerateRecordHtml(patient, branchesData, currentBranch);
            const docTitle = `ใบเวชระเบียน - ${patient?.hn || patient?.id}`;
            const topBar = `<div class="anping-print-action-bar" style="position: sticky; top: 0; left: 0; right: 0; background: #0f172a; color: white; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 99999; box-shadow: 0 4px 14px rgba(0,0,0,0.25); font-family: -apple-system, BlinkMacSystemFont, 'Kanit', sans-serif;"><div style="display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 14px;"><span style="font-size: 18px;">🖨️</span><span>${docTitle}</span></div><div style="display: flex; align-items: center; gap: 8px;"><button onclick="window.print()" style="background: #0ea5e9; color: white; border: none; padding: 7px 16px; border-radius: 10px; font-weight: bold; font-size: 13px; cursor: pointer;">พิมพ์เอกสาร</button><button onclick="window.close()" style="background: rgba(255,255,255,0.15); color: white; border: none; padding: 7px 16px; border-radius: 10px; font-size: 13px; font-weight: 500; cursor: pointer;">✕ ปิด</button></div></div><style>@media print { .anping-print-action-bar { display: none !important; } }</style>`;
            printWindow.document.write(html.includes('<body>') ? html.replace('<body>', `<body>${topBar}`) : topBar + html);
            printWindow.document.close();
            setTimeout(() => {
                if (printWindow.print) printWindow.print();
            }, 500);
        } catch (e) {
            console.error("Print Error:", e);
            showToast("เกิดข้อผิดพลาดในการพิมพ์: " + e.message, "error");
        }
    }, showToast);
  };

  const handlePrintInformedConsent = (patient) => {
    cachePrintPayload('record', patient?.hn || patient?.id, { patient, branches: branchesData, staff: sanitizeStaffForPrint(staffData) });
    const url = buildRecordPrintUrl(patient, 0, null, false, true);
    openExternalPrint(url, () => {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showToast('เบราว์เซอร์บล็อกการเปิดหน้าต่างพิมพ์ กรุณาอนุญาต Pop-ups', 'warning');
            return;
        }
        try {
            const html = globalGenerateInformedConsentHtml(patient, branchesData, currentBranch);
            const docTitle = `ใบยินยอมการรักษา - ${patient?.hn || patient?.id}`;
            const topBar = `<div class="anping-print-action-bar" style="position: sticky; top: 0; left: 0; right: 0; background: #0f172a; color: white; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 99999; box-shadow: 0 4px 14px rgba(0,0,0,0.25); font-family: -apple-system, BlinkMacSystemFont, 'Kanit', sans-serif;"><div style="display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 14px;"><span style="font-size: 18px;">🖨️</span><span>${docTitle}</span></div><div style="display: flex; align-items: center; gap: 8px;"><button onclick="window.print()" style="background: #0ea5e9; color: white; border: none; padding: 7px 16px; border-radius: 10px; font-weight: bold; font-size: 13px; cursor: pointer;">พิมพ์เอกสาร</button><button onclick="window.close()" style="background: rgba(255,255,255,0.15); color: white; border: none; padding: 7px 16px; border-radius: 10px; font-size: 13px; font-weight: 500; cursor: pointer;">✕ ปิด</button></div></div><style>@media print { .anping-print-action-bar { display: none !important; } }</style>`;
            printWindow.document.write(html.includes('<body>') ? html.replace('<body>', `<body>${topBar}`) : topBar + html);
            printWindow.document.close();
            setTimeout(() => {
                if (printWindow.print) printWindow.print();
            }, 500);
        } catch (e) {
            console.error("Print Error:", e);
            showToast("เกิดข้อผิดพลาดในการพิมพ์: " + e.message, "danger");
        }
    }, showToast);
  };

  // --- 3. Derived State (Memos & Filtering) ---
  const calculatedAge = useMemo(() => getAgeString(formData.dob), [formData.dob]);
  const blankDays = Array.from({ length: new Date(calDate.getFullYear(), calDate.getMonth(), 1).getDay() }, (_, i) => i);
  const monthDays = Array.from({ length: new Date(calDate.getFullYear(), calDate.getMonth() + 1, 0).getDate() }, (_, i) => i + 1);


  // --- 4. Effects & Infinity Scroll Logic ---
  useEffect(() => {
    // Fix: Use ID instead of element selector
    const mainElement = document.getElementById('main-scroll-container');
    if (!mainElement) return;

    const handleScroll = rAFThrottle((e) => {
      if (mainElement.dataset.compositorSticky) return;
      // ป้องกันไม่ให้คำนวณและอัปเดต ถ้า Component ถูกซ่อนอยู่
      if (!headerRef.current || headerRef.current.offsetHeight === 0) return;

      const target = e.target || mainElement;
      const { scrollTop, scrollHeight, clientHeight } = target;
      
      if (!mainElement.dataset.compositorSticky) {
        // 1. อัปเดต Header ทันทีเมื่อเลื่อน พร้อม Hysteresis ป้องกันการกระตุก
        const isHeaderScrolled = headerRef.current.classList.contains('is-scrolled');
        if (isHeaderScrolled ? (scrollTop > 35) : (scrollTop > 50)) {
            headerRef.current.classList.add('is-scrolled');
        } else {
            headerRef.current.classList.remove('is-scrolled');
        }

        // 2. อัปเดต Filter ขยายขนาด "เฉพาะตอนที่เลื่อนมาชน Header พอดีเป๊ะ" พร้อม Hysteresis
        if (filterRef.current && headerRef.current) {
            const headerRect = headerRef.current.getBoundingClientRect();
            const filterRect = filterRef.current.getBoundingClientRect();
            const isFilterScrolled = filterRef.current.classList.contains('is-scrolled');
            const threshold = isFilterScrolled ? (headerRect.bottom + 8) : (headerRect.bottom + 2);
          
            if (filterRect.top <= threshold) {
                filterRef.current.classList.add('is-scrolled');
            } else {
                filterRef.current.classList.remove('is-scrolled');
            }
        }
      }
      
      // เช็คว่าเลื่อนลงมาเกือบถึงล่างสุดหรือยัง (เหลืออีก 80px)
      if (scrollTop + clientHeight >= scrollHeight - 80) {
        loadMore();
      }
    });

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !isServerSearching && !isLoadingMore && !isGlobalLoading && !pageError) loadMore();
    }, { root: mainElement, rootMargin: '80px 0px' });
    if (loadMoreRef.current) observer.observe(loadMoreRef.current);
    mainElement.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      observer.disconnect();
      mainElement.removeEventListener('scroll', handleScroll);
    };
  }, [loadMore, hasMore, listedPatients.length, isLoadingMore, isServerSearching, isGlobalLoading, pageError]);

  useEffect(() => {
    if (calView === 'years') setYearPageStart(Math.floor((calDate.getFullYear() + 543) / 12) * 12);
  }, [calView, calDate]);

  useEffect(() => {
    if (opdCalView === 'years') setOpdYearPageStart(Math.floor((opdCalDate.getFullYear() + 543) / 12) * 12);
  }, [opdCalView, opdCalDate]);

  // 🌟 Real-time OPD Treatment Listener & Sync: อัปเดตประวัติการรักษา OPD แบบเรียลไทม์ขณะเปิด Modal อยู่
  useEffect(() => {
    if (!medModal.isOpen) return;
    const currentPatientId = editingId || formData.hn || formData.id;
    if (!currentPatientId) return;

    let isSubscribed = true;

    const refreshModalTreatments = async () => {
      try {
        if (fetchPatientTreatments) {
          const freshTreatments = await fetchPatientTreatments(currentPatientId);
          if (isSubscribed && freshTreatments && Array.isArray(freshTreatments)) {
            const sorted = getSortedOpdRecords(freshTreatments);
            setFormData(prev => ({
              ...prev,
              opdRecords: sorted
            }));
          }
        }
      } catch (err) {
        console.error('Error refreshing modal treatments in real-time:', err);
      }
    };

    // 1. ฟัง Supabase Realtime Postgres Changes บนตาราง treatments แบบเรียลไทม์
    let supabaseChannel = null;
    if (supabase) {
      supabaseChannel = supabase
        .channel(`modal-treatments-live-${currentPatientId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'treatments' },
          () => {
            refreshModalTreatments();
          }
        )
        .subscribe();
    }

    // 2. ฟัง BroadcastChannel เมื่อมีการบันทึกประวัติการรักษาจากแท็บอื่นหรือหน้าอื่น
    const unsubscribeBroadcast = subscribeStoreUpdates((eventData) => {
      if (eventData && (eventData.type === 'STORE_UPDATED' || eventData.storeName === 'treatments' || eventData.storeName === 'patients' || eventData.action === 'NETWORK_RECONNECTED')) {
        refreshModalTreatments();
      }
    });

    return () => {
      isSubscribed = false;
      if (supabase && supabaseChannel) {
        supabase.removeChannel(supabaseChannel);
      }
      if (typeof unsubscribeBroadcast === 'function') {
        unsubscribeBroadcast();
      }
    };
  }, [medModal.isOpen, editingId, formData.hn, formData.id, fetchPatientTreatments]);

  // 🌟 Real-time PatientsData Sync: อัปเดต opdRecords จาก patientsData ของ App.jsx ทันทีที่ App.jsx ซิงค์ข้อมูลใหม่
  useEffect(() => {
    if (!medModal.isOpen) return;
    const currentPatientId = editingId || formData.hn || formData.id;
    if (!currentPatientId) return;

    const matchedPatient = patientsData.find(p => (p.id === currentPatientId || p.hn === currentPatientId));
    if (matchedPatient && matchedPatient.opdRecords && Array.isArray(matchedPatient.opdRecords)) {
      const sorted = getSortedOpdRecords(matchedPatient.opdRecords);
      setFormData(prev => {
        if (JSON.stringify(prev.opdRecords) !== JSON.stringify(sorted)) {
          return { ...prev, opdRecords: sorted };
        }
        return prev;
      });
    }
  }, [patientsData, medModal.isOpen, editingId, formData.hn, formData.id]);

  // 🌟 Pure Real-time PatientCourses Sync: อัปเดตคอร์สทันทีเมื่อมีการตัดคอร์ส/แก้ไขคอร์สจากเครื่องอื่นแบบ Realtime
  useEffect(() => {
    if (!medModal.isOpen) return;
    const currentPatientId = editingId || formData.hn || formData.id;
    if (!currentPatientId) return;
    const normPid = String(currentPatientId).trim().toLowerCase();

    const currentPatientCourses = (patientCoursesData || []).filter(c => {
      const cPid = String(c.patientId || c.patient_id || '').trim().toLowerCase();
      return cPid === normPid && !c.isDeleted;
    });

    setFormData(prev => {
      const prevCourses = prev.courses || [];
      const isDiff = prevCourses.length !== currentPatientCourses.length ||
        prevCourses.some(pc => {
          const matched = currentPatientCourses.find(c => String(c.id).trim() === String(pc.id).trim());
          if (!matched) return true;
          return Number(matched.usedSessions ?? matched.used_sessions) !== Number(pc.usedSessions ?? pc.used_sessions) ||
                 Number(matched.remainingSessions ?? matched.remaining_sessions) !== Number(pc.remainingSessions ?? pc.remaining_sessions) ||
                 matched.status !== pc.status ||
                 matched.expireDate !== pc.expireDate;
        });

      if (isDiff) {
        return { ...prev, courses: currentPatientCourses };
      }
      return prev;
    });
  }, [patientCoursesData, medModal.isOpen, editingId, formData.hn, formData.id]);

  // --- 5. Event Handlers ---
  const handleOpenCalendar = () => {
    if (dobWrapperRef.current) {
      const rect = dobWrapperRef.current.getBoundingClientRect();
      setCalendarPos({ top: rect.bottom, left: rect.left });
    }
    if (formData.dob?.length === 10) {
      const parts = formData.dob.split('/');
      const y = parseInt(parts[2], 10) - 543;
      if (!isNaN(y)) setCalDate(new Date(y, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10)));
      else setCalDate(new Date());
    } else setCalDate(new Date());
    setCalView('days');
    setShowCalendar(true);
  };

  const handlePrevMonth = () => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() - 1, 1));
  const handleNextMonth = () => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() + 1, 1));
  const handleSelectDate = (day) => {
    setFormData({ ...formData, dob: `${String(day).padStart(2, '0')}/${String(calDate.getMonth() + 1).padStart(2, '0')}/${calDate.getFullYear() + 543}` });
    closeMedCalendar();
  };

  const handleOpenEdit = async (patient, isView = false) => {
    setEditingId(patient.id || patient.hn);

    // ใช้ฟังก์ชันอัจฉริยะวิเคราะห์ชื่อเผื่อข้อมูลในอดีตไม่มีการแยกช่องมาให้
    const parsed = parsePatientName(patient.name || '');

    // รองรับข้อมูลเบอร์โทรศัพท์จากระบบเก่า (phone1, phone2, หรือ phone แบบ string)
    let loadedPhones = [''];
    if (patient.phones && Array.isArray(patient.phones) && patient.phones.length > 0) {
      loadedPhones = patient.phones;
    } else if (patient.phone1 || patient.phone2) {
      loadedPhones = [patient.phone1, patient.phone2].filter(Boolean);
    } else if (patient.phone) {
      loadedPhones = Array.isArray(patient.phone) ? patient.phone : [patient.phone];
    }
    if (loadedPhones.length === 0) loadedPhones = [''];
    
    let parsedOpd = [];
    if (Array.isArray(patient.opdRecords)) {
      parsedOpd = patient.opdRecords;
    } else if (typeof patient.opdRecords === 'string' && patient.opdRecords.trim().startsWith('[')) {
      try { parsedOpd = JSON.parse(patient.opdRecords); } catch (e) {}
    }
    
    // 🌟 ดึงข้อมูลประวัติการรักษาเฉพาะคนไข้คนนี้จาก Supabase บน demand ทันทีเมื่อเปิด Modal
    if (fetchPatientTreatments) {
      const patientId = patient.id || patient.hn;
      if (patientId) {
        const fetchedTreatments = await fetchPatientTreatments(patientId);
        if (fetchedTreatments && Array.isArray(fetchedTreatments) && fetchedTreatments.length > 0) {
          parsedOpd = fetchedTreatments;
        }
      }
    }

    const sortedOpd = getSortedOpdRecords(parsedOpd);

    const normPid = String(patient.id || patient.hn || '').trim().toLowerCase();
    const patientCourses = (patientCoursesData || []).filter(c => {
      const cPid = String(c.patientId || c.patient_id || '').trim().toLowerCase();
      return cPid === normPid && !c.isDeleted;
    });

    const savedBranch = patient.branchId || patient.branch_id || '';
    setFormData({ 
      ...initialFormState, ...patient, hn: patient.hn || patient.id,
      branchId: savedBranch,
      branch_id: savedBranch,
      prefix: patient.prefix || parsed.prefix,
      firstName: patient.firstName || parsed.firstName, 
      lastName: patient.lastName || parsed.lastName, 
      gender: patient.gender || parsed.gender,
      phones: loadedPhones,
      courses: patientCourses.length > 0 ? patientCourses : (patient.courses || []),
      isVip: Boolean(patient.isVip ?? patient.is_vip),
      vipStartDate: patient.vipStartDate || patient.vip_start_date || '',
      vipExpireDate: patient.vipExpireDate || patient.vip_expire_date || '',
      vipTier: patient.vipTier || patient.vip_tier || 'VIP',
      vipNotes: patient.vipNotes || patient.vip_notes || '',
      createdAt: patient.createdAt || new Date().toISOString(), opdRecords: sortedOpd
    });
    setShowOpdForm(false); setEditingOpdIndex(null); setIsViewMode(isView); medModal.open();
    
    // เปลี่ยนเงื่อนไขให้เลื่อนลงไปที่ประวัติการรักษาเฉพาะตอนที่เข้ามาเพื่อดูรายละเอียด (isView = true) เท่านั้น
    if (isView) {
      setTimeout(() => {
        if (opdSectionRef.current) {
          opdSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 150);
    }
  };

  // --- [NEW] รองรับการเปิดเจาะจงคนไข้/ครั้งรักษาจาก URL เช่น /records/{hn}-{YYMMDD}{visitCode} ตามข้อกำหนดของแผนงาน ---
  const hasAutoNavigatedRef = useRef(false);
  useEffect(() => {
    if (!targetRecordKey || hasAutoNavigatedRef.current || !patientsData || patientsData.length === 0) return;

    // Pattern: {hn}-{YYMMDD}{visitCode} เช่น hn69-0001-26102600 หรือ hn69-0001-26102601
    const match = targetRecordKey.match(/^(.+?)-(\d{6})(\d{2,})$/);
    if (!match) return;

    const targetHn = match[1].trim().toLowerCase();
    const visitCode = match[3];

    // ค้นหาคนไข้ตามรหัส HN
    const foundPatient = patientsData.find(p => {
      const pHn = String(p.hn || p.id || '').trim().toLowerCase();
      return pHn === targetHn;
    });

    if (foundPatient) {
      hasAutoNavigatedRef.current = true;
      const isView = visitCode !== '00';
      handleOpenEdit(foundPatient, isView).then(() => {
        if (visitCode !== '00') {
          const visitNum = parseInt(visitCode, 10);
          showToast?.(`เปิดเวชระเบียน HN: ${foundPatient.hn || foundPatient.id} (ครั้งที่ ${visitNum})`, 'info');
        } else {
          showToast?.(`เปิดเวชระเบียนหลัก HN: ${foundPatient.hn || foundPatient.id}`, 'info');
        }
      });
    }
  }, [targetRecordKey, patientsData]);

  const handleOpenAdd = () => {
    setEditingId(null);
    const defaultBranchId = (currentBranch && currentBranch !== 'all') ? currentBranch : (branchesData[0]?.id || '');
    // Fix: Don't generate HN yet to prevent race condition, do it on save
    setFormData({ 
      ...initialFormState, 
      hn: '', 
      branchId: defaultBranchId, 
      branch_id: defaultBranchId, 
      createdAt: new Date().toISOString(), 
      opdRecords: [] 
    });
    setShowOpdForm(false); setEditingOpdIndex(null); setIsViewMode(false); medModal.open();
  };

  const handleOpenOpdCalendar = () => {
    if (opdWrapperRef.current) {
      const rect = opdWrapperRef.current.getBoundingClientRect();
      setOpdCalendarPos({ top: rect.bottom, left: rect.left });
    }

    const dtStr = newOpdRecord.datetime;
    const now = new Date();
    let d = now.getDate(), m = now.getMonth(), y = now.getFullYear();
    let h = String(now.getHours()).padStart(2, '0'), min = String(now.getMinutes()).padStart(2, '0');
    
    if (dtStr) {
      const parts = dtStr.split(' ');
      if (parts.length >= 2) {
          const dateParts = parts[0].split('/');
          if(dateParts.length === 3) {
              d = parseInt(dateParts[0], 10);
              m = parseInt(dateParts[1], 10) - 1;
              y = parseInt(dateParts[2], 10) - 543;
          }
          const timeParts = parts[1].split(':');
          if(timeParts.length === 2) {
              h = timeParts[0];
              min = timeParts[1].replace('น.', '').trim();
          }
      }
    }
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) setOpdCalDate(new Date(y, m, d));
    else setOpdCalDate(now);
    
    setOpdTime({ h, m: min });
    setOpdCalView('days');
    setShowOpdCalendar(true);
  };

  // --- เพิ่มฟังก์ชันสำหรับพิมพ์ใบประวัติการรักษา (OPD) (รองรับ External Browser บน APK) ---
  const handlePrintOpdRecord = (record, index) => {
    cachePrintPayload('record', formData?.hn || formData?.id, { patient: formData, branches: branchesData, staff: sanitizeStaffForPrint(staffData) });
    const visitNumber = (formData.opdRecords ? formData.opdRecords.length : 1) - index;
    const url = buildRecordPrintUrl(formData, visitNumber, record.datetime, false, false, record?.id);

    openExternalPrint(url, () => {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showToast('เบราว์เซอร์บล็อกการเปิดหน้าต่างพิมพ์ กรุณาอนุญาต Pop-ups', 'warning');
            return;
        }

        try {
            const html = globalGenerateOpdHtml(formData, record, visitNumber, branchesData, currentBranch);
            const docTitle = `ใบประวัติการรักษา OPD (ครั้งที่ ${visitNumber}) - ${formData?.hn || formData?.id}`;
            const topBar = `<div class="anping-print-action-bar" style="position: sticky; top: 0; left: 0; right: 0; background: #0f172a; color: white; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 99999; box-shadow: 0 4px 14px rgba(0,0,0,0.25); font-family: -apple-system, BlinkMacSystemFont, 'Kanit', sans-serif;"><div style="display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 14px;"><span style="font-size: 18px;">🖨️</span><span>${docTitle}</span></div><div style="display: flex; align-items: center; gap: 8px;"><button onclick="window.print()" style="background: #0ea5e9; color: white; border: none; padding: 7px 16px; border-radius: 10px; font-weight: bold; font-size: 13px; cursor: pointer;">พิมพ์เอกสาร</button><button onclick="window.close()" style="background: rgba(255,255,255,0.15); color: white; border: none; padding: 7px 16px; border-radius: 10px; font-size: 13px; font-weight: 500; cursor: pointer;">✕ ปิด</button></div></div><style>@media print { .anping-print-action-bar { display: none !important; } }</style>`;
            printWindow.document.write(html.includes('<body>') ? html.replace('<body>', `<body>${topBar}`) : topBar + html);
            printWindow.document.close();
            setTimeout(() => {
                if (printWindow.print) printWindow.print();
            }, 500);
        } catch (e) {
            console.error("Print Error:", e);
            showToast("เกิดข้อผิดพลาดในการพิมพ์: " + e.message, "error");
        }
    }, showToast);
  };

  // --- อัปเกรด: ฟังก์ชันพิมพ์ใบรับรองแพทย์ พร้อมระบบ Auto-Increment เลขรัน และเซฟลงฐานข้อมูล ---
  const handlePrintMedicalCertificate = async (record, index) => {
    let updatedRecord = { ...record };
    let dataToPrint = formData;
    
    // ฟังก์ชันจัดการเปิดหน้าต่างพิมพ์ (เรียกใช้ซ้ำได้)
    const executePrint = (printData, rec) => {
        cachePrintPayload('record', printData?.hn || printData?.id, { patient: printData, branches: branchesData, staff: sanitizeStaffForPrint(staffData) });
        const visitNumber = (formData.opdRecords ? formData.opdRecords.length : 1) - index;
        const url = buildRecordPrintUrl(printData, visitNumber, rec.datetime, true, false, rec?.id);

        openExternalPrint(url, () => {
            const printWindow = window.open('', '_blank');
            if (!printWindow) {
                showToast('เบราว์เซอร์บล็อกการเปิดหน้าต่างพิมพ์ กรุณาอนุญาต Pop-ups', 'warning');
                return;
            }
            try {
                const html = globalGenerateMedicalCertificateHtml(printData, rec, branchesData, currentBranch, staffData);
                const docTitle = `ใบรับรองแพทย์ - ${printData?.hn || printData?.id}`;
                const topBar = `<div class="anping-print-action-bar" style="position: sticky; top: 0; left: 0; right: 0; background: #0f172a; color: white; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 99999; box-shadow: 0 4px 14px rgba(0,0,0,0.25); font-family: -apple-system, BlinkMacSystemFont, 'Kanit', sans-serif;"><div style="display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 14px;"><span style="font-size: 18px;">🖨️</span><span>${docTitle}</span></div><div style="display: flex; align-items: center; gap: 8px;"><button onclick="window.print()" style="background: #0ea5e9; color: white; border: none; padding: 7px 16px; border-radius: 10px; font-weight: bold; font-size: 13px; cursor: pointer;">พิมพ์เอกสาร</button><button onclick="window.close()" style="background: rgba(255,255,255,0.15); color: white; border: none; padding: 7px 16px; border-radius: 10px; font-size: 13px; font-weight: 500; cursor: pointer;">✕ ปิด</button></div></div><style>@media print { .anping-print-action-bar { display: none !important; } }</style>`;
                printWindow.document.write(html.includes('<body>') ? html.replace('<body>', `<body>${topBar}`) : topBar + html);
                printWindow.document.close();
                setTimeout(() => { if (printWindow.print) printWindow.print(); }, 500);
            } catch (e) {
                console.error("Print Error:", e);
                showToast("เกิดข้อผิดพลาดในการพิมพ์: " + e.message, "error");
            }
        }, showToast);
    };
    
    // 1. ตรวจสอบว่าประวัติการรักษานี้ มีเลขใบรับรองแพทย์แล้วหรือยัง?
    if (record.medCertNumber) {
        // หากมีเลขอยู่แล้ว (พิมพ์ซ้ำ) ให้พิมพ์ได้เลยไม่ต้องถามยืนยัน
        executePrint(dataToPrint, updatedRecord);
        return;
    }

    // 2. ถ้ายังไม่มีเลข ให้เด้ง Modal ถามเพื่อยืนยัน ป้องกันพนักงานกดผิด
    showGlobalAlert({
        type: 'info',
        title: 'ออกใบรับรองแพทย์?',
        text: 'ระบบจะทำการรัน "เลขที่เอกสารใหม่" และบันทึกลงประวัติการรักษานี้ คุณแน่ใจหรือไม่ว่าต้องการดำเนินการต่อ?',
        onConfirm: async () => {
            globalAlert.setIsOpen(false);
            setIsProcessing(true); // ป้องกันกดซ้ำขณะประมวลผล
            showToast('กำลังสร้างเลขที่เอกสารใหม่...', 'success');

            const recordDate = record.datetime ? record.datetime.split(' ')[0] : '';
            let y = new Date().getFullYear();
            let m = String(new Date().getMonth() + 1).padStart(2, '0');
            
            // ดึง ปี ค.ศ. และ เดือน ออกมาจากวันที่รับการรักษา
            if (recordDate) {
                const parts = recordDate.split('/');
                if (parts.length === 3) {
                    y = parseInt(parts[2], 10) - 543;
                    m = parts[1].padStart(2, '0');
                }
            }
            
            // รูปแบบ Prefix เช่น DC202604-
            const docPrefix = `DC${y}${m}-`;
            let maxSeq = 0;
            
            // สแกนหาเลขรันสูงสุดในฐานข้อมูลคนไข้ทั้งหมด (เฉพาะเดือน/ปีนั้นๆ)
            patientsData.forEach(p => {
                if (p.opdRecords) {
                    p.opdRecords.forEach(opd => {
                        if (opd.medCertNumber && opd.medCertNumber.startsWith(docPrefix)) {
                            const seqStr = opd.medCertNumber.replace(docPrefix, '');
                            const seqNum = parseInt(seqStr, 10);
                            if (!isNaN(seqNum) && seqNum > maxSeq) {
                                maxSeq = seqNum;
                            }
                        }
                    });
                }
            });
            
            // สร้างเลขรันใหม่ 5 หลัก (เช่น 00001)
            const nextSeq = String(maxSeq + 1).padStart(5, '0');
            updatedRecord.medCertNumber = `${docPrefix}${nextSeq}`;
            
            // อัปเดตข้อมูลลง State ก่อน
            const newRecords = [...(formData.opdRecords || [])];
            newRecords[index] = updatedRecord;
            dataToPrint = { ...formData, opdRecords: newRecords };
            setFormData(dataToPrint);
            
            // จัดเตรียมข้อมูลส่งไปเซฟที่ Backend (เซฟลงทั้งตาราง Patients และตาราง Treatments ใน Supabase)
            const combinedData = {
              ...dataToPrint,
              name: `${dataToPrint.prefix}${dataToPrint.firstName} ${dataToPrint.lastName}`.trim(),
              phone: dataToPrint.phones && dataToPrint.phones.length > 0 ? dataToPrint.phones[0] : '',
              id: editingId || dataToPrint.hn
            };

            const patientId = String(editingId || dataToPrint.hn || '').trim();
            const treatmentRow = {
              id: String(updatedRecord.id || `TRT_${patientId}_${Date.now()}`),
              patient_id: patientId,
              datetime: String(updatedRecord.datetime || new Date().toISOString()),
              date: String(updatedRecord.date || (updatedRecord.datetime ? updatedRecord.datetime.split(' ')[0] : '')),
              time: String(updatedRecord.time || (updatedRecord.datetime ? updatedRecord.datetime.split(' ')[1] || '' : '')),
              doctor: String(updatedRecord.doctor || ''),
              chief_complaint: String(updatedRecord.chiefComplaint || updatedRecord.cc || ''),
              diagnosis: String(updatedRecord.diagnosis || updatedRecord.dx || ''),
              treatment_detail: String(updatedRecord.treatmentDetail || updatedRecord.note || ''),
              prescription: Array.isArray(updatedRecord.tx) && updatedRecord.tx.length > 0 
                ? updatedRecord.tx 
                : (updatedRecord.prescription || []),
              vital_signs: {
                bp: updatedRecord.bp || updatedRecord.vitalSigns?.bp || '',
                pulse: updatedRecord.pulse || updatedRecord.vitalSigns?.pulse || '',
                weight: updatedRecord.weight || updatedRecord.vitalSigns?.weight || '',
                height: updatedRecord.height || updatedRecord.vitalSigns?.height || '',
                temp: updatedRecord.temp || updatedRecord.vitalSigns?.temp || ''
              },
              attachments: updatedRecord.attachments || [],
              cost: Number(updatedRecord.cost || 0),
              branch_id: String(updatedRecord.branchId || currentBranch?.id || ''),
              med_cert_number: updatedRecord.medCertNumber
            };
            
            try {
              if (callAppScript) {
                  await callAppScript('SAVE_DATA', 'Patients', combinedData);
                  await callAppScript('SAVE_DATA', 'Treatments', treatmentRow).catch(console.error);
              }
              // อัปเดต Global State
              setPatientsData(patientsData.map(p => p.id === combinedData.id ? combinedData : p));
              showToast(`บันทึกเลขที่เอกสารสำเร็จ: ${updatedRecord.medCertNumber}`, 'success');
              // เปิดหน้าต่างสั่งพิมพ์หลังจากที่บันทึกเลขรันลงเซิร์ฟเวอร์เสร็จสมบูรณ์
              executePrint(dataToPrint, updatedRecord);
            } catch (e) {
              console.error("Save MedCertNumber Error:", e);
              showToast('สร้างเอกสารสำเร็จ แต่บันทึกลงฐานข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต', 'warning');
              // ถึงเซิร์ฟเวอร์จะล่ม ก็ยังยอมให้เปิดปริ้นท์ได้อยู่ดี
              executePrint(dataToPrint, updatedRecord);
            } finally {
              setIsProcessing(false);
            }
        }
    });
      };

  const handleOpenOpdForm = (index = null, record = null) => {
    if (index !== null && record) { 
      setEditingOpdIndex(index);
      const rawTxList = Array.isArray(record.tx) && record.tx.length > 0 
        ? record.tx 
        : (Array.isArray(record.prescription) && record.prescription.length > 0 
            ? record.prescription 
            : (record.tx ? [record.tx] : (record.prescription ? [record.prescription] : [''])));
      const initialTx = rawTxList.map(t => {
        if (typeof t === 'string') return t;
        if (t && typeof t === 'object') return t.name || t.title || t.item || t.drugName || '';
        return t != null ? String(t) : '';
      });
      if (initialTx.length === 0) initialTx.push('');
      setNewOpdRecord({
        ...record,
        tx: [...initialTx],
        prescription: [...initialTx],
        branchId: record.branchId || (currentBranch !== 'all' ? currentBranch : '')
      }); 
    } 
    else { 
      setEditingOpdIndex(null); 
      // ดึงข้อมูลแพทย์ผู้รักษาอัตโนมัติหากคนล็อกอินเป็นแพทย์
      const isDoctor = Boolean(currentUser && (currentUser.role === 'doctor' || currentUser.category === 'doctor' || currentUser.position?.includes('แพทย์')));
      setNewOpdRecord({ 
          ...initialOpdState, 
          datetime: formatDateTime(new Date().toISOString()), 
          tx: [''],
          prescription: [''],
          branchId: currentBranch !== 'all' ? currentBranch : '',
          doctor: isDoctor ? (currentUser.name || '') : ''
      }); 
    }
    setShowOpdForm(true);

    requestAnimationFrame(() => {
      if (opdFormSectionRef.current) {
        // เปลี่ยนจาก block: 'center' เป็น 'start' เพื่อให้ส่วนหัวของฟอร์มชิดขอบบนพอดี
        opdFormSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const handleCancelOpdForm = () => {
    setIsClosingOpdForm(true); 
    
    setTimeout(() => {
      setShowOpdForm(false);
      setEditingOpdIndex(null);
      setIsClosingOpdForm(false);
      
      if (opdSectionRef.current) {
        opdSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 250); 
  };

  const handleSaveOpdRecord = async (closeModalAfter = false) => {
    const shouldCloseModal = closeModalAfter === true;
    if (!newOpdRecord.branchId) {
        showToast('กรุณาเลือกสาขาที่รับบริการ', 'warning');
        return;
    }
    setIsProcessing(true);

    const validTx = Array.isArray(newOpdRecord.tx) 
      ? newOpdRecord.tx.map(t => typeof t === 'string' ? t.trim() : t).filter(Boolean)
      : (newOpdRecord.tx ? [String(newOpdRecord.tx).trim()] : []);

    const nowIso = new Date().toISOString();
    const pid = String(editingId || formData.hn || '').trim();
    const recordToSave = {
      ...newOpdRecord,
      id: newOpdRecord.id || `TRT_${pid}_${Date.now()}`,
      tx: validTx,
      prescription: validTx,
      created_at: newOpdRecord.created_at || nowIso,
      updated_at: nowIso
    };

    let newRecords = [...(formData.opdRecords || [])];
    if (editingOpdIndex !== null) newRecords[editingOpdIndex] = recordToSave;
    else newRecords = [recordToSave, ...newRecords];
    
    newRecords = getSortedOpdRecords(newRecords);
    
    const updatedFormData = { ...formData, opdRecords: newRecords };
    setFormData(updatedFormData);
    if (pid) {
      const cnt = newRecords.length;
      setTreatmentCounts(prev => {
        const updated = { ...prev, [pid]: cnt, [pid.toLowerCase()]: cnt };
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            localStorage.setItem('clinic_treatment_counts', JSON.stringify(updated));
          }
        } catch (e) {}
        return updated;
      });
    }

    // อัปเดตรายการรักษาล่าสุด (recent treatments)
    if (validTx.length > 0) {
      setRecentTreatments(prev => {
        const updated = [...validTx, ...prev.filter(t => !validTx.includes(t))].slice(0, 5);
        return updated;
      });
    }

    const combinedData = {
      ...updatedFormData,
      name: `${updatedFormData.prefix}${updatedFormData.firstName} ${updatedFormData.lastName}`.trim(),
      phone: updatedFormData.phones && updatedFormData.phones.length > 0 ? updatedFormData.phones[0] : '',
      id: editingId || updatedFormData.hn
    };

    try {
      const nowIso = new Date().toISOString();
      const patientId = String(editingId || updatedFormData.hn || '').trim();
      const treatmentRow = recordToSave ? {
        id: String(recordToSave.id || `TRT_${patientId}_${Date.now()}`),
        patient_id: patientId,
        datetime: String(recordToSave.datetime || nowIso),
        date: String(recordToSave.date || (recordToSave.datetime ? recordToSave.datetime.split(' ')[0] : '')),
        time: String(recordToSave.time || (recordToSave.datetime ? recordToSave.datetime.split(' ')[1] || '' : '')),
        doctor: String(recordToSave.doctor || ''),
        chief_complaint: String(recordToSave.chiefComplaint || recordToSave.cc || ''),
        diagnosis: String(recordToSave.diagnosis || recordToSave.dx || ''),
        treatment_detail: String(recordToSave.treatmentDetail || recordToSave.note || ''),
        prescription: validTx,
        vital_signs: {
          bp: recordToSave.bp || recordToSave.vitalSigns?.bp || '',
          pulse: recordToSave.pulse || recordToSave.vitalSigns?.pulse || '',
          weight: recordToSave.weight || recordToSave.vitalSigns?.weight || '',
          height: recordToSave.height || recordToSave.vitalSigns?.height || '',
          temp: recordToSave.temp || recordToSave.vitalSigns?.temp || ''
        },
        attachments: recordToSave.attachments || [],
        cost: Number(recordToSave.cost || 0),
        branch_id: String(recordToSave.branchId || currentBranch?.id || ''),
        created_at: recordToSave.created_at || nowIso,
        updated_at: nowIso
      } : null;

      // 🌟 บันทึกทั้งข้อมูลคนไข้และตาราง treatments พร้อมกันเพื่อลดเวลา Delay และลดปัญหา Race Condition
      const savePromises = [
        callAppScript('SAVE_DATA', 'Patients', combinedData)
      ];
      if (treatmentRow) {
        savePromises.push(callAppScript('SAVE_DATA', 'Treatments', treatmentRow));
      }
      await Promise.all(savePromises);

      if (recordToSave) {
        // 📢 ส่งการแจ้งเตือนบันทึกการรักษา (OPD) - Dual Broadcast
        const pPrefix = (combinedData.prefix || updatedFormData.prefix || '').trim();
        let opdPatientName = combinedData.name?.trim() || `${combinedData.firstName || ''} ${combinedData.lastName || ''}`.trim() || 'คนไข้';
        if (pPrefix && !opdPatientName.startsWith(pPrefix)) {
          opdPatientName = `${pPrefix}${opdPatientName}`;
        }
        const opdHn = combinedData.hn || combinedData.id || '-';
        const opdPhone = combinedData.phone || updatedFormData.phone || (updatedFormData.phones && updatedFormData.phones[0]) || '';
        const opdDiagnosis = recordToSave.diagnosis || recordToSave.dx || recordToSave.chiefComplaint || recordToSave.chief_complaint || recordToSave.cc || '-';
        const opdTreatment = (Array.isArray(validTx) && validTx.length > 0)
          ? validTx.join(', ')
          : (recordToSave.treatmentDetail || recordToSave.note || recordToSave.treatment || '-');
        const opdDoctor = recordToSave.doctor || '-';

        dispatchClinicNotification({
          eventType: 'opd',
          settings: integrationTokens,
          title: '🩺 บันทึกประวัติการรักษาใหม่ (OPD)',
          message: `บันทึกการรักษาคนไข้: ${opdPatientName} (${opdHn})`,
          fields: [
            { name: '👤 คนไข้', value: `${opdPatientName} (${opdHn})`, inline: true },
            { name: '👨‍⚕️ แพทย์ผู้ตรวจ', value: opdDoctor, inline: true },
            { name: '🩺 ผลการวินิจฉัย', value: opdDiagnosis, inline: true },
            { name: '💉 การรักษา/หัตถการ', value: opdTreatment, inline: true },
            { name: '🌡️ ความดัน (BP)', value: recordToSave.bp || recordToSave.vitalSigns?.bp || '-', inline: true },
            ...(opdPhone ? [{ name: '📞 เบอร์ติดต่อ', value: opdPhone, inline: true }] : [])
          ],
          rawPayload: {
            patientName: opdPatientName,
            hn: opdHn,
            phone: opdPhone,
            doctor: opdDoctor,
            diagnosis: opdDiagnosis,
            chiefComplaint: recordToSave.chiefComplaint || recordToSave.chief_complaint || recordToSave.cc || '',
            treatment: opdTreatment,
            treatments: opdTreatment,
            branch: currentBranch?.name || 'สาขาหลัก',
            date: recordToSave.date || new Date().toLocaleDateString('th-TH'),
            datetime: recordToSave.datetime || new Date().toISOString()
          },
          discordColor: 0x7c3aed,
          callAppScript
        }).catch((err) => console.error('[OPD Notification Error]:', err));
      }

      setPatientsData(prev => {
        const pId = String(combinedData.id || combinedData.hn || '').trim().toLowerCase();
        const pHn = String(combinedData.hn || combinedData.id || '').trim().toLowerCase();
        const exists = prev.some(p => {
          const id = String(p.id || '').trim().toLowerCase();
          const hn = String(p.hn || '').trim().toLowerCase();
          return (pId && (id === pId || hn === pId)) || (pHn && (id === pHn || hn === pHn));
        });
        if (exists) {
          return prev.map(p => {
            const id = String(p.id || '').trim().toLowerCase();
            const hn = String(p.hn || '').trim().toLowerCase();
            if ((pId && (id === pId || hn === pId)) || (pHn && (id === pHn || hn === pHn))) {
              return { ...p, ...combinedData, opdRecords: newRecords };
            }
            return p;
          });
        }
        return [{ ...combinedData, opdRecords: newRecords }, ...prev];
      });
      
      if (shouldCloseModal) {
          setShowOpdForm(false);
          setEditingOpdIndex(null);
          showToast('บันทึกประวัติการรักษาเรียบร้อยแล้ว', 'success');
          medModal.close();
      } else {
          setIsClosingOpdForm(true); 
          setTimeout(() => {
            setShowOpdForm(false);
            setEditingOpdIndex(null);
            setIsClosingOpdForm(false);
            // เลื่อนกลับไปที่ตารางประวัติการรักษาหลังจาก Spinner หมุนบันทึกเสร็จเรียบร้อยแล้วเท่านั้น
            if (opdSectionRef.current) {
              opdSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }, 300);
          showToast('บันทึกประวัติการรักษาเรียบร้อยแล้ว', 'success');
      }
    } catch (error) {
      showToast('เกิดข้อผิดพลาดในการบันทึกประวัติการรักษา', 'warning');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteOpdRecord = (index) => {
    showGlobalAlert({
      type: 'warning',
      title: 'ยืนยันการลบประวัติ?',
      text: 'คุณแน่ใจหรือไม่ว่าต้องการลบประวัติการรักษานี้?',
      onConfirm: async () => {
        globalAlert.setIsOpen(false);
        setIsProcessing(true);
        
        const targetOpd = formData.opdRecords ? formData.opdRecords[index] : null;
        const newRecords = [...(formData.opdRecords || [])];
        newRecords.splice(index, 1);
        
        const updatedFormData = { ...formData, opdRecords: newRecords };
        setFormData(updatedFormData);

        const combinedData = {
          ...updatedFormData,
          name: `${updatedFormData.prefix}${updatedFormData.firstName} ${updatedFormData.lastName}`.trim(),
          phone: updatedFormData.phones && updatedFormData.phones.length > 0 ? updatedFormData.phones[0] : '', // อัปเดตการดึง phone
          id: editingId || updatedFormData.hn
        };

        try {
          await callAppScript('SAVE_DATA', 'Patients', combinedData);
          if (targetOpd && targetOpd.id) {
            await callAppScript('DELETE_DATA', 'Treatments', { id: targetOpd.id }).catch(console.error);
          }
          setPatientsData(patientsData.map(p => p.id === combinedData.id ? combinedData : p));
          setIsProcessing(false);
          showToast('ลบประวัติการรักษาเรียบร้อยแล้ว', 'danger');
        } catch (error) {
          setIsProcessing(false);
          showToast('เกิดข้อผิดพลาดในการลบประวัติการรักษา', 'warning');
        }
      }
    });
      };

  const handleSavePatient = async (e) => {
    e.preventDefault();

    if (showOpdForm) {
        showToast('กรุณาบันทึกประวัติการรักษาที่กำลังเพิ่ม/แก้ไขให้เรียบร้อยก่อน', 'warning');
        return;
    }

    // --- เพิ่มการตรวจสอบเลขบัตรประชาชนซ้ำ ---
    if (formData.idCard && formData.idCard.trim() !== '') {
        const isDuplicate = patientsData.some(p => 
            p.idCard === formData.idCard && (p.hn || p.id) !== editingId
        );
        if (isDuplicate) {
            showToast('ไม่สามารถบันทึกได้ เนื่องจากเลขบัตรประชาชนนี้มีอยู่ในระบบแล้ว', 'warning');
            return; // หยุดการทำงาน ไม่ให้บันทึกต่อ
        }
    }
    // ------------------------------------

    setIsProcessing(true);

    // Fix: Generate HN at save time to avoid duplicate HN race condition
    const currentHn = editingId || formData.hn || generateNextHN(patientsData);
    const combinedData = {
      ...formData,
      name: `${formData.prefix}${formData.firstName} ${formData.lastName}`.trim(),
      phone: formData.phones && formData.phones.length > 0 ? formData.phones[0] : '', // อัปเดตให้ดึงเบอร์หลักไปแสดงผลตาราง
      phone1: formData.phones && formData.phones.length > 0 ? formData.phones[0] : '', // เผื่อระบบเก่าดึง phone1 ไปใช้
      hn: currentHn
    };
    delete combinedData.id;

    try {
      await callAppScript('SAVE_DATA', 'Patients', combinedData);
      
      if (editingId) {
        setPatientsData(patientsData.map(p => (p.hn || p.id) === editingId ? { ...p, ...combinedData } : p));
      } else {
        const targetBranchId = combinedData.branchId ?? combinedData.branch_id ?? '';
        const newPatient = { ...combinedData, branchId: targetBranchId, branch_id: targetBranchId, lastVisit: new Date().toISOString().split('T')[0] };
        setPatientsData(previous => [newPatient, ...previous]);
        includePatient(newPatient);
      }
      
      setIsProcessing(false);
      closeMedModal();
      showToast(editingId ? 'บันทึกการแก้ไขข้อมูลเรียบร้อยแล้ว' : 'เพิ่มข้อมูลผู้ป่วยใหม่เรียบร้อยแล้ว', 'success');
      
    } catch (error) {
      setIsProcessing(false);
      showToast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'warning');
    }
  };

  const handleGeneratePdpaLink = async (patient, e) => {
    e.stopPropagation();

    // Check if patient already has a status, require confirmation
    if (patient.pdpaStatus === 'green' || patient.pdpaStatus === 'red') {
        showGlobalAlert({
            type: 'info', // Using info for blue theme if available, otherwise default
            title: 'สร้างลิงก์ขออนุญาตใหม่?',
            text: 'ผู้ป่วยรายนี้ได้ให้ความยินยอม (หรือปฏิเสธ) ไปแล้ว คุณแน่ใจหรือไม่ว่าต้องการสร้างลิงก์ให้ผู้ป่วยทำรายการใหม่? ข้อมูลความยินยอมเดิมจะถูกลบและรอการยืนยันใหม่',
            onConfirm: () => {
                proceedGenerateLink(patient);
            }
        });
        return;
    }

    proceedGenerateLink(patient);
  };

  const proceedGenerateLink = async (patient) => {
    const patientHn = patient.hn || patient.id;
    setProcessingPdpaHn(patientHn);
    setIsProcessing(true);

    const token = Math.random().toString(36).substr(2, 9);
    const expires = new Date().getTime() + 60 * 60 * 1000; // 1 hour

    // Reset specific consents when generating new link
    const updatedPatient = { 
        ...patient, 
        pdpaStatus: 'yellow', 
        pdpaToken: token, 
        pdpaExpires: expires,
        isConsentMarketing: null,
        isConsentReview: null
    };

    try {
        // 1. บันทึกข้อมูลลง Supabase ให้สำเร็จเรียบร้อยก่อน
        await callAppScript('SAVE_DATA', 'Patients', updatedPatient);
        
        // 2. อัปเดตข้อมูล State ในระบบ
        setPatientsData(patientsData.map(p => (p.hn || p.id) === (patient.hn || patient.id) ? updatedPatient : p));

        const link = `${window.location.origin}/?pdpa=${token}&hn=${patient.hn || patient.id}`;

        // 3. คัดลอกลิ้งก์ลงคลิปบอร์ด
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(link).catch(() => {});
            showToast('สร้างลิ้งก์ PDPA และคัดลอกลงคลิปบอร์ดแล้ว (หมดอายุใน 1 ชม.)', 'success');
        } else {
            const textArea = document.createElement("textarea");
            textArea.value = link;
            textArea.style.position = "fixed";
            textArea.style.left = "-999999px";
            textArea.style.top = "-999999px";
            document.body.appendChild(textArea);
            try {
                textArea.focus();
                textArea.select();
                document.execCommand('copy');
                showToast('สร้างลิ้งก์ PDPA และคัดลอกลงคลิปบอร์ดแล้ว (หมดอายุใน 1 ชม.)', 'success');
            } catch (err) {}
            document.body.removeChild(textArea);
        }

        // 4. เมื่อบันทึกฐานข้อมูลสำเร็จแล้ว ค่อยเปิด POPUP QR Code ขึ้นมา
        setPdpaQrModal({ isOpen: true, link: link, patient: updatedPatient });

    } catch (error) {
        console.error("Error generating PDPA link:", error);
        showToast('เกิดข้อผิดพลาดในการบันทึกข้อมูลสร้างลิ้งก์ PDPA', 'warning');
    } finally {
        setIsProcessing(false);
        setProcessingPdpaHn(null);
    }
  };

  const renderPdpaButton = (patient) => {
      const patientHn = patient.hn || patient.id;
      const isCurrentProcessing = processingPdpaHn === patientHn;
      
      // Determine statuses
      const isPdpaAgreed = patient.pdpaStatus === 'green';
      const isTxAgreed = patient.informedConsentStatus === 'green';
      const isMktAgreed = patient.isConsentMarketing === true || patient.isConsentMarketing === 'true';
      const isRevAgreed = patient.isConsentReview === true || patient.isConsentReview === 'true';
      
      const hasAnyConsentAgreed = isPdpaAgreed || isTxAgreed || isMktAgreed || isRevAgreed;

      // Link button renderer
      const renderLinkButton = () => (
          <button 
              disabled={isProcessing}
              onClick={(e) => { e.stopPropagation(); handleGeneratePdpaLink(patient, e); }} 
              className={`mt-1 px-2 py-0.5 rounded-md text-[9px] font-bold border transition-colors flex items-center justify-center gap-1 mx-auto ${
                  isCurrentProcessing
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : isProcessing
                          ? 'bg-slate-50 text-slate-300 border-slate-200 cursor-not-allowed'
                          : 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-100'
              }`}
          >
             {isCurrentProcessing ? (
                 <Loader2 size={10} className="animate-spin text-slate-400" />
             ) : (
                 <Link size={10}/>
             )}
             {isCurrentProcessing ? 'กำลังสร้าง...' : 'ขอยินยอม'}
          </button>
      );

      // Render small green check/red cross badge
      const renderMiniBadge = (label, isAgreed) => (
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
              isAgreed 
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' 
                  : 'bg-rose-50 text-rose-700 border border-rose-100'
          }`}>
              <span>{label}:</span>
              <span className={isAgreed ? 'text-emerald-500 font-black' : 'text-rose-500 font-black'}>
                  {isAgreed ? '✓' : '✗'}
              </span>
          </span>
      );

      // If no consent has been given yet (never consented or only pending link), show ONLY the button
      if (!hasAnyConsentAgreed) {
          return (
              <div className="py-1">
                  {renderLinkButton()}
              </div>
          );
      }

      // If at least one consent is given, show all 4 badges, but HIDE the button
      return (
          <div className="flex flex-col items-center gap-1.5 py-1">
              {/* Top: PDPA / การรักษา */}
              <div className="flex justify-center items-center gap-1.5 w-full">
                  {renderMiniBadge('PDPA', isPdpaAgreed)}
                  {renderMiniBadge('การรักษา', isTxAgreed)}
              </div>
              
              {/* Bottom: MKT / REV */}
              <div className="flex justify-center items-center gap-1.5 w-full">
                  {renderMiniBadge('MKT', isMktAgreed)}
                  {renderMiniBadge('REV', isRevAgreed)}
              </div>
          </div>
      );
  };

  const handleDeleteClick = (patient) => {
    const patientHn = patient.hn || patient.id;
    showGlobalAlert({
      type: 'warning',
      title: 'ยืนยันการลบข้อมูล?',
      text: `คุณแน่ใจหรือไม่ว่าต้องการลบประวัติของ ${getPatientFullName(patient)}? การกระทำนี้ไม่สามารถย้อนกลับได้`,
      onConfirm: async () => {
        globalAlert.setIsOpen(false);
        setIsProcessing(true);
        try {
          await callAppScript('DELETE_DATA', 'Patients', { hn: patientHn, id: patientHn });
          setPatientsData(patientsData.filter(p => (p.hn || p.id) !== patientHn));
          setIsProcessing(false);
          showToast('ลบข้อมูลผู้ป่วยเรียบร้อยแล้ว', 'danger');
        } catch (error) {
          setIsProcessing(false);
          showToast('ลบข้อมูลไม่สำเร็จ', 'warning');
        }
      }
    });
      };

  // --- Responsive View Detection for Virtualization ---
  const [isDesktopView, setIsDesktopView] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1280 : true));
  useEffect(() => {
    const handleResize = () => setIsDesktopView(window.innerWidth >= 1280);
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const renderPatientTableRow = (patient, virtualRow, measureElement) => {
    const txCount = getPatientTreatmentCount(patient);
    const isVip = isPatientVipActive(patient);
    return (
      <tr 
        key={virtualRow.key} 
        ref={measureElement}
        data-index={virtualRow.index}
        data-scroll-key={String(getPatientId(patient))}
        onClick={() => handleOpenEdit(patient, true)} 
        className={
          isVip 
            ? "border-b border-amber-300 bg-gradient-to-r from-amber-200/95 via-yellow-100/95 to-amber-200/90 hover:from-amber-300/95 hover:via-yellow-200 hover:to-amber-300/95 transition-all duration-200 group cursor-pointer text-sm font-data shadow-xs" 
            : "border-b border-slate-50 hover:bg-slate-50/80 transition-colors group cursor-pointer text-sm last:border-0 font-data"
        }
      >
        <td className={`py-4 pl-6 pr-3 whitespace-nowrap font-medium ${isVip ? 'text-amber-900 border-l-4 border-l-amber-500' : 'text-sky-600'}`}>
          <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold font-data tracking-wide ${
            isVip 
              ? 'bg-amber-100 text-amber-950 border border-amber-300 shadow-2xs' 
              : 'bg-sky-50 text-sky-700 border border-sky-100 shadow-2xs'
          }`}>
            {getPatientId(patient)}
          </span>
        </td>
        <td className={`py-4 px-3 font-medium font-data whitespace-nowrap truncate max-w-[190px] ${isVip ? 'text-amber-950 font-bold' : 'text-slate-800'}`} title={getPatientFullName(patient)}>
          {getPatientFullName(patient)}
        </td>
        <td className={`py-4 px-3 font-medium font-data whitespace-nowrap ${isVip ? 'text-amber-900' : 'text-slate-600'}`}>
          {patient.nickname ? (
            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs">
              {patient.nickname}
            </span>
          ) : '-'}
        </td>
        <td className={`py-4 px-3 whitespace-nowrap text-xs ${isVip ? 'text-amber-900/80 font-medium' : 'text-slate-500'}`}>{patient.gender || '-'}</td>
        <td className={`py-4 px-3 whitespace-nowrap text-xs ${isVip ? 'text-amber-900/80 font-medium' : 'text-slate-500'}`}>{patient.dob ? getAgeString(patient.dob).split(' ')[0] + ' ปี' : '-'}</td>
        <td className={`py-4 px-3 font-data text-xs whitespace-nowrap ${isVip ? 'text-amber-900/90 font-medium' : 'text-slate-600'}`}>{formatCitizenId(patient.idCard)}</td>
        <td className={`py-4 px-3 font-data text-xs whitespace-nowrap ${isVip ? 'text-amber-900/90 font-medium' : 'text-slate-600'}`}>{patient.phone || patient.phone1 || '-'}</td>
        <td className={`py-4 px-3 font-data text-xs whitespace-nowrap ${isVip ? 'text-amber-900/90 font-medium' : 'text-slate-500'}`}>{patient.opdRecords && patient.opdRecords.length > 0 ? patient.opdRecords[0].datetime.split(' ')[0] : formatDate(patient.lastVisit)}</td>
        <td className={`py-4 px-3 text-center font-bold font-data whitespace-nowrap ${isVip ? 'text-amber-950 font-black' : 'text-slate-700'}`}>
          <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-slate-100/80 text-xs font-semibold">
            {txCount}
          </span>
        </td>
        <td className="py-4 px-3 text-center whitespace-nowrap min-w-[160px]">{renderPdpaButton(patient)}</td>
        <td className="py-4 pl-3 pr-6 text-right whitespace-nowrap min-w-[145px]">
          <div className="flex items-center justify-end gap-1.5 transition-opacity">
            <button onClick={(e) => { e.stopPropagation(); handlePrintRecord(patient); }} className={`p-2 rounded-lg transition-colors shrink-0 ${isVip ? 'text-amber-700 hover:text-amber-900 hover:bg-amber-200/60' : 'text-sky-400 hover:text-sky-500 hover:bg-sky-50'}`} title="พิมพ์ใบเวชระเบียน"><Printer size={18} /></button>
            <button onClick={(e) => { e.stopPropagation(); handleOpenEdit(patient, false); }} className={`p-2 rounded-lg transition-colors shrink-0 ${isVip ? 'text-amber-700 hover:text-amber-900 hover:bg-amber-200/60' : 'text-slate-400 hover:text-sky-500 hover:bg-sky-50'}`} title="แก้ไขข้อมูล"><Pencil size={18} /></button>
            <button onClick={(e) => { e.stopPropagation(); handleDeleteClick(patient); }} className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors shrink-0" title="ลบข้อมูล"><Trash2 size={18} /></button>
          </div>
        </td>
      </tr>
    );
  };

  const renderPatientMobileCard = (patient, virtualRow, measureElement) => {
    const phoneNum = patient.phone || patient.phone1;
    const ageStr = patient.dob ? getAgeString(patient.dob).split(' ')[0] + ' ปี' : '-';
    const lastVisitStr = patient.opdRecords && patient.opdRecords.length > 0 ? patient.opdRecords[0].datetime.split(' ')[0] : formatDate(patient.lastVisit);
    
    const txCount = getPatientTreatmentCount(patient);
    const isNewPatient = txCount === 0;
    const isVip = isPatientVipActive(patient);
    
    return (
        <div 
          key={virtualRow.key} 
          ref={measureElement}
          data-index={virtualRow.index}
        data-scroll-key={String(getPatientId(patient))}
          onClick={() => handleOpenEdit(patient, true)} 
          className={`p-4 sm:p-5 rounded-2xl shadow-sm flex flex-col cursor-pointer transition-all active:scale-[0.98] ${
            isVip
              ? 'bg-gradient-to-br from-amber-200 via-yellow-100 to-amber-200/90 border-2 border-amber-400 shadow-md shadow-amber-500/15 hover:border-amber-500'
              : 'bg-white border border-slate-100 hover:border-sky-300 hover:shadow-md'
          }`} 
        >
            
            {/* แถวที่ 1: รหัส HN, ป้ายสถานะ และปุ่มจัดการ */}
            <div className="flex justify-between items-center mb-1.5">
                <div className="flex items-center flex-wrap gap-2">
                    <span className={`font-black text-base kanit-text tracking-wide ${isVip ? 'text-amber-950 font-black' : 'text-sky-600'}`}>{getPatientId(patient)}</span>
                    {isVip && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 text-white border border-amber-300/80 shadow-xs flex items-center gap-1">
                        <Crown size={10} className="fill-amber-200 text-white" /> VIP
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                      isNewPatient 
                        ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                        : isVip 
                          ? 'bg-amber-100/90 text-amber-950 border border-amber-300' 
                          : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                    }`}>
                        {isNewPatient ? 'ผู้ป่วยใหม่' : 'ผู้ป่วยเก่า'}
                    </span>
                </div>
                <div className={`text-right whitespace-nowrap px-2 py-1 rounded-lg border shrink-0 ml-2 ${isVip ? 'bg-amber-100/90 border-amber-300 text-amber-950 font-bold' : 'bg-slate-50 border-slate-100'}`}>
                    <span className={`font-medium text-[10px] sm:text-xs kanit-text ${isVip ? 'text-amber-900' : 'text-slate-500'}`}>รับการรักษา</span>
                    <span className={`font-bold text-xs sm:text-sm font-data mx-1 ${isVip ? 'text-amber-950 font-black' : 'text-sky-600'}`}>{txCount}</span>
                    <span className={`font-medium text-[10px] sm:text-xs kanit-text ${isVip ? 'text-amber-900' : 'text-slate-500'}`}>ครั้ง</span>
                </div>
            </div>

            {/* แถวที่ 2: ชื่อคนไข้ และ เบอร์โทรศัพท์ */}
            <div className="mb-3">
                <h4 className={`font-bold text-lg font-data leading-tight ${isVip ? 'text-amber-950 font-bold' : 'text-slate-800'}`}>
                  {getPatientFullName(patient)} {patient.nickname && <span className={`text-sm font-medium font-data ml-1 ${isVip ? 'text-amber-800' : 'text-sky-600'}`}>({patient.nickname})</span>}
                </h4>
                <div className="mt-1.5">
                    {phoneNum ? (
                        <a 
                          href={`tel:${phoneNum}`} 
                          onClick={(e)=>e.stopPropagation()} 
                          className={`inline-flex items-center gap-1.5 font-medium font-data text-[11px] sm:text-xs px-2 py-1 rounded-lg border w-fit transition-colors ${
                            isVip 
                              ? 'bg-amber-100/80 hover:bg-amber-200 text-amber-950 border-amber-300 font-bold' 
                              : 'text-slate-600 hover:text-sky-600 bg-slate-50 border-slate-100'
                          }`}
                        >
                            <Phone size={12} className={isVip ? 'text-amber-700' : 'text-sky-500'} /> {phoneNum}
                        </a>
                    ) : <span className={`text-[10px] block ${isVip ? 'text-amber-800/70' : 'text-slate-400'}`}>- ไม่มีเบอร์ติดต่อ -</span>}
                </div>
            </div>

            {/* แถวที่ 3: ข้อมูลส่วนตัวอื่นๆ */}
            <div className={`p-3 rounded-xl border flex flex-col gap-2 ${
              isVip 
                ? 'bg-amber-100/60 border-amber-300/80 backdrop-blur-xs' 
                : 'bg-slate-50 border-slate-100'
            }`}>
                <div className="flex items-center gap-2 text-xs">
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isVip 
                        ? 'bg-amber-200/90 border-amber-300 text-amber-800' 
                        : 'bg-white shadow-sm border border-slate-100 text-slate-400'
                    }`}><User size={10} /></div>
                    <div className="min-w-0 flex-1 truncate">
                        <span className={`font-medium ${isVip ? 'text-amber-900/80' : 'text-slate-500'}`}>เพศ:</span>
                        <span className={`font-bold ml-1.5 ${isVip ? 'text-amber-950 font-bold' : 'text-slate-700'}`}>{patient.gender || '-'}</span>
                        <span className={`mx-2 ${isVip ? 'text-amber-300' : 'text-slate-300'}`}>|</span>
                        <span className={`font-medium ${isVip ? 'text-amber-900/80' : 'text-slate-500'}`}>อายุ:</span>
                        <span className={`font-bold ml-1.5 ${isVip ? 'text-amber-950 font-bold' : 'text-slate-700'}`}>{ageStr}</span>
                    </div>
                </div>
                {patient.idCard && (
                <div className="flex items-center gap-2 text-xs">
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isVip 
                        ? 'bg-amber-200/90 border-amber-300 text-amber-800' 
                        : 'bg-white shadow-sm border border-slate-100 text-slate-400'
                    }`}><CreditCard size={10} /></div>
                    <div className="min-w-0 flex-1 truncate">
                        <span className={`font-medium ${isVip ? 'text-amber-900/80' : 'text-slate-500'}`}>เลขบัตรฯ:</span>
                        <span className={`font-bold ml-1.5 font-data ${isVip ? 'text-amber-950 font-bold' : 'text-slate-700'}`}>{patient.idCard}</span>
                    </div>
                </div>
                )}
                <div className="flex items-center gap-2 text-xs">
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isVip 
                        ? 'bg-amber-200/90 border-amber-300 text-amber-800' 
                        : 'bg-white shadow-sm border border-slate-100 text-slate-400'
                    }`}><Clock size={10} /></div>
                    <div className="min-w-0 flex-1 truncate">
                        <span className={`font-medium ${isVip ? 'text-amber-900/80' : 'text-slate-500'}`}>รับบริการล่าสุด:</span>
                        <span className={`font-bold ml-1.5 font-data ${isVip ? 'text-amber-950 font-black' : 'text-sky-600'}`}>{lastVisitStr}</span>
                    </div>
                </div>
                
                {/* แถวที่ 3.5: สถานะ PDPA */}
                <div className={`flex items-center gap-2 text-xs mt-1 pt-2 border-t ${
                  isVip ? 'border-amber-300/70' : 'border-slate-200'
                }`}>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isVip 
                        ? 'bg-amber-200/90 border-amber-300 text-amber-800' 
                        : 'bg-white shadow-sm border border-slate-100 text-slate-400'
                    }`}><ShieldCheck size={10} /></div>
                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className={`font-medium ${isVip ? 'text-amber-900/80' : 'text-slate-500'}`}>PDPA:</span>
                        {renderPdpaButton(patient)}
                    </div>
                </div>
            </div>

            {/* แถวที่ 4: ปุ่มจัดการ */}
            <div className={`mt-3 grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t ${
              isVip ? 'border-amber-300/70' : 'border-slate-100'
            }`}>
                <button 
                  onClick={(e) => { e.stopPropagation(); handlePrintRecord(patient); }} 
                  className={`flex items-center justify-center gap-1 sm:gap-2 py-2 px-1 rounded-xl transition-colors font-medium text-xs sm:text-sm kanit-text truncate ${
                    isVip 
                      ? 'bg-amber-100/80 hover:bg-amber-200 text-amber-950 border border-amber-300/70 font-bold shadow-2xs' 
                      : 'text-slate-500 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50'
                  }`}
                >
                    <Printer size={15} className="shrink-0" /> <span className="truncate">พิมพ์</span>
                </button>
                <button 
                  onClick={(e) => { e.stopPropagation(); handleOpenEdit(patient, false); }} 
                  className={`flex items-center justify-center gap-1 sm:gap-2 py-2 px-1 rounded-xl transition-colors font-medium text-xs sm:text-sm kanit-text truncate ${
                    isVip 
                      ? 'bg-amber-100/80 hover:bg-amber-200 text-amber-950 border border-amber-300/70 font-bold shadow-2xs' 
                      : 'text-slate-500 hover:text-sky-600 bg-slate-50 hover:bg-sky-50'
                  }`}
                >
                    <Pencil size={15} className="shrink-0" /> <span className="truncate">แก้ไข</span>
                </button>
                <button 
                  onClick={(e) => { e.stopPropagation(); handleDeleteClick(patient); }} 
                  className={`flex items-center justify-center gap-1 sm:gap-2 py-2 px-1 rounded-xl transition-colors font-medium text-xs sm:text-sm kanit-text truncate ${
                    isVip 
                      ? 'bg-amber-100/80 hover:bg-rose-100 text-amber-950 hover:text-rose-600 border border-amber-300/70 font-bold shadow-2xs' 
                      : 'text-slate-500 hover:text-rose-600 bg-slate-50 hover:bg-rose-50'
                  }`}
                >
                    <Trash2 size={15} className="shrink-0" /> <span className="truncate">ลบ</span>
                </button>
            </div>
        </div>
    );
  };

  return (
    <>
      <div className="fade-in pb-10 relative flex flex-col h-full w-full">
        
        {/* --- 1. Sticky Header --- */}
        <div ref={headerRef} className="sticky z-30 w-full pointer-events-none transition-all duration-300 ease-in-out flex flex-col" style={{ top: 'var(--mobile-header-offset, 0px)' }}>
          <div className="w-full pointer-events-auto sticky-header-bg shrink-0">
            <div className="w-full mx-auto px-4 md:px-8 2xl:px-12 flex flex-row justify-between items-center gap-2 sm:gap-4 sticky-header-inner">
              <div>
                <h1 className="font-bold text-slate-800 tracking-tight kanit-text sticky-header-title">ระบบเวชระเบียน</h1>
                <p className="text-slate-500 kanit-text sticky-header-desc line-clamp-1">จัดการข้อมูลคนไข้ ศูนย์รวมข้อมูลทุกสาขา</p>
              </div>
              <button onClick={handleOpenAdd} className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl sm:rounded-2xl font-semibold shadow-sm transition-transform active:scale-95 shrink-0 ${theme.primary} kanit-text sticky-header-btn px-3 sm:px-6 py-2 sm:py-3`}>
                <Plus size={18} /> <span className="hidden sm:inline">เพิ่มประวัติใหม่</span><span className="sm:hidden font-bold text-xs">เพิ่ม</span>
              </button>
            </div>
          </div>
        </div>

        {/* --- 2. Stats Section (4 การ์ด สรุปคนไข้และยอดการรักษาทั้งหมด) --- */}
        <div className="w-full mx-auto px-4 md:px-8 2xl:px-12 mt-4 mb-0 relative z-20 pointer-events-auto">
           <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
              {/* คนไข้ทั้งหมด */}
              <div className="bg-white p-3.5 sm:p-5 rounded-[1.5rem] sm:rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between relative overflow-hidden group hover:border-sky-200 hover:shadow-md transition-all min-h-[96px] sm:min-h-[140px]">
                <div className="flex items-center gap-2.5 sm:gap-3 mb-1 sm:mb-4 relative z-10">
                  <div className="w-9 h-9 sm:w-12 sm:h-12 bg-sky-50 text-sky-500 border border-sky-100 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 shadow-sm"><Users size={18} className="sm:w-6 sm:h-6" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] sm:text-[11px] font-black text-slate-400 kanit-text uppercase tracking-wider truncate leading-tight" title="คนไข้ทั้งหมด">คนไข้ทั้งหมด</p>
                  </div>
                </div>
                <div className="relative z-10 mt-auto w-full">
                  <p className={`font-black text-slate-800 font-data whitespace-nowrap overflow-hidden mt-0.5 ${getDynamicTextSize(formatStatNumber(stats.total))}`}>{formatStatNumber(stats.total)}</p>
                </div>
                <div className="absolute -bottom-6 -right-6 w-20 h-20 sm:w-24 sm:h-24 bg-sky-50/50 rounded-full opacity-0 group-hover:opacity-100 transition-all duration-500 z-0 pointer-events-none transform group-hover:scale-150"></div>
              </div>

              {/* การรักษาทั้งหมด */}
              <div className="bg-white p-3.5 sm:p-5 rounded-[1.5rem] sm:rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between relative overflow-hidden group hover:border-emerald-200 hover:shadow-md transition-all min-h-[96px] sm:min-h-[140px]">
                <div className="flex items-center gap-2.5 sm:gap-3 mb-1 sm:mb-4 relative z-10">
                  <div className="w-9 h-9 sm:w-12 sm:h-12 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 shadow-sm"><HeartPulse size={18} className="sm:w-6 sm:h-6" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] sm:text-[11px] font-black text-slate-400 kanit-text uppercase tracking-wider truncate leading-tight" title="การรักษาทั้งหมด">การรักษาทั้งหมด</p>
                  </div>
                </div>
                <div className="relative z-10 mt-auto w-full flex items-baseline gap-1.5">
                  <p className={`font-black text-emerald-600 font-data whitespace-nowrap overflow-hidden mt-0.5 ${getDynamicTextSize(formatStatNumber(stats.totalTreatments))}`}>{formatStatNumber(stats.totalTreatments)}</p>
                  <span className="text-xs font-semibold text-emerald-600/70 kanit-text">เคส</span>
                </div>
                <div className="absolute -bottom-6 -right-6 w-20 h-20 sm:w-24 sm:h-24 bg-emerald-50/50 rounded-full opacity-0 group-hover:opacity-100 transition-all duration-500 z-0 pointer-events-none transform group-hover:scale-150"></div>
              </div>

              {/* คนไข้ชาย */}
              <div className="bg-white p-3.5 sm:p-5 rounded-[1.5rem] sm:rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between relative overflow-hidden group hover:border-blue-200 hover:shadow-md transition-all min-h-[96px] sm:min-h-[140px]">
                <div className="flex items-center gap-2.5 sm:gap-3 mb-1 sm:mb-4 relative z-10">
                  <div className="w-9 h-9 sm:w-12 sm:h-12 bg-blue-50 text-blue-500 border border-blue-100 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 shadow-sm"><User size={18} className="sm:w-6 sm:h-6" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] sm:text-[11px] font-black text-slate-400 kanit-text uppercase tracking-wider truncate leading-tight" title="คนไข้ชาย">คนไข้ชาย</p>
                  </div>
                </div>
                <div className="relative z-10 mt-auto w-full">
                  <p className={`font-black text-blue-600 font-data whitespace-nowrap overflow-hidden mt-0.5 ${getDynamicTextSize(formatStatNumber(stats.male))}`}>{formatStatNumber(stats.male)}</p>
                </div>
                <div className="absolute -bottom-6 -right-6 w-20 h-20 sm:w-24 sm:h-24 bg-blue-50/50 rounded-full opacity-0 group-hover:opacity-100 transition-all duration-500 z-0 pointer-events-none transform group-hover:scale-150"></div>
              </div>

              {/* คนไข้หญิง */}
              <div className="bg-white p-3.5 sm:p-5 rounded-[1.5rem] sm:rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between relative overflow-hidden group hover:border-pink-200 hover:shadow-md transition-all min-h-[96px] sm:min-h-[140px]">
                <div className="flex items-center gap-2.5 sm:gap-3 mb-1 sm:mb-4 relative z-10">
                  <div className="w-9 h-9 sm:w-12 sm:h-12 bg-pink-50 text-pink-500 border border-pink-100 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 shadow-sm"><User size={18} className="sm:w-6 sm:h-6" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] sm:text-[11px] font-black text-slate-400 kanit-text uppercase tracking-wider truncate leading-tight" title="คนไข้หญิง">คนไข้หญิง</p>
                  </div>
                </div>
                <div className="relative z-10 mt-auto w-full">
                  <p className={`font-black text-pink-600 font-data whitespace-nowrap overflow-hidden mt-0.5 ${getDynamicTextSize(formatStatNumber(stats.female))}`}>{formatStatNumber(stats.female)}</p>
                </div>
                <div className="absolute -bottom-6 -right-6 w-20 h-20 sm:w-24 sm:h-24 bg-pink-50/50 rounded-full opacity-0 group-hover:opacity-100 transition-all duration-500 z-0 pointer-events-none transform group-hover:scale-150"></div>
              </div>
           </div>
        </div>

        {/* --- 3. Filter Component (Sticky แบบกึ่งกลาง Distribute Vertically) --- */}
        <div 
           ref={filterRef}
           className="w-full pointer-events-none sticky z-20 transition-all duration-300 ease-in-out my-5 sm:my-6 sticky-filter-appt" 
        >
          <div className="w-full mx-auto pointer-events-none relative h-[76px] sm:h-[92px] z-50">
            <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 mx-auto bg-white/95 backdrop-blur-xl border-slate-200 pointer-events-auto origin-top sticky-filter-inner shadow-sm flex flex-row items-center px-4 md:px-8 2xl:px-12 py-3 sm:py-4 transition-all">
              <div className="relative w-full">
                <input 
                  type="text" 
                  placeholder="ค้นหาชื่อ, ชื่อเล่น, รหัส HN, เบอร์โทร หรือเลขบัตรประชาชน..." 
                  value={search} 
                  onChange={(e) => setSearch(e.target.value)} 
                  className="w-full pl-11 pr-10 py-2 sm:py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20 transition-colors shadow-inner font-data truncate" 
                />
                <Search className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 absolute left-3 sm:left-4 top-1/2 -translate-y-1/2" />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-full transition-all"
                    title="ล้างข้อความ"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* --- 4. ตาราง/เนื้อหา --- */}
        <div className="w-full mx-auto px-4 md:px-8 2xl:px-12 mt-0 mb-12 flex-1 flex flex-col pointer-events-auto z-10">
          <div className="flex-1 bg-white rounded-3xl shadow-sm border border-slate-100/50 relative overflow-hidden flex flex-col min-h-[400px]">
              <div className="px-2 sm:px-4 py-4">
                {/* Render active view only: prevents duplicate DOM tree and double-virtualization */}
                {isDesktopView ? (
                  /* --- Desktop View (Table) --- */
                  <div className="overflow-x-auto overflow-y-hidden modern-scrollbar" style={{ WebkitOverflowScrolling: 'touch' }}>
                  <table className="w-full text-left border-collapse min-w-[1375px] table-fixed">
                      <thead>
                        <tr className="text-slate-500 border-b border-slate-100 text-sm">
                          <th className="w-[130px] min-w-[130px] pt-6 pb-4 pl-6 pr-3 font-medium cursor-pointer hover:text-sky-600 transition-colors group select-none kanit-text whitespace-nowrap" onClick={() => requestSort('id')}><div className="flex items-center gap-1.5"><span>รหัส HN</span><ArrowUpDown size={14} className={`transition-opacity ${sortConfig.key === 'id' ? 'opacity-100 text-sky-500' : 'opacity-30 group-hover:opacity-70'}`} /></div></th>
                          <th className="w-[190px] min-w-[190px] pt-6 pb-4 px-3 font-medium text-left kanit-text whitespace-nowrap">ชื่อคนไข้</th>
                          <th className="w-[90px] min-w-[90px] pt-6 pb-4 px-3 font-medium text-left kanit-text whitespace-nowrap">ชื่อเล่น</th>
                          <th className="w-[70px] min-w-[70px] pt-6 pb-4 px-3 font-medium text-left kanit-text whitespace-nowrap">เพศ</th>
                          <th className="w-[75px] min-w-[75px] pt-6 pb-4 px-3 font-medium text-left kanit-text whitespace-nowrap">อายุ</th>
                          <th className="w-[155px] min-w-[155px] pt-6 pb-4 px-3 font-medium cursor-pointer hover:text-sky-600 transition-colors group select-none kanit-text whitespace-nowrap" onClick={() => requestSort('idCard')}><div className="flex items-center gap-1.5"><span>เลขบัตรประชาชน</span><ArrowUpDown size={14} className={`transition-opacity ${sortConfig.key === 'idCard' ? 'opacity-100 text-sky-500' : 'opacity-30 group-hover:opacity-70'}`} /></div></th>
                          <th className="w-[130px] min-w-[130px] pt-6 pb-4 px-3 font-medium cursor-pointer hover:text-sky-600 transition-colors group select-none kanit-text whitespace-nowrap" onClick={() => requestSort('phone')}><div className="flex items-center gap-1.5"><span>เบอร์ติดต่อ</span><ArrowUpDown size={14} className={`transition-opacity ${sortConfig.key === 'phone' ? 'opacity-100 text-sky-500' : 'opacity-30 group-hover:opacity-70'}`} /></div></th>
                          <th className="w-[125px] min-w-[125px] pt-6 pb-4 px-3 font-medium cursor-pointer hover:text-sky-600 transition-colors group select-none kanit-text whitespace-nowrap" onClick={() => requestSort('lastVisit')}><div className="flex items-center gap-1.5"><span>รับบริการล่าสุด</span><ArrowUpDown size={14} className={`transition-opacity ${sortConfig.key === 'lastVisit' ? 'opacity-100 text-sky-500' : 'opacity-30 group-hover:opacity-70'}`} /></div></th>
                          <th className="w-[105px] min-w-[105px] pt-6 pb-4 px-3 font-medium text-center kanit-text whitespace-nowrap">การรักษา(ครั้ง)</th>
                          <th className="w-[160px] min-w-[160px] pt-6 pb-4 px-3 font-medium text-center kanit-text whitespace-nowrap">สถานะการยินยอม</th>
                          <th className="w-[145px] min-w-[145px] pt-6 pb-4 pl-3 pr-6 font-medium text-right kanit-text whitespace-nowrap">จัดการ</th>
                        </tr>
                      </thead>
                    <tbody>
                      {isGlobalLoading ? (
                        Array.from({ length: 5 }).map((_, i) => (
                          <tr key={`skel-med-${i}`} className="border-b border-slate-50">
                            <td className="py-4 pl-6 pr-3"><div className="h-5 w-20 bg-slate-200 rounded-lg animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[150px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-12 bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-8 bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-10 bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[130px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[100px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[90px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3 text-center"><div className="h-4 w-8 bg-slate-200 rounded animate-pulse mx-auto"></div></td>
                            <td className="py-4 px-3 text-center">
                              <div className="flex flex-col items-center gap-1">
                                <div className="flex gap-1">
                                  <div className="h-3.5 w-12 bg-slate-200 rounded animate-pulse"></div>
                                  <div className="h-3.5 w-14 bg-slate-200 rounded animate-pulse"></div>
                                </div>
                              </div>
                            </td>
                            <td className="py-4 pl-3 pr-6"><div className="flex justify-end gap-2 transition-opacity"><div className="h-8 w-8 bg-slate-200 rounded-lg animate-pulse"></div><div className="h-8 w-8 bg-slate-200 rounded-lg animate-pulse"></div><div className="h-8 w-8 bg-slate-200 rounded-lg animate-pulse"></div></div></td>
                          </tr>
                        ))
                      ) : (
                        <PatientVirtualList key={listCacheKey} viewStateRef={viewStateRef} cacheKey={listCacheKey} patients={sortedPatients} renderRow={renderPatientTableRow} mode="table" />
                      )}
                      {isLoadingMore && Array.from({ length: 2 }).map((_, i) => (
                          <tr key={`skel-med-more-${i}`} className="border-b border-slate-50">
                            <td className="py-4 pl-6 pr-3"><div className="h-5 w-20 bg-slate-200 rounded-lg animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[150px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-12 bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-8 bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-10 bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[130px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[100px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3"><div className="h-4 w-full max-w-[90px] bg-slate-200 rounded animate-pulse"></div></td>
                            <td className="py-4 px-3 text-center"><div className="h-4 w-8 bg-slate-200 rounded animate-pulse mx-auto"></div></td>
                            <td className="py-4 px-3 text-center">
                              <div className="flex flex-col items-center gap-1">
                                <div className="flex gap-1">
                                  <div className="h-3.5 w-12 bg-slate-200 rounded animate-pulse"></div>
                                  <div className="h-3.5 w-14 bg-slate-200 rounded animate-pulse"></div>
                                </div>
                              </div>
                            </td>
                            <td className="py-4 pl-3 pr-6"><div className="flex justify-end gap-2 transition-opacity"><div className="h-8 w-8 bg-slate-200 rounded-lg animate-pulse"></div><div className="h-8 w-8 bg-slate-200 rounded-lg animate-pulse"></div><div className="h-8 w-8 bg-slate-200 rounded-lg animate-pulse"></div></div></td>
                          </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* --- Mobile View (Cards) --- */
                <div className="space-y-4 mt-2">
                    {isGlobalLoading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                            <div key={`skel-med-mob-${i}`} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col gap-3">
                                <div className="flex justify-between items-center mb-1.5">
                                    <div className="h-5 w-full max-w-[64px] bg-slate-200 rounded animate-pulse"></div>
                                    <div className="h-5 w-full max-w-[64px] bg-slate-200 rounded-md animate-pulse"></div>
                                </div>
                                <div className="mb-3">
                                    <div className="h-6 w-full max-w-[160px] bg-slate-200 rounded animate-pulse mb-2"></div>
                                    <div className="h-6 w-full max-w-[96px] bg-slate-200 rounded-lg animate-pulse"></div>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 flex flex-col gap-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                        <div className="h-4 w-full max-w-[160px] bg-slate-200 rounded animate-pulse"></div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                        <div className="h-4 w-full max-w-[128px] bg-slate-200 rounded animate-pulse"></div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                        <div className="h-4 w-full max-w-[112px] bg-slate-200 rounded animate-pulse"></div>
                                    </div>
                                    {/* แถวที่ 3.5: สถานะ PDPA (Skeleton) */}
                                    <div className="flex items-center gap-2 mt-1 pt-2 border-t border-slate-200">
                                        <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                        <div className="h-4 w-full max-w-[144px] bg-slate-200 rounded animate-pulse"></div>
                                    </div>
                                </div>
                                {/* แถวที่ 4: ปุ่มจัดการ (Skeleton) */}
                                <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                                    <div className="h-9 bg-slate-200 rounded-xl animate-pulse"></div>
                                    <div className="h-9 bg-slate-200 rounded-xl animate-pulse"></div>
                                    <div className="h-9 bg-slate-200 rounded-xl animate-pulse"></div>
                                </div>
                            </div>
                        ))
                    ) : (
                        <>
                            <PatientVirtualList key={listCacheKey} viewStateRef={viewStateRef} cacheKey={listCacheKey} patients={sortedPatients} renderRow={renderPatientMobileCard} mode="cards" />
                            {isLoadingMore && Array.from({ length: 2 }).map((_, i) => (
                                <div key={`skel-med-mob-more-${i}`} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col gap-3">
                                    <div className="flex justify-between items-center mb-1.5">
                                        <div className="h-5 w-full max-w-[64px] bg-slate-200 rounded animate-pulse"></div>
                                        <div className="h-5 w-full max-w-[64px] bg-slate-200 rounded-md animate-pulse"></div>
                                    </div>
                                    <div className="mb-3">
                                        <div className="h-6 w-full max-w-[160px] bg-slate-200 rounded animate-pulse mb-2"></div>
                                        <div className="h-6 w-full max-w-[96px] bg-slate-200 rounded-lg animate-pulse"></div>
                                    </div>
                                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 flex flex-col gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                            <div className="h-4 w-full max-w-[160px] bg-slate-200 rounded animate-pulse"></div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                            <div className="h-4 w-full max-w-[128px] bg-slate-200 rounded animate-pulse"></div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                            <div className="h-4 w-full max-w-[112px] bg-slate-200 rounded animate-pulse"></div>
                                        </div>
                                        {/* แถวที่ 3.5: สถานะ PDPA (Skeleton) */}
                                        <div className="flex items-center gap-2 mt-1 pt-2 border-t border-slate-200">
                                            <div className="w-full max-w-[20px] h-5 rounded-full bg-slate-200 animate-pulse shrink-0"></div>
                                            <div className="h-4 w-full max-w-[144px] bg-slate-200 rounded animate-pulse"></div>
                                        </div>
                                    </div>
                                    {/* แถวที่ 4: ปุ่มจัดการ (Skeleton) */}
                                    <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                                        <div className="h-9 bg-slate-200 rounded-xl animate-pulse"></div>
                                        <div className="h-9 bg-slate-200 rounded-xl animate-pulse"></div>
                                        <div className="h-9 bg-slate-200 rounded-xl animate-pulse"></div>
                                    </div>
                                </div>
                            ))}
                        </>
                    )}
                </div>
              )}

                <div ref={loadMoreRef} aria-hidden="true" className="h-px w-full shrink-0" />

                {pageError && (
                  <div role="status" className="flex items-center justify-center gap-3 py-4 text-sm text-slate-600 kanit-text">
                    <span>โหลดรายชื่อเพิ่มเติมไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ</span>
                    <button type="button" onClick={retry} className="rounded-lg bg-sky-50 px-3 py-2 font-medium text-sky-700 hover:bg-sky-100">ลองอีกครั้ง</button>
                  </div>
                )}

                {/* แสดงสถานะเมื่อกำลังโหลดข้อมูลแถวถัดไป หรือโหลดครบหมดแล้ว */}
                {isLoadingMore && (
                  <div className="flex items-center justify-center gap-2 py-4 text-xs text-sky-600 kanit-text font-medium">
                    <Loader2 size={16} className="animate-spin text-sky-500" />
                    <span>กำลังโหลดข้อมูลคนไข้เพิ่มเติม...</span>
                  </div>
                )}
                {!hasMore && sortedPatients.length > 0 && !isLoadingMore && (
                  <div className="text-center py-4 text-xs text-slate-400 kanit-text">
                    แสดงข้อมูลผู้ป่วยครบทั้งหมดแล้ว ({sortedPatients.length} รายการ)
                  </div>
                )}
              </div>
          </div>
        </div>
      </div>

      {medModal.isOpen && typeof document !== 'undefined' && createPortal(
        <div className={`fixed inset-0 z-[9999] flex justify-center items-center p-2.5 sm:p-6 [@media(max-height:480px)]:p-1.5 bg-slate-900/40 backdrop-blur-sm ${medModal.isClosing ? 'backdrop-animate-out' : 'fade-in'}`}>
          <div className={`bg-white rounded-[1.5rem] sm:rounded-3xl w-full max-w-5xl h-full max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] [@media(max-height:480px)]:max-h-[96dvh] shadow-2xl flex flex-col transform border border-slate-100 relative overflow-hidden ${medModal.isClosing ? 'modal-animate-out' : 'modal-animate-in'}`}>
            {/* ส่วนหัว Modal เวชระเบียน - ดีไซน์พรีเมียม สวยงามทั้ง Mobile และ Desktop */}
            <div className="p-3 sm:p-4 [@media(max-height:480px)]:py-2 [@media(max-height:480px)]:px-3 border-b border-slate-100 bg-white shrink-0 z-10">
              {/* แถบหลัก Top Row */}
              <div className="flex items-center justify-between gap-3">
                {/* ฝั่งซ้าย: รูปไอคอน + ชื่อคนไข้/HN + อายุ */}
                <div className="flex items-center gap-2.5 sm:gap-3.5 flex-1 min-w-0">
                  <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${editingId ? 'bg-sky-50 text-sky-600 border border-sky-100' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'}`}>
                    {isViewMode ? <FileText className="w-5 h-5" /> : (editingId ? <Pencil className="w-5 h-5" /> : <Plus className="w-5 h-5" />)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base sm:text-lg font-bold text-slate-800 kanit-text truncate leading-tight">
                      {editingId ? `${formData.hn} - ${formData.prefix}${formData.firstName} ${formData.lastName}` : 'เพิ่มเวชระเบียนใหม่'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-0.5">
                      {editingId && (
                        <span className="inline-flex items-center gap-1 bg-sky-50 text-sky-700 border border-sky-200/60 px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-semibold kanit-text shrink-0">
                          <Activity size={11} className="text-sky-500" />
                          การรักษา {formData.opdRecords ? formData.opdRecords.length : 0} ครั้ง
                        </span>
                      )}
                      {isPatientVipActive(formData) && (
                        <span className="inline-flex items-center gap-1 bg-gradient-to-r from-amber-100 to-orange-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-bold kanit-text shrink-0 shadow-2xs">
                          <Crown size={12} className="text-amber-600 fill-amber-400" /> สมาชิก {formData.vipTier || 'VIP'} ({formData.vipExpireDate ? `หมดอายุ ${formatDate(formData.vipExpireDate)}` : 'ตลอดชีพ'})
                        </span>
                      )}
                      <span className="text-xs sm:text-sm text-slate-500 kanit-text truncate">
                        {editingId ? `อายุ ${calculatedAge}` : 'กรอกข้อมูลผู้ป่วยให้ครบถ้วน'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ฝั่งขวา Desktop (sm:flex): เวลาลงทะเบียน + เลือกสาขา + ปุ่มปิด Modal */}
                <div className="hidden lg:flex items-center gap-2.5 shrink-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200/70 kanit-text font-medium whitespace-nowrap shadow-2xs">
                    <Clock size={14} className="text-slate-400 shrink-0" />
                    <span className="whitespace-nowrap">ลงทะเบียน: {formatDateTime(formData.createdAt)}</span>
                  </div>

                  <div className={`text-xs font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-xl border kanit-text transition-colors shrink-0 ${(formData.branchId || formData.branch_id) ? 'bg-sky-50/80 text-slate-700 border-sky-200/80' : 'bg-amber-50/90 text-amber-800 border-amber-200/90'}`}>
                    <Building2 size={14} className={`shrink-0 ${(formData.branchId || formData.branch_id) ? 'text-sky-500' : 'text-amber-500'}`} />
                    <span className="text-slate-500 text-xs font-medium shrink-0">สาขา:</span>
                    <select
                      disabled={isViewMode}
                      value={formData.branchId || formData.branch_id || ''}
                      onChange={(e) => setFormData({ ...formData, branchId: e.target.value, branch_id: e.target.value })}
                      className={`bg-transparent border-0 text-slate-800 font-semibold text-xs focus:ring-0 focus:outline-none disabled:cursor-not-allowed pr-1 py-0 truncate max-w-[160px] ${isViewMode ? 'appearance-none cursor-default' : 'cursor-pointer'}`}
                    >
                      <option value="" className="text-amber-700 font-normal">-- ระบุสาขา --</option>
                      {branchesData && branchesData.length > 0 ? (
                        branchesData.map(b => (
                          <option key={b.id} value={b.id} className="text-slate-800 font-normal">{b.name || b.clinicName || b.id}</option>
                        ))
                      ) : (
                        <option value="main" className="text-slate-800 font-normal">สาขาหลัก</option>
                      )}
                    </select>
                  </div>

                  <button type="button" onClick={closeMedModal} className="text-slate-400 hover:text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-full p-2 transition-colors ml-1"><X size={18} /></button>
                </div>

                {/* ฝั่งขวา Mobile (md:hidden): ปุ่ม X อย่างเดียว */}
                <div className="flex md:hidden items-center shrink-0">
                  <button type="button" onClick={closeMedModal} className="text-slate-400 hover:text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-full p-2 transition-colors"><X size={18} /></button>
                </div>
              </div>

              {/* Mobile Sub-Header (md:hidden): แบ่งเวลากับสาขาอย่างละครึ่ง (50% / 50%) ในแถวเดียวกัน */}
              <div className="flex md:hidden items-center w-full gap-2 mt-2.5 pt-2.5 border-t border-slate-100">
                {/* 50% ฝั่งซ้าย: วันที่และเวลาลงทะเบียน */}
                <div className="w-1/2 flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 bg-slate-50 px-2 py-1.5 rounded-lg border border-slate-200/70 kanit-text font-medium whitespace-nowrap min-w-0 shadow-2xs h-8">
                  <Clock size={11} className="text-slate-400 shrink-0" />
                  <span className="truncate">{formatDateTime(formData.createdAt)}</span>
                </div>

                {/* 50% ฝั่งขวา: ปุ่มเลือกสาขา */}
                <div className={`w-1/2 text-[10px] sm:text-[11px] font-medium flex items-center justify-start gap-1 px-2 py-1.5 rounded-lg border kanit-text transition-colors min-w-0 h-8 ${(formData.branchId || formData.branch_id) ? 'bg-sky-50 text-slate-700 border-sky-200/80' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                  <Building2 size={11} className={`shrink-0 ${(formData.branchId || formData.branch_id) ? 'text-sky-500' : 'text-amber-500'}`} />
                  <span className="text-slate-500 text-[10px] sm:text-[11px] font-medium shrink-0">สาขา:</span>
                  <select
                    disabled={isViewMode}
                    value={formData.branchId || formData.branch_id || ''}
                    onChange={(e) => setFormData({ ...formData, branchId: e.target.value, branch_id: e.target.value })}
                    className={`bg-transparent border-0 text-slate-800 font-semibold text-[10px] sm:text-[11px] focus:ring-0 focus:outline-none disabled:cursor-not-allowed pl-0.5 pr-0 py-0 truncate flex-1 min-w-0 text-left ${isViewMode ? 'appearance-none cursor-default' : 'cursor-pointer'}`}
                  >
                    <option value="" className="text-amber-700 font-normal">-- ระบุสาขา --</option>
                    {branchesData && branchesData.length > 0 ? (
                      branchesData.map(b => (
                        <option key={b.id} value={b.id} className="text-slate-800 font-normal">{b.name || b.clinicName || b.id}</option>
                      ))
                    ) : (
                      <option value="main" className="text-slate-800 font-normal">สาขาหลัก</option>
                    )}
                  </select>
                </div>
              </div>
            </div>
            
            {/* เอาคลาสเว้นระยะด้านล่างที่เหลือทิ้งไว้ออกเหมือนกัน */}
            <div className="p-4 sm:p-5 flex-1 bg-slate-50/30 overflow-y-auto custom-scrollbar">
              <form id="patient-form" onSubmit={handleSavePatient}>
                <fieldset disabled={isViewMode} className="space-y-5 sm:space-y-6 border-none p-0 m-0 min-w-0">
                  


                <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm relative z-10">
                  <div className="border-b border-sky-100 pb-3 mb-4 sm:mb-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 sm:gap-3">
                    <h4 className="text-base sm:text-lg font-bold text-sky-600 flex items-center gap-2 kanit-text">
                      <Users size={20} className="shrink-0" /> ข้อมูลส่วนตัว
                    </h4>
                    {!isViewMode && (
                      <div className="w-full sm:w-auto flex items-stretch sm:items-center gap-1.5 sm:gap-2.5">
                        {/* ปุ่มอ่านบัตรจากเครื่อง Smart Card Reader */}
                        <button
                          type="button" 
                          onClick={() => handleSmartCardRead(false)} 
                          disabled={isReadingCard}
                          className="flex-1 sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-3.5 py-2 sm:py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 active:bg-emerald-200 rounded-xl font-medium transition-all flex items-center justify-center gap-1.5 kanit-text text-xs sm:text-sm border border-emerald-200/80 shadow-xs disabled:opacity-50 cursor-pointer active:scale-95"
                          title="อ่านข้อมูลจากเครื่องอ่านบัตรประชาชน"
                        >
                          {isReadingCard ? (
                            <>
                              <div className="w-3.5 h-3.5 border-2 border-emerald-600/30 border-t-emerald-600 rounded-full animate-spin shrink-0"></div>
                              <span className="hidden sm:inline truncate">กำลังอ่านบัตร...</span>
                              <span className="sm:hidden truncate">กำลังอ่าน...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard size={15} className="shrink-0 text-emerald-600" />
                              <span className="hidden sm:inline truncate">อ่านข้อมูลจากบัตร</span>
                              <span className="sm:hidden truncate">อ่านบัตร</span>
                            </>
                          )}
                        </button>

                        {/* ปุ่มดูข้อมูลบัตรฉบับเต็ม */}
                        {(smartCardInspectData || (typeof window !== 'undefined' && window.AndroidCardBridge)) && (
                          <button
                            type="button" 
                            onClick={() => setShowCardInspectModal(true)}
                            className="flex-1 sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-3.5 py-2 sm:py-1.5 bg-sky-50 text-sky-700 hover:bg-sky-100 active:bg-sky-200 rounded-xl font-medium transition-all flex items-center justify-center gap-1.5 kanit-text text-xs sm:text-sm border border-sky-200/80 shadow-xs cursor-pointer active:scale-95"
                            title="ดูข้อมูลและรูปถ่ายจากบัตรประชาชนฉบับเต็ม"
                          >
                            <Eye size={15} className="shrink-0 text-sky-600" />
                            <span className="hidden sm:inline truncate">ดูข้อมูลบัตรฉบับเต็ม</span>
                            <span className="sm:hidden truncate">ดูบัตร</span>
                          </button>
                        )}

                        {/* ปุ่มสแกนกล้อง (OCR) */}
                        <button 
                          type="button" 
                          onClick={scannerModal.open}
                          className="flex-1 sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-3.5 py-2 sm:py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 active:bg-indigo-200 rounded-xl font-medium transition-all flex items-center justify-center gap-1.5 kanit-text text-xs sm:text-sm border border-indigo-200/80 shadow-xs cursor-pointer active:scale-95"
                          title="สแกนบัตรประชาชนผ่านกล้อง (OCR)"
                        >
                          <ScanText size={15} className="shrink-0 text-indigo-600" />
                          <span className="hidden sm:inline truncate">สแกนจากกล้อง (OCR)</span>
                          <span className="sm:hidden truncate">สแกนกล้อง</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-5">
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">HN <span className="text-rose-500">*</span></label><input required type="text" className={`${theme.input} bg-slate-100 text-slate-500 cursor-not-allowed font-data`} value={formData.hn} disabled readOnly /></div>
                    
                    <div className="relative" style={{ zIndex: 30 }}>
                      <label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">คำนำหน้า <span className="text-rose-500">*</span></label>
                      <div className="relative">
                        <input 
                          required 
                          type="text" 
                          className={`${theme.input} font-data pr-10`} 
                          value={formData.prefix} 
                          onChange={(e) => setFormData({...formData, prefix: e.target.value})} 
                          disabled={isViewMode} 
                          placeholder="พิมพ์หรือเลือก" 
                          onFocus={() => setShowPrefixDropdown(true)} 
                          onBlur={() => setTimeout(() => setShowPrefixDropdown(false), 200)} 
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                          <ChevronDown size={18} className={`transition-transform duration-200 ${showPrefixDropdown ? 'rotate-180' : ''}`} />
                        </div>
                        {showPrefixDropdown && !isViewMode && (
                          <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-200 origin-top">
                            {['นาย', 'นาง', 'นางสาว', 'ด.ช.', 'ด.ญ.', 'พระ', 'ดร.', 'นพ.', 'พญ.', 'ทพ.', 'ว่าที่ ร.ต.'].map(opt => (
                              <div 
                                key={opt} 
                                onMouseDown={(e) => { e.preventDefault(); setFormData({...formData, prefix: opt}); setShowPrefixDropdown(false); }} 
                                className={`px-3 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-slate-50 last:border-0 font-data text-sm transition-colors ${formData.prefix === opt ? 'bg-sky-50 text-sky-600 font-bold' : 'text-slate-700'}`}
                              >
                                {opt}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-2 lg:col-span-1"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ชื่อ <span className="text-rose-500">*</span></label><input required type="text" className={`${theme.input} font-data`} value={formData.firstName} onChange={(e) => setFormData({...formData, firstName: e.target.value})} /></div>
                    <div className="md:col-span-2 lg:col-span-1"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">นามสกุล <span className="text-rose-500">*</span></label><input required type="text" className={`${theme.input} font-data`} value={formData.lastName} onChange={(e) => setFormData({...formData, lastName: e.target.value})} /></div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ชื่อเล่น</label><input type="text" className={`${theme.input} font-data`} value={formData.nickname} onChange={(e) => setFormData({...formData, nickname: e.target.value})} /></div>
                    <div className="relative">
                      <label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">วัน/เดือน/ปีเกิด <span className="text-rose-500">*</span></label>
                      <div ref={dobWrapperRef} className="relative group">
                        <input required type="text" className={`${theme.input} pr-12 font-data`} value={formData.dob} onChange={handleDobChange} placeholder="วว/ดด/ปปปป" maxLength="10" />
                        {!isViewMode && (<button type="button" onClick={handleOpenCalendar} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-sky-500 hover:bg-slate-100 rounded-xl transition-colors"><CalendarIcon size={20} /></button>)}
                      </div>
                    </div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">อายุ</label><input type="text" className={`${theme.input} bg-slate-100 text-slate-500 font-data`} value={calculatedAge} disabled readOnly /></div>
                    <div>
                      <label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">เพศ <span className="text-rose-500">*</span></label>
                      <CustomSelect value={formData.gender} onChange={(val) => setFormData({...formData, gender: val})} options={[{value:'', label:'เลือก'}, 'ชาย', 'หญิง', 'ไม่ระบุ']} disabled={isViewMode} />
                    </div>
                    <div className="md:col-span-2"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">หมายเลขบัตรประชาชน/พาสปอร์ต</label><input type="text" className={`${theme.input} font-data`} value={formData.idCard} onChange={(e) => setFormData({...formData, idCard: e.target.value})} maxLength="13" /></div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">สัญชาติ</label><input type="text" className={`${theme.input} font-data`} value={formData.nationality} onChange={(e) => setFormData({...formData, nationality: e.target.value})} /></div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">เชื้อชาติ</label><input type="text" className={`${theme.input} font-data`} value={formData.ethnicity} onChange={(e) => setFormData({...formData, ethnicity: e.target.value})} /></div>
                    <div>
                      <label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ศาสนา</label>
                                            <input 
                        type="text" 
                        list="med-religion-list"
                        className={`${theme.input} font-data`} 
                        value={formData.religion} 
                        onChange={(e) => setFormData({...formData, religion: e.target.value})} 
                        placeholder="ระบุศาสนา"
                      />
                      <datalist id="med-religion-list">
                        <option value="พุทธ" />
                        <option value="คริสต์" />
                        <option value="อิสลาม" />
                        <option value="พราหมณ์-ฮินดู" />
                        <option value="ซิกข์" />
                        <option value="ไม่ระบุ" />
                      </datalist>
                    </div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">อาชีพ</label><input type="text" className={`${theme.input} font-data`} value={formData.occupation} onChange={(e) => setFormData({...formData, occupation: e.target.value})} /></div>
                  </div>
                </div>

                <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm relative z-10">
                  <h4 className="text-lg font-bold text-sky-600 border-b border-sky-100 pb-3 mb-5 flex items-center gap-2 kanit-text"><MapPin size={20} /> ข้อมูลติดต่อ</h4>
                  
                  {/* --- ส่วนที่ 1: ที่อยู่ตามบัตรประชาชน --- */}
                  <div className="mb-6">
                    <h5 className="font-semibold text-slate-700 mb-3 kanit-text">ที่อยู่ตามบัตรประชาชน</h5>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
                      <div className="md:col-span-2"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ที่อยู่ (เลขที่) / ชื่อหมู่บ้าน / อาคาร</label><input type="text" className={`${theme.input} font-data`} value={formData.address} onChange={(e) => setFormData({...formData, address: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">หมู่ที่</label><input type="text" className={`${theme.input} font-data`} value={formData.moo} onChange={(e) => setFormData({...formData, moo: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ซอย/ถนน</label><input type="text" className={`${theme.input} font-data`} value={formData.road} onChange={(e) => setFormData({...formData, road: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">แขวง/ตำบล</label><input type="text" className={`${theme.input} font-data`} value={formData.subDistrict} onChange={(e) => setFormData({...formData, subDistrict: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">เขต/อำเภอ</label><input type="text" className={`${theme.input} font-data`} value={formData.district} onChange={(e) => setFormData({...formData, district: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">จังหวัด</label><input type="text" className={`${theme.input} font-data`} value={formData.province} onChange={(e) => setFormData({...formData, province: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">รหัสไปรษณีย์</label><input type="text" className={`${theme.input} font-data`} value={formData.zipcode} onChange={(e) => setFormData({...formData, zipcode: e.target.value})} maxLength="5" disabled={isViewMode} /></div>
                    </div>
                  </div>

                  <div className="h-px w-full bg-slate-100 my-6"></div>

                  {/* --- ส่วนที่ 2: ที่อยู่ปัจจุบัน --- */}
                  <div className="mb-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                      <h5 className="font-semibold text-slate-700 kanit-text">ที่อยู่ปัจจุบัน <span className="text-slate-400 font-normal text-xs">(ที่สามารถติดต่อได้)</span></h5>
                      {!isViewMode && (
                        <button type="button" onClick={copyAddressToCurrent} className="text-xs bg-sky-50 text-sky-600 hover:bg-sky-100 px-3 py-1.5 rounded-lg kanit-text transition-colors font-medium flex items-center justify-center gap-1.5 w-full sm:w-auto">
                          <MapPin size={14} /> ใช้ที่อยู่เดียวกับบัตรประชาชน
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
                      <div className="md:col-span-2"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ที่อยู่ (เลขที่) / ชื่อหมู่บ้าน / อาคาร</label><input type="text" className={`${theme.input} font-data`} value={formData.curAddress} onChange={(e) => setFormData({...formData, curAddress: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">หมู่ที่</label><input type="text" className={`${theme.input} font-data`} value={formData.curMoo} onChange={(e) => setFormData({...formData, curMoo: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ซอย/ถนน</label><input type="text" className={`${theme.input} font-data`} value={formData.curRoad} onChange={(e) => setFormData({...formData, curRoad: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">แขวง/ตำบล</label><input type="text" className={`${theme.input} font-data`} value={formData.curSubDistrict} onChange={(e) => setFormData({...formData, curSubDistrict: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">เขต/อำเภอ</label><input type="text" className={`${theme.input} font-data`} value={formData.curDistrict} onChange={(e) => setFormData({...formData, curDistrict: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">จังหวัด</label><input type="text" className={`${theme.input} font-data`} value={formData.curProvince} onChange={(e) => setFormData({...formData, curProvince: e.target.value})} disabled={isViewMode} /></div>
                      <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">รหัสไปรษณีย์</label><input type="text" className={`${theme.input} font-data`} value={formData.curZipcode} onChange={(e) => setFormData({...formData, curZipcode: e.target.value})} maxLength="5" disabled={isViewMode} /></div>
                    </div>
                  </div>

                  <div className="h-px w-full bg-slate-100 my-6"></div>

                  {/* --- ส่วนที่ 3: เบอร์โทรศัพท์ (Dynamic) --- */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2.5 ml-1 kanit-text">เบอร์โทรศัพท์ <span className="text-rose-500">*</span></label>
                    <div className="space-y-3 max-w-md">
                        {formData.phones.map((phone, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                                <input 
                                  required 
                                  type="tel" 
                                  className={`${theme.input} py-2.5 font-data`} 
                                  value={phone} 
                                  onChange={(e) => handlePatientPhoneChange(idx, e.target.value)} 
                                  placeholder="08X-XXX-XXXX" 
                                  disabled={isViewMode} 
                                />
                                {formData.phones.length > 1 && !isViewMode && (
                                    <button type="button" onClick={() => removePatientPhone(idx)} className="p-2.5 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors shrink-0 border border-transparent hover:border-rose-100"><Trash2 size={20} /></button>
                                )}
                            </div>
                        ))}
                        {!isViewMode && (
                            <button type="button" onClick={addPatientPhone} className="text-xs sm:text-sm font-medium text-sky-500 hover:text-sky-600 flex items-center justify-center gap-1.5 mt-2 bg-sky-50 hover:bg-sky-100 px-4 py-2 rounded-xl transition-colors kanit-text w-full sm:w-auto border border-sky-100">
                                <Plus size={16} /> เพิ่มเบอร์โทรศัพท์ติดต่อ
                            </button>
                        )}
                    </div>
                  </div>

                </div>

                <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm">
                  <h4 className="text-lg font-bold text-sky-600 border-b border-sky-100 pb-3 mb-5 flex items-center gap-2 kanit-text"><Phone size={20} /> ผู้ติดต่อกรณีฉุกเฉิน</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ชื่อผู้ติดต่อ</label><input type="text" className={`${theme.input} font-data`} value={formData.emName} onChange={(e) => setFormData({...formData, emName: e.target.value})} /></div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">เกี่ยวข้องเป็น</label><input type="text" className={`${theme.input} font-data`} value={formData.emRelation} onChange={(e) => setFormData({...formData, emRelation: e.target.value})} /></div>
                    <div><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">เบอร์โทรศัพท์ <span className="text-rose-500">*</span></label><input type="tel" className={`${theme.input} font-data`} value={formData.emPhone} onChange={(e) => setFormData({...formData, emPhone: e.target.value})} /></div>
                    <div className="md:col-span-2 lg:col-span-3"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ที่อยู่ที่ติดต่อได้</label><input type="text" className={`${theme.input} font-data`} value={formData.emAddress} onChange={(e) => setFormData({...formData, emAddress: e.target.value})} /></div>
                  </div>
                </div>

                <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm relative z-10">                  <h4 className="text-lg font-bold text-sky-600 border-b border-sky-100 pb-3 mb-5 flex items-center gap-2 kanit-text"><Stethoscope size={20} /> ข้อมูลสุขภาพเบื้องต้น</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">หมู่เลือด</label>
                      <CustomSelect value={formData.bloodGroup} onChange={(val) => setFormData({...formData, bloodGroup: val})} options={[{value:'', label:'ไม่ทราบ'}, 'A', 'B', 'O', 'AB']} disabled={isViewMode} />
                    </div>
                    <div className="md:col-span-2"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">อาการสำคัญที่มาพบแพทย์ <span className="text-rose-500">*</span></label><textarea required rows="2" className={`${theme.input} resize-none font-data`} value={formData.chiefComplaint} onChange={(e) => setFormData({...formData, chiefComplaint: e.target.value})}></textarea></div>
                    <div className="md:col-span-2"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">ประวัติการแพ้อาหาร/ยา/สมุนไพร (ถ้ามี)</label><textarea rows="2" className={`${theme.input} resize-none font-data`} value={formData.allergies} onChange={(e) => setFormData({...formData, allergies: e.target.value})}></textarea></div>
                    <div className="md:col-span-2"><label className="block text-sm font-medium text-slate-600 mb-1.5 ml-1 kanit-text">โรคประจำตัว (ถ้ามี)</label><textarea rows="2" className={`${theme.input} resize-none font-data`} value={formData.underlyingDisease} onChange={(e) => setFormData({...formData, underlyingDisease: e.target.value})}></textarea></div>
                  </div>
                </div>

                {/* Consent Status Section (Only visible if editing an existing record) */}
                {editingId && (() => {
                    const pat = patientsData.find(p => (p.hn || p.id) === (formData.hn || formData.id)) || formData;
                    return (
                        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm relative z-10 animate-in fade-in duration-300">
                            <div className="border-b border-sky-100 pb-3 mb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                <h4 className="text-lg font-bold text-sky-600 flex items-center gap-2 kanit-text"><ShieldCheck size={20} /> สถานะความยินยอมระบบออนไลน์</h4>
                                {!isViewMode && (
                                     <button 
                                         type="button" 
                                         onClick={(e) => handleGeneratePdpaLink(pat, e)} 
                                         disabled={isProcessing}
                                         className="text-xs sm:text-sm px-3 py-1.5 bg-amber-50 text-amber-600 hover:bg-amber-100 rounded-xl font-medium transition-colors flex items-center gap-1.5 kanit-text border border-amber-200 shadow-sm disabled:opacity-50"
                                     >
                                         {isProcessing && processingPdpaHn === (pat.hn || pat.id) ? (
                                             <Loader2 size={16} className="animate-spin text-amber-600" />
                                         ) : (
                                             <Link size={16} />
                                         )}
                                         {isProcessing && processingPdpaHn === (pat.hn || pat.id) ? 'กำลังสร้าง...' : 'สร้างลิงก์ขอยินยอม (PDPA & การรักษา)'}
                                     </button>
                                 )}
                            </div>
                            
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {/* Column 1: PDPA Consent */}
                                <div className="border border-slate-100 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
                                    <div>
                                        <h5 className="font-bold text-slate-700 text-sm kanit-text mb-3 flex items-center gap-1.5"><ShieldCheck size={16} className="text-sky-500"/> 1. ความยินยอมข้อมูลส่วนบุคคล (PDPA)</h5>
                                        {pat.pdpaStatus === 'green' ? (
                                            <div className="space-y-4">
                                                <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100 flex flex-col justify-center items-center text-center">
                                                    <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-emerald-500 mb-2 shadow-sm"><ShieldCheck size={20}/></div>
                                                    <h6 className="font-bold text-emerald-700 kanit-text text-base">ยินยอมให้เก็บและใช้ข้อมูลแล้ว</h6>
                                                    <p className="text-[11px] text-emerald-600 mt-1">ผู้ป่วยให้ความยินยอมเมื่อ: {pat.pdpaTimestamp ? new Date(pat.pdpaTimestamp).toLocaleString('th-TH') : '-'}</p>
                                                </div>
                                                <div className="space-y-2">
                                                    <div className="bg-white p-2.5 rounded-lg border border-slate-200/60 flex justify-between items-center text-xs">
                                                        <span className="font-medium text-slate-500 kanit-text">การตลาด (Marketing)</span>
                                                        <span className={`font-bold flex items-center gap-1 ${pat.isConsentMarketing ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                            {pat.isConsentMarketing ? <><CheckCircle2 size={14}/> ยินยอม</> : <><XCircle size={14}/> ไม่ยินยอม</>}
                                                        </span>
                                                    </div>
                                                    <div className="bg-white p-2.5 rounded-lg border border-slate-200/60 flex justify-between items-center text-xs">
                                                        <span className="font-medium text-slate-500 kanit-text">การรีวิว (Review)</span>
                                                        <span className={`font-bold flex items-center gap-1 ${pat.isConsentReview ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                            {pat.isConsentReview ? <><CheckCircle2 size={14}/> ยินยอม</> : <><XCircle size={14}/> ไม่ยินยอม</>}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : pat.pdpaStatus === 'red' ? (
                                            <div className="bg-rose-50 p-4 rounded-xl border border-rose-100 flex flex-col justify-center items-center text-center">
                                                <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-rose-500 mb-2 shadow-sm"><XCircle size={20}/></div>
                                                <h6 className="font-bold text-rose-700 kanit-text text-base">ไม่ยินยอม</h6>
                                                <p className="text-xs text-rose-600 mt-1">ผู้ป่วยปฏิเสธการให้ความยินยอม (จำเป็นต้องยินยอมเพื่อรับบริการ)</p>
                                                <div className="text-[10px] text-rose-400 mt-2">
                                                    <p>ทำรายการเมื่อ: {pat.pdpaTimestamp ? new Date(pat.pdpaTimestamp).toLocaleString('th-TH') : '-'}</p>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="bg-white p-6 rounded-xl border border-slate-200 border-dashed flex flex-col justify-center items-center text-center min-h-[160px]">
                                                <div className="w-10 h-10 bg-slate-50 rounded-full flex items-center justify-center text-slate-400 mb-2 shadow-sm"><FileText size={20}/></div>
                                                <h6 className="font-bold text-slate-600 kanit-text text-sm">ยังไม่มีข้อมูลความยินยอม</h6>
                                                <p className="text-xs text-slate-400 mt-1">กรุณาสร้างลิงก์ขอยินยอมให้ผู้ป่วยทำรายการ</p>
                                            </div>
                                        )}
                                    </div>
                                    
                                    {pat.pdpaStatus === 'green' && (
                                        <div className="text-[10px] text-slate-400 mt-4 pt-3 border-t border-slate-200/50 space-y-0.5">
                                            <p><strong>IP Address:</strong> {pat.pdpaIpAddress || '-'}</p>
                                            <p className="truncate" title={pat.pdpaUserAgent || '-'}><strong>อุปกรณ์:</strong> {pat.pdpaUserAgent || '-'}</p>
                                        </div>
                                    )}
                                </div>

                                {/* Column 2: Informed Consent */}
                                <div className="border border-slate-100 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
                                    <div>
                                        <h5 className="font-bold text-slate-700 text-sm kanit-text mb-3 flex items-center gap-1.5"><HeartPulse size={16} className="text-sky-500"/> 2. ใบยินยอมรับการรักษาพยาบาล (Informed Consent)</h5>
                                        {pat.informedConsentStatus === 'green' ? (
                                            <div className="space-y-3">
                                                <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-100 flex flex-col justify-center items-center text-center">
                                                    <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-emerald-500 mb-2 shadow-sm"><CheckSquare size={20}/></div>
                                                    <h6 className="font-bold text-emerald-700 kanit-text text-sm">ยินยอมรับการรักษาพยาบาลแล้ว</h6>
                                                    <p className="text-[11px] text-emerald-600 mt-1 font-medium">
                                                        ลงนามโดย: {pat.informedConsentSignerType === 'patient' ? 'ผู้ป่วยเอง' : `ผู้แทนโดยชอบธรรม (${pat.informedConsentRepresentativeName || '-'})`}
                                                     </p>
                                                     {pat.informedConsentSignerType === 'representative' && (
                                                         <p className="text-[10px] text-emerald-500 font-medium">ความเกี่ยวข้อง: {pat.informedConsentRepresentativeRelation || '-'}</p>
                                                     )}
                                                    <p className="text-[10px] text-emerald-500 mt-0.5">ยินยอมเมื่อ: {pat.informedConsentTimestamp ? new Date(pat.informedConsentTimestamp).toLocaleString('th-TH') : '-'}</p>
                                                </div>

                                                {/* Signature Display */}
                                                {pat.informedConsentSignatureUrl && (
                                                    <div className="bg-white p-2.5 rounded-lg border border-slate-200/60 flex flex-col items-center">
                                                        <span className="text-[10px] font-bold text-slate-400 mb-1 self-start kanit-text">ภาพลายมือชื่อ (E-Signature)</span>
                                                        <div className="bg-slate-50 border border-slate-100 rounded-md p-1.5 w-full flex items-center justify-center h-16 overflow-hidden relative">
                                                            <img 
                                                                src={pat.informedConsentSignatureUrl} 
                                                                alt="E-Signature" 
                                                                className="max-h-full max-w-full object-contain pointer-events-none"
                                                                onError={(e) => {
                                                                    e.target.style.display = 'none';
                                                                    e.target.parentNode.innerHTML = '<span class="text-xs text-slate-400 font-medium">รูปภาพลายเซ็น</span>';
                                                                }}
                                                            />
                                                        </div>
                                                        <div className="grid grid-cols-2 gap-2 w-full mt-3">
                                                            <a 
                                                                href={pat.informedConsentSignatureUrl} 
                                                                target="_blank" 
                                                                rel="noopener noreferrer" 
                                                                className="w-full h-10 px-1.5 sm:px-3.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 hover:text-slate-900 text-[11px] sm:text-xs font-bold rounded-xl flex items-center justify-center gap-1 sm:gap-1.5 transition-all border border-slate-200 text-center truncate"
                                                            >
                                                                <ExternalLink size={14} className="shrink-0" />
                                                                <span className="truncate">ดูลายเซ็นขนาดเต็ม</span>
                                                            </a>
                                                            <button
                                                                type="button"
                                                                onClick={() => handlePrintInformedConsent(pat)}
                                                                className="w-full h-10 px-1.5 sm:px-3.5 bg-indigo-500 hover:bg-indigo-600 active:scale-95 text-white text-[11px] sm:text-xs font-bold rounded-xl shadow-sm shadow-indigo-500/20 flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer text-center truncate"
                                                            >
                                                                <Printer size={14} className="shrink-0" />
                                                                <span className="truncate">พิมพ์ใบยินยอม (A4)</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="bg-white p-6 rounded-xl border border-slate-200 border-dashed flex flex-col justify-center items-center text-center min-h-[160px]">
                                                <div className="w-10 h-10 bg-slate-50 rounded-full flex items-center justify-center text-slate-400 mb-2 shadow-sm"><FileText size={20}/></div>
                                                <h6 className="font-bold text-slate-600 kanit-text text-sm">ยังไม่มีข้อมูลการยินยอมการรักษา</h6>
                                                <p className="text-xs text-slate-400 mt-1">กรุณาสร้างลิงก์ขอยินยอมให้ผู้ป่วยทำรายการ</p>
                                            </div>
                                        )}
                                    </div>
                                    
                                    {pat.informedConsentStatus === 'green' && (
                                        <div className="text-[10px] text-slate-400 mt-4 pt-3 border-t border-slate-200/50 space-y-0.5">
                                            <p><strong>IP Address:</strong> {pat.informedConsentIpAddress || '-'}</p>
                                            <p className="truncate" title={pat.informedConsentUserAgent || '-'}><strong>อุปกรณ์:</strong> {pat.informedConsentUserAgent || '-'}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })()}

                <section aria-labelledby="patient-benefits-heading" className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm relative z-10 space-y-5 sm:space-y-6">
                  <div className="border-b border-sky-100 pb-3">
                    <h4 id="patient-benefits-heading" className="text-lg font-bold text-sky-600 kanit-text">สมาชิกและสิทธิประโยชน์</h4>
                    <p className="text-sm text-slate-500 kanit-text mt-1">สถานะ VIP คอร์สคงเหลือ และคูปองของคนไข้</p>
                  </div>
                {/* VIP Membership Form Section */}
                <div className="relative">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-amber-200/60 gap-2">
                    <h5 className="text-base font-semibold text-amber-900 flex items-center gap-2 kanit-text">
                      <span className="p-1.5 rounded-xl bg-amber-500 text-white shadow-sm">
                        <Crown size={18} className="fill-amber-200" />
                      </span>
                      สมาชิก VIP
                    </h5>
                    <div className="flex items-center gap-3 select-none">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(formData.isVip)}
                        disabled={isViewMode}
                        onClick={() => {
                          const next = !formData.isVip;
                          const today = new Date().toISOString().split('T')[0];
                          const expObj = next ? calculateVipExpiry(formData.vipExpireDate, 1) : null;
                          const expStr = expObj ? expObj.expireDateStr : '';
                          setFormData({
                            ...formData,
                            isVip: next,
                            vipStartDate: next ? (formData.vipStartDate || today) : '',
                            vipExpireDate: next ? (formData.vipExpireDate || expStr) : '',
                            vipTier: formData.vipTier || 'VIP'
                          });
                        }}
                        className={`relative inline-flex h-6 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-300 ease-in-out focus:outline-none ${
                          formData.isVip ? 'bg-gradient-to-r from-amber-500 to-amber-600 shadow-sm' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-300 ease-in-out ${
                            formData.isVip ? 'translate-x-6' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <span className="text-xs font-bold text-amber-900 kanit-text min-w-[70px]">
                        {formData.isVip ? 'เปิดสถานะ VIP' : 'ปิด (ไม่ใช่ VIP)'}
                      </span>
                    </div>
                  </div>

                  {/* Smooth Expandable Accordion Body */}
                  <div
                    className={`transition-all duration-300 ease-in-out overflow-hidden ${
                      formData.isVip ? 'max-h-[700px] opacity-100 mt-4' : 'max-h-0 opacity-0 mt-0 pointer-events-none'
                    }`}
                  >
                    <div className="space-y-4 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-amber-900 mb-1.5 kanit-text">
                            ระดับสมาชิก (Tier)
                          </label>
                          <input
                            type="text"
                            disabled={isViewMode}
                            value={formData.vipTier || 'VIP'}
                            onChange={(e) => setFormData({ ...formData, vipTier: e.target.value })}
                            placeholder="เช่น VIP, Gold, Platinum"
                            className="w-full px-3.5 py-2.5 bg-white border border-amber-300 rounded-xl outline-none focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400 font-data text-xs text-slate-800 transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-amber-900 mb-1.5 kanit-text">
                            วันที่เริ่มสมาชิก
                          </label>
                          <input
                            type="date"
                            disabled={isViewMode}
                            value={formData.vipStartDate || ''}
                            onChange={(e) => setFormData({ ...formData, vipStartDate: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-white border border-amber-300 rounded-xl outline-none focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400 font-data text-xs text-slate-800 transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-amber-900 mb-1.5 kanit-text">
                            วันหมดอายุสมาชิก (เที่ยงคืน)
                          </label>
                          <input
                            type="date"
                            disabled={isViewMode}
                            value={typeof formData.vipExpireDate === 'object' && formData.vipExpireDate !== null ? (formData.vipExpireDate.expireDateStr || '') : (formData.vipExpireDate || '')}
                            onChange={(e) => setFormData({ ...formData, vipExpireDate: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-white border border-amber-300 rounded-xl outline-none focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400 font-data text-xs text-amber-900 font-bold transition-all"
                          />
                        </div>
                      </div>

                      {!isViewMode && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[11px] font-bold text-amber-900 kanit-text mr-1">
                            ปรับวันหมดอายุเร็ว:
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const exp = calculateVipExpiry(formData.vipExpireDate, 1);
                              setFormData({ ...formData, isVip: true, vipExpireDate: exp.expireDateStr, vipStartDate: formData.vipStartDate || new Date().toISOString().split('T')[0] });
                            }}
                            className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 rounded-xl text-xs font-bold border border-amber-300 shadow-2xs transition-all active:scale-95"
                          >
                            +1 เดือน (สิ้นเดือน)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const exp = calculateVipExpiry(formData.vipExpireDate, 3);
                              setFormData({ ...formData, isVip: true, vipExpireDate: exp.expireDateStr, vipStartDate: formData.vipStartDate || new Date().toISOString().split('T')[0] });
                            }}
                            className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 rounded-xl text-xs font-bold border border-amber-300 shadow-2xs transition-all active:scale-95"
                          >
                            +3 เดือน
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const exp = calculateVipExpiry(formData.vipExpireDate, 12);
                              setFormData({ ...formData, isVip: true, vipExpireDate: exp.expireDateStr, vipStartDate: formData.vipStartDate || new Date().toISOString().split('T')[0] });
                            }}
                            className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 rounded-xl text-xs font-bold border border-amber-300 shadow-2xs transition-all active:scale-95"
                          >
                            +1 ปี
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormData({ ...formData, isVip: true, vipExpireDate: '2099-12-31', vipStartDate: formData.vipStartDate || new Date().toISOString().split('T')[0] });
                            }}
                            className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-bold shadow-2xs transition-all active:scale-95"
                          >
                            ตลอดชีพ
                          </button>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-amber-900 mb-1.5 kanit-text">
                          หมายเหตุสมาชิก VIP
                        </label>
                        <input
                          type="text"
                          disabled={isViewMode}
                          value={formData.vipNotes || ''}
                          onChange={(e) => setFormData({ ...formData, vipNotes: e.target.value })}
                          placeholder="เช่น สมัครจากแพ็กเกจประจำเดือน, โปรโมชั่นสาขา"
                          className="w-full px-3.5 py-2.5 bg-white border border-amber-300 rounded-xl outline-none focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400 font-data text-xs text-slate-800 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {!formData.isVip && (
                    <div className="mt-3 p-3 bg-amber-100/50 rounded-xl border border-amber-200 text-xs text-amber-800 kanit-text flex items-center gap-2">
                      <Sparkles size={14} className="text-amber-600 shrink-0" />
                      <span>เปิดสถานะ VIP เพื่อให้คนไข้ได้รับสิทธิประโยชน์และแสดงสัญลักษณ์พิเศษในทุกระบบ</span>
                    </div>
                  )}
                </div>

                {/* --- ส่วนที่แสดงคอร์สคงเหลือ พร้อมปุ่มเพิ่ม/แก้ไข/ลบ --- */}
                {(isViewMode || editingId) && (
                  <div className="border-t border-slate-200 pt-5 sm:pt-6 relative">
                    <div className="flex items-center justify-between mb-3">
                      <h5 className="text-base font-semibold text-indigo-600 flex items-center gap-2 kanit-text">
                        <Package size={20} /> คอร์ส/แพ็กเกจ คงเหลือ
                      </h5>
                      {!isViewMode && (
                        <button
                          type="button"
                          onClick={handleOpenAddCourse}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold kanit-text flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
                        >
                          <Plus size={14} /> เพิ่มคอร์สย้อนหลัง
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {formData.courses && formData.courses.filter(c => !c.isDeleted).length > 0 ? (
                        formData.courses.filter(c => !c.isDeleted).map(course => {
                          const cName = course.courseName || course.course_name || course.name;
                          const rem = Number(course.remainingSessions ?? course.remaining_sessions) || 0;
                          const total = Number(course.totalSessions ?? course.total_sessions) || 1;
                          const pDate = course.purchasedAt || course.purchased_at;
                          const expDate = course.expireDate || course.expire_date;
                          const isExpired = expDate ? (new Date(expDate).setHours(23, 59, 59, 999) < Date.now()) : false;
                          const isFinished = rem === 0;
                          const isInactive = isFinished || isExpired;

                          return (
                            <div key={course.id} className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 group ${
                              isInactive
                                ? 'bg-slate-50/60 border-slate-200/80 shadow-2xs opacity-75'
                                : 'bg-white border-indigo-100 hover:border-indigo-300 shadow-sm hover:shadow-md'
                            }`}>
                              {/* ส่วนหัว: ชื่อคอร์ส, ป้ายสถานะหมดอายุ และ ปุ่มแก้ไข/ลบ */}
                              <div>
                                <div className="flex justify-between items-start gap-2 mb-1">
                                  <div className="flex-1 min-w-0">
                                    <h5 className={`font-bold kanit-text text-sm sm:text-base leading-snug line-clamp-2 ${isInactive ? 'text-slate-600' : 'text-slate-800'}`}>
                                      {cName}
                                    </h5>
                                  </div>
                                  {!isViewMode && (
                                    <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditCourse(course)}
                                        title="แก้ไข / ปรับจำนวนรอบ"
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                                      >
                                        <Pencil size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCourse(course.id)}
                                        title="ลบคอร์ส"
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* ส่วนหลอดพลัง + ตัวเลขคงเหลือ (วางติดกันให้อ่านง่าย แอนิเมชันลื่นไหล 60fps+) */}
                              <div className={`p-2.5 rounded-xl border ${isInactive ? 'bg-slate-100/70 border-slate-200/60' : 'bg-slate-50 border-slate-100'}`}>
                                <div className="flex justify-between items-baseline mb-1.5">
                                  <span className={`text-[11px] font-semibold kanit-text ${isExpired ? 'text-rose-600 font-bold' : isFinished ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isExpired ? 'สถานะ: หมดอายุแล้ว' : isFinished ? 'สถานะ: ใช้ครบแล้ว' : 'คงเหลือ'}
                                  </span>
                                  <div className="text-right font-data flex items-baseline justify-end gap-0.5">
                                    <span
                                      key={rem}
                                      className={`text-sm font-black course-num-pop ${isExpired ? 'text-rose-600' : isFinished ? 'text-slate-500' : 'text-indigo-600'}`}
                                    >
                                      {rem}
                                    </span>
                                    <span className="text-xs font-bold text-slate-400">/{total} ครั้ง</span>
                                  </div>
                                </div>
                                <div className="w-full bg-slate-200/80 h-2.5 rounded-full overflow-hidden relative isolate">
                                  <div
                                    className={`h-full w-full rounded-full course-progress-bar ${isExpired ? 'bg-rose-400' : isFinished ? 'bg-slate-300' : 'bg-gradient-to-r from-indigo-500 via-indigo-600 to-purple-500'}`}
                                    style={{ transform: `scaleX(${Math.min(1, Math.max(0, rem / total))}) translateZ(0)` }}
                                  ></div>
                                </div>
                              </div>

                              {/* ส่วนล่าง: วันที่ซื้อ, วันหมดอายุ และ สถานะแชร์ */}
                              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-400 font-data pt-1 border-t border-slate-100">
                                <div className="flex flex-col gap-0.5">
                                  <span className="flex items-center gap-1">
                                    <CalendarIcon size={12} className="text-slate-400 shrink-0" />
                                    ซื้อ: {formatDate(pDate)}
                                  </span>
                                  {expDate && (
                                    <span className={`flex items-center gap-1 ${isExpired ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>
                                      <CalendarIcon size={12} className={`shrink-0 ${isExpired ? 'text-rose-600' : 'text-slate-400'}`} />
                                      หมดอายุ: {formatDate(expDate)}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {isExpired ? (
                                    <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200 font-bold text-[10px] kanit-text">
                                      หมดอายุแล้ว
                                    </span>
                                  ) : isFinished ? (
                                    <span className="px-2 py-0.5 rounded-md bg-slate-200/70 text-slate-500 font-bold text-[10px] kanit-text">
                                      จบคอร์สแล้ว
                                    </span>
                                  ) : (course.isShareable !== false && course.is_shareable !== false ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-600 font-bold text-[10px] border border-emerald-100 kanit-text">
                                      <Users size={10} /> แชร์ได้
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 kanit-text">ใช้เฉพาะบุคคล</span>
                                  ))}
                                </div>
                              </div>

                              {!isViewMode && !isFinished && !isExpired && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickUseSession(course)}
                                  className="w-full py-2 px-3 bg-indigo-50 hover:bg-indigo-600 text-indigo-600 hover:text-white rounded-xl font-bold text-xs kanit-text transition-all duration-200 flex items-center justify-center gap-1.5 shadow-2xs hover:shadow-md active:scale-98"
                                >
                                  <CheckCircle2 size={14} /> + บันทึกใช้คอร์ส 1 ครั้ง
                                </button>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <div className="md:col-span-3 py-4 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                           <p className="text-slate-500 kanit-text text-sm">ยังไม่มีคอร์สคงเหลือในขณะนี้</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Patient's Coupons Section (Visible when editing or viewing existing patient) */}
                {editingId && (() => {
                  const normPid = String(formData.hn || formData.id || editingId).trim().toLowerCase();
                  const pCoupons = (couponsData || []).filter(c => {
                    if (!c) return false;
                    const cPid = String(c.patientId || c.patient_id || c.patientHn || c.patient_hn || '').trim().toLowerCase();
                    return cPid === normPid;
                  });
                  const activeCoupons = pCoupons.filter(c => {
                    const isUsable = (c.status || 'active') === 'active';
                    const isExpired = c.expireDate ? (new Date(c.expireDate).setHours(23, 59, 59, 999) < Date.now()) : false;
                    return isUsable && !isExpired;
                  });

                  return (
                    <div className="border-t border-slate-200 pt-5 sm:pt-6 relative">
                      <div className="mb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                        <h5 className="text-base font-semibold text-sky-600 flex items-center gap-2 kanit-text">
                          <Ticket size={20} className="text-sky-500" /> คูปองและส่วนลด
                        </h5>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sky-50 text-sky-600 border border-sky-200 font-data">
                          ทั้งหมด {pCoupons.length} ใบ (พร้อมใช้ {activeCoupons.length} ใบ)
                        </span>
                      </div>

                      {pCoupons.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {pCoupons.map((coupon, idx) => {
                            const isUsed = coupon.status === 'used';
                            const isExpired = coupon.expireDate ? (new Date(coupon.expireDate).setHours(23, 59, 59, 999) < Date.now()) : false;
                            const isUsable = !isUsed && !isExpired;

                            return (
                              <div
                                key={coupon.id || `cpn-${idx}`}
                                className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between ${
                                  isUsable
                                    ? 'bg-gradient-to-br from-white to-sky-50/50 border-sky-200 shadow-2xs hover:shadow-md'
                                    : 'bg-slate-50 border-slate-200 opacity-60'
                                }`}
                              >
                                <div>
                                  <div className="flex justify-between items-start gap-2 mb-1.5">
                                    <span className="font-mono text-xs font-bold text-sky-700 bg-sky-100/80 px-2 py-0.5 rounded-md">
                                      {coupon.code}
                                    </span>
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                      isUsable
                                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                                        : isUsed
                                        ? 'bg-slate-200 text-slate-600'
                                        : 'bg-rose-100 text-rose-600'
                                    }`}>
                                      {isUsable ? 'พร้อมใช้' : isUsed ? 'ใช้แล้ว' : 'หมดอายุ'}
                                    </span>
                                  </div>
                                  <h5 className="font-bold text-slate-800 text-sm kanit-text line-clamp-1">
                                    {coupon.title}
                                  </h5>
                                  <p className="text-xs text-sky-600 font-bold font-data mt-0.5">
                                    ส่วนลด {coupon.discountType === 'percent' ? `${coupon.discountValue}%` : `฿${coupon.discountValue}`}
                                  </p>
                                </div>
                                <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-data">
                                  <span>หมดอายุ: {coupon.expireDate ? formatDate(coupon.expireDate) : 'ตลอดชีพ'}</span>
                                  {coupon.isVipBenefit && (
                                    <span className="flex items-center gap-0.5 text-amber-600 font-bold text-[10px]">
                                      <Crown size={10} className="fill-amber-400" /> VIP
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-4 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">

                          <p className="text-slate-500 kanit-text text-sm">ยังไม่มีคูปองสำหรับคนไข้รายนี้</p>
                        </div>
                      )}
                    </div>
                  );
                })()}

                </section>

                </fieldset>
                <div ref={opdSectionRef} className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm relative z-10 mt-6 sm:mt-8">
                  <div className="border-b border-sky-100 pb-3 mb-5 flex justify-between items-center">
                    <h4 className="text-lg font-bold text-sky-600 flex items-center gap-2 kanit-text"><FileText size={20} /> ประวัติการรักษา (OPD)</h4>
                    {!showOpdForm && (<button type="button" onClick={() => handleOpenOpdForm()} className="text-xs sm:text-sm px-3 py-1.5 sm:px-4 sm:py-2 bg-sky-50 text-sky-600 hover:bg-sky-100 rounded-xl font-medium transition-colors flex items-center gap-1.5 sm:gap-2 kanit-text"><Plus size={16} /> <span className="hidden sm:inline">เพิ่มประวัติการรักษา</span><span className="sm:hidden">เพิ่ม</span></button>)}
                  </div>
                  {showOpdForm && (
                    <div ref={opdFormSectionRef} className={`bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 mb-6 shadow-inner ${isClosingOpdForm ? 'fade-out-up' : 'fade-in-up'}`}>
                      <h5 className="font-semibold text-slate-700 mb-4 kanit-text">{editingOpdIndex !== null ? 'แก้ไขบันทึกการรักษา' : 'บันทึกการรักษาใหม่'}</h5>
                      
                      <div className="flex flex-col gap-4">
                        {/* แถวที่ 1: วันที่/เวลา, แพทย์ */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 relative z-20">
                          <div className="relative">
                            <label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">วันที่/เวลา</label>
                            <div ref={opdWrapperRef} className="relative group">
                              <input type="text" className={`${theme.input} bg-white py-2 text-sm pr-9 font-data`} value={newOpdRecord.datetime} onChange={(e) => setNewOpdRecord({...newOpdRecord, datetime: e.target.value})} placeholder="DD/MM/YYYY HH:mm น." />
                              <button type="button" onClick={handleOpenOpdCalendar} className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-sky-500 rounded-lg transition-colors"><CalendarIcon size={16} /></button>
                            </div>
                          </div>
                          
                          {/* --- Dropdown แพทย์ผู้รักษา (อัจฉริยะ + Recent) --- */}
                          <div className="relative">
                            <label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">แพทย์ผู้รักษา</label>
                            <div className="relative">
                                <input 
                                    type="text" 
                                    className={`${theme.input} bg-white py-2 text-sm font-data ${currentUser?.role === 'doctor' || currentUser?.category === 'doctor' ? 'bg-slate-100 text-slate-500 cursor-not-allowed border-slate-200' : 'pr-8 cursor-pointer'}`} 
                                    value={newOpdRecord.doctor || ''} 
                                    onChange={(e) => {
                                        if (currentUser?.role !== 'doctor' && currentUser?.category !== 'doctor') setNewOpdRecord({...newOpdRecord, doctor: e.target.value});
                                    }} 
                                    onFocus={() => {
                                        if (currentUser?.role !== 'doctor' && currentUser?.category !== 'doctor') setShowDoctorSuggest(true);
                                    }}
                                    onBlur={() => setTimeout(() => setShowDoctorSuggest(false), 200)}
                                    placeholder="ค้นหา หรือ ระบุชื่อแพทย์" 
                                    readOnly={currentUser?.role === 'doctor' || currentUser?.category === 'doctor'}
                                />
                                {(currentUser?.role !== 'doctor' && currentUser?.category !== 'doctor') && (
                                    <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                        <ChevronDown size={16} className={`transition-transform duration-200 ${showDoctorSuggest ? 'rotate-180' : ''}`} />
                                    </div>
                                )}
                            </div>
                            
                            {showDoctorSuggest && (currentUser?.role !== 'doctor' && currentUser?.category !== 'doctor') && (
                                <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-200 origin-top flex flex-col">
                                    
                                    {/* ส่วนที่ 1: แพทย์ที่เลือกล่าสุด (แสดงเฉพาะตอนที่ยังไม่ได้พิมพ์ค้นหา) */}
                                    {recentDoctors.length > 0 && !newOpdRecord.doctor && (
                                        <div className="flex flex-col">
                                            <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 sticky top-0 z-10">
                                                <History size={12} className="text-slate-400" />
                                                <span className="text-[10px] font-bold text-slate-500 uppercase kanit-text tracking-wider">เลือกล่าสุด</span>
                                            </div>
                                            {recentDoctors.map((docName, idx) => (
                                                <div 
                                                    key={`recent-${idx}`} 
                                                    onMouseDown={(e) => { e.preventDefault(); handleSelectDoctor(docName); }} 
                                                    className={`px-3 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-slate-50 last:border-0 font-data text-sm transition-colors text-slate-700 flex items-center gap-2`}
                                                >
                                                    <Clock size={12} className="text-slate-300" />
                                                    {docName}
                                                </div>
                                            ))}
                                            <div className="h-px bg-slate-200 mx-3 my-1"></div>
                                        </div>
                                    )}

                                    {/* ส่วนที่ 2: รายชื่อแพทย์ทั้งหมด */}
                                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 sticky top-0 z-10">
                                        <Users size={12} className="text-slate-400" />
                                        <span className="text-[10px] font-bold text-slate-500 uppercase kanit-text tracking-wider">รายชื่อทั้งหมด</span>
                                    </div>
                                    {(() => {
                                        const dQuery = String(newOpdRecord.doctor || '').trim().toLowerCase();
                                        const filteredDocs = (allDocs || []).filter(d => {
                                          if (!dQuery) return true;
                                          const dName = typeof d?.name === 'string' ? d.name.toLowerCase() : String(d?.name || '').toLowerCase();
                                          return dName.includes(dQuery);
                                        });
                                        
                                        if (filteredDocs.length > 0) {
                                            return filteredDocs.map((doc, idx) => (
                                                <div 
                                                    key={doc.id || idx} 
                                                    onMouseDown={(e) => { e.preventDefault(); handleSelectDoctor(doc.name); }} 
                                                    className={`px-3 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-slate-50 last:border-0 font-data text-sm transition-colors ${newOpdRecord.doctor === doc.name ? 'bg-sky-50 text-sky-600 font-bold' : 'text-slate-700'}`}
                                                >
                                                    {doc.name}
                                                </div>
                                            ));
                                        } else {
                                            return (
                                                <div className="px-3 py-6 text-sm text-slate-400 font-data flex flex-col items-center justify-center gap-2 kanit-text">
                                                    <Search size={24} className="opacity-20" />
                                                    <span>ไม่พบรายชื่อแพทย์</span>
                                                </div>
                                            );
                                        }
                                    })()}
                                </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">สาขาที่รับบริการ</label>
                            <CustomSelect
                              value={newOpdRecord.branchId}
                              onChange={(val) => setNewOpdRecord({...newOpdRecord, branchId: val})}
                              placeholder="เลือกสาขา"
                              options={branchesData.map(b => ({ value: b.id, label: b.clinicName || b.name }))}
                            />
                          </div>
                        </div>

                        {/* แถวที่ 2: Vitals ปรับลด Grid สำหรับหน้าจอมือถือให้อ่านง่ายขึ้น */}
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                           <div><label className="block text-[10px] font-medium text-slate-600 mb-1 ml-1 kanit-text">อุณหภูมิ (&deg;C)</label><input type="text" className={`${theme.input} bg-white py-2 text-sm px-2 text-center font-data`} value={newOpdRecord.temp} onChange={(e) => setNewOpdRecord({...newOpdRecord, temp: e.target.value})} placeholder="36.5" /></div>
                           <div><label className="block text-[10px] font-medium text-slate-600 mb-1 ml-1 kanit-text">สัญญาณชีพ (/min)</label><input type="text" className={`${theme.input} bg-white py-2 text-sm px-2 text-center font-data`} value={newOpdRecord.pulse} onChange={(e) => setNewOpdRecord({...newOpdRecord, pulse: e.target.value})} placeholder="80" /></div>
                           <div className="col-span-2 md:col-span-1"><label className="block text-[10px] font-medium text-slate-600 mb-1 ml-1 kanit-text">ความดัน</label><input type="text" className={`${theme.input} bg-white py-2 text-sm px-2 text-center font-data`} value={newOpdRecord.bp} onChange={(e) => setNewOpdRecord({...newOpdRecord, bp: e.target.value})} placeholder="120/80" /></div>
                           <div><label className="block text-[10px] font-medium text-slate-600 mb-1 ml-1 kanit-text">น้ำหนัก (kg)</label><input type="text" className={`${theme.input} bg-white py-2 text-sm px-2 text-center font-data`} value={newOpdRecord.weight} onChange={(e) => setNewOpdRecord({...newOpdRecord, weight: e.target.value})} placeholder="60" /></div>
                           <div><label className="block text-[10px] font-medium text-slate-600 mb-1 ml-1 kanit-text">ส่วนสูง (cm)</label><input type="text" className={`${theme.input} bg-white py-2 text-sm px-2 text-center font-data`} value={newOpdRecord.height} onChange={(e) => setNewOpdRecord({...newOpdRecord, height: e.target.value})} placeholder="170" /></div>
                        </div>

                        {/* แถวที่ 3: CC, Dx */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div><label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">อาการสำคัญ (CC)</label><textarea rows="2" className={`${theme.input} bg-white py-2 text-sm resize-none font-data`} value={newOpdRecord.cc} onChange={(e) => setNewOpdRecord({...newOpdRecord, cc: e.target.value})} placeholder="เช่น มีไข้ ไอ เจ็บคอ..."></textarea></div>
                          <div><label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">การวินิจฉัย (Dx)</label><textarea rows="2" className={`${theme.input} bg-white py-2 text-sm resize-none font-data`} value={newOpdRecord.dx} onChange={(e) => setNewOpdRecord({...newOpdRecord, dx: e.target.value})} placeholder="เช่น Acute Pharyngitis..."></textarea></div>
                        </div>

                        {/* แถวที่ 4: Tx */}
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">การรักษาที่ให้</label>
                          <div className="flex flex-col gap-2">
                            {(newOpdRecord.tx || ['']).map((treatment, txIndex) => {
                              const treatmentStr = typeof treatment === 'string' 
                                ? treatment 
                                : (treatment && typeof treatment === 'object' 
                                    ? (treatment.name || treatment.title || treatment.label || '') 
                                    : (treatment != null ? String(treatment) : ''));
                              const hasTreatment = Boolean(treatmentStr && treatmentStr.trim());
                              const treatmentLower = treatmentStr.trim().toLowerCase();

                              return (
                                <div key={txIndex} className="flex gap-2 items-stretch w-full">
                                  {/* ใช้ z-index คำนวณตาม index เพื่อให้ dropdown ของรายการบน ทับรายการล่าง */}
                                  <div className="relative flex-1" style={{ zIndex: 50 - txIndex }}>
                                    <input 
                                        type="text"
                                        className={`${theme.input} bg-white py-2 text-sm font-data ${hasTreatment ? 'pr-14' : 'pr-10'}`}
                                        value={treatmentStr} 
                                        onChange={(e) => {
                                            const updatedTx = [...(newOpdRecord.tx || [''])];
                                            updatedTx[txIndex] = e.target.value;
                                            setNewOpdRecord({...newOpdRecord, tx: updatedTx, prescription: updatedTx});
                                        }} 
                                        onFocus={() => setOpenTxDropdownIndex(txIndex)}
                                        onBlur={() => setTimeout(() => { if (openTxDropdownIndex === txIndex) setOpenTxDropdownIndex(null) }, 200)}
                                        placeholder="พิมพ์ค้นหา หรือเลือกจากรายการ..."
                                    />
                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 z-10">
                                      {hasTreatment && (
                                        <button
                                          type="button"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            const updatedTx = [...(newOpdRecord.tx || [''])];
                                            updatedTx[txIndex] = '';
                                            setNewOpdRecord({...newOpdRecord, tx: updatedTx, prescription: updatedTx});
                                          }}
                                          className="p-1 text-slate-400 hover:text-rose-500 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                                          title="ล้างข้อมูล"
                                        >
                                          <X size={14} />
                                        </button>
                                      )}
                                      <div className="pointer-events-none text-slate-400">
                                        <ChevronDown size={18} className={`transition-transform duration-200 ${openTxDropdownIndex === txIndex ? 'rotate-180' : ''}`} />
                                      </div>
                                    </div>
                                    
                                    {openTxDropdownIndex === txIndex && (
                                      <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-200 origin-top flex flex-col">
                                        
                                        {/* ส่วนที่ 1: การรักษาล่าสุด (แสดงเฉพาะตอนที่ยังไม่ได้พิมพ์ค้นหา) */}
                                        {recentTreatments.length > 0 && !hasTreatment && (
                                          <div className="flex flex-col">
                                            <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 sticky top-0 z-10">
                                              <History size={12} className="text-slate-400" />
                                              <span className="text-[10px] font-bold text-slate-500 uppercase kanit-text tracking-wider">การรักษาล่าสุด (Recent)</span>
                                            </div>
                                            {recentTreatments.map((txItem, idx) => {
                                              const txName = typeof txItem === 'string' ? txItem : (txItem?.name || String(txItem || ''));
                                              if (!txName) return null;
                                              return (
                                                <div 
                                                  key={`recent-tx-${idx}`} 
                                                  onMouseDown={(e) => {
                                                    e.preventDefault();
                                                    handleSelectTreatment(txName, txIndex);
                                                  }}
                                                  className="px-3 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-slate-50 last:border-0 font-data text-sm transition-colors text-slate-700 flex items-center gap-2"
                                                >
                                                  <Clock size={12} className="text-slate-300" />
                                                  {txName}
                                                </div>
                                              );
                                            })}
                                            <div className="h-px bg-slate-200 mx-3 my-1"></div>
                                          </div>
                                        )}

                                        {/* ส่วนที่ 2: รายการการรักษาทั้งหมด (Catalog) */}
                                        {recentTreatments.length > 0 && !hasTreatment && (
                                          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 sticky top-0 z-10">
                                            <Package size={12} className="text-slate-400" />
                                            <span className="text-[10px] font-bold text-slate-500 uppercase kanit-text tracking-wider">รายการทั้งหมด</span>
                                          </div>
                                        )}

                                        {(() => {
                                          const filteredProducts = (posProducts || []).filter(p => {
                                            if (!p) return false;
                                            const pName = typeof p.name === 'string' ? p.name.toLowerCase() : String(p.name || '').toLowerCase();
                                            return !treatmentLower || pName.includes(treatmentLower);
                                          });

                                          return filteredProducts.length > 0 ? (
                                            filteredProducts.map(p => {
                                              const pName = p.name || String(p.id || '');
                                              return (
                                                <div
                                                  key={p.id || pName}
                                                  onMouseDown={(e) => {
                                                    e.preventDefault();
                                                    handleSelectTreatment(pName, txIndex);
                                                  }}
                                                  className={`px-3 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-slate-50 last:border-0 font-data text-sm transition-colors ${treatmentStr === pName ? 'bg-sky-50 text-sky-600 font-bold' : 'text-slate-700'}`}
                                                >
                                                  {pName}
                                                </div>
                                              );
                                            })
                                          ) : (
                                            <div className="px-3 py-2.5 text-sm text-slate-400 font-data flex items-center gap-2 pointer-events-none">
                                              <Plus size={14} className="text-sky-500" /> พิมพ์เพื่อระบุการรักษาเพิ่มเติม...
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    )}
                                  </div>
                                  {(newOpdRecord.tx || []).length > 1 && (
                                    <button type="button" onClick={() => {
                                        const updatedTx = (newOpdRecord.tx || []).filter((_, i) => i !== txIndex);
                                        setNewOpdRecord({...newOpdRecord, tx: updatedTx, prescription: updatedTx});
                                    }} className="px-3 bg-white text-rose-500 border border-rose-100 rounded-2xl hover:bg-rose-50 transition-colors flex items-center justify-center shrink-0">
                                      <Trash2 size={16} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                            <button type="button" onClick={() => {
                              const currentTx = newOpdRecord.tx || [''];
                              setNewOpdRecord({...newOpdRecord, tx: [...currentTx, ''], prescription: [...currentTx, '']});
                            }} className="px-4 py-2 mt-1 bg-sky-50 text-sky-600 border border-sky-100 rounded-2xl text-sm font-semibold hover:bg-sky-100 whitespace-nowrap transition-colors flex items-center gap-1 self-start kanit-text">
                              <Plus size={16} /> เพิ่มรายการรักษา
                            </button>
                          </div>
                        </div>

                        {/* แถวที่ 5: ความเห็น/ข้อแนะนำ & Note */}
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">ความเห็น/ข้อแนะนำ</label>
                          <textarea rows="2" className={`${theme.input} bg-white py-2 text-sm resize-none font-data mb-3`} value={newOpdRecord.advice || ''} onChange={(e) => setNewOpdRecord({...newOpdRecord, advice: e.target.value})} placeholder="ระบุความเห็นหรือข้อแนะนำ..."></textarea>

                          <label className="block text-xs font-medium text-slate-600 mb-1 ml-1 kanit-text">หมายเหตุเพิ่มเติม</label>
                          <textarea rows="2" className={`${theme.input} bg-white py-2 text-sm resize-none font-data`} value={newOpdRecord.note} onChange={(e) => setNewOpdRecord({...newOpdRecord, note: e.target.value})} placeholder="รายละเอียดหรือหมายเหตุอื่นๆ..."></textarea>
                        </div>
                      </div>
                      
                      <div className="flex flex-row justify-end gap-2 mt-4 pt-4 border-t border-slate-200 w-full">
                        <button type="button" onClick={handleCancelOpdForm} disabled={isProcessing} className="flex-1 sm:flex-none px-2 sm:px-4 py-2 text-sm text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors kanit-text truncate">ยกเลิก</button>
                        <button type="button" onClick={handleSaveOpdRecord} disabled={isProcessing} className="flex-1 sm:flex-none px-2 sm:px-4 py-2 text-sm text-white bg-sky-500 hover:bg-sky-600 disabled:bg-sky-300 disabled:cursor-not-allowed rounded-xl font-medium shadow-md transition-all kanit-text truncate flex items-center justify-center gap-2">
                          {isProcessing ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin text-white" />
                              <span>กำลังบันทึก...</span>
                            </>
                          ) : (
                            <span>{editingOpdIndex !== null ? 'บันทึกการแก้ไข' : 'ยืนยันการเพิ่ม'}</span>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="min-w-0">
                  {formData.opdRecords && formData.opdRecords.length > 0 ? (
                    <div className="border border-slate-100 rounded-xl bg-white overflow-hidden">
                      {/* --- Desktop View (Table) --- */}
                      {/* แก้ไข: เพิ่ม overflow-y-hidden เพื่อป้องกัน Scrollbar กระพริบ */}
                      <div className="hidden lg:block overflow-x-auto overflow-y-hidden">
                        <table className="table-fixed w-full text-left border-collapse min-w-[800px] text-sm">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 border-b border-slate-100 kanit-text">
                              <th className="w-[11%] p-3 font-medium">วันที่/เวลา</th>
                              <th className="w-[7%] p-3 font-medium">สาขา</th>
                              <th className="w-[11%] p-3 font-medium">Vitals</th>
                              <th className="w-[18%] p-3 font-medium">อาการ/วินิจฉัย</th>
                              <th className="w-[25%] p-3 font-medium">การรักษา</th>
                              <th className="w-[20%] p-3 font-medium">แพทย์</th>
                              <th className="w-[70px] p-3 font-medium text-right">จัดการ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {getSortedOpdRecords(formData.opdRecords).map((record, index) => {
                              const docParts = (record.doctor || '').trim().split(/\s+/);
                              const docFirst = docParts.length > 1 ? docParts.slice(0, docParts.length - 1).join(' ') : (record.doctor || '-');
                              const docLast = docParts.length > 1 ? docParts[docParts.length - 1] : '';

                              return (
                                <tr key={index} className="border-b border-slate-50 hover:bg-slate-50/80 align-top font-data">
                                  <td className="p-3 text-slate-700 whitespace-nowrap">
                                    <div className="font-semibold">{record.datetime ? record.datetime.split(' ')[0] : '-'}</div>
                                    <div className="text-xs text-slate-500">{record.datetime ? record.datetime.split(' ').slice(1).join(' ') : ''}</div>
                                    {(record.medCertNumber || record.med_cert_number) && (
                                      <div className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded font-mono font-medium mt-1" title={`ออกใบรับรองแพทย์แล้ว: ${record.medCertNumber || record.med_cert_number}`}>
                                        📄 {record.medCertNumber || record.med_cert_number}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-3 text-slate-700 whitespace-nowrap">
                                    <div className="text-[11px] font-semibold text-sky-600 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-100/80 w-fit">
                                      {branchesData.find(b => b.id === record.branchId)?.name || record.branchId || '-'}
                                    </div>
                                  </td>
                                  <td className="p-3 text-slate-500 text-[11px] whitespace-nowrap">                                  T: <span className="font-data font-semibold text-slate-700">{record.temp || '-'}</span> | PR: <span className="font-data font-semibold text-slate-700">{record.pulse || '-'}</span> | BP: <span className="font-data font-semibold text-slate-700">{record.bp || '-'}</span><br/>
                                    W: <span className="font-data font-semibold text-slate-700">{record.weight || '-'}</span> | H: <span className="font-data font-semibold text-slate-700">{record.height || '-'}</span>
                                  </td>
                                  <td className="p-3 text-slate-700 max-w-[160px]">
                                    <div className="text-sm font-semibold truncate" title={record.cc}>{record.cc || '-'}</div>
                                    <div className="text-xs text-sky-600 font-medium truncate mt-0.5" title={record.dx}>{record.dx || '-'}</div>
                                  </td>
                                  <td className="p-3 text-slate-600 text-xs">
                                    {Array.isArray(record.tx) ? (
                                      record.tx.filter(t => t).map((t, idx) => (
                                        <span key={idx} className="inline-flex items-center px-1.5 py-0.5 text-[11px] bg-sky-50 text-sky-600 border border-sky-100/80 rounded mb-1 mr-1 font-medium leading-tight">{t}</span>
                                      ))
                                    ) : (
                                      <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] bg-sky-50 text-sky-600 border border-sky-100/80 rounded mb-1 font-medium leading-tight">{record.tx || '-'}</span>
                                    )}
                                    {record.note && <div className="text-slate-400 mt-0.5 leading-snug" title={record.note}>* {record.note}</div>}
                                  </td>
                                  <td className="p-3 text-slate-700 leading-tight whitespace-nowrap">
                                    <div className="font-semibold text-slate-800 text-xs">{docFirst}</div>
                                    {docLast && <div className="text-[11px] text-slate-500 font-normal mt-0.5">{docLast}</div>}
                                  </td>
                                  <td className="p-2 text-right whitespace-nowrap">
                                    <div className="flex flex-col items-end gap-1.5 w-fit ml-auto">
                                      {/* แถวบน: ปุ่มปริ้น OPD (สีฟ้า) & ปุ่มพิมพ์ใบรับรองแพทย์ (สีเขียว) */}
                                      <div className="flex items-center gap-1.5">
                                        <button type="button" onClick={() => handlePrintOpdRecord(record, index)} className="w-7 h-7 flex items-center justify-center text-sky-600 bg-sky-50 border border-sky-200/80 rounded-lg shadow-sm hover:bg-sky-100 transition-all hover:scale-105 active:scale-95" title="พิมพ์ใบ OPD">
                                          <Printer size={14} />
                                        </button>
                                        <button 
                                          type="button" 
                                          onClick={() => handlePrintMedicalCertificate(record, index)} 
                                          className={`w-7 h-7 flex items-center justify-center rounded-lg shadow-sm transition-all hover:scale-105 active:scale-95 ${
                                            (record.medCertNumber || record.med_cert_number)
                                              ? 'text-emerald-700 bg-emerald-100 border border-emerald-300 ring-1 ring-emerald-300' 
                                              : 'text-emerald-600 bg-emerald-50 border border-emerald-200/80 hover:bg-emerald-100'
                                          }`} 
                                          title={(record.medCertNumber || record.med_cert_number) ? `พิมพ์ซ้ำใบรับรองแพทย์ (${record.medCertNumber || record.med_cert_number})` : "ออกใบรับรองแพทย์"}
                                        >
                                          <FileText size={14} />
                                        </button>
                                      </div>
                                      {/* แถวล่าง: ปุ่มแก้ไข (สีส้ม) & ปุ่มลบ (สีแดง) */}
                                      <div className="flex items-center gap-1.5">
                                        <button type="button" onClick={() => handleOpenOpdForm(index, record)} className="w-7 h-7 flex items-center justify-center text-amber-600 bg-amber-50 border border-amber-200/80 rounded-lg shadow-sm hover:bg-amber-100 transition-all hover:scale-105 active:scale-95" title="แก้ไขประวัติ">
                                          <Pencil size={14} />
                                        </button>
                                        <button type="button" onClick={() => handleDeleteOpdRecord(index)} className="w-7 h-7 flex items-center justify-center text-rose-600 bg-rose-50 border border-rose-200/80 rounded-lg shadow-sm hover:bg-rose-100 transition-all hover:scale-105 active:scale-95" title="ลบประวัติ">
                                          <Trash2 size={14} />
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* --- Mobile View (Cards) --- */}
                      <div className="lg:hidden flex flex-col divide-y divide-slate-100">
                          {getSortedOpdRecords(formData.opdRecords).map((record, index) => (
                              <div key={`opd-mobile-${index}`} className="p-4 flex flex-col gap-3 hover:bg-slate-50 transition-colors space-row-animation" style={{ animationDelay: `${index < 10 ? index * 40 : 0}ms` }}>
                                  <div className="flex justify-between items-start">
                                      <div>
                                          <div className="font-bold text-slate-800 flex items-center gap-2">
                                              <CalendarIcon size={14} className="text-sky-500" />
                                              {record.datetime ? record.datetime.split(' ')[0] : '-'}
                                          </div>
                                          <div className="text-xs font-medium text-slate-500 mt-0.5 flex items-center gap-1.5">
                                              <Clock size={12} /> {record.datetime ? record.datetime.split(' ').slice(1).join(' ') : ''}
                                          </div>
                                      </div>
                                  </div>
                                  
                                  <div className="grid grid-cols-1 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                                      <div>
                                          <span className="font-semibold text-slate-500">Vitals:</span>
                                          <span className="text-slate-600 ml-1 font-data">T:{record.temp||'-'} PR:{record.pulse||'-'} BP:{record.bp||'-'} W:{record.weight||'-'} H:{record.height||'-'}</span>
                                      </div>
                                      <div>
                                          <span className="font-semibold text-slate-500">อาการ (CC):</span>
                                          <span className="text-slate-700 ml-1 font-data">{record.cc || '-'}</span>
                                      </div>
                                      <div>
                                          <span className="font-semibold text-sky-600">วินิจฉัย (Dx):</span>
                                          <span className="text-slate-700 ml-1 font-data font-medium">{record.dx || '-'}</span>
                                      </div>
                                      <div>
                                          <span className="font-semibold text-emerald-600">การรักษา:</span>
                                          <div className="mt-1 flex flex-wrap gap-1">
                                              {Array.isArray(record.tx) ? (
                                                record.tx.filter(t => t).map((t, idx) => (
                                                  <span key={idx} className="inline-block px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-md">{t}</span>
                                                ))
                                              ) : (
                                                <span className="inline-block px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-md">{record.tx || '-'}</span>
                                              )}
                                          </div>
                                          {record.note && <div className="mt-1 text-slate-400 italic">* {record.note}</div>}
                                      </div>
                                      <div className="pt-2 mt-1 border-t border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                                           <div className="flex items-center gap-1.5 shrink-0">
                                               <span className="text-[10px] font-semibold text-slate-400">สาขา:</span>
                                               <span className="text-[10px] font-bold text-sky-600 uppercase bg-sky-50 px-2 py-0.5 rounded-md border border-sky-100/80">
                                                   {branchesData.find(b => b.id === record.branchId)?.name || record.branchId || '-'}
                                               </span>
                                           </div>
                                           <div className="flex items-center gap-1 text-[11px] text-slate-700 font-medium font-data min-w-0">
                                               <User size={12} className="text-sky-500 shrink-0" />
                                               <span className="truncate" title={record.doctor || '-'}>{record.doctor || '-'}</span>
                                           </div>
                                       </div>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                                      <button type="button" onClick={(e) => { e.stopPropagation(); handlePrintOpdRecord(record, index); }} className="flex items-center justify-center gap-1.5 py-2 text-sky-600 bg-sky-50 border border-sky-100 rounded-xl transition-colors font-medium text-[11px] kanit-text shadow-sm hover:bg-sky-100">
                                          <Printer size={14} /> OPD
                                      </button>
                                      <button type="button" onClick={(e) => { e.stopPropagation(); handlePrintMedicalCertificate(record, index); }} className="flex items-center justify-center gap-1.5 py-2 text-emerald-600 bg-emerald-50 border border-emerald-100 rounded-xl transition-colors font-medium text-[11px] kanit-text shadow-sm hover:bg-emerald-100">
                                          <Printer size={14} /> ใบรับรอง
                                      </button>
                                      <button type="button" onClick={(e) => { e.stopPropagation(); handleOpenOpdForm(index, record); }} className="flex items-center justify-center gap-1.5 py-2 text-slate-500 hover:text-sky-600 bg-white border border-slate-100 hover:bg-sky-50 hover:border-sky-100 rounded-xl transition-colors font-medium text-[11px] kanit-text shadow-sm">
                                          <Pencil size={14} /> แก้ไข
                                      </button>
                                      <button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteOpdRecord(index); }} className="flex items-center justify-center gap-1.5 py-2 text-slate-500 hover:text-rose-600 bg-white border border-slate-100 hover:bg-rose-50 hover:border-rose-100 rounded-xl transition-colors font-medium text-[11px] kanit-text shadow-sm">
                                          <Trash2 size={14} /> ลบ
                                      </button>
                                  </div>
                              </div>
                          ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-8 text-slate-400 bg-slate-50 rounded-xl border border-slate-100 border-dashed kanit-text"><FileText size={32} className="mx-auto mb-2 text-slate-300" /><p className="text-sm">ยังไม่มีประวัติการรักษา</p></div>
                  )}
                  </div>
                </div>
              </form>
            </div>

            {/* ย้ายปุ่ม Action ต่างๆ มารวมกันไว้ข้างล่างตรงนี้ทั้งหมด พร้อมทำเป็น flex-col-reverse บนมือถือ */}
            <div className="p-4 sm:p-6 border-t border-slate-100 flex flex-row justify-end gap-2 sm:gap-3 bg-white shrink-0 w-full">
                {showOpdForm ? (
                    <>
                       <button type="button" onClick={() => closeMedModal()} className="flex-1 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-sm kanit-text truncate">ยกเลิก</button>
                       <button type="button" onClick={() => handleSaveOpdRecord(true)} disabled={isProcessing} className="flex-1 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-sm font-semibold text-white bg-emerald-500 hover:bg-emerald-600 rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-1 sm:gap-2 kanit-text truncate">
                           {isProcessing ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0"></div> : <CheckCircle2 size={18} className="shrink-0" />}
                           บันทึกการรักษา
                       </button>
                    </>
                ) : isViewMode ? (
                    <>
                       <button type="button" onClick={closeMedModal} className="flex-1 min-w-0 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-xs sm:text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-sm kanit-text truncate">ปิดหน้าต่าง</button>
                       <button type="button" onClick={(e) => { e.preventDefault(); setIsViewMode(false); }} className="flex-1 min-w-0 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-xs sm:text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center justify-center gap-1 sm:gap-2 kanit-text truncate"><Pencil size={16} className="hidden sm:block shrink-0" /> แก้ไขข้อมูล</button>
                       <button type="button" onClick={() => handleOpenOpdForm()} className={`flex-1 min-w-0 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-xs sm:text-sm font-semibold shadow-sm transition-colors ${theme.primary} rounded-xl flex items-center justify-center gap-1 sm:gap-2 kanit-text truncate`}><Plus size={18} className="hidden sm:block shrink-0" /> เพิ่ม OPD</button>
                    </>
                ) : (
                    <>
                       <button type="button" onClick={closeMedModal} className="flex-1 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-sm kanit-text truncate">ยกเลิก</button>
                       <button type="submit" form="patient-form" disabled={isProcessing} className="flex-1 sm:flex-none sm:w-auto px-2 sm:px-6 py-3 text-sm font-semibold text-white bg-sky-500 hover:bg-sky-600 rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-1 sm:gap-2 kanit-text truncate">
                           {isProcessing ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0"></div> : <CheckCircle2 size={18} className="shrink-0" />}
                           {editingId ? 'บันทึกการแก้ไข' : 'บันทึกข้อมูล'}
                       </button>
                    </>
                )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {showCalendar && typeof document !== 'undefined' && createPortal(
        <div className={`fixed inset-0 z-[10020] flex items-center justify-center p-4 bg-slate-900/30 sm:bg-slate-900/10 backdrop-blur-sm ${isCalendarClosing ? 'backdrop-animate-out' : 'fade-in'}`}>
          <div className="absolute inset-0" onClick={closeMedCalendar}></div>
          <div 
            ref={medCalSwipeProps.ref} 
            style={medCalSwipeProps.style}
            className={`relative z-[165] w-full max-w-[340px] sm:max-w-[320px] max-h-[calc(100dvh-1.5rem)] overflow-y-auto custom-scrollbar bg-white sm:rounded-[1.5rem] border border-slate-100 p-4 sm:p-5 mobile-bottom-sheet shadow-2xl ${isCalendarClosing ? 'closing modal-animate-out' : 'modal-animate-in'}`}
          >
            <div className="w-full pt-1 pb-4 -mt-2 sm:hidden flex justify-center items-start touch-none">
              <div className="w-12 h-1.5 bg-slate-200 rounded-full"></div>
            </div>
            {calView === 'days' && (
              <>
                <div className="flex justify-between items-center mb-4"><button type="button" onClick={handlePrevMonth} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronLeft size={20} /></button><button type="button" onClick={() => setCalView('months')} className="font-bold text-slate-800 hover:text-sky-500 px-3 py-1.5 sm:py-1 rounded-xl hover:bg-slate-50 transition-colors text-base sm:text-sm kanit-text">{thaiMonths[calDate.getMonth()]} {calDate.getFullYear() + 543}</button><button type="button" onClick={handleNextMonth} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronRight size={20} /></button></div>
                <div className="grid grid-cols-7 gap-1 text-center mb-3">{['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((d, i) => (<div key={d} className={`text-[11px] sm:text-xs font-semibold tracking-wide py-1 kanit-text ${i === 0 ? 'text-rose-500' : 'text-slate-500'}`}>{d}</div>))}</div>
                <div className="grid grid-cols-7 gap-y-2 sm:gap-y-1 text-center">{blankDays.map(b => <div key={`blank-${b}`} className="w-10 h-10 sm:w-8 sm:h-8"></div>)}{monthDays.map(day => {
                  const isSelected = formData.dob === `${String(day).padStart(2, '0')}/${String(calDate.getMonth() + 1).padStart(2, '0')}/${calDate.getFullYear() + 543}`;
                  const isToday = new Date().getDate() === day && new Date().getMonth() === calDate.getMonth() && new Date().getFullYear() === calDate.getFullYear();
                  return (<button key={day} type="button" onClick={() => handleSelectDate(day)} className={`w-10 h-10 sm:w-8 sm:h-8 mx-auto rounded-full flex items-center justify-center text-sm sm:text-xs font-medium transition-all font-data ${isSelected ? 'bg-sky-500 text-white shadow-md shadow-sky-500/40 transform scale-110' : isToday ? 'bg-sky-50 text-sky-600 font-bold border border-sky-200' : 'text-slate-700 hover:bg-slate-100'}`}>{day}</button>)
                })}</div>
              </>
            )}
            {calView === 'months' && (
              <>
                <div className="flex justify-between items-center mb-6"><button type="button" onClick={() => setCalDate(new Date(calDate.getFullYear() - 1, calDate.getMonth(), 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronLeft size={20} /></button><button type="button" onClick={() => setCalView('years')} className="font-bold text-slate-800 hover:text-sky-500 px-3 py-1.5 sm:py-1 rounded-xl hover:bg-slate-50 transition-colors text-base sm:text-sm font-data">{calDate.getFullYear() + 543}</button><button type="button" onClick={() => setCalDate(new Date(calDate.getFullYear() + 1, calDate.getMonth(), 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronRight size={20} /></button></div>
                <div className="grid grid-cols-3 gap-2">{thaiMonthsShort.map((m, i) => (<button key={m} type="button" onClick={() => {setCalDate(new Date(calDate.getFullYear(), i, 1)); setCalView('days');}} className={`py-4 sm:py-3 rounded-2xl text-sm font-medium transition-all kanit-text ${calDate.getMonth() === i ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30' : 'text-slate-700 hover:bg-slate-50'}`}>{m}</button>))}</div>
              </>
            )}
            {calView === 'years' && (
              <>
                <div className="flex justify-between items-center mb-6"><button type="button" onClick={() => setYearPageStart(y => y - 12)} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronLeft size={20} /></button><span className="font-bold text-slate-800 px-3 py-1.5 text-base sm:text-sm font-data">{yearPageStart} - {yearPageStart + 11}</span><button type="button" onClick={() => setYearPageStart(y => y + 12)} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronRight size={20} /></button></div>
                <div className="grid grid-cols-3 gap-2">{Array.from({length: 12}, (_, i) => yearPageStart + i).map(y => (<button key={y} type="button" onClick={() => {setCalDate(new Date(y - 543, calDate.getMonth(), 1)); setCalView('months');}} className={`py-4 sm:py-3 rounded-2xl text-sm font-medium transition-all font-data ${(calDate.getFullYear() + 543) === y ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30' : 'text-slate-700 hover:bg-slate-50'}`}>{y}</button>))}</div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* --- ปฏิทินประวัติการรักษา (OPD Calendar) --- */}
      {showOpdCalendar && typeof document !== 'undefined' && createPortal(
        <div className={`fixed inset-0 z-[10020] flex items-center justify-center p-4 bg-slate-900/30 sm:bg-slate-900/10 backdrop-blur-sm ${isOpdCalendarClosing ? 'backdrop-animate-out' : 'fade-in'}`}>
          <div className="absolute inset-0" onClick={closeMedOpdCalendar}></div>
          <div 
            ref={medOpdCalSwipeProps.ref} 
            style={medOpdCalSwipeProps.style}
            className={`relative z-[165] w-full max-w-[340px] sm:max-w-[320px] max-h-[calc(100dvh-1.5rem)] overflow-y-auto custom-scrollbar bg-white/95 backdrop-blur-xl sm:rounded-[1.5rem] border border-slate-100 p-4 sm:p-5 mobile-bottom-sheet shadow-2xl ${isOpdCalendarClosing ? 'closing modal-animate-out' : 'modal-animate-in'}`}
          >
            <div className="w-full pt-1 pb-4 -mt-2 sm:hidden flex justify-center items-start touch-none">
              <div className="w-12 h-1.5 bg-slate-200 rounded-full"></div>
            </div>
            {opdCalView === 'days' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center mb-2">
                  <button type="button" onClick={() => setOpdCalDate(new Date(opdCalDate.getFullYear(), opdCalDate.getMonth() - 1, 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronLeft size={20} /></button>
                  <button type="button" onClick={() => setOpdCalView('months')} className="font-bold text-slate-800 hover:text-sky-500 px-3 py-1.5 sm:py-1 rounded-xl hover:bg-slate-50 transition-colors text-base sm:text-sm kanit-text">{thaiMonths[opdCalDate.getMonth()]} {opdCalDate.getFullYear() + 543}</button>
                  <button type="button" onClick={() => setOpdCalDate(new Date(opdCalDate.getFullYear(), opdCalDate.getMonth() + 1, 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-sky-500 hover:bg-sky-50 rounded-full transition-colors"><ChevronRight size={20} /></button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center mb-1">
                  {['อา','จ','อ','พ','พฤ','ศ','ส'].map((d, i) => (<div key={d} className={`text-[11px] sm:text-[10px] font-bold uppercase tracking-wider kanit-text ${i === 0 ? 'text-rose-500' : 'text-slate-400'}`}>{d}</div>))}
                </div>
                <div className="grid grid-cols-7 gap-y-2 sm:gap-y-1 text-center">
                  {Array.from({ length: new Date(opdCalDate.getFullYear(), opdCalDate.getMonth(), 1).getDay() }, (_, i) => i).map(b => <div key={`blank-${b}`} className="w-10 h-10 sm:w-8 sm:h-8"></div>)}
                  {Array.from({ length: new Date(opdCalDate.getFullYear(), opdCalDate.getMonth() + 1, 0).getDate() }, (_, i) => i + 1).map(day => {
                    const isSelected = opdCalDate.getDate() === day;
                    const isToday = new Date().getDate() === day && new Date().getMonth() === opdCalDate.getMonth() && new Date().getFullYear() === opdCalDate.getFullYear();
                    return (
                      <button key={day} type="button" onClick={() => setOpdCalDate(new Date(opdCalDate.getFullYear(), opdCalDate.getMonth(), day))} className={`w-10 h-10 sm:w-8 sm:h-8 mx-auto rounded-full flex items-center justify-center text-sm sm:text-xs font-medium transition-all font-data ${isSelected ? 'bg-sky-500 text-white shadow-md' : isToday ? 'bg-sky-50 text-sky-600 font-bold border border-sky-200' : 'text-slate-700 hover:bg-slate-100'}`}>{day}</button>
                    )
                  })}
                </div>
              </div>
            )}
            {opdCalView === 'months' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center mb-4">
                  <button type="button" onClick={() => setOpdCalDate(new Date(opdCalDate.getFullYear() - 1, opdCalDate.getMonth(), 1))} className="p-2 sm:p-1.5 text-slate-400 hover:bg-sky-50 rounded-full"><ChevronLeft size={20} /></button>
                  <button type="button" onClick={() => setOpdCalView('years')} className="font-bold text-slate-800 hover:text-sky-500 px-3 py-1.5 sm:py-1 rounded-xl text-base sm:text-sm font-data">{opdCalDate.getFullYear() + 543}</button>
                  <button type="button" onClick={() => setOpdCalDate(new Date(opdCalDate.getFullYear() + 1, opdCalDate.getMonth(), 1))} className="p-2 sm:p-1.5 text-slate-400 hover:bg-sky-50 rounded-full"><ChevronRight size={20} /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {thaiMonthsShort.map((m, i) => (<button key={m} type="button" onClick={() => {setOpdCalDate(new Date(opdCalDate.getFullYear(), i, 1)); setOpdCalView('days');}} className={`py-4 sm:py-3 rounded-2xl text-sm font-bold transition-all kanit-text ${opdCalDate.getMonth() === i ? 'bg-sky-500 text-white shadow-md' : 'text-slate-700 hover:bg-slate-50'}`}>{m}</button>))}
                </div>
              </div>
            )}
            {opdCalView === 'years' && (
                <div className="space-y-3">
                <div className="flex justify-between items-center mb-4 px-1">
                  <button type="button" onClick={() => setOpdYearPageStart(y => y - 12)} className="p-2 sm:p-1.5 text-slate-400 hover:bg-sky-50 rounded-full"><ChevronLeft size={20} /></button>
                  <span className="font-bold text-slate-800 text-base sm:text-sm font-data">{opdYearPageStart} - {opdYearPageStart + 11}</span>
                  <button type="button" onClick={() => setOpdYearPageStart(y => y + 12)} className="p-2 sm:p-1.5 text-slate-400 hover:bg-sky-50 rounded-full"><ChevronRight size={20} /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {Array.from({length: 12}, (_, i) => opdYearPageStart + i).map(y => (<button key={y} type="button" onClick={() => {setOpdCalDate(new Date(y - 543, opdCalDate.getMonth(), 1)); setOpdCalView('months');}} className={`py-4 sm:py-3 rounded-2xl text-sm font-bold transition-all font-data ${(opdCalDate.getFullYear() + 543) === y ? 'bg-sky-500 text-white shadow-md' : 'text-slate-700 hover:bg-slate-50'}`}>{y}</button>))}
                </div>
              </div>
            )}

            {/* Time & Action Panel - ปรับเลย์เอาต์แนวนอนตามรูปภาพ (Mockup) */}
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-row items-center justify-between w-full gap-1 sm:gap-2">
                <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-50/50 px-2 py-1.5 rounded-xl border border-slate-200 shadow-sm shrink-0">
                    <Clock size={16} className="text-sky-500 shrink-0" />
                    
                    <CustomSelect 
                        compact dropUp
                        value={opdTime.h} 
                        onChange={v => setOpdTime({...opdTime, h: v})} 
                        options={Array.from({length:24}, (_,i)=>({value: String(i).padStart(2,'0'), label: String(i).padStart(2,'0')}))}
                    />
                    
                    <span className="text-slate-400 font-bold kanit-text pb-0.5 shrink-0">:</span>
                    
                    <CustomSelect 
                        compact dropUp
                        value={opdTime.m} 
                        onChange={v => setOpdTime({...opdTime, m: v})} 
                        options={Array.from({length:60}, (_,i)=>({value: String(i).padStart(2,'0'), label: String(i).padStart(2,'0')}))}
                    />
                </div>
                
                <div className="flex gap-1.5 sm:gap-2 shrink-0">
                    <button type="button" onClick={() => {
                          const now = new Date();
                          setOpdCalDate(now);
                          setOpdTime({h: String(now.getHours()).padStart(2,'0'), m: String(now.getMinutes()).padStart(2,'0')});
                          setOpdCalView('days');
                    }} className="px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors kanit-text shadow-sm whitespace-nowrap">ปัจจุบัน</button>
                    <button type="button" onClick={() => {
                          const d = String(opdCalDate.getDate()).padStart(2, '0');
                          const m = String(opdCalDate.getMonth() + 1).padStart(2, '0');
                          const y = opdCalDate.getFullYear() + 543;
                          setNewOpdRecord({...newOpdRecord, datetime: `${d}/${m}/${y} ${opdTime.h}:${opdTime.m} น.`});
                          closeMedOpdCalendar();
                    }} className="px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-semibold text-white bg-sky-500 hover:bg-sky-600 rounded-xl shadow-md shadow-sky-500/20 transition-colors kanit-text whitespace-nowrap">ตกลง</button>
                </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal สำหรับกล้อง (Medical Records Scanner) */}
      {showAgentModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[20000] flex items-center justify-center p-4 bg-slate-900/75 fade-in" onClick={(e) => { if (e.target === e.currentTarget) setShowAgentModal(false); }}>
          <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col modal-animate-in">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center">
                  <CreditCard size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 kanit-text text-base leading-tight">โปรแกรมอ่านบัตร Anping Agent</h3>
                  <p className="text-xs text-slate-500 font-medium">สำหรับแท็บเล็ตและสมาร์ตโฟน Android</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowAgentModal(false)} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-4 flex items-start gap-3">
                <AlertCircle className="text-amber-500 shrink-0 mt-0.5" size={20} />
                <div className="text-xs text-amber-800 leading-relaxed font-medium">
                  ตรวจไม่พบโปรแกรมอ่านบัตรบนอุปกรณ์นี้ กรุณาติดตั้งแอปตัวกลางของคลินิก (Offline 100% ปลอดภัย ไม่ส่งข้อมูลออกภายนอก)
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <div className="w-7 h-7 rounded-full bg-sky-500 text-white flex items-center justify-center font-bold text-xs shrink-0">1</div>
                  <div className="text-xs text-slate-700 font-medium">ดาวน์โหลดไฟล์ APK และกดติดตั้ง (Install) ลงเครื่อง</div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <div className="w-7 h-7 rounded-full bg-sky-500 text-white flex items-center justify-center font-bold text-xs shrink-0">2</div>
                  <div className="text-xs text-slate-700 font-medium">เสียบสายเครื่องอ่านบัตร (USB OTG) เข้ากับแท็บเล็ต</div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <div className="w-7 h-7 rounded-full bg-sky-500 text-white flex items-center justify-center font-bold text-xs shrink-0">3</div>
                  <div className="text-xs text-slate-700 font-medium">กดอนุญาตสิทธิ์ USB แล้วกลับมากดปุ่มอ่านบัตรบนเว็บได้ทันที</div>
                </div>
              </div>

              <div className="space-y-2 mt-2">
                <button 
                  type="button" 
                  onClick={(e) => handleDownloadApk(e, 'AnpingClinic.apk')} 
                  className="w-full py-3.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-2xl text-center shadow-lg shadow-sky-600/25 active:scale-95 transition-all flex items-center justify-center gap-2 text-sm kanit-text"
                >
                  <Download size={18} /> ดาวน์โหลด AnpingClinic (แอปเต็มตัว)
                </button>
                <button 
                  type="button" 
                  onClick={(e) => handleDownloadApk(e, 'anping-card-agent.apk')} 
                  className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-2xl text-center active:scale-95 transition-all flex items-center justify-center gap-2 text-xs kanit-text"
                >
                  <Download size={15} /> ดาวน์โหลด Anping Card Agent (ตัวอ่านบัตรอย่างเดียว)
                </button>
              </div>

              <p className="text-[11px] text-slate-400 text-center font-medium">
                * พัฒนาโดยอันผิงคลินิก ข้อมูลอยู่ในเครื่องแท็บเล็ต 100% ปลอดภัยสูงสุด
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}

      <IdCardScannerModal
        isOpen={isScannerOpen}
        onClose={scannerModal.close}
        onScanSuccess={(extractedData) => {
          const cleanId = (extractedData.idCard || '').replace(/\D/g, '');
          setFormData(prev => ({
            ...prev,
            ...extractedData,
            ...(cleanId ? { idCard: cleanId } : {})
          }));
        }}
        showToast={showToast}
        title="ถ่ายรูปบัตรประจำตัวประชาชน"
      />

      {/* --- Modal เพิ่ม / แก้ไขคอร์สของคนไข้ (Manual Course Management) --- */}
      {isCourseModalOpen && createPortal(
        <div className="fixed inset-0 z-[10020] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Package size={22} className="text-indigo-200" />
                <div>
                  <h3 className="text-base font-bold kanit-text">
                    {editingCourse ? 'แก้ไข / ปรับปรุงจำนวนครั้งคอร์ส' : 'เพิ่มคอร์สย้อนหลังให้คนไข้'}
                  </h3>
                  <p className="text-xs text-indigo-100 font-data">
                    {formData.hn || formData.id} • {formData.prefix || ''}{formData.firstName || ''} {formData.lastName || ''}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setIsCourseModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Form wrapping body and footer */}
            <form onSubmit={handleSaveCourse} className="flex flex-col flex-1 overflow-hidden min-h-0">
              {/* Scrollable Form Body */}
              <div className="p-6 flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-4">
                {/* เลือกคอร์สจากแคตตาล็อก หรือ กำหนดชื่อคอร์ส */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 kanit-text">
                    ชื่อคอร์ส / แพ็กเกจ <span className="text-rose-500">*</span>
                  </label>
                {posProducts && posProducts.filter(p => p.isCourse).length > 0 && (
                  <div className="mb-2">
                    <CustomSelect
                      value={courseFormData.productId || ''}
                      onChange={(selectedId) => {
                        const prod = posProducts.find(p => p.id === selectedId);
                        if (prod) {
                          const sessions = Number(prod.courseSessions || prod.course_sessions) || 10;
                          setCourseFormData(prev => {
                            const curUsed = editingCourse ? Number(prev.usedSessions || 0) : 0;
                            return {
                              ...prev,
                              productId: prod.id,
                              courseName: prod.name,
                              totalSessions: sessions,
                              remainingSessions: Math.max(0, sessions - curUsed),
                              usedSessions: curUsed,
                              price: Number(prod.price) || 0
                            };
                          });
                        } else {
                          setCourseFormData(prev => ({ ...prev, productId: '' }));
                        }
                      }}
                      options={[
                        { value: '', label: '-- เลือกจากแคตตาล็อก (หรือพิมพ์ชื่อเองด้านล่าง) --' },
                        ...posProducts.filter(p => p.isCourse).map(p => ({
                          value: p.id,
                          label: `${p.name} (${Number(p.courseSessions || p.course_sessions) || 10} ครั้ง • ${Number(p.price || 0).toLocaleString()} ฿)`
                        }))
                      ]}
                      placeholder="-- เลือกจากแคตตาล็อก (หรือพิมพ์ชื่อเองด้านล่าง) --"
                    />
                  </div>
                )}
                <input
                  type="text"
                  required
                  placeholder="ระบุชื่อคอร์สการรักษา เช่น คอร์สฝังเข็มและครอบแก้ว 10 ครั้ง"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500 text-sm font-data shadow-sm"
                  value={courseFormData.courseName}
                  onChange={(e) => setCourseFormData(prev => ({ ...prev, courseName: e.target.value }))}
                />
              </div>

              {/* จำนวนครั้งทั้งหมด, ใช้ไป, คงเหลือ */}
              <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2.5 sm:gap-3 bg-slate-50/80 p-3.5 sm:p-4 rounded-2xl border border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1.5 kanit-text text-center">จำนวนครั้งทั้งหมด</label>
                  <div className="flex items-center">
                    <input
                      type="number"
                      min="1"
                      required
                      className="w-full px-2 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500 text-center font-bold font-data text-base shadow-sm"
                      value={courseFormData.totalSessions}
                      onChange={(e) => {
                        const total = Number(e.target.value) || 1;
                        const used = Number(courseFormData.usedSessions) || 0;
                        setCourseFormData({
                          ...courseFormData,
                          totalSessions: total,
                          remainingSessions: Math.max(0, total - used)
                        });
                      }}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1.5 kanit-text text-center">ใช้ไปแล้ว (ครั้ง)</label>
                  <div className="flex items-center">
                    <input
                      type="number"
                      min="0"
                      className="w-full px-2 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500 text-center font-bold font-data text-base shadow-sm text-slate-700"
                      value={courseFormData.usedSessions}
                      onChange={(e) => {
                        const used = Number(e.target.value) || 0;
                        const total = Number(courseFormData.totalSessions) || 1;
                        setCourseFormData({
                          ...courseFormData,
                          usedSessions: used,
                          remainingSessions: Math.max(0, total - used)
                        });
                      }}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-600 mb-1.5 kanit-text text-center">คงเหลือ (ครั้ง)</label>
                  <div className="flex items-center">
                    <input
                      type="number"
                      min="0"
                      className="w-full px-2 py-2 bg-indigo-50 border border-indigo-200 text-indigo-600 rounded-xl outline-none focus:border-indigo-500 text-center font-black font-data text-base shadow-sm"
                      value={courseFormData.remainingSessions}
                      onChange={(e) => {
                        const rem = Number(e.target.value) || 0;
                        const total = Number(courseFormData.totalSessions) || 1;
                        setCourseFormData({
                          ...courseFormData,
                          remainingSessions: rem,
                          usedSessions: Math.max(0, total - rem)
                        });
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* วันที่ซื้อ & วันหมดอายุ (พ.ศ.) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 kanit-text">
                    วันที่ซื้อ (พ.ศ.) <span className="text-rose-500">*</span>
                  </label>
                  <div ref={courseWrapperRef} className="relative group">
                    <input
                      type="text"
                      required
                      className={`${theme.input} pr-10 font-data`}
                      value={courseFormData.purchasedAt}
                      onChange={handlePurchasedAtInputChange}
                      placeholder="วว/ดด/ปปปป"
                      maxLength="10"
                    />
                    <button
                      type="button"
                      onClick={() => openCourseCalendar('purchasedAt')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="เลือกวันที่จากปฏิทิน"
                    >
                      <CalendarIcon size={16} />
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 kanit-text">
                      วันหมดอายุ (พ.ศ.)
                    </label>
                    <span className="text-[10px] text-slate-400 kanit-text">
                      (ค่าเริ่มต้น 1 ปี)
                    </span>
                  </div>
                  <div ref={courseExpireWrapperRef} className="relative group">
                    <input
                      type="text"
                      className={`${theme.input} pr-10 font-data`}
                      value={courseFormData.expireDate}
                      onChange={handleExpireDateInputChange}
                      placeholder="วว/ดด/ปปปป (เว้นว่าง = ไม่จำกัด)"
                      maxLength="10"
                    />
                    <button
                      type="button"
                      onClick={() => openCourseCalendar('expireDate')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="เลือกวันหมดอายุจากปฏิทิน"
                    >
                      <CalendarIcon size={16} />
                    </button>
                  </div>
                </div>
              </div>

              {/* ปุ่มลัดปรับอายุคอร์ส */}
              <div className="flex flex-wrap items-center gap-1.5 -mt-1">
                <span className="text-[11px] text-slate-500 font-medium kanit-text mr-1">กำหนดอายุเร็ว:</span>
                <button
                  type="button"
                  onClick={() => setCourseFormData(prev => ({
                    ...prev,
                    expireDate: getDefaultExpireThaiDateStr(prev.purchasedAt || getTodayThaiDateStr(), 3)
                  }))}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg font-medium transition-colors kanit-text"
                >
                  +3 เดือน
                </button>
                <button
                  type="button"
                  onClick={() => setCourseFormData(prev => ({
                    ...prev,
                    expireDate: getDefaultExpireThaiDateStr(prev.purchasedAt || getTodayThaiDateStr(), 6)
                  }))}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg font-medium transition-colors kanit-text"
                >
                  +6 เดือน
                </button>
                <button
                  type="button"
                  onClick={() => setCourseFormData(prev => ({
                    ...prev,
                    expireDate: getDefaultExpireThaiDateStr(prev.purchasedAt || getTodayThaiDateStr(), 12)
                  }))}
                  className="px-2.5 py-1 text-[11px] bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg font-medium transition-colors kanit-text border border-indigo-100"
                >
                  +1 ปี (แนะนำ)
                </button>
                <button
                  type="button"
                  onClick={() => setCourseFormData(prev => ({
                    ...prev,
                    expireDate: getDefaultExpireThaiDateStr(prev.purchasedAt || getTodayThaiDateStr(), 24)
                  }))}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg font-medium transition-colors kanit-text"
                >
                  +2 ปี
                </button>
                <button
                  type="button"
                  onClick={() => setCourseFormData(prev => ({ ...prev, expireDate: '' }))}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-medium transition-colors kanit-text"
                >
                  ไม่จำกัด
                </button>
              </div>

              {/* ราคา / มูลค่าคอร์ส */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 kanit-text">
                  ราคา / มูลค่าคอร์ส (บาท)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">฿</span>
                  <input
                    type="number"
                    min="0"
                    className={`${theme.input} pl-8 font-data`}
                    placeholder="0"
                    value={courseFormData.price}
                    onChange={(e) => setCourseFormData({ ...courseFormData, price: e.target.value })}
                  />
                </div>
              </div>

              {/* หมายเหตุ */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 kanit-text">หมายเหตุ / ข้อมูลเพิ่มเติม</label>
                <textarea
                  rows="2"
                  className={`${theme.input} resize-none font-data text-xs`}
                  placeholder="เช่น ซื้อจากโปรโมชันเปิดคลินิก, บิลเก่าก่อนเข้าระบบ..."
                  value={courseFormData.notes}
                  onChange={(e) => setCourseFormData({ ...courseFormData, notes: e.target.value })}
                ></textarea>
              </div>

              {/* สิทธิ์การแชร์คอร์ส */}
              <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-100 hover:bg-indigo-50/80 transition-colors cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={courseFormData.isShareable}
                  onChange={(e) => setCourseFormData({ ...courseFormData, isShareable: e.target.checked })}
                  className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500 cursor-pointer"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 kanit-text">อนุญาตให้แชร์คอร์สนี้กับคนไข้ท่านอื่นได้</div>
                  <div className="text-[10px] text-slate-500">ญาติหรือเพื่อนสามารถค้นหาและตัดรอบจากคอร์สนี้ได้ที่หน้า POS</div>
                </div>
              </label>

            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsCourseModalOpen(false)}
                className="px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80 rounded-xl text-xs font-bold transition-all kanit-text shadow-2xs hover:shadow-sm active:scale-95"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-600/20 active:scale-95 kanit-text flex items-center gap-1.5"
              >
                <Save size={15} /> บันทึกข้อมูลคอร์ส
              </button>
            </div>
          </form>
        </div>
      </div>,
      document.body
    )}

      {/* --- ปฏิทินเลือกวันที่ซื้อคอร์ส (Thai Buddhist Date Picker) --- */}
      {showCourseCalendar && createPortal(
        <div className={`fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/30 sm:bg-slate-900/20 backdrop-blur-sm ${isCourseCalendarClosing ? 'backdrop-animate-out' : 'fade-in'}`}>
          <div className="absolute inset-0" onClick={closeCourseCalendar}></div>
          <div 
            ref={medCourseCalSwipeProps.ref} 
            style={medCourseCalSwipeProps.style}
            className={`relative z-[10005] w-full max-w-[340px] sm:max-w-[320px] bg-white sm:rounded-[1.5rem] border border-slate-100 p-5 sm:p-5 mobile-bottom-sheet shadow-2xl ${isCourseCalendarClosing ? 'closing modal-animate-out' : 'modal-animate-in'}`}
          >
            <div className="w-full pt-1 pb-4 -mt-2 sm:hidden flex justify-center items-start touch-none">
              <div className="w-12 h-1.5 bg-slate-200 rounded-full"></div>
            </div>
            <div className="text-xs font-bold text-slate-500 mb-3 text-center kanit-text">
              {courseCalTarget === 'expireDate' ? 'เลือกวันหมดอายุคอร์ส' : 'เลือกวันที่ซื้อคอร์ส'}
            </div>
            {courseCalView === 'days' && (
              <>
                <div className="flex justify-between items-center mb-4">
                  <button type="button" onClick={() => setCourseCalDate(new Date(courseCalDate.getFullYear(), courseCalDate.getMonth() - 1, 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-full transition-colors">
                    <ChevronLeft size={20} />
                  </button>
                  <button type="button" onClick={() => setCourseCalView('months')} className="font-bold text-slate-800 hover:text-indigo-600 px-3 py-1.5 sm:py-1 rounded-xl hover:bg-slate-50 transition-colors text-base sm:text-sm kanit-text">
                    {thaiMonths[courseCalDate.getMonth()]} {courseCalDate.getFullYear() + 543}
                  </button>
                  <button type="button" onClick={() => setCourseCalDate(new Date(courseCalDate.getFullYear(), courseCalDate.getMonth() + 1, 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-full transition-colors">
                    <ChevronRight size={20} />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center mb-3">
                  {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((d, i) => (
                    <div key={d} className={`text-[11px] sm:text-xs font-semibold tracking-wide py-1 kanit-text ${i === 0 ? 'text-rose-500' : 'text-slate-500'}`}>{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-y-2 sm:gap-y-1 text-center">
                  {Array.from({ length: new Date(courseCalDate.getFullYear(), courseCalDate.getMonth(), 1).getDay() }, (_, i) => i).map(b => (
                    <div key={`blank-${b}`} className="w-10 h-10 sm:w-8 sm:h-8"></div>
                  ))}
                  {Array.from({ length: new Date(courseCalDate.getFullYear(), courseCalDate.getMonth() + 1, 0).getDate() }, (_, i) => i + 1).map(day => {
                    const currentTargetDate = courseCalTarget === 'expireDate' ? courseFormData.expireDate : courseFormData.purchasedAt;
                    const isSelected = currentTargetDate === `${String(day).padStart(2, '0')}/${String(courseCalDate.getMonth() + 1).padStart(2, '0')}/${courseCalDate.getFullYear() + 543}`;
                    const isToday = new Date().getDate() === day && new Date().getMonth() === courseCalDate.getMonth() && new Date().getFullYear() === courseCalDate.getFullYear();
                    return (
                      <button 
                        key={day} 
                        type="button" 
                        onClick={() => handleSelectCourseDate(day)} 
                        className={`w-10 h-10 sm:w-8 sm:h-8 mx-auto rounded-full flex items-center justify-center text-sm sm:text-xs font-medium transition-all font-data ${isSelected ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/40 transform scale-110' : isToday ? 'bg-indigo-50 text-indigo-600 font-bold border border-indigo-200' : 'text-slate-700 hover:bg-slate-100'}`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {courseCalView === 'months' && (
              <>
                <div className="flex justify-between items-center mb-6">
                  <button type="button" onClick={() => setCourseCalDate(new Date(courseCalDate.getFullYear() - 1, courseCalDate.getMonth(), 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-full transition-colors">
                    <ChevronLeft size={20} />
                  </button>
                  <button type="button" onClick={() => setCourseCalView('years')} className="font-bold text-slate-800 hover:text-indigo-600 px-3 py-1.5 sm:py-1 rounded-xl hover:bg-slate-50 transition-colors text-base sm:text-sm font-data">
                    {courseCalDate.getFullYear() + 543}
                  </button>
                  <button type="button" onClick={() => setCourseCalDate(new Date(courseCalDate.getFullYear() + 1, courseCalDate.getMonth(), 1))} className="p-2 sm:p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-full transition-colors">
                    <ChevronRight size={20} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {thaiMonthsShort.map((m, i) => (
                    <button 
                      key={m} 
                      type="button" 
                      onClick={() => { setCourseCalDate(new Date(courseCalDate.getFullYear(), i, 1)); setCourseCalView('days'); }} 
                      className={`py-4 sm:py-3 rounded-2xl text-sm font-medium transition-all kanit-text ${courseCalDate.getMonth() === i ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'text-slate-700 hover:bg-slate-50'}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </>
            )}
            {courseCalView === 'years' && (
              <>
                <div className="flex justify-between items-center mb-6">
                  <button type="button" onClick={() => setCourseYearPageStart(y => y - 12)} className="p-2 sm:p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-full transition-colors">
                    <ChevronLeft size={20} />
                  </button>
                  <span className="font-bold text-slate-800 px-3 py-1.5 text-base sm:text-sm font-data">{courseYearPageStart} - {courseYearPageStart + 11}</span>
                  <button type="button" onClick={() => setCourseYearPageStart(y => y + 12)} className="p-2 sm:p-1.5 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-full transition-colors">
                    <ChevronRight size={20} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {Array.from({length: 12}, (_, i) => courseYearPageStart + i).map(y => (
                    <button 
                      key={y} 
                      type="button" 
                      onClick={() => { setCourseCalDate(new Date(y - 543, courseCalDate.getMonth(), 1)); setCourseCalView('months'); }} 
                      className={`py-4 sm:py-3 rounded-2xl text-sm font-medium transition-all font-data ${(courseCalDate.getFullYear() + 543) === y ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'text-slate-700 hover:bg-slate-50'}`}
                    >
                      {y}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Modal ดูข้อมูลบัตรประชาชนฉบับเต็ม พร้อมรูปถ่ายและรายละเอียดทั้งหมด (Auto-update & Auto-reset) */}
      {showCardInspectModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[20000] flex items-center justify-center p-3 sm:p-4 bg-slate-900/75 fade-in" onClick={(e) => { if (e.target === e.currentTarget) setShowCardInspectModal(false); }}>
          <div className="bg-white w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl flex flex-col modal-animate-in max-h-[calc(100dvh-1.5rem)] border border-slate-100">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center shadow-xs">
                  <CreditCard size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 kanit-text text-base leading-tight">ข้อมูลบัตรประชาชนฉบับเต็ม</h3>
                  <p className="text-xs text-slate-500 font-medium">Smart Card Reader Inspection</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowCardInspectModal(false)} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>

            {smartCardInspectData ? (
              <>
                <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
                  <div className="flex gap-4 items-center bg-slate-50/80 p-4 rounded-2xl border border-slate-100">
                    {(() => {
                      const rawPhoto = smartCardInspectData.photoBase64 || smartCardInspectData.photo || smartCardInspectData.image || '';
                      const photoSrc = rawPhoto ? (rawPhoto.startsWith('data:') ? rawPhoto : `data:image/jpeg;base64,${rawPhoto}`) : null;
                      return photoSrc ? (
                        <img
                          src={photoSrc}
                          alt="รูปถ่ายบัตรประชาชน"
                          className="w-24 h-32 object-cover rounded-xl border border-slate-200 shadow-sm shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-24 h-32 rounded-xl bg-slate-200/70 border border-slate-200 flex flex-col items-center justify-center text-slate-400 shrink-0">
                          <User size={32} />
                          <span className="text-[10px] mt-1 font-medium">ไม่มีรูปภาพ</span>
                        </div>
                      );
                    })()}

                    <div className="flex-1 min-w-0 space-y-1">
                      <span className="text-[11px] text-slate-400 font-medium block">เลขประจำตัวประชาชน</span>
                      <div className="text-base sm:text-lg font-bold text-sky-600 font-mono tracking-wide">
                        {formatCitizenId(smartCardInspectData.citizenId || smartCardInspectData.pid || smartCardInspectData.idCard)}
                      </div>
                      <div className="text-sm sm:text-base font-bold text-slate-800 truncate">
                        {smartCardInspectData.titleTh || smartCardInspectData.prefixTh || smartCardInspectData.prefix || ''}{smartCardInspectData.firstNameTh || smartCardInspectData.fname || smartCardInspectData.firstName || ''} {smartCardInspectData.lastNameTh || smartCardInspectData.lname || smartCardInspectData.lastName || ''}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 truncate">
                        {smartCardInspectData.titleEn || smartCardInspectData.prefixEn || ''} {smartCardInspectData.firstNameEn || smartCardInspectData.fnameEn || ''} {smartCardInspectData.lastNameEn || smartCardInspectData.lnameEn || ''}
                      </div>
                      <div className="text-xs text-slate-500 pt-1">
                        วันเกิด: {smartCardInspectData.dob || '-'} | เพศ: {smartCardInspectData.gender || smartCardInspectData.sex || '-'}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="text-slate-400 block text-[11px] mb-0.5">สัญชาติ / ศาสนา</span>
                      <span className="font-medium text-slate-700">
                        {smartCardInspectData.nationality || 'ไทย'} / {smartCardInspectData.religion || 'ไม่ระบุ'}
                      </span>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="text-slate-400 block text-[11px] mb-0.5">วันออกบัตร - หมดอายุ</span>
                      <span className="font-medium text-slate-700">
                        {smartCardInspectData.issueDate || '-'} ถึง {smartCardInspectData.expireDate || '-'}
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-xs sm:text-sm space-y-1">
                    <span className="text-slate-400 block text-[11px]">ที่อยู่ตามทะเบียนราษฎร์</span>
                    <div className="font-medium text-slate-700 leading-relaxed">
                      {smartCardInspectData.address ? `บ้านเลขที่ ${smartCardInspectData.address} ` : ''}
                      {smartCardInspectData.moo ? `หมู่ ${smartCardInspectData.moo} ` : ''}
                      {smartCardInspectData.road ? `ถนน/ซอย ${smartCardInspectData.road} ` : ''}
                      {smartCardInspectData.subDistrict ? `ต.${smartCardInspectData.subDistrict} ` : ''}
                      {smartCardInspectData.district ? `อ.${smartCardInspectData.district} ` : ''}
                      {smartCardInspectData.province ? `จ.${smartCardInspectData.province} ` : ''}
                      {smartCardInspectData.zipcode ? `(${smartCardInspectData.zipcode})` : ''}
                    </div>
                  </div>

                  {smartCardInspectData.issuer && (
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs sm:text-sm">
                      <span className="text-slate-400 block text-[11px] mb-0.5">ผู้ออกบัตร</span>
                      <span className="font-medium text-slate-700">{smartCardInspectData.issuer}</span>
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-slate-100 bg-slate-50 flex flex-col-reverse min-[380px]:flex-row justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowCardInspectModal(false)}
                    className="px-4 py-2 text-xs sm:text-sm rounded-xl text-slate-600 hover:bg-slate-200/60 font-medium transition-colors"
                  >
                    ปิด
                  </button>
                  {medModal.isOpen && !isViewMode && (
                    <button
                      type="button"
                      onClick={() => {
                        populateFormFromCard(smartCardInspectData, false);
                        setShowCardInspectModal(false);
                      }}
                      className="px-5 py-2 text-xs sm:text-sm rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-medium transition-colors shadow-sm shadow-sky-500/20"
                    >
                      นำข้อมูลไปกรอกฟอร์ม
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="p-8 text-center flex flex-col items-center justify-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center animate-pulse border border-amber-100 shadow-sm">
                  <CreditCard size={32} />
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-slate-800 kanit-text text-base">ไม่พบบัตรประชาชน / บัตรถูกถอดออก</h4>
                  <p className="text-xs sm:text-sm text-slate-500 kanit-text max-w-sm mx-auto leading-relaxed">
                    กรุณาเสียบบัตรประชาชนในเครื่องอ่าน ระบบจะตรวจจับและดึงข้อมูลพร้อมรูปถ่ายขึ้นจอโดยอัตโนมัติแบบ Real-time
                  </p>
                </div>
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCardInspectModal(false)}
                    className="px-5 py-2 text-xs sm:text-sm rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors"
                  >
                    ปิดหน้าต่าง
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

    </>
  );
};

export default React.memo(MedicalRecords);




