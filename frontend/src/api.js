import { announceNicheInventoryChange } from './utils/shared/inventory/nicheInventorySync.js';
import { getAuthToken as getToken, rotateAuthToken } from './utils/shared/authSession.js';
import { announceCauseAnalyticsMutation } from './utils/cmo/causeAnalyticsUpdates.js';
import { alignSectionFeature, sectionGeometryForSave } from './utils/shared/maps/sectionAlignment.js';
import { alignPathwayCollection, pathwayGeometryForSave } from './utils/shared/maps/pathwayAlignment.js';
// Connect directly to Django backend to prevent Vite proxy HTML fallback errors
import { fetchWithUploadProgress, timedFetch } from './utils/shared/http.js';
export const API_BASE = import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : (import.meta.env.VITE_API_BASE || '/api');

const NICHE_INVENTORY_CACHE_TTL = 30_000;
let nicheInventoryCache = null;
let nicheInventoryRequest = null;
let officeNicheInventoryCache = null;
let officeNicheInventoryVersion = 0;
const officeReads = new Map();
let officeReadsToken;

// Share only pending office requests. Later visits and explicit refreshes can read fresh data.
export function coalesceOfficeRead(key, load) {
  const token = getToken();
  if (officeReadsToken !== token) {
    officeReads.clear();
    officeReadsToken = token;
  }
  const pending = officeReads.get(key);
  if (pending) return pending;
  const request = load().finally(() => {
    if (officeReads.get(key) === request) officeReads.delete(key);
  });
  officeReads.set(key, request);
  return request;
}

function clearNicheInventoryCache() {
  nicheInventoryCache = null;
  nicheInventoryRequest = null;
}

export const fetchSavedGraves = (signal) => apiFetch('/saved-graves/', { signal });
export const fetchMaintenanceRequests = signal => apiFetch('/maintenance-requests/', { signal });
export const submitMaintenanceRequest = body => apiFetch('/maintenance-requests/', { method: 'POST', body });
export const updateMaintenanceRequest = (id, data) => apiFetch(`/maintenance-requests/${id}/update-status/`, { method: 'POST', body: JSON.stringify(data) });
export const fetchMaintenanceUpdates = signal => apiFetch('/maintenance-requests/updates/', { signal });
export const readMaintenanceUpdates = ids => apiFetch('/maintenance-requests/updates/', { method: 'POST', body: JSON.stringify({ ids }) });
export async function fetchMaintenancePhoto(id, signal) {
  const response = await timedFetch(`${API_BASE}/maintenance-requests/${id}/photo/`, { signal, headers: { Authorization: `Token ${getToken()}` } });
  if (!response.ok) throw new Error('Unable to load the maintenance photo.');
  return response.blob();
}
export const fetchOperationsReports = (signal) => apiFetch('/operations-reports/', { signal });
export const fetchNotificationLogs = (params, signal) => apiFetch(`/notification-logs/?${new URLSearchParams(params)}`, { signal });
export const fetchOfficeAuditLogs = (page = 1, signal) => apiFetch(`/office-audit-logs/?page=${page}`, { signal });
export const fetchCauseOfDeathAnalytics = (filters = {}, signal) => apiFetch(`/burial-applications/cause-of-death-analytics/?${new URLSearchParams(filters)}`, { signal, cache: 'no-store' });
export const fetchCauseOfDeathForecast = (filters = {}, signal) => apiFetch(`/burial-applications/cause-of-death-forecast/?${new URLSearchParams(filters)}`, { signal, cache: 'no-store' });
export const fetchMayorRecordArchives = signal => apiFetch('/mayor-record-archives/', { signal });
export const archiveMayorRecords = (kind, ids, reason = '') => apiFetch('/mayor-record-archives/', { method: 'POST', body: JSON.stringify({ kind, ids, reason }) });
export const restoreMayorRecord = id => apiFetch(`/mayor-record-archives/${id}/restore/`, { method: 'POST', body: '{}' });
export const rejectBurialApplication = (id, reason) => apiFetch(`/burial-applications/${id}/reject/`, { method: 'POST', body: JSON.stringify({ reason }) });
export async function fetchOfficeAuditExport(signal) {
  const token = getToken();
  const response = await timedFetch(`${API_BASE}/office-audit-logs/export/`, {
    signal, credentials: 'include', headers: token ? { Authorization: `Token ${token}` } : {},
  });
  if (!response.ok) throw new Error('Unable to export your office audit logs. Please retry.');
  const filename = response.headers.get('Content-Disposition')?.match(/filename="([a-z0-9.-]+)"/i)?.[1] || 'office-audit-logs.csv';
  return { blob: await response.blob(), filename };
}
export const submitOperationsReport = data => apiFetch('/operations-reports/', { method: 'POST', body: JSON.stringify(data) });
export const acknowledgeOperationsReport = id => apiFetch(`/operations-reports/${id}/acknowledge/`, { method: 'POST' });
export const archiveOperationsReport = (id, reason = '') => apiFetch(`/operations-reports/${id}/archive/`, { method: 'POST', body: JSON.stringify({ reason }) });
export const restoreOperationsReport = id => apiFetch(`/operations-reports/${id}/restore/`, { method: 'POST' });
export const saveLovedOne = (data) => apiFetch('/saved-graves/', { method: 'POST', body: JSON.stringify(data) });
export const removeLovedOne = (id) => apiFetch(`/saved-graves/${id}/`, { method: 'DELETE' });

