import React, { useState, useEffect, useMemo, useRef, useCallback, useId } from 'react';
import { CheckCircle2, AlertTriangle, AlertCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
export const parseBool = (val) => {
  if (val === true || val === 1 || val === '1') return true;
  if (val === false || val === 0 || val === '0' || val === null || val === undefined) return false;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    return s === 'true' || s === 't' || s === 'yes' || s === '1';
  }
  return Boolean(val);
};

export const rAFThrottle = (callback) => {
  let queued = false;
  return function (...args) {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      callback.apply(this, args);
      queued = false;
    });
  };
};

export const formatDate = (dateString) => {
  if (!dateString) return '-';
  if (typeof dateString === 'object' && dateString instanceof Date) {
    if (isNaN(dateString.getTime())) return '-';
    const d = String(dateString.getDate()).padStart(2, '0');
    const m = String(dateString.getMonth() + 1).padStart(2, '0');
    const y = dateString.getFullYear() + 543;
    return `${d}/${m}/${y}`;
  }
  const p = parseAnyDate(dateString);
  if (p && !isNaN(p.getTime())) {
    const d = String(p.getDate()).padStart(2, '0');
    const m = String(p.getMonth() + 1).padStart(2, '0');
    const y = p.getFullYear() + 543;
    return `${d}/${m}/${y}`;
  }
  const date = new Date(dateString);
  if (!isNaN(date.getTime())) {
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const y = date.getFullYear() + 543;
    return `${d}/${m}/${y}`;
  }
  if (typeof dateString === 'string') {
    return dateString.split(' ')[0];
  }
  return String(dateString);
};

