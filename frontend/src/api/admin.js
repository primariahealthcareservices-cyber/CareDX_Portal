// frontend/src/api/admin.js
import axiosInstance from './axios';

// ============================================================
// Dashboard
// ============================================================
export const getAdminDashboard = (filter = 'all') =>
    axiosInstance.get(`/api/admin/dashboard?filter=${filter}`);

// ============================================================
// User Management
// ============================================================
export const getUsers = () => axiosInstance.get('/api/admin/users');
export const createUser = (data) => axiosInstance.post('/api/admin/users', data);
export const updateUser = (id, data) => axiosInstance.put(`/api/admin/users/${id}`, data);
export const deleteUser = (id) => axiosInstance.delete(`/api/admin/users/${id}`);

// ============================================================
// Laboratory (Partner) Management
// ============================================================
export const getLaboratories = () => axiosInstance.get('/api/admin/laboratories');
export const createLaboratory = (data) => axiosInstance.post('/api/admin/laboratories', data);
export const updateLaboratory = (id, data) => axiosInstance.put(`/api/admin/laboratories/${id}`, data);
export const deleteLaboratory = (id) => axiosInstance.delete(`/api/admin/laboratories/${id}`);

// ============================================================
// Test Catalog Management
// ============================================================
export const getTests = () => axiosInstance.get('/api/admin/tests');
export const createTest = (data) => axiosInstance.post('/api/admin/tests', data);
export const updateTest = (id, data) => axiosInstance.put(`/api/admin/tests/${id}`, data);
export const deleteTest = (id) => axiosInstance.delete(`/api/admin/tests/${id}`);

// FIXED: Properly using axiosInstance and adding the /api prefix
export const permanentlyDeleteTest = (id) => axiosInstance.delete(`/api/admin/tests/${id}/permanent`);

// ============================================================
// Reports / Patient Search
// ============================================================
export const getReports = (params) => axiosInstance.get('/api/admin/reports', { params });
export const getReport = (id) => axiosInstance.get(`/api/admin/reports/${id}`);
export const getReportDetails = (id) => axiosInstance.get(`/api/admin/reports/${id}`); // ✅ Alias for getReport
export const searchPatients = (query) =>
    axiosInstance.get(`/api/admin/patients/search?q=${query}`);
export const getPatientDetails = (patientId) =>
    axiosInstance.get(`/api/admin/patients/${patientId}/details`);
export const getPatientPayments = (patientId) =>
    axiosInstance.get(`/api/admin/payments/patient/${patientId}`);

// ============================================================
// Invoice
// ============================================================
export const getInvoice = (bookingId) =>
    axiosInstance.get(`/api/admin/bookings/${bookingId}/invoice`);

// ============================================================
// Card Detail Endpoints (for clickable cards)
// ============================================================
export const getPatientsList = (filter = 'all') =>
    axiosInstance.get(`/api/admin/patients?filter=${filter}`);
export const getRevenueList = (filter = 'all') =>
    axiosInstance.get(`/api/admin/revenue?filter=${filter}`);
export const getCompletedTests = (filter = 'all') =>
    axiosInstance.get(`/api/admin/completed-tests?filter=${filter}`);
export const getPendingTests = (filter = 'all') =>
    axiosInstance.get(`/api/admin/pending-tests?filter=${filter}`);
export const getTotalTests = (filter = 'all') =>
    axiosInstance.get(`/api/admin/total-tests?filter=${filter}`);