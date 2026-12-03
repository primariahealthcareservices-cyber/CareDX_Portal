import React, { useState, useEffect, useMemo } from 'react';
import {
  searchPatientsAsTechnician,
  getAllPatientBookings,
  listReports,
  saveReport,
} from '../../../api/technician';
import './Reporting.css';

const signatureSrc = `${window.location.origin}/signature.jpeg`;

// ─── Date Helpers ───────────────────────────────────────────────
const toYMD = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const startOfWeek = (d) => {
  const day = d.getDay();
  const diff = (day + 6) % 7;
  const s = new Date(d);
  s.setDate(s.getDate() - diff);
  s.setHours(0, 0, 0, 0);
  return s;
};

const DATE_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'custom', label: 'Custom Range' },
];

const computeRange = (preset, customStart, customEnd) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (preset) {
    case 'today':
      return { start: toYMD(today), end: toYMD(today) };
    case 'yesterday': {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { start: toYMD(y), end: toYMD(y) };
    }
    case 'week':
      return { start: toYMD(startOfWeek(today)), end: toYMD(today) };
    case 'month': {
      const m = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start: toYMD(m), end: toYMD(today) };
    }
    case 'custom':
      return { start: customStart || '', end: customEnd || '' };
    default:
      return { start: '', end: '' };
  }
};

const toLocalYMD = (iso) => {
  if (!iso) return '';
  if (typeof iso === 'string' && iso.length >= 10) {
    return iso.slice(0, 10);
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return toYMD(d);
};

const formatDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
};