export const formatDateTime = (dateString) => {
  if (!dateString) return '-';
  if (typeof dateString === 'object' && dateString instanceof Date) {
    if (isNaN(dateString.getTime())) return '-';
    const d = String(dateString.getDate()).padStart(2, '0');
    const m = String(dateString.getMonth() + 1).padStart(2, '0');
    const y = dateString.getFullYear() + 543;
    const h = String(dateString.getHours()).padStart(2, '0');
    const min = String(dateString.getMinutes()).padStart(2, '0');
    return `${d}/${m}/${y} ${h}:${min} น.`;
  }
  const p = parseAnyDate(dateString);
  if (p && !isNaN(p.getTime())) {
    const d = String(p.getDate()).padStart(2, '0');
    const m = String(p.getMonth() + 1).padStart(2, '0');
    const y = p.getFullYear() + 543;
    const h = String(p.getHours()).padStart(2, '0');
    const min = String(p.getMinutes()).padStart(2, '0');
    return `${d}/${m}/${y} ${h}:${min} น.`;
  }
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return String(dateString);
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear() + 543;
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${d}/${m}/${y} ${h}:${min} น.`;
};

export const formatStatNumber = (val) => {
  if (val === '-' || val === undefined || val === null || isNaN(Number(val))) return val || '0';
  return Number(val).toLocaleString('th-TH');
};

export const formatTreatmentRecord = (t) => {
  if (!t) return null;
  const vs = typeof t.vital_signs === 'object' && t.vital_signs ? t.vital_signs : (typeof t.vital_signs === 'string' ? (JSON.parse(t.vital_signs || '{}')) : (t.vitalSigns || {}));
  const txArr = Array.isArray(t.prescription) ? t.prescription : (Array.isArray(t.tx) ? t.tx : (typeof t.prescription === 'string' ? (JSON.parse(t.prescription || '[]')) : []));
  let attachArr = [];
  if (Array.isArray(t.attachments)) {
    attachArr = t.attachments;
  } else if (typeof t.attachments === 'string') {
    try { attachArr = JSON.parse(t.attachments || '[]'); } catch (e) {}
  }
  return {
    ...t,
    id: t.id,
    patient_id: t.patient_id || t.patientId,
    patientId: t.patient_id || t.patientId,
    datetime: t.datetime || `${t.date || ''} ${t.time || ''}`.trim(),
    date: t.date || (t.datetime ? t.datetime.split(' ')[0] : ''),
    time: t.time || (t.datetime ? t.datetime.split(' ')[1] || '' : ''),
    doctor: t.doctor || '',
    chiefComplaint: t.chief_complaint || t.chiefComplaint || t.cc || '',
    cc: t.chief_complaint || t.chiefComplaint || t.cc || '',
    diagnosis: t.diagnosis || t.dx || '',
    dx: t.diagnosis || t.dx || '',
    treatmentDetail: t.treatment_detail || t.treatmentDetail || t.note || '',
    note: t.treatment_detail || t.treatmentDetail || t.note || '',
    prescription: txArr,
    tx: txArr,
    vitalSigns: vs,
    bp: t.bp || vs.bp || '',
    pulse: t.pulse || vs.pulse || '',
    temp: t.temp || vs.temp || '',
    weight: t.weight || vs.weight || '',
    height: t.height || vs.height || '',
    attachments: attachArr,
    cost: Number(t.cost || 0),
    branchId: t.branch_id || t.branchId
  };
};

export const getDynamicTextSize = (valStr) => {
  const len = String(valStr).length;
  // ยิ่งเลขยาว ฟอนต์ยิ่งเล็กลง และบีบระยะห่าง (tracking-tighter) เพื่อให้พอดีการ์ด
  if (len >= 12) return 'text-base sm:text-lg lg:text-lg xl:text-xl tracking-tighter';
  if (len >= 9) return 'text-base sm:text-xl lg:text-xl xl:text-2xl tracking-tight';
  if (len >= 6) return 'text-lg sm:text-2xl lg:text-2xl xl:text-3xl tracking-tight';
  return 'text-xl sm:text-3xl lg:text-3xl xl:text-4xl tracking-tight'; // Default ขนาดใหญ่สุด
};

export const parsePatientName = (fullName) => {
    let prefix = '';
    let gender = 'ไม่ระบุ';
    let rawName = (fullName || '').trim();
    
    const knownPrefixes = [
        { p: 'นางสาว', g: 'หญิง', match: ['นางสาว', 'น.ส.', 'นส.'] },
        { p: 'นาย', g: 'ชาย', match: ['นาย'] },
        { p: 'นาง', g: 'หญิง', match: ['นาง'] },
        { p: 'ด.ช.', g: 'ชาย', match: ['ด.ช.', 'เด็กชาย', 'ดช.'] },
        { p: 'ด.ญ.', g: 'หญิง', match: ['ด.ญ.', 'เด็กหญิง', 'ดญ.'] },
        { p: 'พระ', g: 'ชาย', match: ['พระ'] }
    ];

    for (const kp of knownPrefixes) {
        let matched = false;
        for (const m of kp.match) {
            if (rawName.startsWith(m)) {
                prefix = kp.p;
                gender = kp.g;
                rawName = rawName.substring(m.length).trim();
                matched = true;
                break;
            }
        }
        if (matched) break;
    }

    rawName = rawName.replace(/\s+/g, ' ').trim();
    const spaceIdx = rawName.indexOf(' ');
    let firstName = rawName;
    let lastName = '';
    if (spaceIdx > -1) {
        firstName = rawName.substring(0, spaceIdx);
        lastName = rawName.substring(spaceIdx + 1);
    }

    return { prefix, firstName, lastName, gender };
};

export const getPatientFullName = (p) => {
   if (!p) return '-';
   const prefix = p.prefix || p.title || '';
   const fn = p.firstName || p.first_name || '';
   const ln = p.lastName || p.last_name || '';
   if (fn || ln) {
       return `${prefix}${fn} ${ln}`.trim();
   }
   if (p.name && p.name.trim() !== prefix.trim()) {
       return p.name.trim();
   }
   return `${prefix} ${fn} ${ln}`.trim() || '-';
};

export const generateNextHN = (patients) => {
  const currentYearTH = new Date().getFullYear() + 543;
  const yearSuffix = String(currentYearTH).slice(-2);
  
  const activePatients = (patients || []).filter(p => !p.is_deleted && !p.isDeleted);
  if (!activePatients || activePatients.length === 0) return `HN${yearSuffix}-0001`;
  
  let maxNum = 0;
  // กรองเฉพาะคนไข้ที่มีรหัสขึ้นต้นด้วยปีปัจจุบัน (เช่น HN70-0001, HN70/0001, 70-0001) เพื่อรีเซ็ตเป็น 0001 ทุกปีใหม่
  const currentYearHnRegex = new RegExp(`^(?:HN)?${yearSuffix}\\s*[-_/]?\\s*(\\d+)`, 'i');

  activePatients.forEach(p => {
     const hnString = String(p.hn || p.id || '').trim();
     const match = hnString.match(currentYearHnRegex);
     if (match) {
         const num = parseInt(match[1], 10);
         if (!isNaN(num) && num > maxNum) maxNum = num;
     }
  });
  
  return `HN${yearSuffix}-${String(maxNum + 1).padStart(4, '0')}`;
};

export const generateNextReceiptId = async (existingTransactions = [], supabaseClient = null) => {
  const now = new Date();
  const thaiYear2D = String((now.getFullYear() + 543) % 100).padStart(2, '0');
  const month2D = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `REC${thaiYear2D}${month2D}`;

  // 1. Try Supabase Atomic RPC first
  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient.rpc('get_next_receipt_id');
      if (!error && data && typeof data === 'string' && data.startsWith('REC')) {
        return data;
      }
    } catch (err) {
      console.warn('Fallback to local receipt ID generation:', err);
    }
  }

  // 2. Client-side fallback if RPC is not available or offline
  let maxSeq = 0;
  if (Array.isArray(existingTransactions)) {
    for (const tx of existingTransactions) {
      const id = String(tx.id || tx.receiptNo || tx.receipt_no || '');
      if (id.startsWith(prefix) && id.length === 11) {
        const seqNum = parseInt(id.slice(7), 10);
        if (!isNaN(seqNum) && seqNum > maxSeq) {
          maxSeq = seqNum;
        }
      }
    }
  }
  const nextSeqStr = String(maxSeq + 1).padStart(4, '0');
  return `${prefix}${nextSeqStr}`;
};

export const getAgeString = (dobStr) => {
  if (!dobStr || dobStr.length < 10) return '-';
  const parts = dobStr.split('/');
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const yB = parseInt(parts[2], 10);
    if (isNaN(yB) || yB < 2300) return '-';
    const birthYearAD = yB - 543;
    const now = new Date();

    // กรณีบัตรประชาชนผู้สูงอายุที่ไม่ทราบวันและเดือนเกิด (เช่น 00/00/2485)
    if (d === 0 && m === 0) {
      let years = now.getFullYear() - birthYearAD;
      if (years < 0) years = 0;
      return `${years} ปี (ประมาณ)`;
    }

    // กรณีไม่ทราบเฉพาะวันเกิด (เช่น 00/05/2485)
    if (d === 0 && m > 0) {
      let years = now.getFullYear() - birthYearAD;
      let months = now.getMonth() - (m - 1);
      if (months < 0) { years--; months += 12; }
      return `${years} ปี ${months} เดือน`;
    }

    const dobDate = new Date(birthYearAD, m - 1, d);
    if (isNaN(dobDate.getTime())) return '-';
    let years = now.getFullYear() - dobDate.getFullYear();
    let months = now.getMonth() - dobDate.getMonth();
    if (months < 0 || (months === 0 && now.getDate() < dobDate.getDate())) { years--; months += 12; }
    return `${years} ปี ${months} เดือน`;
  }
  return '-';
};

export const getPatientId = (p) => p ? (p.hn || p.id || '-') : '-';

export const useModal = (onClosedCallback) => {
    const [isOpen, setIsOpen] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const id = useId();
    const historyToken = useRef('');
    const opening = useRef(0);
    const openRef = useRef(false);
    const closingRef = useRef(false);
    const closeTimer = useRef(null);

    const internalClose = () => {
        if (closingRef.current) return;
        closingRef.current = true;
        setIsClosing(true);
        closeTimer.current = setTimeout(() => {
            openRef.current = false;
            closingRef.current = false;
            setIsOpen(false);
            setIsClosing(false);
            if (onClosedCallback) onClosedCallback();
        }, 350); 
    };

    const open = () => {
        if (openRef.current && !closingRef.current) return;
        clearTimeout(closeTimer.current);
        openRef.current = true;
        closingRef.current = false;
        historyToken.current = id + '_' + (++opening.current);
        setIsOpen(true);
        setIsClosing(false);
        window.history.pushState({ ...window.history.state, modal: historyToken.current }, '');
    };

    const close = () => {
        if (!openRef.current || closingRef.current) return;
        // Close the visible layer immediately; history traversal is asynchronous.
        internalClose();
        if (window.history.state && window.history.state.modal === historyToken.current) {
            window.history.back();
        }
    };

    useEffect(() => {
        const handlePopState = () => {
            if (closingRef.current) {
                // A closing parent can be uncovered by a confirmation dialog's Back event.
                if (window.history.state?.modal === historyToken.current) window.history.back();
                return;
            }
            if (openRef.current) {
                if (!window.history.state || window.history.state.modal !== historyToken.current) {
                    internalClose();
                }
            }
        };

        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && isOpen) {
                if (window.history.state?.modal && window.history.state.modal !== historyToken.current) return;
                // หากผู้ใช้กำลังพิมพ์ในช่องค้นหา/กรอกข้อมูลและมีข้อความอยู่ ให้ปล่อยให้ช่องค้นหาเคลียร์ข้อความก่อน
                const el = document.activeElement;
                if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.value && el.value.trim().length > 0) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                close();
            }
        };

        if (isOpen) {
            window.addEventListener('popstate', handlePopState);
            window.addEventListener('keydown', handleKeyDown);
            return () => {
                window.removeEventListener('popstate', handlePopState);
                window.removeEventListener('keydown', handleKeyDown);
            };
        }
    }, [isOpen]);

    useEffect(() => () => clearTimeout(closeTimer.current), []);

    const setIsOpenWrapper = (val) => {
        if (val) {
            if (!isOpen) open();
        } else {
            if (isOpen) close();
        }
    };

    return { isOpen, isClosing, open, close, setIsOpen: setIsOpenWrapper };
};

export const useSwipeDown = (onClose) => {
    const startY = useRef(null);
    const currentTranslateY = useRef(0);
    const ticking = useRef(false); 
    const onCloseRef = useRef(onClose);
    const listenersRef = useRef(null);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    const refCallback = React.useCallback((element) => {
        if (listenersRef.current && listenersRef.current.element) {
            const prevEl = listenersRef.current.element;
            const { ts, tm, te } = listenersRef.current;
            prevEl.removeEventListener('touchstart', ts);
            prevEl.removeEventListener('touchmove', tm);
            prevEl.removeEventListener('touchend', te);
            listenersRef.current = null;
        }

        if (!element) return;

        const handleTouchStart = (e) => {
            const scrollTarget = e.target.closest('.custom-scrollbar');
            if (scrollTarget && element.contains(scrollTarget)) return;

            const noDragTarget = e.target.closest('.no-drag-zone');
            if (noDragTarget && element.contains(noDragTarget)) return;

            if (e.touches.length === 1) {
                startY.current = e.touches[0].clientY;
                element.style.setProperty('transition', 'none', 'important');
                element.style.setProperty('will-change', 'transform', 'important');
            }
        };

        const handleTouchMove = (e) => {
            if (startY.current === null) return;
            const currentY = e.touches[0].clientY;
            const deltaY = currentY - startY.current;
            
            if (deltaY > 0) {
                if (e.cancelable) e.preventDefault();
                currentTranslateY.current = deltaY;
                
                if (!ticking.current) {
                    window.requestAnimationFrame(() => {
                        if(element) element.style.setProperty('transform', `translateY(${currentTranslateY.current}px)`, 'important');
                        ticking.current = false;
                    });
                    ticking.current = true;
                }
            } else {
                currentTranslateY.current = 0;
                if (!ticking.current) {
                    window.requestAnimationFrame(() => {
                        if(element) element.style.setProperty('transform', 'translateY(0px)', 'important');
                        ticking.current = false;
                    });
                    ticking.current = true;
                }
            }
        };

        const handleTouchEnd = () => {
            if (startY.current === null) return;

            if (currentTranslateY.current > 80) { 
                element.style.setProperty('transition', 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)', 'important');
                element.style.setProperty('transform', 'translateY(100%)', 'important');
                if (onCloseRef.current) onCloseRef.current();
            } else {
                element.style.setProperty('transition', 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)', 'important');
                element.style.setProperty('transform', 'translateY(0px)', 'important');
                
                setTimeout(() => {
                    if (element) {
                        element.style.removeProperty('transition');
                        element.style.removeProperty('transform');
                        element.style.removeProperty('will-change');
                    }
                }, 300);
            }
            
            currentTranslateY.current = 0;
            startY.current = null;
        };

        element.addEventListener('touchstart', handleTouchStart, { passive: false });
        element.addEventListener('touchmove', handleTouchMove, { passive: false });
        element.addEventListener('touchend', handleTouchEnd);

        listenersRef.current = { element, ts: handleTouchStart, tm: handleTouchMove, te: handleTouchEnd };
    }, []);

    return {
        ref: refCallback,
        style: {}
    };
};

export const getPatientLastVisitStr = (p) => {
    const dt = p.opdRecords && p.opdRecords.length > 0 ? p.opdRecords[0].datetime : (p.createdAt || p.lastVisit || '');
    if (!dt) return '000000000000';

    if (dt.includes('T')) {
        const dateObj = new Date(dt);
        if (!isNaN(dateObj.getTime())) {
            const y = dateObj.getFullYear() + 543; 
            const m = String(dateObj.getMonth() + 1).padStart(2, '0');
            const d = String(dateObj.getDate()).padStart(2, '0');
            const h = String(dateObj.getHours()).padStart(2, '0');
            const min = String(dateObj.getMinutes()).padStart(2, '0');
            return `${y}${m}${d}${h}${min}`;
        }
    }

    const parts = dt.split(' ');
    const dateStr = parts[0] || '';
    const timeStr = parts[1] ? parts[1].replace('น.', '').trim() : '00:00';

    let year = '0000', month = '00', day = '00';
    let hour = '00', minute = '00';

    if (dateStr.includes('/')) {
        const dParts = dateStr.split('/');
        if (dParts.length === 3) {
            day = dParts[0].padStart(2, '0');
            month = dParts[1].padStart(2, '0');
            year = dParts[2];
        }
    } else if (dateStr.includes('-')) { 
        const dParts = dateStr.split('-');
        if (dParts.length === 3) {
            year = dParts[0];
            if (year.startsWith('20')) {
                year = String(parseInt(year, 10) + 543);
            }
            month = dParts[1].padStart(2, '0');
            day = dParts[2].padStart(2, '0');
        }
    } else {
        return dt; 
    }

    if (timeStr.includes(':')) {
        const tParts = timeStr.split(':');
        hour = (tParts[0] || '00').padStart(2, '0');
        minute = (tParts[1] || '00').padStart(2, '0');
    }

    return `${year}${month}${day}${hour}${minute}`;
};

export const formatCurPrint = (amount) => new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount) || 0);

export const bahtTextPrint = (amount) => {
    if (!amount || amount === 0) return 'ศูนย์บาทถ้วน';
    const numbers = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const positions = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];
    let numberStr = Math.abs(amount).toFixed(2).toString();
    let [integerPart, fractionalPart] = numberStr.split('.');
    const convertToText = (str) => {
        let text = '';
        for (let i = 0; i < str.length; i++) {
            let n = parseInt(str[i]);
            let pos = str.length - i - 1;
            if (n === 0) continue;
            if (n === 1 && pos === 0 && str.length > 1 && str[i-1] !== '0') text += 'เอ็ด';
            else if (n === 2 && pos === 1) text += 'ยี่สิบ';
            else if (n === 1 && pos === 1) text += 'สิบ';
            else text += numbers[n] + positions[pos];
        }
        return text;
    };
    let result = convertToText(integerPart) + 'บาท';
    if (fractionalPart === '00') result += 'ถ้วน';
    else result += convertToText(fractionalPart) + 'สตางค์';
    return result;
};

// 🌟 Smart Resolver: ดึงข้อมูลสาขา/คลินิกอย่างแม่นยำ ไม่ว่าชื่อฟิลด์จะเป็น camelCase หรือ snake_case
export const resolveBranchInfo = (branchesData = [], branchIdOrName = '', fallbackBranchId = '') => {
  const safeBranches = Array.isArray(branchesData) ? branchesData : [];
  const searchKey = (branchIdOrName && branchIdOrName !== 'all') 
    ? branchIdOrName 
    : ((fallbackBranchId && fallbackBranchId !== 'all') ? fallbackBranchId : '');
  
  let match = safeBranches.find(b => 
    b && (
      String(b.id) === String(searchKey) || 
      String(b.name) === String(searchKey) || 
      String(b.clinicName) === String(searchKey) || 
      String(b.clinic_name) === String(searchKey) ||
      String(b.clinicRegName) === String(searchKey) ||
      String(b.clinic_reg_name) === String(searchKey)
    )
  );

  if (!match && safeBranches.length > 0) {
    match = safeBranches[0];
  }
  if (!match) match = {};

  const clinicName = match.clinicName || match.clinic_name || match.clinicRegName || match.clinic_reg_name || match.name || "อันผิงคลินิก (Anping Clinic)";
  const clinicAddress = match.address || match.clinicAddress || match.clinic_address || "123/45 ถนนอโศก-ดินแดง แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพมหานคร 10310";
  const clinicPhone = match.phone || match.clinicPhone || match.clinic_phone || match.tel || "02-123-4567";
  const licenseNumber = match.licenseNumber || match.license_number || match.clinicLicense || match.clinic_license || match.license || '';
  const taxId = match.taxId || match.tax_id || match.clinicTax || match.clinic_tax || match.clinicTaxId || match.clinic_tax_id || match.taxIdNo || match.tax_no || match.tax_number || match.tax || '';
  const logoUrl = match.logo || match.logoUrl || match.logo_url || '';
  const email = match.email || match.clinic_email || '';

  return {
    branch: match,
    clinicName,
    clinicAddress,
    clinicPhone,
    licenseNumber,
    taxId,
    logoUrl,
    email
  };
};

// 🌟 Smart Resolver: ดึงข้อมูลคนไข้อย่างแม่นยำ รองรับทุกชื่อฟิลด์ทั้งระบบ (curAddress, phones, idCard, etc.)
export const resolvePatientInfo = (patient = {}) => {
  if (!patient || typeof patient !== 'object') patient = {};

  // 1. Name Resolution
  let prefix = patient.prefix || '';
  let firstName = patient.firstName || patient.first_name || '';
  let lastName = patient.lastName || patient.last_name || '';
  let fullName = '';

  if (firstName || lastName) {
    fullName = `${prefix ? prefix + ' ' : ''}${firstName} ${lastName}`.trim();
  } else if (patient.name) {
    const parsed = parsePatientName(patient.name);
    prefix = prefix || parsed.prefix;
    firstName = parsed.firstName;
    lastName = parsed.lastName;
    fullName = patient.name;
  } else {
    fullName = '-';
  }

  // 2. HN / Patient ID
  const hn = patient.hn || patient.id || patient.patient_id || patient.patientId || '-';
  const hnNumberOnly = String(hn).replace(/^HN/i, '');

  // 3. Phones
  let phone = '-';
  if (Array.isArray(patient.phones) && patient.phones.length > 0) {
    phone = patient.phones.filter(Boolean).join(', ');
  } else if (Array.isArray(patient.phone) && patient.phone.length > 0) {
    phone = patient.phone.filter(Boolean).join(', ');
  } else {
    phone = patient.phone || patient.phone1 || patient.mobile || patient.tel || '-';
  }

  // 4. DOB & Age
  const dob = patient.dob || patient.birthdate || patient.birth_date || '';
  const ageStr = dob ? getAgeString(dob) : (patient.age ? `${patient.age} ปี` : '-');

  // 5. ID Card / Passport
  const idCard = patient.idCard || patient.id_card || patient.citizenId || patient.citizen_id || patient.passport || '-';

  // 6. Address Resolution (รองรับ curAddress, address, moo, road, subDistrict, district, province, zipcode)
  const address = patient.curAddress || patient.address || '';
  const moo = patient.curMoo || patient.moo || '';
  const road = patient.curRoad || patient.road || '';
  const subDistrict = patient.curSubDistrict || patient.subDistrict || patient.subdistrict || '';
  const district = patient.curDistrict || patient.district || '';
  const province = patient.curProvince || patient.province || '';
  const zipcode = patient.curZipcode || patient.zipcode || patient.zip_code || '';

  const fullAddress = [
    address,
    moo ? `ม.${moo}` : '',
    road ? `ถ.${road}` : '',
    subDistrict ? `ต.${subDistrict}` : '',
    district ? `อ.${district}` : '',
    province ? `จ.${province}` : '',
    zipcode
  ].filter(Boolean).join(' ').trim() || address || '-';

  // 7. Registration Date
  let regDateStr = '-';
  if (patient.createdAt || patient.created_at) {
    const cd = new Date(patient.createdAt || patient.created_at);
    if (!isNaN(cd.getTime())) {
      const d = String(cd.getDate()).padStart(2, '0');
      const m = String(cd.getMonth() + 1).padStart(2, '0');
      const y = cd.getFullYear() + 543;
      regDateStr = `${d}/${m}/${y}`;
    }
  }

  return {
    patient,
    prefix,
    firstName,
    lastName,
    fullName,
    hn,
    hnNumberOnly,
    phone,
    dob,
    ageStr,
    idCard,
    address,
    moo,
    road,
    subDistrict,
    district,
    province,
    zipcode,
    fullAddress,
    regDateStr,
    nickname: patient.nickname || '',
    gender: patient.gender || '-',
    nationality: patient.nationality || '-',
    ethnicity: patient.ethnicity || '-',
    religion: patient.religion || '-',
    occupation: patient.occupation || '-',
    emName: patient.emName || patient.emergency_name || '-',
    emRelation: patient.emRelation || patient.emergency_relation || '-',
    emAddress: patient.emAddress || patient.emergency_address || '-',
    chiefComplaint: patient.chiefComplaint || patient.chief_complaint || '-',
    bloodGroup: patient.bloodGroup || patient.blood_group || '-',
    allergies: patient.allergies || '-',
    underlyingDisease: patient.underlyingDisease || patient.underlying_disease || '-'
  };
};

// 🌟 Smart Resolver: ดึงข้อมูลสัญญาณชีพอย่างแม่นยำ รองรับ vital_signs object และ direct properties
export const resolveVitalSigns = (record = {}) => {
  if (!record || typeof record !== 'object') record = {};
  const vs = record.vital_signs || record.vitalSigns || {};

  return {
    temp: record.temp || vs.temp || vs.temperature || '-',
    pulse: record.pulse || record.pr || vs.pr || vs.pulse || vs.heart_rate || '-',
    bp: record.bp || vs.bp || vs.blood_pressure || '-',
    weight: record.weight || vs.weight || '-',
    height: record.height || vs.height || '-'
  };
};

export const globalGenerateInformedConsentHtml = (patient, branchesData = [], currentBranch = '') => {
    const bInfo = resolveBranchInfo(branchesData, patient?.branchId || patient?.branch_id, currentBranch);
    const pInfo = resolvePatientInfo(patient);
    const { clinicName, clinicAddress, clinicPhone, logoUrl } = bInfo;
    
    const formattedDate = patient.informedConsentTimestamp 
        ? new Date(patient.informedConsentTimestamp).toLocaleDateString('th-TH', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          }) + ' น.'
        : '-';

    const patientFullName = getPatientFullName(patient);
    const signerName = patient.informedConsentSignerType === 'patient'
        ? patientFullName
        : patient.informedConsentRepresentativeName;
        
    const relationStr = patient.informedConsentSignerType === 'patient'
        ? 'ผู้ป่วยลงนามด้วยตนเอง'
        : `ผู้แทนโดยชอบธรรม (ความเกี่ยวข้อง: ${patient.informedConsentRepresentativeRelation || '-'})`;

    return `
    <!DOCTYPE html>
    <html lang="th">
    <head>
        <meta charset="UTF-8">
        <title>ใบยินยอมรับการรักษาพยาบาล - ${patient.hn || patient.id}</title>
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700&display=swap" rel="stylesheet">
        <style>
            /* Impeccable Style Resets & Base */
            body { font-family: 'Sarabun', sans-serif; font-size: 15px; color: #111827; margin: 0; padding: 0; line-height: 1.8; font-weight: 400; }
            @page { size: A4; }
            .container { width: 100%; box-sizing: border-box; }
            
            /* Typography Hierarchy */
            .text-label { color: #111827; font-weight: 400; }
            .text-value { color: #111827; font-weight: 400; }
            .text-bold { font-weight: 700; }
            .text-heading { font-size: 24px; font-weight: 700; letter-spacing: 0.5px; text-align: center; margin: 20px 0 30px 0; }
            
            /* Layout & Grids */
            .header-block { display: flex; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
            .meta-block { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; margin-bottom: 10px; font-size: 14px; }
            .content-block { padding: 0 10px; }
            .indent { text-indent: 40px; }
            
            /* Signature Section */
            .signature-section { display: flex; justify-content: space-between; margin-top: 30px; page-break-inside: avoid; align-items: flex-end; }
            .signature-box { width: 45%; text-align: center; display: flex; flex-direction: column; gap: 0px; align-items: center; }
            .signature-line { border-bottom: 1px dotted #111827; width: 80%; height: 1px; margin: 0 auto; }
            .signature-text { margin: 0; line-height: 1.2; white-space: nowrap; font-size: 13px; }
            
            @media print {
                body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
        </style>
    </head>
    <body>
        <div class="container">
            <!-- Header Section -->
            <div class="header-block">
                <div style="width: 80px; margin-right: 24px; flex-shrink: 0;">
                    ${logoUrl ? `<img src="${logoUrl}" alt="Logo" style="width: 100%; height: auto; object-fit: contain;" />` : ''}
                </div>
                <div style="flex-grow: 1; padding-top: 5px;">
                    <div class="text-bold" style="font-size: 20px; margin-bottom: 0px;">${clinicName}</div>
                    <div style="font-size: 14px; line-height: 1.4;">${clinicAddress}</div>
                    <div style="font-size: 14px; line-height: 1.4;">โทร: ${clinicPhone}</div>
                </div>
            </div>

            <!-- Title -->
            <div class="text-heading">หนังสือให้ความยินยอม</div>
            
            <!-- Document Meta -->
            <div class="meta-block">
                <div>เลขทะเบียนผู้ป่วย: ${patient.hn || patient.id || '-'}</div>
                <div>วันที่ลงนาม: ${formattedDate}</div>
            </div>
            
            <!-- Content Body -->
            <div class="content-block" style="margin-top: 15px;">
                <div class="indent" style="margin-bottom: 15px;">
                    ข้าพเจ้าได้รับทราบข้อมูลเกี่ยวกับวิธีการรักษา ความเสี่ยง และผลข้างเคียงอันไม่พึงประสงค์ที่อาจเกิดขึ้นได้จากการรักษาด้วยศาสตร์การแพทย์แผนจีน (การฝังเข็ม, การครอบแก้ว, การรมยา และยาสมุนไพรจีน) จากแพทย์แผนจีนของอันผิงคลินิก โดยละเอียดแล้ว
                </div>

                <div style="display: flex; align-items: flex-end; margin-bottom: 15px; padding-left: 40px;">
                    <span class="text-bold" style="white-space: nowrap;">ข้าพเจ้าลงนามในฐานะ:</span> 
                    <div style="flex-grow: 1; border-bottom: 1px dotted #111827; margin-left: 10px; font-size: 14px; padding-bottom: 2px; line-height: 1.2;">
                        ${patient.informedConsentSignerType === 'patient' ? `ผู้ป่วย ${patientFullName}` : `ผู้แทนโดยชอบธรรม (${patient.informedConsentRepresentativeRelation || '-'}) ของผู้ป่วยชื่อ ${patientFullName}`}
                    </div>
                </div>

                <div class="indent" style="margin-bottom: 15px;">
                    ข้าพเจ้าขอรับรองว่าได้ยินยอมเข้ารับการตรวจและรักษาพยาบาลจากอันผิงคลินิกด้วย<span class="text-bold">ความสมัครใจ ปราศจากการบังคับ ข่มขู่ หรือชักจูงใดๆ</span> และยินยอมรับความเสี่ยงในการเกิดอาการเมาเข็มและผลข้างเคียงต่างๆ และข้าพเจ้าเข้าใจดีว่าไม่มีการรับประกันผลการรักษาพยาบาลว่าจะหายขาด 100% เนื่องจากผลการรักษาขึ้นอยู่กับสภาพร่างกายและการดูแลตนเองของแต่ละบุคคลด้วย
                </div>

                <div class="indent" style="margin-bottom: 15px;">
                    ข้าพเจ้ายินยอมรับผลที่อาจเกิดขึ้นจากเหตุสุดวิสัย โดยจะไม่เรียกร้องหรือฟ้องร้องต่อแพทย์และบุคลากรของคลินิก หากได้ปฏิบัติหน้าที่โดยรอบคอบตามมาตรฐานวิชาชีพการแพทย์แผนจีนแล้ว
                </div>

                <div class="indent" style="margin-bottom: 25px;">
                    ข้าพเจ้าเข้าใจดีว่าข้อมูลการรักษาของข้าพเจ้าจะถูกเก็บไว้เป็นความลับ และข้าพเจ้ามีสิทธิ์ที่จะปฏิเสธการรักษา หรือขอความเห็นจากแพทย์ท่านอื่นได้ทุกเวลา
                </div>

                <div style="margin-bottom: 20px; text-align: center;" class="text-bold">
                    จึงลงลายมือชื่อไว้เป็นหลักฐาน
                </div>
            </div>

            <!-- Signature Section -->
            <div class="signature-section" style="display: flex; justify-content: flex-end; margin-top: 32px; page-break-inside: avoid;">
                <!-- Signature Box on right -->
                <div class="signature-box" style="width: 260px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0;">
                    <div style="position: relative; height: 65px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 0px; width: 100%;">
                        ${patient.informedConsentSignatureUrl ? `
                            <img src="${patient.informedConsentSignatureUrl}" style="position: absolute; bottom: 4px; max-height: 75px; max-width: 180px; object-fit: contain; z-index: 10;" alt="Signature" />
                        ` : ''}
                        <div class="signature-text" style="position: relative; z-index: 1; margin: 0; line-height: 1;">ลงชื่อ ..............................................................</div>
                    </div>
                    <div class="signature-text" style="font-size: 14px; margin-top: 6px; line-height: 1.25;">( ${signerName} )</div>
                    <div class="signature-text" style="font-size: 13px; margin-top: 3px; line-height: 1.25;">ผู้ให้ความยินยอม</div>
                </div>
            </div>
        </div>
    </body>
    </html>
    `;
};

export const globalGenerateRecordHtml = (patient, branchesData = [], currentBranch = '') => {
    const bInfo = resolveBranchInfo(branchesData, patient?.branchId || patient?.branch_id, currentBranch);
    const pInfo = resolvePatientInfo(patient);
    const { clinicName, clinicAddress, clinicPhone, logoUrl } = bInfo;

    return `
    <!DOCTYPE html>
    <html lang="th">
    <head>
        <meta charset="UTF-8">
        <title>ใบเวชระเบียน - ${pInfo.hn}</title>
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
            body { font-family: 'Sarabun', sans-serif; font-size: 14px; color: #000; margin: 0; padding: 0; }
            @page { size: A5 landscape; margin: 10mm; }
            .container { width: 100%; box-sizing: border-box; }
            .header { display: flex; justify-content: space-between; margin-bottom: 10px; align-items: center; }
            .clinic-info { line-height: 1.2; font-size: 12px; }
            .clinic-name { font-size: 16px; font-weight: bold; margin-bottom: 2px; }
            .doc-info { text-align: right; line-height: 1.5; font-size: 14px; }
            .doc-info-row { display: flex; justify-content: flex-end; align-items: baseline; margin-bottom: 8px; }
            .title { text-align: center; font-size: 20px; font-weight: bold; margin-bottom: 12px; }
            .row { display: flex; align-items: baseline; margin-bottom: 10px; width: 100%; }
            .label { white-space: nowrap; margin-right: 5px; }
            .value { 
              flex-grow: 1; 
              border: none;
              border-bottom: 1px solid transparent;
              border-image: repeating-linear-gradient(to right, #4b5563 0, #4b5563 1px, transparent 1px, transparent 4px) 1;
              text-align: center; 
              padding-bottom: 2px;
              min-width: 40px; 
              margin-right: 10px; 
            }
            .value:last-child { margin-right: 0; }
            .w-auto { flex-grow: 0; }
            @media print {
               body { -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
               .value { border-image: repeating-linear-gradient(to right, black 0, black 1px, transparent 1px, transparent 4px) 1 !important; }
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div style="display: flex; gap: 15px; align-items: center;">
                    ${logoUrl ? `<div style="width: 60px; height: 60px; flex-shrink: 0;"><img src="${logoUrl}" style="width: 100%; height: 100%; object-fit: contain;" /></div>` : ''}
                    <div class="clinic-info">
                        <div class="clinic-name">${clinicName}</div>
                        <div style="max-width: 350px;">${clinicAddress}</div>
                        <div>โทร. ${clinicPhone}</div>
                    </div>
                </div>
                <div class="doc-info">
                    <div class="doc-info-row">
                        <span style="width: 45px; text-align: right; margin-right: 5px; font-size: 16px;">HN</span>
                        <span class="value w-auto" style="width: 140px; margin-right: 0; font-size: 16px; text-align: left; padding-left: 8px;">${pInfo.hnNumberOnly}</span>
                    </div>
                    <div class="doc-info-row">
                        <span style="width: 45px; text-align: right; margin-right: 5px;">วันที่</span>
                        <span class="value w-auto" style="width: 140px; margin-right: 0; text-align: left; padding-left: 8px;">${pInfo.regDateStr}</span>
                    </div>
                </div>
            </div>
            <div class="title">ใบเวชระเบียน</div>
            <div class="row">
                <span class="label">ชื่อ</span><span class="value">${pInfo.prefix ? pInfo.prefix + ' ' : ''}${pInfo.firstName}</span>
                <span class="label">นามสกุล</span><span class="value">${pInfo.lastName}</span>
                <span class="label">ชื่อเล่น</span><span class="value w-auto" style="width: 150px;">${pInfo.nickname}</span>
            </div>
            <div class="row">
                <span class="label">วันเดือนปีเกิด</span><span class="value w-auto" style="width: 150px;">${pInfo.dob}</span>
                <span class="label">อายุ</span><span class="value w-auto" style="width: 100px;">${pInfo.ageStr}</span>
                <span class="label">เลขบัตรประชาชน</span><span class="value">${pInfo.idCard}</span>
            </div>
            <div class="row">
                <span class="label">บ้านเลขที่</span><span class="value w-auto" style="width: 250px;">${pInfo.address}</span>
                <span class="label">หมู่ที่</span><span class="value w-auto" style="width: 80px;">${pInfo.moo}</span>
                <span class="label">ถนน</span><span class="value">${pInfo.road}</span>
            </div>
            <div class="row">
                <span class="label">ตำบล</span><span class="value">${pInfo.subDistrict}</span>
                <span class="label">อำเภอ</span><span class="value">${pInfo.district}</span>
                <span class="label">จังหวัด</span><span class="value">${pInfo.province}</span>
                <span class="label">รหัสไปรษณีย์</span><span class="value w-auto" style="width: 100px;">${pInfo.zipcode}</span>
            </div>
            <div class="row">
                <span class="label">เบอร์โทรศัพท์</span><span class="value w-auto" style="width: 150px;">${pInfo.phone}</span>
                <span class="label">สัญชาติ</span><span class="value w-auto" style="width: 100px;">${pInfo.nationality}</span>
                <span class="label">เชื้อชาติ</span><span class="value w-auto" style="width: 100px;">${pInfo.ethnicity}</span>
                <span class="label">ศาสนา</span><span class="value">${pInfo.religion}</span>
            </div>
            <div class="row">
                <span class="label">อาชีพ</span><span class="value" style="text-align: left; padding-left: 8px;">${pInfo.occupation}</span>
            </div>
            <div class="row">
                <span class="label">ชื่อผู้ติดต่อกรณีฉุกเฉิน</span><span class="value">${pInfo.emName}</span>
                <span class="label">เกี่ยวข้องเป็น</span><span class="value w-auto" style="width: 200px;">${pInfo.emRelation}</span>
            </div>
            <div class="row">
                <span class="label">ที่อยู่ที่ติดต่อได้</span><span class="value" style="text-align: left; padding-left: 8px;">${pInfo.emAddress}</span>
            </div>
            <div class="row">
                <span class="label">อาการที่จะตรวจ</span><span class="value" style="text-align: left; padding-left: 8px;">${pInfo.chiefComplaint}</span>
            </div>
            <div class="row">
                <span class="label">หมู่เลือด</span><span class="value w-auto" style="width: 150px;">${pInfo.bloodGroup}</span>
                <span class="label">การแพ้ยา</span><span class="value" style="text-align: left; padding-left: 8px;">${pInfo.allergies}</span>
            </div>
            <div class="row">
                <span class="label">โรคประจำตัว</span><span class="value" style="text-align: left; padding-left: 8px;">${pInfo.underlyingDisease}</span>
            </div>
        </div>
    </body>
    </html>
    `;
};

export const globalGenerateOpdHtml = (patient, record, visitNumber, branchesData = [], currentBranch = '') => {
    const bInfo = resolveBranchInfo(branchesData, record?.branchId || record?.branch_id || patient?.branchId || patient?.branch_id, currentBranch);
    const pInfo = resolvePatientInfo(patient);
    const vsInfo = resolveVitalSigns(record);
    const { clinicName, clinicAddress, clinicPhone, logoUrl } = bInfo;

    const dateStr = record?.datetime ? record.datetime.split(' ')[0] : (record?.date || '-');
    const rawTx = record?.tx ?? record?.prescription ?? record?.treatment_detail ?? record?.treatmentDetail ?? record?.note ?? record?.treatment;
    let txText = '-';
    if (Array.isArray(rawTx)) {
      const filtered = rawTx.filter(Boolean);
      if (filtered.length > 0) txText = filtered.join(', ');
    } else if (typeof rawTx === 'string' && rawTx.trim()) {
      if (rawTx.trim().startsWith('[')) {
        try {
          const parsed = JSON.parse(rawTx);
          if (Array.isArray(parsed) && parsed.length > 0) txText = parsed.filter(Boolean).join(', ');
          else txText = rawTx;
        } catch (_) {
          txText = rawTx;
        }
      } else {
        txText = rawTx;
      }
    }

    const ccText = (
      record?.cc || 
      record?.chief_complaint || 
      record?.chiefComplaint || 
      record?.symptoms || 
      pInfo?.chiefComplaint || 
      patient?.chiefComplaint || 
      patient?.chief_complaint || 
      '-'
    );

    let doctorNameDisplay = (
      (record && (record.doctor || record.doctor_name || record.doctorName || record.staffName)) ||
      patient?.doctor ||
      patient?.responsibleDoctor ||
      patient?.doctorName ||
      ''
    ).trim();
    if (!doctorNameDisplay || doctorNameDisplay === '-') {
        doctorNameDisplay = '';
    }

    return `
    <!DOCTYPE html>
    <html lang="th">
    <head>
        <meta charset="UTF-8">
        <title>ใบ OPD - ${pInfo.hn}</title>
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
            body { font-family: 'Sarabun', sans-serif; font-size: 13px; color: #000; margin: 0; padding: 0; }
            html, body { width: 100%; margin: 0; padding: 0; box-sizing: border-box; }
            @page { size: A5 landscape; margin: 10mm; }
            .container { width: 100%; height: 128mm; max-height: 128mm; box-sizing: border-box; display: flex; flex-direction: column; padding-bottom: 2px; overflow: hidden; page-break-after: avoid; page-break-inside: avoid; }
            .header { display: flex; justify-content: space-between; margin-bottom: 15px; align-items: center; }
            .clinic-info { line-height: 1.2; font-size: 12px; }
            .clinic-name { font-size: 18px; font-weight: bold; margin-bottom: 2px; }
            .doc-info { text-align: right; }
            .doc-info-row { display: flex; align-items: baseline; justify-content: flex-end; margin-bottom: 6px; font-weight: bold; }
            .row { display: flex; align-items: baseline; margin-bottom: 10px; width: 100%; }
            .label { white-space: nowrap; margin-right: 5px; font-weight: bold; }
            .value {
              flex-grow: 1;
              border: none;
              border-bottom: 1px solid transparent;
              border-image: repeating-linear-gradient(to right, #4b5563 0, #4b5563 1px, transparent 1px, transparent 4px) 1;
              text-align: center;
              padding-bottom: 1px;
              min-width: 20px;
              margin-right: 10px;
            }
            .value.left { text-align: left; padding-left: 5px; }
            .value:last-child { margin-right: 0; }
            .w-auto { flex-grow: 0; }
            .vitals { display: flex; align-items: baseline; margin-bottom: 12px; font-weight: bold; }
            .vitals .val-box {
                border: none; border-bottom: 1px solid transparent;
                border-image: repeating-linear-gradient(to right, #4b5563 0, #4b5563 1px, transparent 1px, transparent 4px) 1;
                min-width: 40px; text-align: center; margin: 0 4px; padding-bottom: 1px; font-weight: normal; display: inline-block;
            }
            .main-content { display: flex; flex-direction: row; gap: 20px; flex-grow: 1; margin-bottom: 10px; }
            .left-column { flex-grow: 1; display: flex; flex-direction: column; }
            .right-column { width: 220px; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; margin-top: -35px; padding-top: 0.5cm; }
            .cc-section { flex: 1; display: flex; flex-direction: column; margin-bottom: 0px; }
            .cc-title { font-weight: bold; margin-bottom: 4px; }
            .cc-content { flex: 1; min-height: 30px; padding-left: 10px; }
            .tx-section { flex: 1.5; display: flex; flex-direction: column; margin-bottom: 0px; }
            .tx-title { font-weight: bold; margin-bottom: 4px; }
            .tx-content { flex: 1; min-height: 40px; padding-left: 10px; }
            .signature { text-align: center; font-size: 12px; width: 100%; margin-top: 25px; margin-bottom: 0px; padding-bottom: 2px; }
            .body-diagram { width: 100%; height: auto; max-height: 210px; object-fit: contain; }            
            @media print {
               body { -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
               .value, .val-box { border-image: repeating-linear-gradient(to right, black 0, black 1px, transparent 1px, transparent 4px) 1 !important; }
               .no-print { display: none !important; }
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div style="display: flex; gap: 15px; align-items: center;">
                    ${logoUrl ? `<div style="width: 60px; height: 60px; flex-shrink: 0;"><img src="${logoUrl}" style="width: 100%; height: 100%; object-fit: contain;" /></div>` : ''}
                    <div class="clinic-info">
                        <div class="clinic-name">${clinicName}</div>
                        <div style="max-width: 350px;">${clinicAddress}</div>
                        <div>โทร. ${clinicPhone}</div>
                    </div>
                </div>
                <div class="doc-info" style="width: 300px;">
                    <div class="doc-info-row" style="font-size: 20px; margin-bottom: 10px;">
                        <span style="margin-right: 15px;">HN</span>
                        <span>${pInfo.hnNumberOnly}</span>
                    </div>
                    <div class="doc-info-row" style="font-size: 14px;">
                        <span>วันที่:</span>
                        <span class="value w-auto" style="width: 100px; text-align: center;">${dateStr}</span>
                        <span style="margin-left: 10px;">ครั้งที่:</span>
                        <span class="value w-auto" style="width: 40px; text-align: center;">${visitNumber}</span>
                    </div>
                </div>
            </div>
            <div class="row">
                <span class="label">ชื่อผู้ป่วย:</span><span class="value left">${pInfo.fullName}</span>
                <span class="label">ชื่อเล่น:</span><span class="value w-auto" style="width: 80px;">${pInfo.nickname || '-'}</span>
                <span class="label">เพศ:</span><span class="value w-auto" style="width: 60px;">${pInfo.gender}</span>
            </div>
            <div class="row">
                <span class="label">เลขบัตรประชาชน:</span><span class="value left" style="width: 140px; flex-grow: 0;">${pInfo.idCard}</span>
                <span class="label">อายุ:</span><span class="value w-auto" style="width: 100px;">${pInfo.ageStr}</span>
                <span class="label">โทร:</span><span class="value">${pInfo.phone}</span>
            </div>
            <div class="row">
                <span class="label">ที่อยู่:</span><span class="value left">${pInfo.fullAddress}</span>
            </div>
            <div class="row">
                <span class="label">โรคประจำตัว:</span><span class="value left">${pInfo.underlyingDisease}</span>
                <span class="label">แพ้ยา/อาหาร:</span><span class="value left">${pInfo.allergies}</span>
            </div>
            <div class="vitals">
                T: <span class="val-box">${vsInfo.temp}</span> &deg;C &nbsp;&nbsp;&nbsp;
                P: <span class="val-box">${vsInfo.pulse}</span> /min &nbsp;&nbsp;&nbsp;
                BP: <span class="val-box" style="min-width: 60px;">${vsInfo.bp}</span> mmHg &nbsp;&nbsp;&nbsp;
                น้ำหนัก: <span class="val-box">${vsInfo.weight}</span> kg &nbsp;&nbsp;&nbsp;
                ส่วนสูง: <span class="val-box">${vsInfo.height}</span> cm
            </div>
            <div class="main-content">
                <div class="left-column">
                    <div class="cc-section">
                        <div class="cc-title">อาการสำคัญ:</div>
                        <div class="cc-content">${String(ccText || '').replace(/\n/g, '<br/>')}</div>
                    </div>
                    <div class="tx-section">
                        <div class="tx-title">การรักษาที่ให้:</div>
                        <div class="tx-content">${txText}</div>
                    </div>
                </div>
                <div class="right-column">
                    <img src="${window.location.origin}/Body Diagram.svg" class="body-diagram" alt="Body Diagram" />
                    <div class="signature">
                        <div class="value" style="width: 100%; margin: 0 auto 5px auto;"></div>
                        (${doctorNameDisplay})
                    </div>
                </div>
            </div>
        </div>
    </body>
    </html>
    `;
};

export const sanitizeStaffForPrint = (staffList = []) => {
    if (!Array.isArray(staffList)) return [];
    return staffList.map(s => ({
        id: s?.id || '',
        empCode: s?.empCode || s?.emp_code || '',
        prefix: s?.prefix || '',
        firstName: s?.firstName || s?.first_name || '',
        lastName: s?.lastName || s?.last_name || '',
        name: s?.name || '',
        role: s?.role || '',
        category: s?.category || '',
        position: s?.position || '',
        licenseNumber: s?.licenseNumber || s?.license_number || ''
    }));
};

export const findDoctorStaff = (staffData = [], doctorName = '', record = null) => {
    const safeStaffData = Array.isArray(staffData) ? staffData : [];
    if (safeStaffData.length === 0) return {};

    const normalizeSpaces = (str) => String(str || '').replace(/\s+/g, ' ').trim();
    const stripDoctorPrefix = (str) => {
        let s = normalizeSpaces(str);
        const prefixRegex = /^(?:นพ\.|พญ\.|ทพ\.|ทพญ\.|พท\.ป\.|พท\.บ\.|พท\.|พจ\.|ดร\.|ผศ\.|รศ\.|ศ\.|นางสาว|นาง|นาย|น\.ส\.|คุณ)\s*/i;
        let prev = '';
        while (s && s !== prev) {
            prev = s;
            s = s.replace(prefixRegex, '').trim();
        }
        return s;
    };
    const compact = (str) => normalizeSpaces(str).replace(/\s+/g, '').toLowerCase();

    const targetId = String(record?.doctorId || record?.doctor_id || '').trim().toLowerCase();
    const rawTarget = normalizeSpaces(doctorName);
    const targetNorm = rawTarget === '-' ? '' : rawTarget;
    const targetNormLower = targetNorm.toLowerCase();
    const targetCompact = compact(targetNorm);
    const targetStripped = stripDoctorPrefix(targetNorm);
    const targetStrippedCompact = compact(targetStripped);

    const prepared = safeStaffData
        .filter(Boolean)
        .map(staff => {
            const id = String(staff.id || '').trim().toLowerCase();
            const prefix = normalizeSpaces(staff.prefix || '');
            const firstName = normalizeSpaces(staff.firstName || staff.first_name || '');
            const lastName = normalizeSpaces(staff.lastName || staff.last_name || '');
            const fullFromParts = normalizeSpaces(`${prefix}${firstName} ${lastName}`);
            const noPrefixFromParts = normalizeSpaces(`${firstName} ${lastName}`);
            const rawName = normalizeSpaces(staff.name || '');
            const rawNoPrefix = stripDoctorPrefix(rawName);
            return {
                staff,
                id,
                firstName,
                lastName,
                fullFromPartsCompact: compact(fullFromParts),
                noPrefixFromPartsCompact: compact(noPrefixFromParts),
                rawNameCompact: compact(rawName),
                rawNoPrefixCompact: compact(rawNoPrefix)
            };
        });

    // 1. ID match
    if (targetId) {
        const byId = prepared.find(item => item.id && item.id === targetId);
        if (byId) return byId.staff;
    }

    if (!targetNorm) return {};

    // 2. Exact compact full name match
    if (targetCompact) {
        const exactFull = prepared.find(item =>
            (item.rawNameCompact && item.rawNameCompact === targetCompact) ||
            (item.fullFromPartsCompact && item.fullFromPartsCompact === targetCompact)
        );
        if (exactFull) return exactFull.staff;
    }

    // 3. Exact prefix-stripped compact name match
    if (targetStrippedCompact) {
        const exactStripped = prepared.find(item =>
            (item.noPrefixFromPartsCompact && item.noPrefixFromPartsCompact === targetStrippedCompact) ||
            (item.rawNoPrefixCompact && item.rawNoPrefixCompact === targetStrippedCompact)
        );
        if (exactStripped) return exactStripped.staff;
    }

    // 4. First + Last name containment
    const firstAndLast = prepared.find(item =>
        item.firstName &&
        item.lastName &&
        targetNormLower.includes(item.firstName.toLowerCase()) &&
        targetNormLower.includes(item.lastName.toLowerCase())
    );
    if (firstAndLast) return firstAndLast.staff;

    // 5. Safe substring fallback (min length >= 2, never matching empty strings)
    if (targetStrippedCompact.length >= 2) {
        const partialStripped = prepared.find(item =>
            (item.noPrefixFromPartsCompact.length >= 2 && (item.noPrefixFromPartsCompact.includes(targetStrippedCompact) || targetStrippedCompact.includes(item.noPrefixFromPartsCompact))) ||
            (item.rawNoPrefixCompact.length >= 2 && (item.rawNoPrefixCompact.includes(targetStrippedCompact) || targetStrippedCompact.includes(item.rawNoPrefixCompact)))
        );
        if (partialStripped) return partialStripped.staff;
    }

    const byFirstName = prepared.find(item =>
        item.firstName.length >= 2 && targetNormLower.includes(item.firstName.toLowerCase())
    );
    if (byFirstName) return byFirstName.staff;

    return {};
};

export const globalGenerateMedicalCertificateHtml = (patient, record, branchesData = [], currentBranch = '', staffData = []) => {
    const bInfo = resolveBranchInfo(branchesData, record?.branchId || record?.branch_id || patient?.branchId || patient?.branch_id, currentBranch);
    const pInfo = resolvePatientInfo(patient);
    const { clinicName, clinicAddress, clinicPhone, logoUrl } = bInfo;

    const doctorName = (
      record?.doctor || 
      record?.doctor_name || 
      record?.doctorName || 
      patient?.doctor || 
      patient?.responsibleDoctor || 
      patient?.doctorName || 
      '-'
    );
    const doctorStaff = findDoctorStaff(staffData, doctorName, record);
    const licenseNumber = String(
      doctorStaff.licenseNumber ||
      doctorStaff.license_number ||
      doctorStaff.licenseNo ||
      doctorStaff.license_no ||
      ''
    ).trim() || '-';
    const doctorPosition = String(doctorStaff.position || '').trim() || 'แพทย์';

    const recordDate = record.datetime ? record.datetime.split(' ')[0] : '';
    let displayDate = '-';
    let docNumber = record.medCertNumber || record.med_cert_number || ''; 
    let printDay = '....', printMonth = '..................', printYear = '........';
    
    if (recordDate) {
        const [d, m, y] = recordDate.split('/');
        const months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
        const monthName = months[parseInt(m, 10) - 1] || '';
        displayDate = `${parseInt(d, 10)} ${monthName} ${y}`;
        
        printDay = parseInt(d, 10);
        printMonth = monthName;
        printYear = y;

        if (!docNumber) {
            const adYear = parseInt(y, 10) - 543;
            const mm = m.padStart(2, '0');
            docNumber = `DC${adYear}${mm}-TEMP`;
        }
    }

    const ageStr = pInfo.ageStr;

    const getSigFontSize = (name) => {
        const len = (name || '').length;
        if (len >= 35) return '11px';
        if (len >= 25) return '13px';
        return '15px';
    };
    const patientFontSize = getSigFontSize(pInfo.fullName);
    const doctorFontSize = getSigFontSize(doctorName);

    return `
    <!DOCTYPE html>
    <html lang="th">
    <head>
        <meta charset="UTF-8">
        <title>ใบรับรองแพทย์ - ${pInfo.hn}</title>
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">
        <style>
            /* Impeccable Style Resets & Base */
            body { font-family: 'Sarabun', sans-serif; font-size: 15px; color: #111827; margin: 0; padding: 0; line-height: 1.8; font-weight: 400; }
            @page { size: A4; }
            .container { width: 100%; box-sizing: border-box; }
            
            /* Typography Hierarchy */
            .text-label { color: #111827; font-weight: 400; } /* Changed color to black and weight to normal */
            .text-value { color: #111827; font-weight: 400; } /* Changed weight to normal */
            .text-bold { font-weight: 700; } /* New class for bold text */
            .text-heading { font-size: 24px; font-weight: 700; letter-spacing: 0.5px; text-align: center; margin: 20px 0 30px 0; }
            
            /* Layout & Grids */
            .header-block { display: flex; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
            .meta-block { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; margin-bottom: 10px; font-size: 14px; }
            .content-block { padding: 0 10px; }
            .content-line { margin: 0; }
            .indent { text-indent: 40px; }
            
            /* Signature Section */
            .signature-section { display: flex; justify-content: space-between; margin-top: 100px; page-break-inside: avoid; }
            .signature-box { width: 45%; text-align: center; display: flex; flex-direction: column; gap: 5px; align-items: center; }
            .signature-line { border-bottom: 1px dotted #111827; width: 80%; height: 1px; margin: 0 auto; }
            .signature-text { margin: 0; line-height: 1.4; white-space: nowrap; }
            
            @media print {
                body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
        </style>
    </head>
    <body>
        <div class="container">
            <!-- Header Section -->
            <div class="header-block">
                <div style="width: 80px; margin-right: 24px; flex-shrink: 0;">
                    ${logoUrl ? `<img src="${logoUrl}" alt="Logo" style="width: 100%; height: auto; object-fit: contain;" />` : ''}
                </div>
                <div style="flex-grow: 1; padding-top: 5px;">
                    <div class="text-bold" style="font-size: 20px; margin-bottom: 0px;">${clinicName}</div>
                    <div style="font-size: 14px; line-height: 1.4;">${clinicAddress}</div>
                    <div style="font-size: 14px; line-height: 1.4;">โทร: ${clinicPhone}</div>
                </div>
            </div>

            <!-- Title -->
            <div class="text-heading">ใบรับรองแพทย์</div>
            
            <!-- Document Meta -->
            <div class="meta-block">
                <div>เลขที่เอกสาร: ${docNumber}</div>
                <div>วันที่: ${displayDate}</div>
            </div>

            <!-- Content Body -->
            <div class="content-block">
                
                <!-- Doctor & Patient Info -->
                <div class="content-line indent">
                    ข้าพเจ้า ${doctorName} ตำแหน่ง ${doctorPosition}
                </div>
                <div class="content-line">
                    เลขที่ใบประกอบโรคศิลป์ ${licenseNumber}
                </div>
                <div class="content-line">
                    ได้ตรวจร่างกายของ ${pInfo.fullName}
                </div>
                <div class="content-line">
                    เลขที่ผู้ป่วย HN ${pInfo.hnNumberOnly}
                </div>
                <div class="content-line">
                    อายุ ${ageStr}
                </div>
                <div class="content-line">
                    อาการ ${record?.cc || record?.chief_complaint || record?.chiefComplaint || record?.symptoms || pInfo?.chiefComplaint || patient?.chiefComplaint || patient?.chief_complaint || '-'}
                </div>
                <div class="content-line">
                    การวินิจฉัย ${record?.dx || record?.diagnosis || record?.treatment_detail || record?.treatmentDetail || record?.note || '-'}
                </div>
                <div class="content-line" style="word-break: break-word;">
                ความเห็น/ข้อแนะนำ ${record?.advice || record?.treatment_detail || record?.treatmentDetail || record?.note || '-'}
            </div>

        </div>

        <!-- Signatures -->
        <div class="signature-section">
            <div class="signature-box">
                <div class="signature-text">ลงชื่อ ............................................. ผู้รับ</div>
                <div class="signature-text" style="font-size: ${patientFontSize};">( ${pInfo.fullName} )</div>
            </div>
            <div class="signature-box">
                <div class="signature-text" style="margin-bottom: 5px;">ลงชื่อ ............................................. แพทย์ผู้ตรวจ</div>
                <div class="signature-text" style="font-size: ${doctorFontSize};">( ${doctorName} )</div>
                <div class="signature-text" style="font-size: 14px;">(ใบประกอบโรคศิลป์เลขที่ : ${licenseNumber})</div>
            </div>
        </div>
    </div>
</body>
</html>
`;
};

export const globalGenerateReceiptHtml = (txn, format, branchesData, patientsData = [], posProducts = [], currentBranch = '') => {
    const bInfo = resolveBranchInfo(branchesData, txn?.branchId || txn?.branch_id, currentBranch);
    const { clinicName, clinicAddress, clinicPhone, taxId, logoUrl } = bInfo;

    const dateObj = new Date(txn.createdAt || txn.date || new Date());
    const d = String(dateObj.getDate()).padStart(2, '0');
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const y = dateObj.getFullYear() + 543;
    const timeStr = dateObj.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const dateStr = `${d}/${m}/${y} ${timeStr} น.`;

    const receiptNo = txn.id || txn.receiptNo || txn.receipt_no || '-';
    let customerName = txn.patientName || (txn.rawTx?.patientName) || 'ลูกค้าทั่วไป (ไม่ระบุ)';
    let customerHN = '-';
    
    if (customerName.includes(' - ')) {
        const parts = customerName.split(' - ');
        customerHN = parts[0];
        customerName = parts.slice(1).join(' - ');
    } else if (txn.patientId || txn.patient_id) {
        customerHN = txn.patientId || txn.patient_id;
    } else if (txn.rawTx?.patientId || txn.rawTx?.patient_id) {
        customerHN = txn.rawTx.patientId || txn.rawTx.patient_id;
    } else if (txn.hn) {
        customerHN = txn.hn;
    }
    
    let customerAddress = '-';
    let customerTaxId = '-';
    let customerPhone = '-';

    const safePatients = Array.isArray(patientsData) ? patientsData : [];
    const pInfoObj = safePatients.find(p => (p.id || p.hn) === customerHN || p.id === txn.patientId || p.hn === txn.patientId);
    if (pInfoObj) {
        const pInfo = resolvePatientInfo(pInfoObj);
        if (pInfo.fullName && pInfo.fullName !== '-') {
            customerName = pInfo.fullName;
        }
        customerAddress = pInfo.fullAddress;
        customerTaxId = pInfo.idCard;
        customerPhone = pInfo.phone;
    }

    customerName = (customerName || '').trim();
    customerAddress = (customerAddress || '').trim();
    customerTaxId = (customerTaxId || '').trim();
    customerPhone = (customerPhone || '').trim();

    const cashierName = "Admin User";
    
    // 🌟 Parsing Items safely (รองรับทั้ง Array, JSON string จาก Supabase/IndexedDB, หรือ Single Transaction)
    let itemsToPrint = [];
    let rawItems = txn.rawTx?.items || txn.items;
    if (typeof rawItems === 'string') {
        try {
            rawItems = JSON.parse(rawItems);
        } catch (e) {
            rawItems = null;
        }
    }
    if (Array.isArray(rawItems) && rawItems.length > 0) {
        itemsToPrint = rawItems;
    } else {
        const fallAmount = Number(txn.amount || txn.grandTotal || 0);
        itemsToPrint = [{
            name: txn.category || txn.description || 'รายการสินค้า/บริการ',
            quantity: 1,
            price: fallAmount,
            total: fallAmount
        }];
    }

    // 🌟 Robust Amount & Tax Calculation
    let subtotal = Number(txn.rawTx?.subtotal ?? txn.subtotal ?? 0);
    let discountAmount = Number(txn.rawTx?.discountAmount ?? txn.discountAmount ?? txn.discount_amount ?? 0);
    let couponDiscount = Number(txn.rawTx?.couponDiscount ?? txn.couponDiscount ?? txn.coupon_discount ?? 0);
    let couponCode = txn.rawTx?.couponCode || txn.couponCode || txn.coupon_code || '';
    let couponTitle = txn.rawTx?.couponTitle || txn.couponTitle || txn.coupon_title || '';
    let vatAmount = Number(txn.rawTx?.vatAmount ?? txn.vatAmount ?? txn.vat_amount ?? 0);
    let grandTotal = Number(txn.rawTx?.grandTotal ?? txn.grandTotal ?? txn.amount ?? 0);
    const taxMode = txn.rawTx?.taxMode || txn.taxMode || txn.tax_mode || 'none';
    const vatRate = Number(txn.rawTx?.vatRate || txn.vatRate || txn.vat_rate || 7);
    const paymentMethod = txn.method || txn.paymentMethod || txn.rawTx?.paymentMethod || 'cash';

    if (!subtotal) {
        const itemsSum = itemsToPrint.reduce((sum, item) => sum + Number(item.total || (Number(item.quantity || 1) * Number(item.price || 0))), 0);
        subtotal = itemsSum > 0 ? itemsSum : (grandTotal || Number(txn.amount || 0));
    }

    const totalDiscountAll = discountAmount + couponDiscount;
    const afterDiscount = Math.max(0, subtotal - totalDiscountAll);

    if (taxMode === 'include') {
        if (!grandTotal) grandTotal = afterDiscount || Number(txn.amount || 0);
        if (!vatAmount && grandTotal > 0) {
            vatAmount = grandTotal - (grandTotal / (1 + (vatRate / 100)));
        }
    } else if (taxMode === 'exclude') {
        if (!vatAmount && afterDiscount > 0) {
            vatAmount = afterDiscount * (vatRate / 100);
        }
        if (!grandTotal) {
            grandTotal = afterDiscount + vatAmount;
        }
    } else {
        vatAmount = 0;
        if (!grandTotal) grandTotal = afterDiscount || Number(txn.amount || 0);
    }

    const priceExcludingVat = taxMode === 'include' ? Math.max(0, grandTotal - vatAmount) : afterDiscount;

    let paymentMethodThai = 'เงินสด';
    if (paymentMethod === 'transfer') paymentMethodThai = 'โอนเงิน';
    if (paymentMethod === 'credit' || paymentMethod === 'credit_card') paymentMethodThai = 'บัตรเครดิต';

    let hasVatableItems = false;
    let itemsHtml = '';
    if (format === 'A4') {
        itemsHtml = itemsToPrint.map((item, index) => {
            const itemName = item.name || item.title || 'รายการ';
            const itemQty = Number(item.quantity || item.qty || 1);
            const itemPrice = Number(item.price || item.unitPrice || 0);
            const itemTotal = Number(item.total || (itemQty * itemPrice));
            const isVat = item.isVatable !== undefined ? !!item.isVatable : !!(posProducts && posProducts.find(p => p.name === itemName)?.isVatable);
            if (isVat) hasVatableItems = true;
            const vatMark = isVat ? ' <span style="color:#0ea5e9; font-size:10px; font-weight:bold;">(V)</span>' : '';
            return `
            <tr>
                <td class="text-center">${index + 1}</td>
                <td>${itemName}${vatMark}</td>
                <td class="text-center">${itemQty.toFixed(2)}</td>
                <td class="text-right">${formatCurPrint(itemPrice)}</td>
                <td class="text-right">0.00</td>
                <td class="text-right font-bold">${formatCurPrint(itemTotal)}</td>
            </tr>
        `}).join('');
    } else {
        itemsHtml = itemsToPrint.map(item => {
            const itemName = item.name || item.title || 'รายการ';
            const itemQty = Number(item.quantity || item.qty || 1);
            const itemPrice = Number(item.price || item.unitPrice || 0);
            const itemTotal = Number(item.total || (itemQty * itemPrice));
            const isVat = item.isVatable !== undefined ? !!item.isVatable : !!(posProducts && posProducts.find(p => p.name === itemName)?.isVatable);
            if (isVat) hasVatableItems = true;
            const vatMark = isVat ? ' <span style="font-size:10px;">(V)</span>' : '';
            return `
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px; page-break-inside: avoid;">
                <div style="flex: 1; padding-right: 10px;">
                    <div style="font-weight: bold; margin-bottom: 2px;">${itemName}${vatMark}</div>
                    <div style="color: #64748b; font-size: 11px;">${itemQty} x ${formatCurPrint(itemPrice)}</div>
                </div>
                <div style="text-align: right; font-weight: bold; white-space: nowrap; align-self: flex-end;">${formatCurPrint(itemTotal)}</div>
            </div>
        `}).join('');
    }

    const html = format === 'A4' ? `
        <!DOCTYPE html>
        <html lang="th">
        <head>
            <meta charset="UTF-8">
            <title>ใบเสร็จรับเงิน - ${receiptNo}</title>
            <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
            <style>
                body { font-family: 'Sarabun', sans-serif; margin: 0; padding: 15px 20px; font-size: 13px; color: #1e293b; line-height: 1.5; }
                @page { size: A4; margin: 5mm; }
                .page-break { page-break-before: always; break-before: page; }
                .container { padding: 0; max-width: 100%; }
                .header-top { display: flex; justify-content: flex-end; align-items: flex-end; margin-bottom: 20px; }
                .doc-title-wrapper { text-align: right; }
                .doc-type { font-size: 12px; color: #64748b; margin-bottom: 2px; }
                .doc-title { font-size: 24px; font-weight: 700; color: #0ea5e9; } 
                .info-grid { display: grid; grid-template-columns: 1fr 280px; gap: 20px; margin-bottom: 20px; }
                .info-box { display: flex; flex-direction: column; gap: 4px; }
                .info-row { display: flex; align-items: baseline; }
                .info-label { width: 80px; font-weight: 600; color: #000; flex-shrink: 0; }
                .info-val { flex: 1; }
                .font-bold { font-weight: 700; }
                .doc-info-box { background-color: #f0f9ff; border: 1px solid #bae6fd; padding: 12px 15px; border-radius: 6px; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 20px; font-size: 13px; }
                th { background-color: #f0f9ff; color: #0369a1; padding: 8px; text-align: left; border-top: 2px solid #bae6fd; border-bottom: 2px solid #bae6fd; font-weight: 600; }
                td { padding: 8px; border-bottom: 1px dashed #e2e8f0; vertical-align: top; }
                .text-center { text-align: center; }
                .text-right { text-align: right; }
                .summary-section { display: grid; grid-template-columns: 1fr 300px; gap: 20px; margin-bottom: 20px; margin-top: 20px; }
                .summary-left { font-size: 13px; }
                .summary-left-title { font-weight: 700; margin-bottom: 10px; display: flex; align-items: center; gap: 6px; font-size: 14px; }
                .summary-right { display: flex; flex-direction: column; gap: 6px; }
                .sum-row { display: flex; justify-content: space-between; align-items: baseline; }
                .sum-row.grand-total { background-color: #f0f9ff; padding: 10px 15px; font-weight: 700; border-radius: 6px; font-size: 15px; align-items: center; border: 1px solid #bae6fd; color: #0f172a; margin-top: 4px; }
                .footer-info { display: flex; flex-direction: column; gap: 10px; font-size: 13px; border-top: 1px solid #e2e8f0; padding-top: 15px; }
                .footer-row { display: flex; gap: 10px; align-items: baseline; }
                .footer-label { font-weight: 600; width: 85px; display: flex; align-items: center; gap: 6px; }
                .signature-area { margin-top: 60px; display: flex; justify-content: space-around; }
                .signature-box { text-align: center; width: 250px; }
                @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .no-print { display: none !important; } }
            </style>
        </head>
        <body>
            ${['(ต้นฉบับ)', '(สำเนา)'].map(docType => `
            <div class="container">
                <div style="display: flex; justify-content: space-between; align-items: stretch; margin-bottom: 15px;">
                    <div style="display: flex; flex-direction: column; flex: 1; padding-right: 20px;">
                        <div style="display: flex; align-items: center; gap: 15px; margin-bottom: 15px;">
                            ${logoUrl ? `<div style="width: 90px; height: 90px; flex-shrink: 0;"><img src="${logoUrl}" style="width: 100%; height: 100%; object-fit: contain; border-radius: 50%;" /></div>` : ''}
                            <div style="display: flex; flex-direction: column; gap: 2px;">
                                <div style="font-size: 16px; font-weight: 700; color: #1e293b;">${clinicName}</div>
                                <div style="color: #475569; font-size: 13px;">${clinicAddress}</div>
                                <div style="color: #475569; font-size: 13px; display: flex; gap: 10px; margin-top: 1px;">
                                    <span><b>เลขที่ภาษี:</b> ${taxId}</span>
                                    <span><b>โทร:</b> ${clinicPhone}</span>
                                </div>
                            </div>
                        </div>
                        <div style="font-size: 13px; line-height: 1.6; color: #0f172a; display: flex; flex-direction: column; justify-content: flex-end; flex: 1;">
                            <div style="display: flex; align-items: baseline;">
                                <div style="width: 80px; min-width: 80px; flex-shrink: 0; font-weight: 700; color: #1e293b;">ลูกค้า:</div>
                                <div style="flex: 1;">${customerName}</div>
                            </div>
                            <div style="display: flex; align-items: baseline;">
                                <div style="width: 80px; min-width: 80px; flex-shrink: 0; font-weight: 700; color: #1e293b;">ที่อยู่:</div>
                                <div style="flex: 1;">${customerAddress}</div>
                            </div>
                            <div style="display: flex; align-items: baseline;">
                                <div style="width: 80px; min-width: 80px; flex-shrink: 0; font-weight: 700; color: #1e293b;">เลขที่ภาษี:</div>
                                <div style="flex: 1;">${customerTaxId}</div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="doc-title-wrapper" style="width: 320px; text-align: right; display: flex; flex-direction: column; justify-content: space-between;">
                        <div>
                            <div class="doc-type">${docType}</div>
                            <div class="doc-title" style="margin-bottom: 12px; font-size: 20px; color: #0284c7;">ใบเสร็จรับเงิน/ใบกำกับภาษี</div>
                        </div>
                        <div class="doc-info-box info-box" style="text-align: left; padding: 12px 15px; width: 100%; box-sizing: border-box; margin-top: auto;">
                            <div class="info-row"><div class="info-label" style="width: 85px;">เลขที่เอกสาร:</div><div class="info-val font-bold">${receiptNo}</div></div>
                            <div class="info-row"><div class="info-label" style="width: 85px;">วันที่ออก:</div><div class="info-val">${dateStr.split(' ')[0]}</div></div>
                            <div class="info-row"><div class="info-label" style="width: 85px;">อ้างอิง:</div><div class="info-val">${customerHN}</div></div>
                        </div>
                        <div style="font-size: 13px; line-height: 1.6; color: #0f172a; display: flex; padding-left: 15px; box-sizing: border-box; margin-top: auto;">
                            <div style="width: 85px; font-weight: 700; color: #1e293b; text-align: left;">โทร:</div>
                            <div style="text-align: left;">${customerPhone}</div>
                        </div>
                    </div>
                </div>

                <table>
                    <thead>
                        <tr>
                            <th class="text-center" style="width: 50px;">ลำดับ</th>
                            <th>รายการสินค้า / บริการ</th>
                            <th class="text-center" style="width: 80px;">จำนวน</th>
                            <th class="text-right" style="width: 100px;">ราคาต่อหน่วย</th>
                            <th class="text-right" style="width: 80px;">ส่วนลด</th>
                            <th class="text-right" style="width: 120px;">จำนวนเงิน</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsHtml}
                    </tbody>
                </table>

                <div class="summary-section">
                    <div class="summary-left">
                        <div class="summary-left-title">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0ea5e9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                            สรุป
                        </div>
                        <div class="sum-row" style="margin-bottom: 4px; padding-right: 20px;"><span>มูลค่าก่อนภาษี</span><span>${formatCurPrint(priceExcludingVat)} บาท</span></div>
                        <div class="sum-row" style="margin-bottom: 8px; padding-right: 20px;"><span>ภาษีมูลค่าเพิ่ม ${taxMode !== 'none' ? vatRate : '0'}%</span><span>${formatCurPrint(vatAmount)} บาท</span></div>
                        
                        <div style="border-top: 1px solid #cbd5e1; margin: 10px 20px 10px 0;"></div>
                        
                        <div class="sum-row font-bold" style="margin-top: 5px; padding-right: 20px;">
                            <span>จำนวนเงินทั้งสิ้น</span>
                            <span>(${bahtTextPrint(grandTotal)})</span>
                        </div>
                    </div>
                    <div class="summary-right">
                        <div class="sum-row"><span>รวมเป็นเงิน</span><span>${formatCurPrint(subtotal)} บาท</span></div>
                        ${couponDiscount > 0 ? `<div class="sum-row" style="color: #059669;"><span>ส่วนลดคูปอง ${couponTitle ? `${couponTitle} ` : ''}${couponCode ? `(${couponCode})` : ''}</span><span>-${formatCurPrint(couponDiscount)} บาท</span></div>` : ''}
                        ${discountAmount > 0 ? `<div class="sum-row" style="color: #ea580c;"><span>ส่วนลดเพิ่มเติม</span><span>-${formatCurPrint(discountAmount)} บาท</span></div>` : ''}
                        ${(couponDiscount > 0 && discountAmount > 0) ? `<div class="sum-row font-bold" style="color: #0f172a;"><span>รวมส่วนลด</span><span>-${formatCurPrint(totalDiscountAll)} บาท</span></div>` : ''}
                        <div class="sum-row" style="margin-bottom: 8px;"><span>จำนวนเงินหลังหักส่วนลด</span><span>${formatCurPrint(afterDiscount)} บาท</span></div>
                        
                        <div class="sum-row grand-total" style="margin-top: 5px;">
                            <span>จำนวนเงินทั้งสิ้น</span>
                            <span style="color: #0ea5e9;">${formatCurPrint(grandTotal)} บาท</span>
                        </div>
                    </div>
                </div>

                <div class="footer-info">
                    <div class="footer-row">
                        <div class="footer-label">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>
                            ชำระเงิน:
                        </div>
                        <div>วันที่ชำระ: ${dateStr.split(' ')[0]} &nbsp;&nbsp;&nbsp; ${paymentMethodThai} &nbsp;&nbsp;&nbsp; จำนวนเงินรวม: ${formatCurPrint(grandTotal)} บาท</div>
                    </div>
                    <div class="footer-row" style="margin-top: 4px;">
                        <div class="footer-label">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                            หมายเหตุ:
                        </div>
                        <div>${txn.note || '-'}</div>
                    </div>
                </div>

                <div class="signature-area">
                    <div class="signature-box">
                        <div class="signature-line" style="border-bottom: 1px dotted #94a3b8; width: 100%; margin-bottom: 8px;"></div>
                        <div>(....................................................)</div>
                        <div style="margin-top: 4px;">ผู้รับบริการ</div>
                    </div>
                    <div class="signature-box">
                        <div class="signature-line" style="border-bottom: 1px dotted #94a3b8; width: 100%; margin-bottom: 8px;"></div>
                        <div>(....................................................)</div>
                        <div style="margin-top: 4px;">เจ้าหน้าที่</div>
                    </div>
                </div>
            </div>
            `).join('<div class="page-break"></div>')}
        </body>
        </html>
    ` : `
        <!DOCTYPE html>
        <html lang="th">
        <head>
            <meta charset="UTF-8">
            <title>สลิปใบเสร็จ - ${receiptNo}</title>
            <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
            <style>
                body { font-family: 'Sarabun', sans-serif; margin: 0; padding: 0; font-size: 13px; color: #000; width: 72mm; }
                @page { size: 80mm auto; margin: 0; }
                .slip-container { padding: 4mm; padding-bottom: 15mm; }
                .text-center { text-align: center; }
                .clinic-name { font-size: 18px; font-weight: bold; margin-bottom: 2px; }
                .divider { border-bottom: 1px dashed #666; margin: 8px 0; }
                .divider-thick { border-bottom: 2px solid #000; margin: 10px 0; }
                .summary-row { display: flex; justify-content: space-between; margin-bottom: 4px; }
                .total { font-size: 18px; font-weight: bold; margin-top: 8px; border-top: 1px dashed #666; padding-top: 8px; }
                @media print { .no-print { display: none !important; } }
            </style>
        </head>
        <body>
            <div class="slip-container">
                <div style="display: flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 8px;">
                    ${logoUrl ? `<img src="${logoUrl}" style="width: 45px; height: 45px; flex-shrink: 0; object-fit: contain; border-radius: 50%;" />` : ''}
                    <div style="${logoUrl ? 'text-align: left;' : 'text-align: center;'}">
                        <div class="clinic-name" style="margin-bottom: 0;">${clinicName}</div>
                        <div style="line-height: 1.2; font-size: 11px;">${clinicAddress}</div>
                        <div style="line-height: 1.2; font-size: 11px;">โทร: ${clinicPhone}</div>
                    </div>
                </div>
                <div class="text-center" style="margin-bottom: 4px; font-weight: bold; font-size: 14px;">ใบเสร็จรับเงิน</div>
                
                <div class="divider"></div>
                
                <div style="line-height: 1.6;">
                    <div><strong>เลขที่:</strong> ${receiptNo}</div>
                    <div><strong>วันที่:</strong> ${dateStr}</div>
                    ${customerHN !== '-' ? `<div><strong>HN:</strong> ${customerHN}</div>` : ''}
                    <div><strong>ลูกค้า:</strong> ${customerName}</div>
                    <div><strong>แคชเชียร์:</strong> ${cashierName}</div>
                </div>
                
                <div class="divider-thick"></div>
                
                <div style="font-weight: bold; margin-bottom: 8px; display: flex; justify-content: space-between;">
                    <span>รายการ</span>
                    <span>รวม</span>
                </div>
                
                ${itemsHtml}
                
                <div class="divider-thick"></div>
                
                <div class="summary-row"><span>รวมเป็นเงิน:</span><span>${formatCurPrint(subtotal)}</span></div>
                ${couponDiscount > 0 ? `<div class="summary-row" style="color: #059669;"><span>ส่วนลดคูปอง ${couponTitle ? `${couponTitle} ` : ''}${couponCode ? `(${couponCode})` : ''}:</span><span>-${formatCurPrint(couponDiscount)}</span></div>` : ''}
                ${discountAmount > 0 ? `<div class="summary-row" style="color: #ea580c;"><span>ส่วนลดเพิ่มเติม:</span><span>-${formatCurPrint(discountAmount)}</span></div>` : ''}
                ${(couponDiscount > 0 && discountAmount > 0) ? `<div class="summary-row font-bold"><span>รวมส่วนลด:</span><span>-${formatCurPrint(totalDiscountAll)}</span></div>` : ''}
                ${taxMode !== 'none' && vatAmount > 0 ? `<div class="summary-row"><span>ภาษี (${vatRate}%):</span><span>${formatCurPrint(vatAmount)}</span></div>` : ''}
                
                <div class="summary-row total"><span>ยอดสุทธิ:</span><span>${formatCurPrint(grandTotal)}</span></div>
                
                <div class="divider"></div>
                
                ${hasVatableItems ? `<div style="font-size: 11px; color: #666; margin-bottom: 8px;">(V) = รายการที่คิดภาษีมูลค่าเพิ่ม</div>` : ''}
                <div class="text-center" style="line-height: 1.6;">
                    <div>ชำระโดย: <strong>${paymentMethodThai}</strong></div>
                    <div style="margin-top: 15px; font-size: 14px; font-weight: bold;">*** ขอบคุณที่ใช้บริการ ***</div>
                </div>
            </div>
        </body>
        </html>
    `;
    return html;
};

export const getEffectiveApptStatus = (appt) => {
    if (!appt) return 'pending';
    let effStatus = appt.dealStatus || appt.status || 'pending';
    for (let i = 1; i <= 4; i++) {
        if (appt[`postpone${i}_date`] && appt[`postpone${i}_status`]) {
            effStatus = appt[`postpone${i}_status`];
        } else break;
    }
    return effStatus;
};

export const getEffectiveApptDatetimeStr = (appt) => {
    if (!appt) return '';
    for (let i = 4; i >= 1; i--) {
        const pDate = appt[`postpone${i}_date`];
        if (pDate) return pDate;
    }
    if (appt.postponedDate) return appt.postponedDate;
    return appt.datetime || '';
};

export const getEffectiveApptIsoDate = (appt) => {
    if (!appt) return '';
    for (let i = 4; i >= 1; i--) {
        const pDate = appt[`postpone${i}_date`];
        if (pDate) {
            const parsed = parseAnyDate(pDate);
            if (parsed) return parsed.toISOString();
        }
    }
    if (appt.rawPostponedDate || appt.postponedDate) {
        const parsed = parseAnyDate(appt.rawPostponedDate || appt.postponedDate);
        if (parsed) return parsed.toISOString();
    }
    const rawVal = appt.rawDeliveryStart || appt.rawDateTime || appt.raw_date_time || appt.datetime || appt.created_at || '';
    const parsed = parseAnyDate(rawVal);
    return parsed ? parsed.toISOString() : '';
};

export const parseThaiDateToISO = (thaiDateTimeStr) => {
    if (!thaiDateTimeStr) return null;
    try {
        const parts = thaiDateTimeStr.split(' ');
        const dateParts = parts[0].split('/');
        if (dateParts.length !== 3) return null;
        const d = parseInt(dateParts[0], 10);
        const m = parseInt(dateParts[1], 10) - 1;
        const y = parseInt(dateParts[2], 10) - 543;
        let h = 0, min = 0;
        if (parts[1]) {
            const timeParts = parts[1].replace('น.', '').trim().split(':');
            if (timeParts.length >= 2) {
                h = parseInt(timeParts[0], 10);
                min = parseInt(timeParts[1], 10);
            }
        }
        return new Date(y, m, d, h, min).toISOString();
    } catch (e) {
        return null;
    }
};

export const parseAnyDate = (dateVal) => {
    if (!dateVal) return null;
    if (dateVal instanceof Date) return isNaN(dateVal.getTime()) ? null : dateVal;
    const str = String(dateVal).trim();
    
    // Check if it's ISO format first
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        const parsed = new Date(str);
        if (!isNaN(parsed.getTime())) return parsed;
    }
    
    // Check if slash format (could be DD/MM/YYYY or YYYY/MM/DD)
    if (str.includes('/')) {
        try {
            const parts = str.split(' ');
            const dateParts = parts[0].split('/');
            if (dateParts.length === 3) {
                let d, m, y;
                // Check if YYYY/MM/DD
                if (dateParts[0].length === 4) {
                    y = parseInt(dateParts[0], 10);
                    m = parseInt(dateParts[1], 10) - 1;
                    d = parseInt(dateParts[2], 10);
                } else {
                    // DD/MM/YYYY
                    d = parseInt(dateParts[0], 10);
                    m = parseInt(dateParts[1], 10) - 1;
                    y = parseInt(dateParts[2], 10);
                }
                if (y > 2400) y -= 543; // BE to CE
                let h = 0, min = 0, s = 0;
                if (parts[1]) {
                    const timeParts = parts[1].replace('น.', '').trim().split(':');
                    if (timeParts.length >= 1) h = parseInt(timeParts[0], 10) || 0;
                    if (timeParts.length >= 2) min = parseInt(timeParts[1], 10) || 0;
                    if (timeParts.length >= 3) s = parseInt(timeParts[2], 10) || 0;
                }
                const parsed = new Date(y, m, d, h, min, s);
                if (!isNaN(parsed.getTime())) return parsed;
            }
        } catch (e) {
            // fallback
        }
    }
    
    const parsed = new Date(str);
    return isNaN(parsed.getTime()) ? null : parsed;
};

export const isSameDay = (d1, d2) => {
    const parsed1 = parseAnyDate(d1);
    const parsed2 = parseAnyDate(d2);
    if (!parsed1 || !parsed2) return false;
    return parsed1.getDate() === parsed2.getDate() &&
           parsed1.getMonth() === parsed2.getMonth() &&
           parsed1.getFullYear() === parsed2.getFullYear();
};

export const formatFinTime = (dateStr) => {
    try {
      if (!dateStr) return '';
      const p = parseAnyDate(dateStr);
      if (p && !isNaN(p.getTime())) {
        const hh = String(p.getHours()).padStart(2, '0');
        const mm = String(p.getMinutes()).padStart(2, '0');
        return `${hh}:${mm}`;
      }
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return `${hh}:${mm}`;
      }
      if (typeof dateStr === 'string' && dateStr.includes(' ')) {
        const parts = dateStr.split(' ');
        if (parts[1]) {
          const tParts = parts[1].replace('น.', '').trim().split(':');
          if (tParts.length >= 2) {
            return `${tParts[0].padStart(2, '0')}:${tParts[1].padStart(2, '0')}`;
          }
        }
      }
      return '';
    } catch { return ''; }
};

export const formatFinCurrency = (amount) => {
    return new Intl.NumberFormat('th-TH', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(Number(amount) || 0);
};

export const getFinDynamicTextClass = (amountStr) => {
    if (!amountStr) return 'text-xl sm:text-2xl md:text-3xl lg:text-3xl xl:text-3xl tracking-tight';
    const len = String(amountStr).length;
    if (len >= 18) return 'text-base sm:text-lg lg:text-lg xl:text-xl tracking-tighter';
    if (len >= 14) return 'text-lg sm:text-xl lg:text-xl xl:text-2xl tracking-tighter';
    if (len >= 10) return 'text-lg sm:text-2xl lg:text-2xl xl:text-3xl tracking-tight';
    return 'text-xl sm:text-2xl md:text-3xl lg:text-3xl xl:text-4xl tracking-tight';
};



export const toastSubscribers = new Set();
export let globalToasts = [];

export const triggerGlobalToast = (message, type = 'success', customDuration = null) => {
  const id = 'toast_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  const newToast = { id, message, type, isClosing: false };
  
  if (globalToasts.length >= 4) {
    globalToasts[0] = { ...globalToasts[0], isClosing: true };
  }
  globalToasts = [...globalToasts, newToast];
  
  toastSubscribers.forEach(callback => callback(globalToasts));
  
  // คำนวณเวลาแสดงผลให้อ่านทัน: ค่าเริ่มต้น 4.5 วินาที (จากเดิม 3 วิ) หากข้อความยาวให้แสดงนานขึ้นถึง 6.5 วินาที
  const duration = customDuration || Math.max(4500, Math.min(6500, String(message || '').length * 90));
  
  setTimeout(() => {
    globalToasts = globalToasts.map(t => t.id === id ? { ...t, isClosing: true } : t);
    toastSubscribers.forEach(callback => callback(globalToasts));
    
    setTimeout(() => {
      globalToasts = globalToasts.filter(t => t.id !== id);
      toastSubscribers.forEach(callback => callback(globalToasts));
    }, 300);
  }, duration);
};

export const dismissGlobalToast = (id) => {
  globalToasts = globalToasts.map(t => t.id === id ? { ...t, isClosing: true } : t);
  toastSubscribers.forEach(callback => callback(globalToasts));
  
  setTimeout(() => {
    globalToasts = globalToasts.filter(t => t.id !== id);
    toastSubscribers.forEach(callback => callback(globalToasts));
  }, 300);
};

export const ToastContainer = () => {
  const [toasts, setToasts] = React.useState([]);
  
  React.useEffect(() => {
    const handleUpdate = (newToasts) => {
      setToasts([...newToasts]);
    };
    // สมัครรับการแจ้งเตือน
    toastSubscribers.add(handleUpdate);
    setToasts([...globalToasts]);
    return () => {
      toastSubscribers.delete(handleUpdate);
    };
  }, []);
  
  // ใช้ createPortal เพื่อให้ Toast ลอยอยู่เหนือสุดของ DOM (z-index สูงสุด)
  return createPortal(
    <div 
      className="fixed left-1/2 -translate-x-1/2 z-[100000] w-max max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[45dvh] overflow-hidden flex flex-col pointer-events-none"
      style={{ top: 'max(1rem, env(safe-area-inset-top))' }}
    >
        {toasts.map((t) => (
          <div 
            key={t.id}
            onClick={() => dismissGlobalToast(t.id)}
            className={`pointer-events-auto cursor-pointer ${t.isClosing ? 'toast-wrapper-closing' : 'toast-wrapper-active'}`}
          >
            <div 
              key={`inner_${t.id}`}
              className={`flex items-center gap-2.5 sm:gap-3 px-4 py-2.5 sm:px-6 sm:py-3.5 rounded-2xl shadow-xl border text-white ${
                t.type === 'success' ? 'bg-emerald-600 border-emerald-500 shadow-emerald-500/10' : 
                t.type === 'warning' ? 'bg-amber-600 border-amber-500 shadow-amber-500/10' : 
                'bg-rose-600 border-rose-500 shadow-rose-500/10'
              } ${t.isClosing ? 'toast-animate-out' : 'toast-animate-in'}`}
            >
              {t.type === 'success' ? <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" /> : 
               t.type === 'warning' ? <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" /> : 
               <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />}
              <span className="min-w-0 font-medium kanit-text text-xs sm:text-sm leading-tight [overflow-wrap:anywhere]">{t.message}</span>
            </div>
          </div>
        ))}
      </div>,
    document.body
  );
};

export const isDoctorStaff = (s) => {
    if (!s) return false;
    const r = String(s.role || '').trim().toLowerCase();
    const c = String(s.category || '').trim().toLowerCase();
    return r === 'doctor' || c === 'doctor' || r.includes('แพทย์') || c.includes('แพทย์') || r.includes('หมอ') || c.includes('หมอ');
};

export const getStaffScheduleActiveStatus = (schedule, dateObj) => {
    if (!schedule) return false;
    const d = dateObj.getDate();
    const m = dateObj.getMonth() + 1;
    const y = dateObj.getFullYear();
    const dayOfWeek = dateObj.getDay();

    const thaiPadded = `${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}/${y + 543}`;
    const thaiShort = `${d}/${m}/${y + 543}`;
    const isoDate = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;

    let item = undefined;
    if (schedule[thaiPadded] !== undefined) item = schedule[thaiPadded];
    else if (schedule[thaiShort] !== undefined) item = schedule[thaiShort];
    else if (schedule[isoDate] !== undefined) item = schedule[isoDate];
    else if (typeof schedule === 'object' && schedule[dayOfWeek] !== undefined) item = schedule[dayOfWeek];
    else if (typeof schedule === 'object' && schedule[String(dayOfWeek)] !== undefined) item = schedule[String(dayOfWeek)];

    if (item !== undefined && item !== null) {
        return typeof item === 'boolean' ? item : !!item.active;
    }
    if (Array.isArray(schedule)) return schedule.includes(dayOfWeek);
    return false;
};

export const getStaffScheduleInfo = (schedule, dateObj) => {
    if (!schedule) return { isWorking: false, isExplicitlyOff: false, data: null };
    const d = dateObj.getDate();
    const m = dateObj.getMonth() + 1;
    const y = dateObj.getFullYear();
    const dayOfWeek = dateObj.getDay();

    const thaiPadded = `${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}/${y + 543}`;
    const thaiShort = `${d}/${m}/${y + 543}`;
    const isoDate = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;

    let item = undefined;
    let isSpecificDate = false;
    if (schedule[thaiPadded] !== undefined) { item = schedule[thaiPadded]; isSpecificDate = true; }
    else if (schedule[thaiShort] !== undefined) { item = schedule[thaiShort]; isSpecificDate = true; }
    else if (schedule[isoDate] !== undefined) { item = schedule[isoDate]; isSpecificDate = true; }
    else if (typeof schedule === 'object' && schedule[dayOfWeek] !== undefined) item = schedule[dayOfWeek];
    else if (typeof schedule === 'object' && schedule[String(dayOfWeek)] !== undefined) item = schedule[String(dayOfWeek)];

    if (item !== undefined && item !== null) {
        if (typeof item === 'boolean') {
            return { isWorking: item, isExplicitlyOff: !item, data: null, isSpecificDate };
        }
        const active = !!item.active;
        return { isWorking: active, isExplicitlyOff: !active, data: item, isSpecificDate };
    }
    if (Array.isArray(schedule)) {
        const isWorking = schedule.includes(dayOfWeek);
        return { isWorking, isExplicitlyOff: !isWorking, data: null, isSpecificDate: false };
    }
    return { isWorking: false, isExplicitlyOff: false, data: null, isSpecificDate: false };
};

export const syncCourseSessionsOnStatusChange = async ({
  prevStatus,
  newStatus,
  transaction,
  patientCoursesData = [],
  setPatientCoursesData,
  callAppScript
}) => {
  if (!transaction || prevStatus === newStatus || !callAppScript) return;
  const items = Array.isArray(transaction.items) ? transaction.items : [];
  const receiptId = String(transaction.id || transaction.receiptNo || transaction.receipt_no || '').trim();

  const isCancelling = (prevStatus !== 'cancelled' && newStatus === 'cancelled');
  const isRecompleting = (prevStatus === 'cancelled' && newStatus === 'completed');

  if (!isCancelling && !isRecompleting) return;

  const coursesToUpdate = [];

  // 1. จัดการคอร์สที่ถูกตัดรอบใช้งานในบิลนี้ (Redeemed Courses)
  for (const item of items) {
    const isRedeem = item.isRedeem || item.is_redeem || (item.product && item.product.isRedeem);
    const courseId = item.courseId || item.course_id || (item.product && item.product.courseId);
    const qty = Math.max(1, Number(item.quantity) || 1);

    if (isRedeem && courseId) {
      const course = (patientCoursesData || []).find(c => String(c.id).trim() === String(courseId).trim());
      if (course) {
        const curUsed = Number(course.usedSessions ?? course.used_sessions) || 0;
        const curTotal = Number(course.totalSessions ?? course.total_sessions) || 1;
        
        let newUsed = curUsed;
        if (isCancelling) {
          // คืนจำนวนครั้งที่ใช้ไป (ลด usedSessions)
          newUsed = Math.max(0, curUsed - qty);
        } else if (isRecompleting) {
          // ตัดจำนวนครั้งใหม่อีกรอบ (เพิ่ม usedSessions)
          newUsed = Math.min(curTotal, curUsed + qty);
        }
        
        const newRem = Math.max(0, curTotal - newUsed);
        const updatedCourse = {
          ...course,
          totalSessions: curTotal,
          total_sessions: curTotal,
          usedSessions: newUsed,
          used_sessions: newUsed,
          remainingSessions: newRem,
          remaining_sessions: newRem,
          status: newRem === 0 ? 'completed' : 'active',
          updated_at: new Date().toISOString()
        };
        coursesToUpdate.push(updatedCourse);
      }
    }
  }

  // 2. จัดการคอร์สที่ถูกซื้อใหม่ในบิลนี้ (Purchased Courses)
  if (receiptId) {
    const matchingBoughtCourses = (patientCoursesData || []).filter(c => {
      const cPosId = String(c.posTransactionId || c.pos_transaction_id || '').trim();
      const cRcNo = String(c.receiptNo || c.receipt_no || '').trim();
      return (cPosId && cPosId === receiptId) || (cRcNo && cRcNo === receiptId);
    });

    for (const bCourse of matchingBoughtCourses) {
      if (isCancelling) {
        coursesToUpdate.push({
          ...bCourse,
          status: 'cancelled',
          isDeleted: true,
          is_deleted: true,
          updated_at: new Date().toISOString()
        });
      } else if (isRecompleting) {
        const rem = Number(bCourse.remainingSessions ?? bCourse.remaining_sessions) || 0;
        coursesToUpdate.push({
          ...bCourse,
          status: rem === 0 ? 'completed' : 'active',
          isDeleted: false,
          is_deleted: false,
          updated_at: new Date().toISOString()
        });
      }
    }
  }

  // บันทึกคอร์สทั้งหมดขึ้น Supabase
  if (coursesToUpdate.length > 0) {
    const savePromises = coursesToUpdate.map(c => callAppScript('SAVE_DATA', 'PatientCourses', c));
    await Promise.all(savePromises);

    if (setPatientCoursesData) {
      setPatientCoursesData(prev => {
        let next = [...prev];
        coursesToUpdate.forEach(u => {
          const idx = next.findIndex(c => String(c.id).trim() === String(u.id).trim());
          if (idx >= 0) {
            next[idx] = { ...next[idx], ...u };
          } else {
            next.push(u);
          }
        });
        return next;
      });
    }
  }
};


// --- ระบบเสียงสัญญาณแจ้งเตือนสมัยใหม่ (Modern Notification Chime) ---
let sharedAudioCtx = null;

export const unlockAudio = () => {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextClass();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
  } catch (_) {}
};

export const playModernSynthChime = () => {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = sharedAudioCtx || new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    
    // คอร์ด 4 โน้ต C6 (1046.5Hz) -> E6 (1318.5Hz) -> G6 (1567.9Hz) -> C7 (2093Hz) สไตล์เสียงแจ้งเตือนโมเดิร์น
    const notes = [
      { freq: 1046.5, delay: 0.00, dur: 0.35, gain: 0.18 },
      { freq: 1318.5, delay: 0.06, dur: 0.40, gain: 0.20 },
      { freq: 1567.9, delay: 0.12, dur: 0.55, gain: 0.22 },
      { freq: 2093.0, delay: 0.18, dur: 0.65, gain: 0.15 }
    ];

    notes.forEach(({ freq, delay, dur, gain: noteGain }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      
      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.exponentialRampToValueAtTime(noteGain, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur);
    });
  } catch (_) {}
};

let lastCardBeepTime = 0;

export const playCardBeep = () => {
  // ป้องกันการเล่นเสียงซ้ำซ้อนภายใน 1.8 วินาที
  const now = Date.now();
  if (now - lastCardBeepTime < 1800) {
    return;
  }
  lastCardBeepTime = now;

  // หากรันอยู่บน Native Android App (AnpingClinic) ให้เสียงมาจาก Native Layer โดยตรง ไม่เล่นซ้ำซ้อน
  if (typeof window !== 'undefined' && window.AndroidCardBridge) {
    return;
  }
  // 1. เล่นไฟล์เสียง chime_2364.mp3 ตอนเสียบบัตร/อ่านบัตรสำเร็จ บนเบราว์เซอร์
  try {
    const audio = new Audio('/sounds/chime_2364.mp3');
    audio.volume = 0.75;
    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Fallback รองกรณีเบราว์เซอร์บล็อกหรือโหลดไฟล์ไม่สำเร็จ
        playModernSynthChime();
      });
    }
    return;
  } catch (_) {
    playModernSynthChime();
  }
};

/**
 * จัดเรียงประวัติการรักษา OPD ตามวันที่/เวลา จากใหม่ไปเก่า (Descending)
 */
export const getSortedOpdRecords = (records = []) => {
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

/**
 * ดึงรหัสวันที่ YYMMDD สำหรับสร้าง URL เวชระเบียน
 * เช่น 26/10/2569 หรือ 2026-10-26 -> '261026'
 */
export const getRecordDateCode = (datetimeStr = null) => {
  let d = new Date();
  if (datetimeStr) {
    if (typeof datetimeStr === 'string' && datetimeStr.includes('/')) {
      const parts = datetimeStr.split(' ')[0].split('/');
      if (parts.length === 3) {
        let yr = parseInt(parts[2], 10);
        if (yr > 2500) yr -= 543;
        const parsedD = new Date(yr, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
        if (!isNaN(parsedD.getTime())) d = parsedD;
      }
    } else {
      const parsed = new Date(datetimeStr);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
  }
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
};

/**
 * วิเคราะห์รหัส Record จาก URL
 * รูปแบบหลัก: {hn}-{YYMMDD}{visitCode} เช่น hn69-0093-26102600 หรือ hn69-0093-26102601
 * รูปแบบสำรอง: {hn}-{visitCode} เช่น hn69-0093-00
 */
export const parseRecordKey = (key) => {
  if (!key) return null;
  let cleanKey = String(key).trim();
  let isCert = false;
  let isConsent = false;

  // รองรับ Suffix ในตัว Path โดยตรง เช่น -cert หรือ -consent
  if (/-cert$/i.test(cleanKey)) {
    isCert = true;
    cleanKey = cleanKey.replace(/-cert$/i, '');
  } else if (/-consent$/i.test(cleanKey)) {
    isConsent = true;
    cleanKey = cleanKey.replace(/-consent$/i, '');
  }

  // Pattern 1: {hn}-{YYMMDD}{visitCode} (เช่น hn69-0093-26102600 หรือ hn69-0093-26102601)
  const m1 = cleanKey.match(/^(.+?)-(\d{6})(\d{2,})$/);
  if (m1) {
    return { hn: m1[1], dateCode: m1[2], visitCode: m1[3], isCert, isConsent };
  }
  // Pattern 2: {hn}-{visitCode} (เช่น hn69-0093-00 หรือ hn69-0093-01)
  const m2 = cleanKey.match(/^(.+?)-(\d{2})$/);
  if (m2) {
    return { hn: m2[1], dateCode: null, visitCode: m2[2], isCert, isConsent };
  }
  return null;
};

/**
 * สร้าง URL สำหรับพิมพ์เวชระเบียน / OPD / ใบรับรองแพทย์
 * เช่น https://anpingclinic.vercel.app/records/hn69-0093-26102600 (เวชระเบียน)
 * หรือ https://anpingclinic.vercel.app/records/hn69-0093-26102601 (OPD ครั้งที่ 1)
 */
export const buildRecordPrintUrl = (patient, visitNumber = 0, datetimeStr = null, isCert = false, isConsent = false, recordId = null) => {
  const origin = (typeof window !== 'undefined' && window.location.origin) 
    ? window.location.origin 
    : 'https://anpingclinic.vercel.app';

  const rawHn = String(patient?.hn || patient?.id || '').trim().toLowerCase();
  const dateCode = getRecordDateCode(datetimeStr || patient?.lastVisit || patient?.createdAt || new Date().toISOString());
  const visitCode = visitNumber === 0 ? '00' : String(visitNumber).padStart(2, '0');

  let url = `${origin}/records/${rawHn}-${dateCode}${visitCode}`;
  const params = [];
  if (isCert) params.push('cert=1');
  if (isConsent) params.push('consent=1');
  if (recordId) params.push(`rec_id=${encodeURIComponent(recordId)}`);
  if (params.length > 0) {
    url += `?${params.join('&')}`;
  }
  return url;
};

/**
 * สร้าง URL สำหรับพิมพ์ใบเสร็จ/สลิป POS
 * เช่น https://anpingclinic.vercel.app/?print_pos=REC69090025&format=A4
 */
export const buildReceiptPrintUrl = (receiptNo, format = 'A4') => {
  const origin = (typeof window !== 'undefined' && window.location.origin) 
    ? window.location.origin 
    : 'https://anpingclinic.vercel.app';

  const cleanNo = String(receiptNo || '').trim();
  return `${origin}/?print_pos=${encodeURIComponent(cleanNo)}&format=${format}`;
};

/**
 * สั่งพิมพ์เอกสาร: หากอยู่บน Android APK (WebView) จะส่งไปเปิดในเบราว์เซอร์ภายนอกอัตโนมัติ
 * หากอยู่บน PC หรือเบราว์เซอร์ปกติ จะเปิดหน้าต่างแท็บใหม่สำหรับพิมพ์
 */
export const openExternalPrint = (url, fallbackFn = null, showToast = null) => {
  const isAndroidApp = typeof window !== 'undefined' && (
    Boolean(window.AndroidCardBridge?.openExternalBrowser) ||
    (navigator.userAgent && navigator.userAgent.includes('AnpingClinicApp'))
  );

  let targetUrl = url;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const sessionToken = localStorage.getItem('clinic_session_token');
      const currentUser = localStorage.getItem('clinic_currentUser');
      if (sessionToken) {
        const u = new URL(url, window.location.origin);
        u.searchParams.set('auth_token', sessionToken);
        if (currentUser) {
          try {
            const parsedUser = typeof currentUser === 'string' ? JSON.parse(currentUser) : currentUser;
            if (parsedUser) {
              if (parsedUser.id) u.searchParams.set('auth_uid', parsedUser.id);
              if (parsedUser.name || parsedUser.username) u.searchParams.set('auth_name', parsedUser.name || parsedUser.username);
              if (parsedUser.role) u.searchParams.set('auth_role', parsedUser.role);
            }
          } catch (_) {}
        }
        targetUrl = u.toString();
      }
    } catch (e) {
      console.warn('[openExternalPrint] session append note:', e);
    }
  }

  if (isAndroidApp && window.AndroidCardBridge?.openExternalBrowser) {
    try {
      window.AndroidCardBridge.openExternalBrowser(targetUrl);
      showToast?.('กำลังเปิดเบราว์เซอร์ภายนอกเพื่อพิมพ์เอกสาร...', 'info');
      return;
    } catch (e) {
      console.warn('AndroidCardBridge.openExternalBrowser error:', e);
    }
  }

  try {
    const printWindow = window.open(targetUrl, '_blank');
    if (!printWindow) {
      if (typeof fallbackFn === 'function') {
        fallbackFn();
      } else {
        showToast?.('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-ups', 'warning');
      }
    }
  } catch (e) {
    if (typeof fallbackFn === 'function') {
      fallbackFn();
    }
  }
};

/**
 * บันทึก Cache ข้อมูลการพิมพ์ลงใน LocalStorage ชั่วคราว (มีอายุ 10 นาที)
 * ช่วยให้อุปกรณ์เครื่องเดียวกันหรือแท็บใหม่ที่เปิดขึ้นมา ดึงข้อมูลไปพิมพ์ได้ทันที
 * โดยไม่ต้องส่ง Request ไปถาม Supabase / Backend ลด Egress ได้ 100% (0 KB)
 */
export const cachePrintPayload = (type, key, payload) => {
  try {
    if (typeof window !== 'undefined' && window.localStorage && key) {
      const cleanKey = String(key).trim().toLowerCase();
      localStorage.setItem(`clinic_print_cache_${type}`, JSON.stringify({
        key: cleanKey,
        payload,
        time: Date.now()
      }));
    }
  } catch (e) {
    console.warn('[Print Cache] cache write note:', e?.message);
  }
};

/**
 * ดึง Cache ข้อมูลการพิมพ์จาก LocalStorage
 */
export const getCachedPrintPayload = (type, key, maxAgeMs = 600000) => {
  try {
    if (typeof window !== 'undefined' && window.localStorage && key) {
      const cleanKey = String(key).trim().toLowerCase();
      const raw = localStorage.getItem(`clinic_print_cache_${type}`);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data && data.key === cleanKey) {
        if (Date.now() - data.time < maxAgeMs) {
          return data.payload;
        }
      }
    }
  } catch (e) {
    console.warn('[Print Cache] cache read note:', e?.message);
  }
  return null;
};


