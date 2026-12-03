// frontend/src/pages/admin/components/Reports.jsx
import React, { useState } from 'react';
import { searchPatients, getPatientDetails, getReportDetails, getInvoice } from '../../../api/admin';
import './Reports.css';

// ─── Helpers ────────────────────────────────────────────────────
const headerSrc = `${window.location.origin}/header.png`;
const signatureSrc = `${window.location.origin}/signature.jpeg`;

const escapeHtml = (val) =>
  String(val ?? '').replace(/[&<>"']/g, (c) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[c];
  });

// ─── Print HTML using a hidden iframe (shows only print dialog) ──
const printHtml = (html) => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'absolute';
  iframe.style.left = '-9999px';
  iframe.style.top = '-9999px';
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
      if (img.complete) {
        tryPrint();
      } else {
        img.onload = tryPrint;
        img.onerror = tryPrint;
      }
    });
  }
  iframe.contentWindow.onafterprint = () => {
    document.body.removeChild(iframe);
  };
};

// ─── Build Report HTML ────────────────────────────────────────
const buildReportHtml = (report, patient, testName) => {
  const resultData = report.result_data || {};
  const fields = Object.entries(resultData).filter(([key]) => key !== 'notes');
  const notes = resultData.notes || '';

  const rows = fields
    .map(([key, value]) => `
      <tr>
        <td>${escapeHtml(key.replace(/_/g, ' ').toUpperCase())}</td>
        <td>${escapeHtml(value)}</td>
      </tr>
    `)
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Lab Report - ${escapeHtml(patient.first_name)} ${escapeHtml(patient.last_name)}</title>
<style>
  @page { size: A4 portrait; margin: 15mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: white; color: #1e293b; line-height: 1.5; }
  .print-header { width: 100%; height: 120px; margin-bottom: 20px; display: flex; align-items: center; justify-content: center; }
  .print-header img { width: 100%; height: 100%; object-fit: contain; }
  .print-patient-info { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; font-size: 15px; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px dashed #cbd5e1; }
  .print-patient-info p { margin: 4px 0; }
  .print-patient-info strong { color: #0f172a; }
  .print-test-section { margin-bottom: 20px; }
  .print-test-section h4 { font-size: 20px; color: #0f172a; margin: 0 0 12px 0; border-left: 4px solid #3b82f6; padding-left: 12px; }
  .print-results-table { width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 14px; }
  .print-results-table th { background: #f1f5f9; color: #0f172a; font-weight: 600; text-align: left; padding: 8px; border: 1px solid #e2e8f0; }
  .print-results-table td { padding: 8px; border: 1px solid #e2e8f0; }
  .print-footer { margin-top: 60px; display: flex; justify-content: flex-end; }
  .signature-area { text-align: right; font-size: 15px; }
  .signature-area img { max-width: 200px; display: block; margin-left: auto; margin-bottom: 4px; }
</style>
</head>
<body>
  <div class="print-header"><img src="${headerSrc}" alt="Header" /></div>
  <div class="print-patient-info">
    <p><strong>Patient:</strong> ${escapeHtml(patient.first_name)} ${escapeHtml(patient.last_name)}</p>
    <p><strong>Patient ID:</strong> ${escapeHtml(patient.patient_id)}</p>
    <p><strong>Age:</strong> ${escapeHtml(patient.age)}</p>
    <p><strong>Gender:</strong> ${escapeHtml(patient.gender)}</p>
    <p><strong>Mobile:</strong> ${escapeHtml(patient.mobile)}</p>
    <p><strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
  </div>
  <div class="print-test-section">
    <h4>${escapeHtml(testName || 'Test Report')}</h4>
    <table class="print-results-table">
      <thead><tr><th>Parameter</th><th>Value</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${notes ? `<p><strong>Notes:</strong> ${escapeHtml(notes)}</p>` : ''}
  </div>
  <div class="print-footer">
    <div class="signature-area">
      <img src="${signatureSrc}" alt="Signature" />
      <p><strong>Dr. Kishore Babu M</strong></p>
      <p>MSC. PHD (Biotechnology)</p>
    </div>
  </div>
</body>
</html>`;
};

// ─── Build Invoice HTML ──────────────────────────────────────
const buildInvoiceHtml = (data) => {
  const { booking, patient } = data;
  const rows = booking.items
    .map(
      (item) => `
        <tr>
          <td>${escapeHtml(item.test_name)}</td>
          <td>${Number(item.rate).toFixed(2)}</td>
          <td>${Number(item.discount).toFixed(2)}</td>
          <td>${Number(item.final_price).toFixed(2)}</td>
        </tr>
      `
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Invoice - Booking #${booking.id}</title>
<style>
  @page { size: A4 portrait; margin: 15mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: white; color: #1e293b; line-height: 1.5; }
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
  .print-footer { margin-top: 60px; display: flex; justify-content: flex-end; }
  .signature-area { text-align: right; font-size: 15px; }
  .signature-area img { max-width: 200px; display: block; margin-left: auto; margin-bottom: 4px; }
</style>
</head>
<body>
  <div class="print-header"><img src="${headerSrc}" alt="Header" /></div>
  <h2 class="invoice-title">Payment Invoice</h2>
  <div class="invoice-meta">
    <p><strong>Invoice No:</strong> INV-${booking.id}-${Date.now()}</p>
    <p><strong>Date:</strong> ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}</p>
    <p><strong>Patient:</strong> ${escapeHtml(patient.first_name)} ${escapeHtml(patient.last_name)}</p>
    <p><strong>Patient ID:</strong> ${escapeHtml(patient.patient_id)}</p>
    <p><strong>Mobile:</strong> ${escapeHtml(patient.mobile)}</p>
    <p><strong>Payment Mode:</strong> ${escapeHtml(booking.payment_mode || 'Cash')}</p>
  </div>
  <table>
    <thead><tr><th>Test</th><th>Rate (₹)</th><th>Discount (₹)</th><th>Final (₹)</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Total Due</span><span>₹${Number(booking.total_amount || 0).toFixed(2)}</span></div>
    <div><span>Paid Now</span><span>₹${Number(booking.paid_amount || 0).toFixed(2)}</span></div>
    <div class="grand"><span>Balance</span><span>₹${Number(booking.balance || 0).toFixed(2)}</span></div>
  </div>
  <div class="print-footer">
    <div class="signature-area">
      <img src="${signatureSrc}" alt="Signature" />
      <p><strong>Dr. Kishore Babu M</strong></p>
      <p>MSC. PHD (Biotechnology)</p>
    </div>
  </div>
</body>
</html>`;
};

// ─── Component ─────────────────────────────────────────────────
const Reports = () => {
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientDetails, setPatientDetails] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await searchPatients(query);
      setPatients(res.data);
      setSelectedPatient(null);
      setPatientDetails(null);
    } catch (err) {
      alert('Search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPatient = async (patient) => {
    setSelectedPatient(patient);
    try {
      const res = await getPatientDetails(patient.id);
      setPatientDetails(res.data);
    } catch (err) {
      alert('Failed to load patient details');
    }
  };

  // ─── Download Report ──────────────────────────────────────────
  const handleDownloadReport = async (reportId, testName) => {
    try {
      const res = await getReportDetails(reportId);
      const report = res.data;
      if (!selectedPatient) {
        alert('No patient selected');
        return;
      }
      const html = buildReportHtml(report, selectedPatient, testName);
      printHtml(html); // uses hidden iframe
    } catch (err) {
      alert('Failed to load report');
    }
  };

  // ─── Download Invoice ─────────────────────────────────────────
  const handleDownloadInvoice = async (bookingId) => {
    try {
      const res = await getInvoice(bookingId);
      const data = res.data;
      const html = buildInvoiceHtml(data);
      printHtml(html); // uses hidden iframe
    } catch (err) {
      alert('Failed to load invoice');
    }
  };

  return (
    <div className="reports-page">
      <h2>Admin Reports</h2>

      <form onSubmit={handleSearch} className="search-form">
        <input
          type="text"
          placeholder="Search patient by name, ID, or mobile"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {patients.length > 0 && (
        <div className="patient-list">
          <h3>Search Results</h3>
          <table className="patient-table">
            <thead>
              <tr>
                <th>Patient ID</th>
                <th>Name</th>
                <th>Mobile</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id}>
                  <td>{p.patient_id}</td>
                  <td>{p.first_name} {p.last_name}</td>
                  <td>{p.mobile}</td>
                  <td>
                    <button onClick={() => handleSelectPatient(p)}>View Details</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {patientDetails && (
        <div className="patient-details">
          <h3>Patient Details</h3>
          <div className="patient-info">
            <p><strong>Name:</strong> {patientDetails.patient.first_name} {patientDetails.patient.last_name}</p>
            <p><strong>Patient ID:</strong> {patientDetails.patient.patient_id}</p>
            <p><strong>Age:</strong> {patientDetails.patient.age}</p>
            <p><strong>Gender:</strong> {patientDetails.patient.gender}</p>
            <p><strong>Mobile:</strong> {patientDetails.patient.mobile}</p>
            <p><strong>Registration Date:</strong> {patientDetails.patient.created_at}</p>
            <p><strong>Referring Doctor:</strong> {patientDetails.patient.referral_doctor || 'N/A'}</p>
          </div>

          <h4>Assigned Tests</h4>
          {patientDetails.bookings.length === 0 ? (
            <p>No tests assigned.</p>
          ) : (
            patientDetails.bookings.map((booking, idx) => (
              <div key={idx} className="booking-block">
                <h5>Booking ID: {booking.booking_id} - Date: {booking.booking_date}</h5>
                <table className="test-table">
                  <thead>
                    <tr>
                      <th>Test Name</th>
                      <th>Rate</th>
                      <th>Final Price</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {booking.tests.map((test) => (
                      <tr key={test.booking_item_id}>
                        <td>{test.test_name}</td>
                        <td>₹{test.rate}</td>
                        <td>₹{test.final_price}</td>
                        <td>{test.status}</td>
                        <td>
                          {test.report_id && (
                            <button onClick={() => handleDownloadReport(test.report_id, test.test_name)}>
                              Download Report
                            </button>
                          )}
                          <button onClick={() => handleDownloadInvoice(booking.booking_id)}>
                            Download Invoice
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default Reports;