const Reporting = () => {
  // ---- Date Filter State ----
  const [datePreset, setDatePreset] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // ---- Patient search ----
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [isSearching, setIsSearching] = useState(false);

  // ---- Bookings ----
  const [bookings, setBookings] = useState([]);
  const [selectedBookingOption, setSelectedBookingOption] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // ---- Results ----
  const [results, setResults] = useState({});
  const [savingAll, setSavingAll] = useState(false);

  // ---- Reports map ----
  const [reportsMap, setReportsMap] = useState({});
  const [editingState, setEditingState] = useState({});

  const dateRange = useMemo(
    () => computeRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  // ---- Fetch patients based on Date Filter and Search Query ----
  useEffect(() => {
    if (datePreset === 'custom' && (!customStart || !customEnd)) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(() => {
      searchPatientsAsTechnician(searchQuery.trim(), dateRange.start, dateRange.end)
        .then((results) => {
          const list = Array.isArray(results) ? results : results?.data || [];
          
          const filtered = list.filter((p) => {
            const pDate = toLocalYMD(p.created_at);
            if (!pDate) return false;
            if (dateRange.start && pDate < dateRange.start) return false;
            if (dateRange.end && pDate > dateRange.end) return false;
            return true;
          });
          
          setSearchResults(filtered);
          setIsSearching(false);
        })
        .catch(() => setIsSearching(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, datePreset, customStart, customEnd, dateRange.start, dateRange.end]);

  const fetchReportsForPatient = async (patientId) => {
    try {
      const res = await listReports({ patient_id: patientId });
      const reports = res.data || [];
      const map = {};
      reports.forEach((r) => {
        if (r.booking_item_id) {
          map[r.booking_item_id] = r;
        }
      });
      setReportsMap(map);
      return map;
    } catch (err) {
      console.error('Failed to fetch reports:', err);
      return {};
    }
  };

  const handlePatientSelect = async (patient) => {
    setSelectedPatient(patient);
    setSearchQuery('');
    setError('');
    setSuccess('');
    setBookings([]);
    setSelectedBookingOption('');
    setResults({});
    setEditingState({});
    setLoading(true);

    try {
      const [bookingsRes, reportsMap] = await Promise.all([
        getAllPatientBookings(patient.id),
        fetchReportsForPatient(patient.id),
      ]);

      const data = bookingsRes.data;
      if (data.bookings && data.bookings.length > 0) {
        setBookings(data.bookings);
        setSelectedBookingOption('all');

        const init = {};
        const editState = {};
        data.bookings.forEach((b) => {
          b.tests.forEach((t) => {
            const report = reportsMap[t.id];
            init[t.id] = {};
            const fields = getTestFields(t);
            fields.forEach((f) => {
              if (report && report.result_data && report.result_data[f.key] !== undefined) {
                init[t.id][f.key] = report.result_data[f.key] || '';
              } else {
                init[t.id][f.key] = '';
              }
            });
            init[t.id].notes = report?.result_data?.notes || '';
            editState[t.id] = !report;
          });
        });
        setResults(init);
        setEditingState(editState);
      } else {
        setError('No bookings found for this patient.');
      }
    } catch (err) {
      setError('Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearPatient = () => {
    setSelectedPatient(null);
    setSearchQuery('');
    setBookings([]);
    setSelectedBookingOption('');
    setResults({});
    setReportsMap({});
    setEditingState({});
    setError('');
    setSuccess('');
  };

  const handleResultChange = (testId, field, value) => {
    setResults((prev) => ({
      ...prev,
      [testId]: { ...prev[testId], [field]: value },
    }));
  };

  const toggleEdit = (testId) => {
    setEditingState((prev) => ({ ...prev, [testId]: !prev[testId] }));
  };

  const saveSingleReport = async (test, status) => {
    try {
      const reportData = {
        booking_item_id: test.id,
        result_data: results[test.id] || {},
        status: status,
        report_date: new Date().toISOString().slice(0, 10),
      };
      const res = await saveReport(reportData);
      const newReport = res.data || { id: res.report_id, ...reportData };
      setReportsMap((prev) => ({ ...prev, [test.id]: newReport }));
      setEditingState((prev) => ({ ...prev, [test.id]: false }));
      setSuccess(`✅ ${test.test_name} saved as ${status}.`);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(`Failed to save ${test.test_name}.`);
      setTimeout(() => setError(''), 3000);
    }
  };

  const getSelectedTests = () => {
    if (!selectedBookingOption || bookings.length === 0) return [];
    if (selectedBookingOption === 'all') {
      let allTests = [];
      bookings.forEach((b) => (allTests = allTests.concat(b.tests)));
      return allTests;
    } else {
      const booking = bookings.find((b) => b.booking_id === parseInt(selectedBookingOption));
      return booking ? booking.tests : [];
    }
  };

  const handleSaveAllDraft = async () => {
    const tests = getSelectedTests();
    if (!tests.length) return alert('No tests to save.');
    setSavingAll(true);
    setError('');
    setSuccess('');
    try {
      for (const test of tests) {
        await saveSingleReport(test, 'Draft');
      }
      setSuccess('All tests saved as Draft.');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError('Failed to save all reports.');
      setTimeout(() => setError(''), 3000);
    } finally {
      setSavingAll(false);
    }
  };

  // ---- Print Functions ----
  const executePrint = (tests, showLogo) => {
    if (!selectedPatient) return;
    const html = buildPrintHtml(tests, showLogo);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);
    const iframeDoc = iframe.contentWindow.document;
    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    iframe.contentWindow.onafterprint = () => document.body.removeChild(iframe);
  };

  const handlePrintSingle = (test, showLogo) => {
    executePrint([test], showLogo);
  };

  const handlePrintAll = (showLogo) => {
    const tests = getSelectedTests();
    if (!tests.length) return alert('No tests to print.');
    executePrint(tests, showLogo);
  };

  // ---- Helper: Reference Range & Highlighting ----
  const parseReferenceRange = (ref) => {
    if (!ref || typeof ref !== 'string') return null;
    const s = ref.trim();
    let match = s.match(/\b([\d.]+)\s*-\s*([\d.]+)\b/);
    if (match) {
      return { min: parseFloat(match[1]), max: parseFloat(match[2]) };
    }
    match = s.match(/^\s*([<>])\s*([\d.]+)\s*$/);
    if (match) {
      const val = parseFloat(match[2]);
      if (match[1] === '>') return { min: val, max: Infinity };
      if (match[1] === '<') return { min: -Infinity, max: val };
    }
    return null;
  };

  const getHighlightColor = (value, ref) => {
    if (value === undefined || value === null || value === '') return '';
    const num = parseFloat(value);
    if (isNaN(num)) return '';
    const range = parseReferenceRange(ref);
    if (!range) return '';
    if (num > range.max) return '#dc2626';
    if (num < range.min) return '#2563eb';
    return '';
  };

  const getTestFields = (test) => {
    const testName = typeof test === 'string' ? test : test?.test_name;
    if (test && test.parameters) {
      let params = test.parameters;
      if (typeof params === 'string') {
        try { params = JSON.parse(params); } catch (e) { params = null; }
      }
      if (Array.isArray(params) && params.length > 0) {
        return params.map((p, idx) => ({
          key: p.name ? p.name.toLowerCase().replace(/[^a-z0-9]/g, '_') : `param_${idx}`,
          label: p.name || `Parameter ${idx + 1}`,
          unit: p.unit || '',
          ref: p.reference_range || '',
          result_type: p.result_type || 'text',
        }));
      }
    }
    const templates = {
      'Basic Diabetic Profile': [
        { key: 'hba1c', label: 'Glycosylated Hemoglobin (HbA1c)', unit: '%', ref: '<6: Non Diabetic, 6-7: Good Control, 7-8: Weak Control, >8: Poor Control' },
        { key: 'avg_glucose', label: 'Average Blood Glucose', unit: 'mg/dL', ref: '70-140' },
        { key: 'cholesterol_total', label: 'Cholesterol - Total', unit: 'mg/dL', ref: 'Non Diabetic: <200, Diabetic: <170, CAD: <140' },
        { key: 'serum_creatinine', label: 'Serum Creatinine', unit: 'mg/dL', ref: '0.72-1.18' },
        { key: 'urine_sugar', label: 'Urine Sugar', unit: 'mg/dL', ref: '0.6-1.4' },
        { key: 'urine_proteins', label: 'Urine Proteins', unit: 'NIL', ref: 'NIL' },
      ],
      'Blood Report': [{ key: 'crp', label: 'C.R.P', unit: 'mg/dL', ref: '0 - 6.0 Mg/L' }],
      CRP: [{ key: 'crp', label: 'C.R.P', unit: 'mg/dL', ref: '0 - 6.0 Mg/L' }],
      'Complete Blood Counts': [
        { key: 'total_wbc', label: 'TOTAL WBC COUNT', unit: 'cells/Cum', ref: '4000 - 11000' },
        { key: 'lymphocytes', label: 'LYMPHOCYTES %', unit: '%', ref: '20 - 40' },
        { key: 'mid_cell', label: 'MID CELL POPULATION %', unit: '%', ref: '0 - 15.0' },
        { key: 'neutrophils', label: 'NEUTRO PHILS %', unit: '%', ref: '50.0 - 70.0' },
        { key: 'rbc_count', label: 'TOTAL RED BLOOD CELL COUNT', unit: 'mil/uL', ref: '3.5 - 5.5' },
        { key: 'hemoglobin', label: 'HEMOGLOBIN CONCENTRATION', unit: 'g/dL', ref: '11.0 - 15.0' },
        { key: 'hematocrit', label: 'HEMATO CRIT', unit: '%', ref: '36.0 - 48.0' },
        { key: 'mcv', label: 'MEAN CELL VOLUME', unit: 'fl', ref: '83 - 101' },
        { key: 'mch', label: 'MEAN CELL HEMOGLOBIN', unit: 'pg', ref: '27 - 32' },
        { key: 'mchc', label: 'M C H CONCENTRATION', unit: '%', ref: '31.5 - 34.5' },
        { key: 'rdw', label: 'RBC DISTRIBUTION WIDTH %', unit: '%', ref: '11.6 - 18.0' },
        { key: 'platelet_count', label: 'TOTAL PLATELET COUNT', unit: 'Laksh/cumm', ref: '1.50 - 4.50' },
        { key: 'mpv', label: 'MEAN PLATELET VOLUME', unit: 'fl', ref: '7.4 - 10.4' },
        { key: 'pdw', label: 'PLATELET DISTRIBUTION WIDTH', unit: 'fl', ref: '10.0 - 14.0' },
        { key: 'pct', label: 'PLATELET CRIT', unit: '%', ref: '0.10 - 0.28' },
        { key: 'lpcr', label: 'LARGE PLATELET CONCENTRATION RATIO', unit: '—', ref: '—' },
      ],
      Dengue: [
        { key: 'igg', label: 'IgG', unit: '', ref: '' },
        { key: 'igm', label: 'IgM', unit: '', ref: '' },
        { key: 'ns1', label: 'NS1 Ag', unit: '', ref: '' },
        { key: 'mp', label: 'MP', unit: '', ref: '' },
      ],
      Electrolytes: [
        { key: 'sodium', label: 'SERUM SODIUM', unit: 'mmol/L', ref: '135 - 145' },
        { key: 'potassium', label: 'SERUM POTASSIUM', unit: 'mmol/L', ref: '3.8 - 5.2' },
        { key: 'calcium', label: 'SERUM CALCIUM', unit: 'mg/dL', ref: '8.0 - 10.2' },
        { key: 'chloride', label: 'SERUM CHLORIDE', unit: 'mmol/L', ref: '98 - 108' },
      ],
      HbA1c: [
        { key: 'hba1c', label: 'GLYCOSYLATED HEMOGLOBIN (HbA1c)', unit: '%', ref: '4.0-6.0' },
        { key: 'avg_glucose', label: 'AVERAGE BLOOD GLUCOSE', unit: 'mg/dL', ref: '90-120' },
      ],
      Hemoglobin: [{ key: 'hemoglobin', label: 'Hemoglobin', unit: 'g/dL', ref: '13-17' }],
      Kidney: [
        { key: 'serum_creatinine', label: 'SERUM CREATININE', unit: 'mg/dL', ref: '0.6 - 1.4' },
        { key: 'blood_urea', label: 'BLOOD UREA', unit: 'mg/dL', ref: '10 - 40' },
        { key: 'bun', label: 'BLOOD UREA NITROGEN', unit: 'mg/dL', ref: '6.5 - 18.0' },
        { key: 'bun_creatinine_ratio', label: 'BUN/CREATININE RATIO', unit: 'mg/dL', ref: '7 - 25' },
        { key: 'egfr', label: 'ESTIMATED GLOMERULAR FILTRATION RATE (eGFR)', unit: 'ml/min/1.73m2', ref: '>90' },
        { key: 'uric_acid', label: 'SERUM URIC ACID', unit: 'mg/dL', ref: '3.4 - 7.0' },
        { key: 'calcium', label: 'CALCIUM', unit: 'mg/dL', ref: '8.8-10.6' },
        { key: 'potassium', label: 'POTASSIUM', unit: 'MMOL/L', ref: '3.5 - 5.1' },
        { key: 'sodium', label: 'SODIUM', unit: 'MMOL/L', ref: '136 - 146' },
      ],
      'Lipid Profile': [
        { key: 'total_cholesterol', label: 'CHOLESTEROL -TOTAL', unit: 'mg/dL', ref: 'NON DIABETIC: <200, DIABETIC: <170, CAD: <140' },
        { key: 'hdl', label: 'CHOLESTEROL-HDL', unit: 'mg/dL', ref: '>40: MALES, >50: FEMALES' },
        { key: 'non_hdl', label: 'CHOLESTEROL -NON-HDL', unit: 'mg/dL', ref: 'NON DIABETIC: <160, DIABETIC: <130, CAD: <100' },
        { key: 'ldl', label: 'CHOLESTEROL-LDL', unit: 'mg/dL', ref: 'NON DIABETIC: <130, DIABETIC: <100, CAD: <70' },
        { key: 'vldl', label: 'CHOLESTEROL-VLDL', unit: 'mg/dL', ref: '7 - 40' },
        { key: 'triglycerides', label: 'TRIGLYCERIDES (TGL)', unit: 'mg/dL', ref: '<150: NORMAL, 150-199: BORDERLINE-HIGH, 200-499: HIGH, >500: VERY HIGH' },
        { key: 'tc_hdl_ratio', label: 'TOTAL CHOLESTEROL / HDL RATIO', unit: 'mg/dL', ref: '0-4.0' },
        { key: 'ldl_hdl_ratio', label: 'LDL / HDL RATIO', unit: 'mg/dL', ref: '0-3.5' },
        { key: 'fbs', label: 'FASTING BLOOD SUGAR', unit: 'mgs%', ref: '70-110 mgs%' },
      ],
      'Liver Function Test': [
        { key: 'sgpt_modified', label: 'ASPARTATE AMINOTRANSFERASE(SGOT) (MODIFIED IFCC)', unit: 'U/L', ref: '<40' },
        { key: 'sgot_modified', label: 'ALANINE TRANSAMINASE(SGPT)', unit: 'U/L', ref: '<40' },
        { key: 'alp', label: 'ALKALINE PHOSPHATASE', unit: 'U/L', ref: '30 - 140' },
        { key: 'bilirubin_total', label: 'BILIRUBIN TOTAL', unit: 'mg/dL', ref: '0.8 - 1.3' },
        { key: 'bilirubin_direct', label: 'BILIRUBIN DIRECT', unit: 'mg/dL', ref: '0 - 0.2' },
        { key: 'bilirubin_indirect', label: 'BILIRUBIN INDIRECT', unit: 'mg/dL', ref: '0 - 0.8' },
        { key: 'total_proteins', label: 'TOTAL PROTEINS', unit: 'g/dL', ref: '6.4 - 8.3' },
        { key: 'albumin_bcg', label: 'ALBUMIN(BROMOCRESOL GREEN)', unit: 'gm/dL', ref: '3.5 - 5.0' },
        { key: 'globulin', label: 'GLOBULIN', unit: 'gm/dL', ref: '2.3 - 3.5' },
        { key: 'ag_ratio', label: 'ALBUMIN/GLOBULIN RATIO', unit: 'gm/dL', ref: '1.2-2.2' },
        { key: 'sgot', label: 'SGOT', unit: 'U/L', ref: '15.00-40.00' },
        { key: 'sgpt', label: 'SGPT', unit: 'U/L', ref: '10.00-49.00' },
      ],
      Malaria: [
        { key: 'igg', label: 'IgG', unit: '', ref: '' },
        { key: 'pf', label: 'PLASMODIUM FALCIPARUM "PF"', unit: '', ref: '' },
        { key: 'pv', label: 'PLASMODIUM VIVAX "PV"', unit: '', ref: '' },
      ],
      'Fasting Blood Sugar': [{ key: 'fbs', label: 'FASTING BLOOD SUGAR', unit: 'mgs%', ref: '70-120' }],
      'FBS,PPBS': [
        { key: 'fbs', label: 'FASTING BLOOD SUGAR', unit: 'mgS%', ref: '70-120' },
        { key: 'ppbs', label: 'POST PRANDIAL BLOOD SUGAR', unit: 'mgS%', ref: '80-140' },
      ],
      'Random Blood Sugar': [{ key: 'rbs', label: 'RANDOM BLOOD SUGAR', unit: 'mg/dL', ref: '70-140' }],
      'Serum Proteins': [
        { key: 'total_proteins', label: 'TOTAL PROTEINS', unit: 'mg/dL', ref: '6.4-8.3' },
        { key: 'albumin', label: 'ALBUMIN (BROMOCRESOL GREEN)', unit: 'mg/dL', ref: '3.5-5.0' },
        { key: 'globulin', label: 'GLOBULIN', unit: 'mg/dL', ref: '2.3-3.5' },
        { key: 'ag_ratio', label: 'ALBUMIN/GLOBULIN RATIO', unit: 'mg/dL', ref: '1.2-2.2' },
      ],
      Thyroid: [
        { key: 't3', label: 'TRIIODOTHYRONINE TOTAL (T3)', unit: 'np/ml', ref: '0.61-1.81' },
        { key: 't4', label: 'THYROXINE-TOTAL (T4)', unit: 'ug/dL', ref: '5.0 - 14.5' },
        { key: 'tsh', label: 'THYROID STIMULATING HORMONE (TSH)', unit: 'uIU/ml', ref: '0.35 - 5.1' },
      ],
      'Complete Urine Analysis': [
        { key: 'colour', label: 'Colour', unit: '', ref: 'yellow/pale yellow' },
        { key: 'appearance', label: 'Appearance', unit: '', ref: 'Clear' },
        { key: 'ph', label: 'REACTION (pH)', unit: '', ref: '5.0-8.0' },
        { key: 'specific_gravity', label: 'SPECIFIC GRAVITY', unit: '', ref: '1.003-1.030' },
        { key: 'glucose', label: 'GLUCOSE', unit: '', ref: 'NIL' },
        { key: 'protein', label: 'PROTEIN', unit: '', ref: 'NIL' },
        { key: 'ketones', label: 'KETONES', unit: '', ref: 'Nil' },
        { key: 'blood_in_urine', label: 'BLOOD IN URINE', unit: '', ref: 'NEGATIVE' },
        { key: 'bile_salts', label: 'BILE SALTS', unit: '', ref: 'NEGATIVE' },
        { key: 'bile_pigments', label: 'BILE PIGMENTS', unit: '', ref: 'NEGATIVE' },
        { key: 'urobilinogen', label: 'UROBILINOGEN', unit: '', ref: 'Nil' },
      ],
      'Widal Test': [
        { key: 'typhi_o', label: 'SALMONELLA TYPHI "O"', unit: '', ref: '1:40 DILL' },
        { key: 'typhi_h', label: 'SALMONELLA TYPHI "H"', unit: '', ref: '1:40 DILL' },
        { key: 'paratyphi_ah', label: 'SALMONELLA PARATYPHI "AH"', unit: '', ref: '1:20 DILL' },
        { key: 'paratyphi_bh', label: 'SALMONELLA PARATYPHI "BH"', unit: '', ref: '1:20 DILL' },
      ],
      AEC: [{ key: 'aec', label: 'AEC', unit: '', ref: '0-440' }],
      'Viral Markers': [
        { key: 'hiv', label: 'HIV', unit: '', ref: 'Negative' },
        { key: 'hbsag', label: 'HBSAG', unit: '', ref: 'Negative' },
        { key: 'hcv', label: 'HCV Hepatitise-C Virus', unit: '', ref: 'Negative' },
      ],
      'Blood Group': [
        { key: 'blood_group', label: 'Blood Group', unit: '', ref: '' },
        { key: 'rh_typing', label: 'Rh Typing', unit: '', ref: '' },
      ],
    };
    return templates[testName] || [{ key: 'result', label: 'Result', unit: '', ref: '' }];
  };

  const escapeHtml = (val) =>
    String(val ?? '').replace(/[&<>"']/g, (c) => {
      const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return map[c];
    });

  const buildPrintHtml = (tests, showLogo) => {
    const headerSrc = `${window.location.origin}/header.png`;
    const signatureSrc = `${window.location.origin}/signature.jpeg`;
    
    const pages = tests.map((test) => {
      const allFields = getTestFields(test);
      
      // FIX: Only include fields that actually have a value entered in the results state
      const filledFields = allFields.filter((f) => {
        const val = results[test.id]?.[f.key];
        return val !== undefined && val !== null && String(val).trim() !== '';
      });

      // If absolutely NO values are entered for this test, fallback to all fields
      // (or you could skip the page entirely. I'll fallback to all to prevent a blank page)
      const displayFields = filledFields.length > 0 ? filledFields : allFields;

      const isMalariaOrDengue = test.test_name === 'Malaria' || test.test_name === 'Dengue';
      
      const rows = displayFields.map((f) => {
        const value = results[test.id]?.[f.key] || '';
        const color = getHighlightColor(value, f.ref);
        const styleAttr = color ? ` style="color: ${color} !important; font-weight: bold;"` : '';
        if (isMalariaOrDengue) {
          return `<tr><td>${escapeHtml(f.label)}</td><td${styleAttr}>${escapeHtml(value)}</td></tr>`;
        } else {
          return `<tr><td>${escapeHtml(f.label)}</td><td${styleAttr}>${escapeHtml(value)}</td><td>${escapeHtml(f.unit)}</td><td>${escapeHtml(f.ref)}</td></tr>`;
        }
      }).join('');

      let headerRow = isMalariaOrDengue 
        ? `<tr><th>Investigation</th><th>Result</th></tr>` 
        : `<tr><th>Investigation</th><th>Result</th><th>Units</th><th>Reference Range</th></tr>`;

      const headerHtml = showLogo 
        ? `<div class="print-header"><img src="${headerSrc}" alt="CareDx Lab Report Header" /></div>` 
        : `<div style="height: 40mm; width: 100%;"></div>`;

      let tableFontSize = '18px';
      let cellPadding = '8px 12px';
      let lineHeight = '1.5';
      let headingSize = '22px';
      let headingMargin = '15px';

      if (displayFields.length > 20) {
        tableFontSize = '12px';
        cellPadding = '3px 6px';
        lineHeight = '1.1';
        headingSize = '16px';
        headingMargin = '4px';
      } else if (displayFields.length > 8) {
        tableFontSize = '17px'; 
        cellPadding = '6px 10px'; 
        lineHeight = '1.3';
        headingSize = '22px';
        headingMargin = '12px';
      }

      return `
        <section class="print-page" style="font-size: ${tableFontSize}; line-height: ${lineHeight};">
          ${headerHtml}
          <div class="page-content">
            <div class="print-patient-info">
              <p><strong>Patient:</strong> ${escapeHtml(selectedPatient.first_name)} ${escapeHtml(selectedPatient.last_name)}</p>
              <p><strong>Age / Gender:</strong> ${escapeHtml(selectedPatient.age)} / ${escapeHtml(selectedPatient.gender)}</p>
              <p><strong>Contact:</strong> ${escapeHtml(selectedPatient.mobile)}</p>
              <p><strong>City:</strong> ${escapeHtml(selectedPatient.city || 'N/A')}</p>
              <p><strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
            </div>
            <div class="print-test-section">
              <h4 style="font-size: ${headingSize}; margin-bottom: ${headingMargin};">${escapeHtml(test.test_name)}</h4>
              <table class="print-results-table">
                <thead>${headerRow}</thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
            <div class="print-footer">
              <div class="signature-area">
                <img src="${signatureSrc}" alt="Signature" style="max-width: 200px; height: auto; display: block; margin-left: auto; margin-bottom: 4px;" />
                <p><strong>Signature:</strong> Dr. Kishore Babu M</p>
                <p>MSC. PHD (Biotechnology)</p>
              </div>
            </div>
          </div>
        </section>
      `;
    }).join('');

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Lab Report - ${escapeHtml(selectedPatient.first_name)} ${escapeHtml(selectedPatient.last_name)}</title>
<style>
  @page { size: A4 portrait; margin: 0 !important; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: white; font-family: 'Segoe UI', Roboto, Arial, sans-serif; color: #1e293b; width: 100%; -webkit-print-color-adjust: exact; }
  
  .print-page { max-width: 100%; width: 100%; margin: 0 auto; background: white; padding: 0 !important; page-break-after: always; break-after: page; break-inside: avoid; page-break-inside: avoid; display: flex; flex-direction: column; height: 297mm; overflow: hidden; }
  .print-page:last-child { page-break-after: auto; break-after: auto; }
  .print-header { width: 100%; margin: 0 !important; padding: 0 !important; display: block; flex-shrink: 0; }
  .print-header img { width: 100% !important; max-width: 100% !important; height: auto !important; display: block !important; margin: 0 !important; padding: 0 !important; }
  
  .page-content { padding: 5mm 15mm 30mm 15mm !important; display: flex; flex-direction: column; flex-grow: 1; }
  
  .print-patient-info { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 20px; font-size: 16px; margin-bottom: 15px !important; padding-bottom: 10px !important; border-bottom: 1px dashed #cbd5e1; flex-shrink: 0; }
  .print-patient-info p { margin: 2px 0 !important; }
  .print-patient-info strong { color: #0f172a; }
  
  .print-test-section { margin-bottom: 10px !important; flex-shrink: 0; }
  .print-test-section h4 { color: #0f172a; border-left: 4px solid #3b82f6; padding-left: 10px !important; }
  
  .print-results-table { width: 100%; border-collapse: collapse; margin-bottom: 10px !important; }
  .print-results-table th { background: #f1f5f9; color: #0f172a; font-weight: 600; text-align: left; border: 1px solid #e2e8f0; padding: inherit; }
  .print-results-table td { border: 1px solid #e2e8f0; vertical-align: top; padding: inherit; }
  
  .print-results-table tr:nth-child(even) td { background: #fafbfc; }
  
  .print-footer { margin-top: auto !important; padding-top: 20px !important; display: flex; justify-content: flex-end; flex-shrink: 0; }
  .signature-area { text-align: right; font-size: 16px; }
  .signature-area p { margin: 2px 0 !important; }
  .signature-area strong { color: #0f172a; }
  
  @media print { body { background: white; } .print-page { box-shadow: none; } }
  @media (max-width: 600px) { .print-patient-info { grid-template-columns: 1fr; gap: 4px; } }
</style>
</head>
<body>
${pages}
</body>
</html>`;
  };

  const selectedTests = getSelectedTests();
  const hasTests = selectedTests && selectedTests.length > 0;

  return (
    <div className="reporting-container">
      <div className="reporting-header">
        <h2>📄 Reporting</h2>
        <p>Search patient, select a booking, enter test results, and generate printable reports.</p>
      </div>

      {/* Date Filter Section */}
      <section className="date-filter-section" style={{ marginBottom: '1.5rem', padding: '1rem', background: '#f9fafb', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
        <label className="section-label" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600 }}>📅 Patient Registration Date</label>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              style={{
                padding: '0.4rem 0.8rem',
                border: `1px solid ${datePreset === p.key ? '#2563eb' : '#d1d5db'}`,
                background: datePreset === p.key ? '#2563eb' : '#fff',
                color: datePreset === p.key ? '#fff' : '#374151',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.9rem',
              }}
              onClick={() => setDatePreset(p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {datePreset === 'custom' && (
          <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.85rem' }}>
              Start
              <input
                type="date"
                value={customStart}
                max={customEnd || undefined}
                onChange={(e) => setCustomStart(e.target.value)}
                style={{ padding: '0.4rem', border: '1px solid #d1d5db', borderRadius: '4px' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.85rem' }}>
              End
              <input
                type="date"
                value={customEnd}
                min={customStart || undefined}
                onChange={(e) => setCustomEnd(e.target.value)}
                style={{ padding: '0.4rem', border: '1px solid #d1d5db', borderRadius: '4px' }}
              />
            </label>
          </div>
        )}

        {dateRange.start && dateRange.end && (
          <div style={{ fontSize: '0.85rem', color: '#6b7280', marginTop: '0.5rem' }}>
            Showing patients registered between <strong>{dateRange.start}</strong> and <strong>{dateRange.end}</strong>
          </div>
        )}
      </section>

      {/* Patient Selection */}
      <section className="patient-section">
        <label className="section-label">👤 Patient</label>
        {selectedPatient ? (
          <div className="selected-patient">
            <span>
              <strong>{selectedPatient.first_name} {selectedPatient.last_name}</strong>
              <span className="patient-meta">
                (ID: {selectedPatient.patient_id} | {selectedPatient.mobile})
              </span>
            </span>
            <button className="clear-btn" onClick={handleClearPatient}>✕</button>
          </div>
        ) : (
          <div className="search-container">
            <input
              type="text"
              placeholder="Search patient by name, ID, or mobile..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
            {isSearching && <span className="search-spinner">⏳</span>}

            {searchResults.length > 0 && (
              <ul className="search-results">
                {searchResults.map((p) => (
                  <li key={p.id} onClick={() => handlePatientSelect(p)}>
                    <div className="patient-row-main">
                      <strong>
                        {p.first_name} {p.last_name}
                      </strong>
                      <span className="patient-row-id">({p.patient_id})</span>
                    </div>
                    <div className="patient-row-meta">
                      📱 {p.mobile || '—'}
                      {'  •  '}
                      🎂 {p.age != null ? `${p.age}y` : '—'}
                      {' / '}
                      {p.gender || '—'}
                      {'  •  '}
                      📅 Reg: {formatDate(p.created_at)}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {!isSearching && searchResults.length === 0 && (
              <div className="no-results">
                No patients registered in the selected date range
                {searchQuery ? ' matching your search' : ''}.
              </div>
            )}
          </div>
        )}
      </section>

      {/* Booking Selection */}
      {selectedPatient && bookings.length > 0 && (
        <section className="booking-select-section">
          <label className="section-label">📋 Select Booking</label>
          <div className="booking-select-group">
            <select
              value={selectedBookingOption}
              onChange={(e) => {
                setSelectedBookingOption(e.target.value);
                const init = {};
                let allTests = [];
                if (e.target.value === 'all') {
                  bookings.forEach((b) => (allTests = allTests.concat(b.tests)));
                } else {
                  const booking = bookings.find((b) => b.booking_id === parseInt(e.target.value));
                  if (booking) allTests = booking.tests;
                }
                allTests.forEach((t) => {
                  init[t.id] = {};
                  const fields = getTestFields(t);
                  fields.forEach((f) => {
                    const report = reportsMap[t.id];
                    if (report && report.result_data && report.result_data[f.key] !== undefined) {
                      init[t.id][f.key] = report.result_data[f.key];
                    } else {
                      init[t.id][f.key] = '';
                    }
                  });
                  init[t.id].notes = reportsMap[t.id]?.result_data?.notes || '';
                });
                setResults(init);
              }}
              className="booking-select"
            >
              <option value="">-- Choose --</option>
              <option value="all">📌 Combine All</option>
              {bookings.map((b) => (
                <option key={b.booking_id} value={b.booking_id}>
                  # {b.booking_id} ({b.status}) - {new Date(b.booking_date).toLocaleDateString()}
                </option>
              ))}
            </select>
          </div>
        </section>
      )}

      {/* Tests & Results Entry */}
      {selectedPatient && (
        <section className="tests-section">
          {loading ? (
            <p>Loading bookings...</p>
          ) : error ? (
            <div className="reporting-error">{error}</div>
          ) : hasTests ? (
            <>
              <h3>
                {selectedBookingOption === 'all' ? 'All Tests (Combined)' : `Tests for Booking #${selectedBookingOption}`}
              </h3>
              {selectedTests.map((test) => {
                const fields = getTestFields(test);
                const isMalariaOrDengue = test.test_name === 'Malaria' || test.test_name === 'Dengue';
                const report = reportsMap[test.id];
                const hasReport = !!report;
                const isEditing = editingState[test.id] ?? !hasReport;
                const reportStatus = report?.status || 'Not Started';
                const statusClass = hasReport ? `status-${reportStatus.toLowerCase()}` : 'status-draft';

                return (
                  <div key={test.id} className="test-entry" style={{ marginBottom: '2rem' }}>
                    <div className="test-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <h4 style={{ margin: 0 }}>{test.test_name}</h4>
                      <div className="test-status">
                        <span className={`status-badge ${statusClass}`}>{reportStatus}</span>
                      </div>
                    </div>

                    <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: '8px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', textAlign: 'left' }}>
                        <thead style={{ background: '#f9fafb', borderBottom: '2px solid #e5e7eb' }}>
                          <tr>
                            <th style={{ padding: '10px 12px', width: '35%' }}>Parameters</th>
                            <th style={{ padding: '10px 12px', width: '25%' }}>Values</th>
                            {!isMalariaOrDengue && (
                              <>
                                <th style={{ padding: '10px 12px', width: '15%' }}>Units</th>
                                <th style={{ padding: '10px 12px', width: '25%' }}>Reference Range</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {fields.map((field) => {
                            const value = results[test.id]?.[field.key] || '';
                            const color = getHighlightColor(value, field.ref);
                            return (
                              <tr key={field.key} style={{ borderBottom: '1px solid #e5e7eb' }}>
                                <td style={{ padding: '8px 12px', fontWeight: 500 }}>{field.label}</td>
                                <td style={{ padding: '8px 12px' }}>
                                  <input
                                    type="text"
                                    value={value}
                                    onChange={(e) => handleResultChange(test.id, field.key, e.target.value)}
                                    placeholder="Enter value"
                                    style={{
                                      width: '100%',
                                      padding: '6px 10px',
                                      border: '1px solid #d1d5db',
                                      borderRadius: '4px',
                                      color: color || 'inherit',
                                      fontWeight: color ? 'bold' : 'normal',
                                      backgroundColor: isEditing ? '#fff' : '#f3f4f6',
                                      cursor: isEditing ? 'text' : 'not-allowed',
                                    }}
                                    disabled={!isEditing}
                                  />
                                </td>
                                {!isMalariaOrDengue && (
                                  <>
                                    <td style={{ padding: '8px 12px', color: '#4b5563' }}>{field.unit || '—'}</td>
                                    <td style={{ padding: '8px 12px', color: '#6b7280' }}>{field.ref || '—'}</td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="test-actions" style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {hasReport && (
                        <>
                          <button className="action-btn download-btn" onClick={() => handlePrintSingle(test, true)}>
                            📄 Print with Logo
                          </button>
                          <button className="action-btn download-btn" style={{ background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db' }} onClick={() => handlePrintSingle(test, false)}>
                            📄 Print without Logo
                          </button>
                        </>
                      )}
                      {isEditing ? (
                        <>
                          <button className="action-btn draft-btn" onClick={() => saveSingleReport(test, 'Draft')}>
                            💾 Save Draft
                          </button>
                          <button className="action-btn submit-btn" onClick={() => saveSingleReport(test, 'Pending')}>
                            📤 Submit
                          </button>
                        </>
                      ) : (
                        <button className="action-btn edit-btn" onClick={() => toggleEdit(test.id)}>
                          ✏️ Edit
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="global-actions" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button onClick={handleSaveAllDraft} disabled={savingAll} className="action-btn draft-btn">
                  {savingAll ? 'Saving...' : '💾 Save All Draft'}
                </button>
                <button onClick={() => handlePrintAll(true)} className="action-btn print-btn">
                  📄 Download All (With Logo)
                </button>
                <button onClick={() => handlePrintAll(false)} className="action-btn print-btn" style={{ background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db' }}>
                  📄 Download All (No Logo)
                </button>
              </div>

              {success && <div className="reporting-success">{success}</div>}
              {error && <div className="reporting-error">{error}</div>}
            </>
          ) : (
            <p>No tests found for this patient. Please book tests first.</p>
          )}
        </section>
      )}
    </div>
  );
};

export default Reporting;