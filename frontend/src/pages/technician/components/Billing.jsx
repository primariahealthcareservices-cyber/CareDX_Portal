import React, { useState, useEffect, useMemo } from 'react';
import { searchPatientsAsTechnician, getAllPatientBookings, payBooking } from '../../../api/technician';
import './Billing.css';

// ─── Constants for invoice ──────────────────────────────────────
const headerSrc = `${window.location.origin}/header.png`;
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

const escapeHtml = (val) =>
  String(val ?? '').replace(/[&<>"']/g, (c) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[c];
  });

const Billing = () => {
  // ---- Date Filter State ----
  const [datePreset, setDatePreset] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // ---- Patient ----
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

  // ---- Payment ----
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');

  // ---- Invoice modal ----
  const [showInvoice, setShowInvoice] = useState(false);
  const [invoiceData, setInvoiceData] = useState(null);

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

  // ---- Select patient → fetch bookings ----
  const handlePatientSelect = async (patient) => {
    setSelectedPatient(patient);
    setSearchQuery('');
    setSearchResults([]);
    setBookings([]);
    setSelectedBookingOption('');
    setError('');
    setSuccess('');
    setPaidAmount('');
    setLoading(true);

    try {
      const res = await getAllPatientBookings(patient.id);
      const data = res.data;
      if (data.bookings && data.bookings.length > 0) {
        setBookings(data.bookings);
        setSelectedBookingOption('all');
      } else {
        setError('No bookings found for this patient.');
      }
    } catch (err) {
      setError('Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = () => {
    if (selectedPatient) {
      handlePatientSelect(selectedPatient);
    }
  };

  const handleClearPatient = () => {
    setSelectedPatient(null);
    setSearchQuery('');
    setBookings([]);
    setSelectedBookingOption('');
    setPaidAmount('');
    setPaymentMode('Cash');
    setError('');
    setSuccess('');
    setShowInvoice(false);
    setInvoiceData(null);
  };

  const buildInvoiceDataFromBooking = (booking) => {
    return {
      invoiceNo: `INV-${booking.booking_id}-${Date.now()}`,
      date: new Date(),
      patient: selectedPatient,
      bookings: [booking],
      totalDue: booking.total_amount || 0,
      paidAmount: booking.paid_amount || 0,
      balance: booking.balance || 0,
      paymentMode: booking.payment_mode || 'Cash',
    };
  };

  // ---- Submit payment ----
  const handleSubmit = async () => {
    if (!selectedBookingOption) {
      alert('Please select a booking or "All".');
      return;
    }

    const paid = parseFloat(paidAmount) || 0;
    if (paid <= 0) {
      alert('Paid amount must be greater than zero.');
      return;
    }

    let targetBookingIds = [];
    if (selectedBookingOption === 'all') {
      targetBookingIds = bookings.map(b => b.booking_id);
    } else {
      const booking = bookings.find(b => b.booking_id === parseInt(selectedBookingOption));
      if (!booking) {
        alert('Selected booking not found.');
        return;
      }
      targetBookingIds = [booking.booking_id];
    }

    const targetBookings = bookings.filter(b => targetBookingIds.includes(b.booking_id));
    const totalDue = targetBookings.reduce((sum, b) => sum + (b.total_amount || 0), 0);
    if (paid > totalDue) {
      alert(`Total due is ₹${totalDue.toFixed(2)}. You cannot pay more than that.`);
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      let remaining = paid;
      for (const booking of targetBookings) {
        if (remaining <= 0) break;
        const bookingTotal = booking.total_amount || 0;
        const payThis = Math.min(remaining, bookingTotal);
        if (payThis > 0) {
          await payBooking(booking.booking_id, payThis, paymentMode);
          remaining -= payThis;
        }
      }

      const freshResponse = await getAllPatientBookings(selectedPatient.id);
      const freshData = freshResponse.data;
      const freshBookings = freshData.bookings || [];

      setBookings(freshBookings);

      const selectedFreshBookings = freshBookings.filter(b =>
        targetBookingIds.includes(b.booking_id)
      );

      const totalDueFresh = selectedFreshBookings.reduce((sum, b) => sum + (b.total_amount || 0), 0);
      const paidFresh = selectedFreshBookings.reduce((sum, b) => sum + (b.paid_amount || 0), 0);
      const balanceFresh = totalDueFresh - paidFresh;

      const invoiceDataToShow = {
        invoiceNo: `INV-${selectedPatient.id}-${Date.now()}`,
        date: new Date(),
        patient: selectedPatient,
        bookings: selectedFreshBookings,
        totalDue: totalDueFresh,
        paidAmount: paidFresh,
        balance: balanceFresh,
        paymentMode: paymentMode,
      };

      setInvoiceData(invoiceDataToShow);
      setShowInvoice(true);

      setPaidAmount('');
      setSuccess('✅ Payment recorded successfully.');
    } catch (err) {
      setError('Payment failed. Please try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadInvoice = (booking) => {
    const data = buildInvoiceDataFromBooking(booking);
    setInvoiceData(data);
    setShowInvoice(true);
  };

  const buildInvoiceHtml = (data) => {
    const { invoiceNo, date, patient, bookings, totalDue, paidAmount, balance, paymentMode } = data;

    const rows = bookings
      .flatMap((b) =>
        b.tests.map(
          (t) => `
            <tr>
              <td>${escapeHtml(t.test_name)}</td>
              <td>#${b.booking_id}</td>
              <td>${Number(t.rate).toFixed(2)}</td>
              <td>${Number(t.discount).toFixed(2)}</td>
              <td>${Number(t.final_price).toFixed(2)}</td>
            </tr>`
        )
      )
      .join('');

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Invoice ${escapeHtml(invoiceNo)}</title>
<style>
  @page { size: A4 portrait; margin: 15mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; color: #1e293b; line-height: 1.5; }
  .print-header { width: 100%; height: 120px; margin-bottom: 20px; display: flex; align-items: center; justify-content: center; }
  .print-header img { width: 100%; height: 100%; object-fit: contain; }
  .invoice-title { text-align: center; font-size: 22px; margin-bottom: 16px; color: #0f172a; }
  .invoice-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; font-size: 15px; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px dashed #cbd5e1; }
  .invoice-meta strong { color: #0f172a; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 16px; }
  th { background: #f1f5f9; text-align: left; padding: 8px; border: 1px solid #e2e8f0; }
  td { padding: 8px; border: 1px solid #e2e8f0; }
  .totals { margin-left: auto; width: 260px; font-size: 15px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .totals .grand { border-top: 1px solid #0f172a; font-weight: 700; margin-top: 4px; padding-top: 6px; }
  .print-footer { margin-top: 100px; display: flex; justify-content: flex-end; }
  .signature-area { text-align: right; font-size: 15px; }
</style>
</head>
<body>
  <div class="print-header"><img src="${headerSrc}" alt="CareDx Lab Header" /></div>
  <h2 class="invoice-title">Payment Invoice</h2>
  <div class="invoice-meta">
    <p><strong>Invoice No:</strong> ${escapeHtml(invoiceNo)}</p>
    <p><strong>Date:</strong> ${date.toLocaleDateString()} ${date.toLocaleTimeString()}</p>
    <p><strong>Patient:</strong> ${escapeHtml(patient.first_name)} ${escapeHtml(patient.last_name)}</p>
    <p><strong>Patient ID:</strong> ${escapeHtml(patient.patient_id)}</p>
    <p><strong>Mobile:</strong> ${escapeHtml(patient.mobile)}</p>
    <p><strong>Payment Mode:</strong> ${escapeHtml(paymentMode)}</p>
  </div>
  <table>
    <thead><tr><th>Test</th><th>Booking</th><th>Rate (₹)</th><th>Discount (₹)</th><th>Final (₹)</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Total Due</span><span>₹${totalDue.toFixed(2)}</span></div>
    <div><span>Paid Now</span><span>₹${paidAmount.toFixed(2)}</span></div>
    <div class="grand"><span>Balance</span><span>₹${balance.toFixed(2)}</span></div>
  </div>
  <div class="print-footer">
    <div class="signature-area">
      <img src="${signatureSrc}" alt="Signature" style="max-width:180px;display:block;margin-left:auto;margin-bottom:4px;" />
      <p><strong>Dr. Kishore Babu M</strong></p>
    </div>
  </div>
</body>
</html>`;
  };

  const handlePrintInvoice = () => {
    if (!invoiceData) return;
    const html = buildInvoiceHtml(invoiceData);

    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    const images = doc.querySelectorAll('img');
    let loaded = 0;
    const total = images.length;
    const tryPrint = () => {
      if (++loaded === total) {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }
    };
    if (total === 0) {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } else {
      images.forEach((img) => {
        if (img.complete) tryPrint();
        else {
          img.onload = tryPrint;
          img.onerror = tryPrint;
        }
      });
    }
    iframe.contentWindow.onafterprint = () => document.body.removeChild(iframe);
  };

  const getSelectedData = () => {
    if (!selectedBookingOption) return { tests: [], total: 0, bookings: [], paidAmount: 0, balance: 0 };
    if (selectedBookingOption === 'all') {
      const allTests = [];
      let total = 0;
      let totalPaid = 0;
      bookings.forEach(b => {
        allTests.push(...b.tests);
        total += b.total_amount || 0;
        totalPaid += b.paid_amount || 0;
      });
      return { tests: allTests, total, bookings, paidAmount: totalPaid, balance: total - totalPaid };
    } else {
      const booking = bookings.find(b => b.booking_id === parseInt(selectedBookingOption));
      if (!booking) return { tests: [], total: 0, bookings: [], paidAmount: 0, balance: 0 };
      return {
        tests: booking.tests,
        total: booking.total_amount || 0,
        bookings: [booking],
        paidAmount: booking.paid_amount || 0,
        balance: (booking.total_amount || 0) - (booking.paid_amount || 0),
      };
    }
  };

  const { tests, total, bookings: selectedBookings, paidAmount: existingPaid, balance: existingBalance } = getSelectedData();
  const isFullyPaid = existingBalance === 0 && existingPaid > 0;

  return (
    <div className="billing-container">
      <div className="billing-header">
        <h2>🧾 Billing Form</h2>
        <p>Select a patient, choose a booking, and complete payment.</p>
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
              <button className="refresh-btn" onClick={handleRefresh} title="Refresh bookings" style={{ marginLeft: '10px', background: 'transparent', border: 'none', cursor: 'pointer' }}>
                🔄
              </button>
            </span>
            <button className="clear-btn" onClick={handleClearPatient}>✕</button>
          </div>
        ) : (
          <div className="search-container">
            <input
              type="text"
              placeholder="Search by name, patient ID, or mobile..."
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

      {/* Bookings Selection */}
      {selectedPatient && bookings.length > 0 && (
        <section className="booking-select-section">
          <label className="section-label">📋 Select Booking</label>
          <div className="booking-select-group">
            <select
              value={selectedBookingOption}
              onChange={(e) => setSelectedBookingOption(e.target.value)}
              className="booking-select"
            >
              <option value="">-- Choose --</option>
              <option value="all">📌 Combine All ({bookings.length} bookings)</option>
              {bookings.map(b => {
                const isPaid = (b.balance || 0) === 0 && (b.paid_amount || 0) > 0;
                return (
                  <option key={b.booking_id} value={b.booking_id}>
                    # {b.booking_id} ({b.status}) {isPaid ? '✅ Paid' : ''} - {new Date(b.booking_date).toLocaleDateString()}
                  </option>
                );
              })}
            </select>
          </div>
        </section>
      )}

      {/* Booking Details & Payment */}
      {selectedBookingOption && bookings.length > 0 && (
        <section className="booking-section">
          {loading ? (
            <p>Loading...</p>
          ) : error ? (
            <div className="billing-error">{error}</div>
          ) : tests.length > 0 ? (
            <>
              <h3>
                {selectedBookingOption === 'all'
                  ? `All Tests (${bookings.length} bookings)`
                  : `Booking #${selectedBookingOption}`}
                {isFullyPaid && <span className="paid-badge">✅ Paid</span>}
              </h3>
              <div className="tests-list">
                <table className="tests-table">
                  <thead>
                    <tr>
                      <th>Test</th>
                      <th>Rate (₹)</th>
                      <th>Discount (₹)</th>
                      <th>Final (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tests.map((test, idx) => (
                      <tr key={idx}>
                        <td>{test.test_name}</td>
                        <td>{test.rate}</td>
                        <td>{test.discount}</td>
                        <td>{test.final_price}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'right' }}><strong>Total:</strong></td>
                      <td><strong>₹{total.toFixed(2)}</strong></td>
                    </tr>
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'right' }}><strong>Paid:</strong></td>
                      <td><strong>₹{existingPaid.toFixed(2)}</strong></td>
                    </tr>
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'right' }}><strong>Balance:</strong></td>
                      <td><strong>₹{(total - existingPaid).toFixed(2)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {isFullyPaid ? (
                <div className="payment-completed">
                  <div className="payment-completed-message">
                    ✅ This booking has been fully paid.
                  </div>
                  <button
                    className="download-invoice-btn"
                    onClick={() => handleDownloadInvoice(selectedBookings[0])}
                  >
                    📄 Download Invoice
                  </button>
                </div>
              ) : (
                <>
                  <div className="payment-fields">
                    <div className="payment-row">
                      <div className="payment-group">
                        <label>💰 Paid Amount (₹)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={paidAmount}
                          onChange={(e) => setPaidAmount(e.target.value)}
                          className="payment-input"
                        />
                      </div>
                      <div className="payment-group">
                        <label>⚖️ New Balance (₹)</label>
                        <input
                          type="text"
                          value={(total - (parseFloat(paidAmount) || 0) - existingPaid).toFixed(2)}
                          className="payment-input balance"
                          readOnly
                        />
                      </div>
                    </div>
                    <div className="payment-row">
                      <div className="payment-group">
                        <label>💳 Payment Mode</label>
                        <select
                          value={paymentMode}
                          onChange={(e) => setPaymentMode(e.target.value)}
                          className="payment-select"
                        >
                          <option value="Cash">Cash</option>
                          <option value="Card">Card</option>
                          <option value="Online">Online</option>
                          <option value="Insurance">Insurance</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <button
                    className="submit-btn"
                    onClick={handleSubmit}
                    disabled={loading}
                  >
                    {loading ? 'Processing...' : '✅ Complete Payment'}
                  </button>
                </>
              )}

              {success && <div className="billing-success">{success}</div>}
              {error && <div className="billing-error">{error}</div>}
            </>
          ) : (
            <p>No tests found for the selected booking.</p>
          )}
        </section>
      )}

      {/* Invoice Modal */}
      {showInvoice && invoiceData && (
        <div className="invoice-modal-overlay" onClick={() => setShowInvoice(false)}>
          <div className="invoice-modal" onClick={(e) => e.stopPropagation()}>
            <button className="clear-btn" style={{ float: 'right' }} onClick={() => setShowInvoice(false)}>✕</button>
            <h3>🧾 Invoice — {invoiceData.invoiceNo}</h3>
            <p>{invoiceData.patient.first_name} {invoiceData.patient.last_name} ({invoiceData.patient.patient_id})</p>
            <p>{invoiceData.date.toLocaleDateString()} {invoiceData.date.toLocaleTimeString()}</p>

            <table className="tests-table" style={{ marginTop: 12 }}>
              <thead>
                <tr><th>Test</th><th>Booking</th><th>Rate</th><th>Discount</th><th>Final</th></tr>
              </thead>
              <tbody>
                {invoiceData.bookings.flatMap((b) =>
                  b.tests.map((t, i) => (
                    <tr key={`${b.booking_id}-${i}`}>
                      <td>{t.test_name}</td>
                      <td>#{b.booking_id}</td>
                      <td>{t.rate}</td>
                      <td>{t.discount}</td>
                      <td>{t.final_price}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div style={{ marginTop: 12, textAlign: 'right' }}>
              <p>Total Due: ₹{invoiceData.totalDue.toFixed(2)}</p>
              <p>Paid Now: ₹{invoiceData.paidAmount.toFixed(2)}</p>
              <p><strong>Balance: ₹{invoiceData.balance.toFixed(2)}</strong></p>
            </div>

            <button className="submit-btn" onClick={handlePrintInvoice} style={{ marginTop: 16 }}>
              🖨️ Print Invoice
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Billing;