async function apiFetch(path, { authToken: token = getToken(), onUploadProgress, ...options } = {}) {
  const headers = {
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Token ${token}`;
  }

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const url = `${API_BASE}${path}`;

  try {
    const request = {
      credentials: 'include',
      ...(token ? { cache: 'no-store' } : {}),
      ...options,
      headers,
    };
    const response = onUploadProgress
      ? await fetchWithUploadProgress(url, request, onUploadProgress)
      : await timedFetch(url, request);

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      let errorMsg = data?.detail || data?.error;
      if (!errorMsg && data && typeof data === 'object') {
        // Extract detailed validation errors from Django Rest Framework
        const messages = [];
        for (const [key, val] of Object.entries(data)) {
          messages.push(`${key}: ${Array.isArray(val) ? val.join(' ') : JSON.stringify(val)}`);
        }
        if (messages.length > 0) {
          errorMsg = messages.join(' | ');
        }
      }
      errorMsg = errorMsg || `HTTP ${response.status}: ${response.statusText}`;
      console.error(`[API Error] ${errorMsg}`);
      const error = new Error(errorMsg);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    if (data === null && response.status !== 204) {
      throw new Error('The server returned an unexpected response. Please try again.');
    }
    const isWrite = options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase());
    if (isWrite && /^\/(columbariums|cemeteries|cemetery-sections|cemetery-pathways|burial-plots|graves|burial-records|burial-applications|maintenance-requests)(?:\/|\?)/.test(path)) {
      officeReads.clear();
      officeNicheInventoryCache = null;
      officeNicheInventoryVersion += 1;
    }
    if (isWrite && /^\/(columbariums|cemetery-sections|burial-records|burial-applications|maintenance-requests)(?:\/|\?)/.test(path)) {
      if (/^\/columbariums(?:\/|\?)/.test(path)) clearNicheInventoryCache();
      announceNicheInventoryChange();
    }
    announceCauseAnalyticsMutation(path, options.method);
    if (isWrite && /^\/(burial-applications|interview-schedules|mayor-record-archives)(?:\/|\?)/.test(path)) {
      window.dispatchEvent(new Event('gravetrak:mayor-queue-changed'));
    }
    return data;
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      console.error(`[API Network Error] Failed to connect to backend server at ${API_BASE}.`);
      throw new Error('Failed to connect to the backend server. Please verify the API is available.');
    }
    throw error;
  }
}

export function login(email, password) {
  return apiFetch('/login/', {
    authToken: '',
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export const requestPasswordReset = email => apiFetch('/password-reset/request/', {
  authToken: '', method: 'POST', body: JSON.stringify({ email }),
});

export const confirmPasswordReset = payload => apiFetch('/password-reset/confirm/', {
  authToken: '', method: 'POST', body: JSON.stringify(payload),
});

export function register(payload) {
  return apiFetch('/register/', {
    authToken: '',
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logout(token) {
  return apiFetch('/logout/', { method: 'POST', authToken: token });
}

export function getProfile(options = {}) {
  return apiFetch('/profile/', options);
}

export const cancelBurialApplication = (id, reason) => apiFetch(`/burial-applications/${id}/cancel/`, { method: 'POST', body: JSON.stringify({ reason }) });
export const fetchCitizenRequests = (options = {}) => apiFetch('/citizen-requests/', options);
export const submitCitizenRequest = data => apiFetch('/citizen-requests/', { method: 'POST', body: JSON.stringify(data) });
export const cancelCitizenRequest = (id, message) => apiFetch(`/citizen-requests/${id}/cancel/`, { method: 'POST', body: JSON.stringify({ message }) });
export const replyCitizenRequest = (id, message) => apiFetch(`/citizen-requests/${id}/reply/`, { method: 'POST', body: JSON.stringify({ message }) });
export const readCitizenRequest = id => apiFetch(`/citizen-requests/${id}/mark-read/`, { method: 'POST', body: '{}' });
export const dismissCitizenReply = id => apiFetch(`/citizen-requests/${id}/dismiss-reply/`, { method: 'POST', body: '{}' });

export const updateOwnProfile = payload => apiFetch('/profile/', { method: 'PATCH', body: JSON.stringify(payload) });
export const requestEmailVerification = () => apiFetch('/profile/email-verification/request/', { method: 'POST', body: '{}' });
export const confirmEmailVerification = code => apiFetch('/profile/email-verification/confirm/', { method: 'POST', body: JSON.stringify({ code }) });
export const updatePreferences = payload => apiFetch('/profile/preferences/', { method: 'PATCH', body: JSON.stringify(payload) });
export async function changePassword(payload) {
  const token = getToken();
  const result = await apiFetch('/profile/change-password/', { method: 'POST', body: JSON.stringify(payload) });
  rotateAuthToken(token, result.token);
  return result;
}

export async function fetchBurialDocumentBlob(id, signal) {
  const token = getToken();
  const response = await fetch(`${API_BASE}/burial-documents/${id}/download/`, {
    cache: 'no-store',
    credentials: 'include',
    signal,
    headers: token ? { Authorization: `Token ${token}` } : {},
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.detail || `Unable to load document (HTTP ${response.status}).`);
  }

  return response.blob();
}

export const scanCertificateCause = (id, fileVersion, text, failed = false, signal) => apiFetch(`/burial-documents/${id}/scan-cause-of-death/`, {
  method: 'POST', body: JSON.stringify({ file_version: fileVersion, text, failed }), signal,
});
export const confirmCertificateCause = (id, fileVersion, cause) => apiFetch(`/burial-documents/${id}/confirm-cause-of-death/`, {
  method: 'POST', body: JSON.stringify({ file_version: fileVersion, cause_of_death: cause }),
});

export function fetchUsers(options = {}) {
  return apiFetch('/users/', options);
}

export function createUser(payload) {
  return apiFetch('/users/', { method: 'POST', body: JSON.stringify(payload) });
}

export function updateUser(id, payload) {
  return apiFetch(`/users/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function fetchGraves(status, options = {}) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiFetch(`/graves/${query}`, options);
}

export function createGrave(payload) {
  return apiFetch('/graves/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateGrave(id, payload) {
  return apiFetch(`/graves/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteGrave(id) {
  return apiFetch(`/graves/${id}/`, {
    method: 'DELETE',
  });
}

export function submitBurialApplication(formData, onUploadProgress) {
  return apiFetch('/burial-applications/', {
    method: 'POST',
    body: formData,
    onUploadProgress,
  });
}

export async function findApplicationSubmission(key) {
  try {
    return await apiFetch('/burial-applications/submission-status/?' + new URLSearchParams({ key }));
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}


export function fetchMayorApplicationQueue(filters, signal) {
  const params = new URLSearchParams(filters);
  params.set('view', 'queue');
  return apiFetch('/burial-applications/?' + params, { signal });
}

export function fetchMayorWorkspaceRevision(signal) {
  return apiFetch('/burial-applications/workspace-revision/', { signal });
}

export function fetchPlotCapacity(signal) {
  return apiFetch('/burial-plots/capacity/?scope=active', { signal });
}

export function fetchBurialApplications({ view, ...options } = {}) {
  const query = view ? `?${new URLSearchParams({ view })}` : '';
  return apiFetch(`/burial-applications/${query}`, options);
}

export const fetchBurialRecords = (options = {}) => apiFetch('/burial-records/', options);
export const fetchBurialAnalytics = signal => apiFetch('/burial-records/?view=analytics', { signal });
export const fetchBurialRecord = id => apiFetch(`/burial-records/${id}/`);
export const saveBurialSexDetails = (id, payload) => apiFetch(`/burial-records/${id}/sex-details/`,
  { method: 'POST', body: JSON.stringify(payload) });
export const saveBurialConfirmation = (id, payload, historical = false) => apiFetch(
  `/burial-records/${id}/${historical ? 'verify' : 'confirm'}/`,
  { method: 'POST', body: JSON.stringify(payload) });

export function fetchReportAnalytics(filters = {}) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  return apiFetch(`/reports/analytics/?${query.toString()}`);
}

export function fetchBurialApplication(id, options = {}) {
  return apiFetch(`/burial-applications/${id}/`, options);
}

export const fetchNotificationRecipient = id => apiFetch(`/burial-applications/${id}/notify/`);
export const fetchNotifications = options => apiFetch('/notifications/', options);
export const markNotificationRead = id => apiFetch(`/notifications/${id}/mark-read/`, { method: 'POST' });

export function notifyApplicationIssue(id, message, idempotencyKey) {
  return apiFetch(`/burial-applications/${id}/notify/`, {
    method: 'POST',
    body: JSON.stringify({ message, idempotency_key: idempotencyKey }),
  });
}

export function fetchColumbariums(options = {}) {
  if (options.signal) return apiFetch('/columbariums/?scope=active', options);
  const now = Date.now();
  if (nicheInventoryCache && nicheInventoryCache.expiresAt > now) {
    return Promise.resolve(nicheInventoryCache.data);
  }
  if (nicheInventoryRequest) return nicheInventoryRequest;

  nicheInventoryRequest = apiFetch('/columbariums/?scope=active', options)
    .then(data => {
      nicheInventoryCache = { data, expiresAt: Date.now() + NICHE_INVENTORY_CACHE_TTL };
      nicheInventoryRequest = null;
      return data;
    })
    .catch(error => {
      nicheInventoryRequest = null;
      throw error;
    });
  return nicheInventoryRequest;
}

export function fetchNicheCapacity(signal) {
  return apiFetch('/columbariums/?scope=active&view=capacity', { signal });
}

export function fetchCompactColumbariums({ fresh = false } = {}) {
  if (!fresh && officeNicheInventoryCache?.expiresAt > Date.now()) {
    return Promise.resolve(officeNicheInventoryCache.data);
  }

  return coalesceOfficeRead('active-office-niches', async () => {
    const version = officeNicheInventoryVersion;
    const response = await apiFetch('/columbariums/?scope=active&view=workspace');
    // The previous API returns full objects while the deployments overlap.
    const data = Array.isArray(response) ? response : response.rows.map(row => {
      const niche = {};
      response.fields.forEach((field, index) => { niche[field] = row[index]; });
      return niche;
    });
    if (version === officeNicheInventoryVersion) {
      officeNicheInventoryCache = { data, expiresAt: Date.now() + NICHE_INVENTORY_CACHE_TTL };
    }
    return data;
  });
}

export function reviewBurialDocument(id, verificationStatus, verificationRemarks = '') {
  return apiFetch(`/burial-documents/${id}/review/`, {
    method: 'POST',
    body: JSON.stringify({
      verification_status: verificationStatus,
      verification_remarks: verificationRemarks,
    }),
  });
}

export function completeDocumentReview(applicationId) {
  return apiFetch(`/burial-applications/${applicationId}/complete-document-review/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function fetchAvailableAppointmentSlots(applicationId, startDate, days = 14, { firstDayOnly, signal } = {}) {
  const query = new URLSearchParams({ days: String(days) });
  if (startDate) query.set('start_date', startDate);
  if (firstDayOnly) query.set('first_day_only', '1');
  return apiFetch(`/burial-applications/${applicationId}/available-appointment-slots/?${query}`, { signal });
}

export function autoScheduleNextAppointment(applicationId, payload) {
  return apiFetch(`/burial-applications/${applicationId}/auto-schedule-next/`, {
    method: 'POST', body: JSON.stringify(payload),
  });
}

export function rescheduleAppointment(appointmentId, payload) {
  return apiFetch(`/interview-schedules/${appointmentId}/reschedule/`, {
    method: 'POST', body: JSON.stringify(payload),
  });
}

export function cancelAppointment(appointmentId, reason = '') {
  return apiFetch(`/interview-schedules/${appointmentId}/cancel/`, {
    method: 'POST', body: JSON.stringify({ reason }),
  });
}

export function replaceBurialDocuments(applicationId, filesByType) {
  const formData = new FormData();
  Object.entries(filesByType).forEach(([documentType, file]) => {
    if (file) formData.append(documentType, file);
  });
  return apiFetch(`/burial-applications/${applicationId}/upload-documents/`, {
    method: 'POST',
    body: formData,
  });
}

export function createColumbarium(payload) {
  return apiFetch('/columbariums/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateColumbarium(id, payload) {
  return apiFetch(`/columbariums/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export const fetchNicheOccupantArchives = signal => apiFetch('/columbariums/occupant-archives/', { signal, cache: 'no-store' });

export function saveNicheOccupants(niche, name) {
  return apiFetch(`/columbariums/${encodeURIComponent(niche.id)}/save-occupants/`, {
    method: 'POST', body: JSON.stringify({ name, expected_updated_at: niche.updated_at }),
  });
}

export function archiveNicheOccupants(niche, reason) {
  return apiFetch(`/columbariums/${encodeURIComponent(niche.id)}/archive-occupants/`, {
    method: 'POST', body: JSON.stringify({ reason, expected_updated_at: niche.updated_at }),
  });
}

export function restoreNicheOccupants(id) {
  return apiFetch(`/columbariums/occupant-archives/${id}/restore/`, { method: 'POST' });
}

export function transferColumbarium(id, targetId) {
  return apiFetch(`/columbariums/${id}/transfer/`, {
    method: 'POST',
    body: JSON.stringify({ target_id: targetId }),
  });
}

export function deleteColumbarium(id) {
  return apiFetch(`/columbariums/${id}/`, {
    method: 'DELETE',
  });
}

export async function fetchCemeterySections(cemetery = '') {
  const query = cemetery ? `?cemetery=${encodeURIComponent(cemetery)}` : '';
  const data = await apiFetch(`/cemetery-sections/${query}`);
  // Retired map names suppress legacy polygons but never appear in Archive.
  const retired = (data.retired_sections || []).filter(row => !cemetery || row.cemetery__code === cemetery || String(row.cemetery_id) === String(cemetery)).map(row => ({
    type: 'Feature', id: `retired-${row.id}`, geometry: {},
    properties: { id: `retired-${row.id}`, name: row.name, cemetery: row.cemetery_id, cemetery_code: row.cemetery__code, is_active: false, is_retired: true },
  }));
  return { ...data, features: [...(data.features || []), ...retired].map(alignSectionFeature) };
}

export function createColumbariumSection(payload) {
  return apiFetch('/columbariums/create-section/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchCemeteries() {
  return apiFetch('/cemeteries/');
}

export function fetchBurialPlots(filters = {}) {
  const query = new URLSearchParams({ scope: 'active' });
  Object.entries(filters).forEach(([key, value]) => {
    if (value && value !== 'all') query.set(key, value);
  });
  const suffix = query.toString() ? `?${query}` : '';
  return apiFetch(`/burial-plots/${suffix}`);
}

export function managePlotMaintenance(kind, id, payload) {
  const resource = kind === 'niche' ? 'columbariums' : 'burial-plots';
  return apiFetch(`/${resource}/${encodeURIComponent(id)}/maintenance/?scope=active`, {
    method: 'POST', body: JSON.stringify(payload),
  });
}

export function fetchBurialPlotSummary(filters = {}) {
  const query = new URLSearchParams({ scope: 'active' });
  Object.entries(filters).forEach(([key, value]) => {
    if (value && value !== 'all') query.set(key, value);
  });
  const suffix = query.toString() ? `?${query}` : '';
  return apiFetch(`/burial-plots/summary/${suffix}`);
}

export function generateBurialPlotLayout(payload) {
  return apiFetch('/burial-plots/generate-layout/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createCemeterySection(payload) {
  return apiFetch('/cemetery-sections/', {
    method: 'POST',
    body: JSON.stringify({ ...payload, ...(payload.geometry ? { geometry: sectionGeometryForSave(payload.geometry) } : {}) }),
  });
}

export function updateCemeterySection(id, payload) {
  return apiFetch(`/cemetery-sections/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify({ ...payload, ...(payload.geometry ? { geometry: sectionGeometryForSave(payload.geometry) } : {}) }),
  });
}

export function deleteCemeterySection(id) {
  return apiFetch(`/cemetery-sections/${id}/`, { method: 'DELETE' });
}

export async function fetchCemeteryPathways(cemetery = '') {
  const query = cemetery ? `?cemetery=${encodeURIComponent(cemetery)}` : '';
  return alignPathwayCollection(await apiFetch(`/cemetery-pathways/${query}`));
}

export function createCemeteryPathway(payload) {
  return apiFetch('/cemetery-pathways/', { method: 'POST', body: JSON.stringify({ ...payload, ...(payload.geometry ? { geometry: pathwayGeometryForSave(payload.geometry) } : {}) }) });
}

export function updateCemeteryPathway(id, payload) {
  return apiFetch(`/cemetery-pathways/${id}/`, { method: 'PATCH', body: JSON.stringify({ ...payload, ...(payload.geometry ? { geometry: pathwayGeometryForSave(payload.geometry) } : {}) }) });
}

export function deleteCemeteryPathway(id) {
  return apiFetch(`/cemetery-pathways/${id}/`, { method: 'DELETE' });
}

export const fetchNicheStackLayout = (id, signal) => apiFetch(`/columbariums/${encodeURIComponent(id)}/stack-layout/`, { signal });
export const saveNicheStackLayout = (id, data) => apiFetch(`/columbariums/${encodeURIComponent(id)}/stack-layout/`, { method: 'POST', body: JSON.stringify(data) });
