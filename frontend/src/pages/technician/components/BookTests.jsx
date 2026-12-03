import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  getTests,
  createBooking,
  updateBookingTests,
  searchPatientsAsTechnician,
  getAllPatientBookings,
} from '../../../api/technician';
import './BookTests.css';

const dedupeArray = (arr) => Array.from(new Set(arr));

// ---------- Date helpers ----------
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

// Convert created_at to a plain local YYYY-MM-DD regardless of ISO offset
const toLocalYMD = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return toYMD(d);
};

const BookTests = ({ onBookingComplete }) => {
  const [searchParams] = useSearchParams();
  const urlPatientId = searchParams.get('patient') || '';

  // ---- Date filter ----
  const [datePreset, setDatePreset] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // ---- Patients ----
  const [searchQuery, setSearchQuery] = useState('');
  const [patients, setPatients] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);

  // ---- Tests ----
  const [allTests, setAllTests] = useState([]);
  const [selectedTestIds, setSelectedTestIds] = useState([]);
  const [discounts, setDiscounts] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // ---- Existing booking ----
  const [existingBookingTestIds, setExistingBookingTestIds] = useState([]);
  const [editingBookingId, setEditingBookingId] = useState(null);

  const dateRange = useMemo(
    () => computeRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  // ---- Load tests ----
  useEffect(() => {
    getTests()
      .then((res) => {
        const tests = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        setAllTests(tests);
      })
      .catch((err) => {
        console.error('Failed to load tests:', err);
        setError('Could not load test list.');
      });
  }, []);

  // ---- Fetch patients ----
  const fetchPatients = useCallback(async () => {
    if (datePreset === 'custom' && (!customStart || !customEnd)) {
      setPatients([]);
      return;
    }
    setIsSearching(true);
    try {
      const results = await searchPatientsAsTechnician(
        searchQuery.trim(),
        dateRange.start,
        dateRange.end
      );
      const list = Array.isArray(results) ? results : results?.data || [];

      // FRONTEND SAFETY NET: filter by created_at YYYY-MM-DD regardless of backend
      const start = dateRange.start;
      const end = dateRange.end;
      const filtered = list.filter((p) => {
        const pDate = toLocalYMD(p.created_at);
        if (!pDate) return false;
        if (start && pDate < start) return false;
        if (end && pDate > end) return false;
        return true;
      });

      // Debug log — see exactly what arrived vs. what we kept
      // eslint-disable-next-line no-console
      console.log(
        `[BookTests] /patients?start_date=${start}&end_date=${end} → ` +
        `${list.length} from API, ${filtered.length} after client filter`,
        list.map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, reg: toLocalYMD(p.created_at) }))
      );

      setPatients(filtered);
    } catch (err) {
      console.error('Patient search failed:', err);
      setPatients([]);
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery, datePreset, customStart, customEnd, dateRange.start, dateRange.end]);

  // Debounce: 0ms for date-preset clicks, 300ms while typing a search
  useEffect(() => {
    const delay = searchQuery.trim() ? 300 : 0;
    const t = setTimeout(fetchPatients, delay);
    return () => clearTimeout(t);
  }, [fetchPatients, searchQuery]);

  // ---- Existing bookings for a patient ----
  const fetchExistingBookings = async (patientId) => {
    try {
      const res = await getAllPatientBookings(patientId);
      const bookings = res?.data?.bookings || res?.bookings || [];
      const testIds = [];
      let latestBookingId = null;
      bookings.forEach((booking) => {
        (booking.tests || []).forEach((test) => {
          if (test.test_id) testIds.push(test.test_id);
        });
        if (!latestBookingId) latestBookingId = booking.booking_id;
      });
      const uniqueTestIds = dedupeArray(testIds);
      setExistingBookingTestIds(uniqueTestIds);
      setSelectedTestIds(uniqueTestIds);
      setEditingBookingId(latestBookingId || null);
      setDiscounts({});
      return { uniqueTestIds, latestBookingId };
    } catch (err) {
      console.error('Failed to fetch existing bookings:', err);
      return { uniqueTestIds: [], latestBookingId: null };
    }
  };

  // ---- Pre-select from URL ----
  useEffect(() => {
    if (!urlPatientId) return;
    searchPatientsAsTechnician(urlPatientId)
      .then((results) => {
        const list = Array.isArray(results) ? results : results?.data || [];
        if (list.length > 0) {
          const patient = list[0];
          setSelectedPatient(patient);
          fetchExistingBookings(patient.id);
        } else {
          setSelectedPatient({
            id: parseInt(urlPatientId, 10),
            first_name: 'Selected',
            last_name: 'Patient',
          });
        }
      })
      .catch(() => {
        setSelectedPatient({
          id: parseInt(urlPatientId, 10),
          first_name: 'Selected',
          last_name: 'Patient',
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlPatientId]);

  // ---- Handlers ----
  const handlePatientSelect = async (patient) => {
    setSelectedPatient(patient);
    setSearchQuery('');
    setDiscounts({});
    await fetchExistingBookings(patient.id);
  };

  const handleClearPatient = () => {
    setSelectedPatient(null);
    setSearchQuery('');
    setSelectedTestIds([]);
    setExistingBookingTestIds([]);
    setEditingBookingId(null);
    setDiscounts({});
  };

  const toggleTestSelection = (testId) => {
    setSelectedTestIds((prev) => {
      const next = prev.includes(testId)
        ? prev.filter((id) => id !== testId)
        : [...prev, testId];
      return dedupeArray(next);
    });
    if (selectedTestIds.includes(testId)) {
      const copy = { ...discounts };
      delete copy[testId];
      setDiscounts(copy);
    }
  };

  const handleDiscountChange = (testId, value) => {
    const num = parseFloat(value) || 0;
    setDiscounts({ ...discounts, [testId]: num });
  };

  const arraysEqual = (a, b) => {
    if (a.length !== b.length) return false;
    const sa = [...a].sort();
    const sb = [...b].sort();
    return sa.every((v, i) => v === sb[i]);
  };

  const handleSubmit = async () => {
    if (!selectedPatient) {
      alert('Please select a patient first.');
      return;
    }
    if (selectedTestIds.length === 0) {
      alert('Please select at least one test.');
      return;
    }
    if (editingBookingId && arraysEqual(selectedTestIds, existingBookingTestIds)) {
      alert('No changes to save.');
      return;
    }

    const payload = {
      tests: selectedTestIds.map((id) => ({
        test_id: id,
        discount: discounts[id] || 0,
      })),
      payment_mode: 'Cash',
      paid_amount: 0,
    };

    setLoading(true);
    setError('');
    try {
      let message;
      if (editingBookingId) {
        await updateBookingTests(editingBookingId, payload);
        message = `✅ Booking #${editingBookingId} updated!`;
      } else {
        const createPayload = { patient_id: selectedPatient.id, ...payload };
        const res = await createBooking(createPayload);
        const newId = res?.data?.booking_id ?? res?.booking_id;
        message = `✅ New booking created! ID: ${newId ?? ''}`;
        if (newId) setEditingBookingId(newId);
      }
      alert(message);
      if (onBookingComplete) onBookingComplete();
      await fetchExistingBookings(selectedPatient.id);
    } catch (err) {
      console.error('Submit error:', err);
      const msg = err?.response?.data?.message || 'Action failed. Please try again.';
      setError(msg);
      alert(msg);
    } finally {
      setLoading(false);
    }
  };

  // ---- Helpers ----
  const getTest = (id) => allTests.find((t) => t.id === id);
  const getTestName = (id) => getTest(id)?.test_name || 'Unknown';
  const getTestRate = (id) => getTest(id)?.rate || 0;

  const total = selectedTestIds.reduce((sum, id) => {
    const rate = getTestRate(id);
    const disc = discounts[id] || 0;
    return sum + (rate - disc);
  }, 0);

  const allSelectedAreBooked =
    selectedTestIds.length > 0 &&
    selectedTestIds.every((id) => existingBookingTestIds.includes(id));
  const someSelectedAreBooked = selectedTestIds.some((id) =>
    existingBookingTestIds.includes(id)
  );

  let buttonLabel = '📌 Book Tests';
  let buttonDisabled = loading || !selectedPatient;
  if (editingBookingId) {
    const changed = !arraysEqual(selectedTestIds, existingBookingTestIds);
    if (changed && selectedTestIds.length > 0) {
      buttonLabel = '🔄 Update Book Tests';
      buttonDisabled = false;
    } else if (!changed) {
      buttonLabel = '✅ No Changes';
      buttonDisabled = true;
    }
  }

  return (
    <div className="book-tests-container">
      <div className="book-tests-header">
        <h2>📋 Book Tests</h2>
        <p>
          Select a registration date, search for a patient, and choose the
          required laboratory tests.
        </p>
      </div>

      {/* --- Date filter --- */}
      <section className="date-filter-section">
        <label className="section-label">📅 Patient Registration Date</label>
        <div className="date-preset-group">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              className={`date-preset-btn ${datePreset === p.key ? 'active' : ''}`}
              onClick={() => setDatePreset(p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {datePreset === 'custom' && (
          <div className="custom-range">
            <label>
              Start
              <input
                type="date"
                value={customStart}
                max={customEnd || undefined}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </label>
            <label>
              End
              <input
                type="date"
                value={customEnd}
                min={customStart || undefined}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </label>
          </div>
        )}

        {dateRange.start && dateRange.end && (
          <div className="date-range-hint">
            Showing patients registered between{' '}
            <strong>{dateRange.start}</strong> and <strong>{dateRange.end}</strong>
          </div>
        )}
      </section>

      {/* --- Patient --- */}
      <section className="patient-section">
        <label className="section-label">👤 Patient</label>

        {selectedPatient ? (
          <div className="selected-patient">
            <span>
              <strong>
                {selectedPatient.first_name} {selectedPatient.last_name}
              </strong>
              <span className="patient-meta">
                (ID: {selectedPatient.patient_id} | {selectedPatient.mobile}
                {selectedPatient.age != null ? ` | ${selectedPatient.age}y` : ''}
                {selectedPatient.gender ? ` / ${selectedPatient.gender}` : ''}
                {selectedPatient.created_at
                  ? ` | Reg: ${formatDate(selectedPatient.created_at)}`
                  : ''}
                )
              </span>
              {existingBookingTestIds.length > 0 && (
                <span className="existing-booking-badge">
                  ✅ {existingBookingTestIds.length} test(s) already booked
                </span>
              )}
            </span>
            <button className="clear-patient-btn" onClick={handleClearPatient}>
              ✕
            </button>
          </div>
        ) : (
          <div className="search-container">
            <input
              type="text"
              placeholder="Search by name, patient ID, or mobile..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="patient-search-input"
            />
            {isSearching && <span className="search-spinner">⏳</span>}

            {patients.length > 0 && (
              <ul className="search-results">
                {patients.map((p) => (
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

            {!isSearching && patients.length === 0 && (
              <div className="no-results">
                No patients registered in the selected date range
                {searchQuery ? ' matching your search' : ''}.
              </div>
            )}
          </div>
        )}
      </section>

      {/* --- Tests (only after patient selected) --- */}
      {selectedPatient && (
        <section className="tests-section">
          <label className="section-label">🧪 Select Laboratory Tests</label>
          {allTests.length === 0 ? (
            <p className="no-tests">
              No tests available. Please add tests in the database.
            </p>
          ) : (
            <div className="tests-grid">
              {allTests.map((test) => {
                const isSelected = selectedTestIds.includes(test.id);
                const isAlreadyBooked = existingBookingTestIds.includes(test.id);
                return (
                  <label
                    key={test.id}
                    className={`test-checkbox ${isSelected ? 'selected' : ''} ${
                      isAlreadyBooked ? 'already-booked' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleTestSelection(test.id)}
                    />
                    <span className="test-name">{test.test_name}</span>
                    <span className="test-rate">₹{test.rate}</span>
                    {isAlreadyBooked && (
                      <span className="booked-badge">✓ Booked</span>
                    )}
                    {isSelected && !isAlreadyBooked && (
                      <span className="selected-badge">✓ Selected</span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* --- Summary --- */}
      {selectedPatient && selectedTestIds.length > 0 && (
        <section className="summary-section">
          <h3>Selected Tests Summary</h3>

          <div className="summary-stats">
            <span>
              🧾 Tests selected: <strong>{selectedTestIds.length}</strong>
            </span>
            <span>
              💰 Grand Total: <strong>₹{total.toFixed(2)}</strong>
            </span>
          </div>

          <div className="summary-table-wrapper">
            <table className="selected-tests-table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>Rate (₹)</th>
                  <th>Discount (₹)</th>
                  <th>Final (₹)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {selectedTestIds.map((id) => {
                  const rate = getTestRate(id);
                  const disc = discounts[id] || 0;
                  const final = rate - disc;
                  const isAlreadyBooked = existingBookingTestIds.includes(id);
                  return (
                    <tr
                      key={id}
                      className={isAlreadyBooked ? 'already-booked-row' : ''}
                    >
                      <td>
                        {getTestName(id)}{' '}
                        {isAlreadyBooked && (
                          <span className="booked-badge-small">✓ Booked</span>
                        )}
                      </td>
                      <td>{rate}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={rate}
                          value={disc}
                          onChange={(e) =>
                            handleDiscountChange(id, e.target.value)
                          }
                          className="discount-input"
                        />
                      </td>
                      <td>{final}</td>
                      <td>
                        <button
                          className="remove-test-btn"
                          onClick={() => toggleTestSelection(id)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan="3" style={{ textAlign: 'right' }}>
                    <strong>Grand Total:</strong>
                  </td>
                  <td>
                    <strong>₹{total.toFixed(2)}</strong>
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          {someSelectedAreBooked && (
            <div className="info-message">
              {allSelectedAreBooked ? (
                <span className="info-booked">
                  ✅ All selected tests are already booked for this patient.
                </span>
              ) : (
                <span className="info-mixed">
                  ℹ️ Some of the selected tests are already booked. New tests
                  will be added.
                </span>
              )}
            </div>
          )}

          <button
            className="book-btn"
            onClick={handleSubmit}
            disabled={buttonDisabled}
          >
            {loading ? 'Processing...' : buttonLabel}
          </button>
          {error && <div className="book-error">{error}</div>}
        </section>
      )}
    </div>
  );
};

export default BookTests;