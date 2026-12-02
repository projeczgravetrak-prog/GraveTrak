import PlanningZonesPanel from '../cpdo/PlanningZonesPanel.jsx';
import CPDOMapControls from '../cpdo/CPDOMapControls.jsx';
import useMayorRecordArchive from '../../../hooks/useMayorRecordArchive.js';
import useMayorApplicationQueue from '../../../hooks/useMayorApplicationQueue.js';
import { closedTransfer, visibleOfficeRecords } from '../../../utils/cmo/mayorArchive.js';
import { toTitleCase } from '../../../utils/shared/titleCase.js';
import { getAuthToken } from '../../../utils/shared/authSession.js';
import NicheOccupantArchive from '../shared/NicheOccupantArchive.jsx';
import useNicheOccupantArchive from '../../../hooks/useNicheOccupantArchive.js';
import { isNicheInventoryChange } from '../../../utils/shared/inventory/nicheInventorySync.js';
import '../cpdo/CPDOMobileMap.css';
import NicheSectionSelector from '../cemetery/NicheSectionSelector.jsx';
import DeferredPanelContent from '../shared/DeferredPanelContent.jsx';
import MaintenanceNotifications from '../shared/MaintenanceNotifications.jsx';
import CPDOSidebar from '../cpdo/CPDOSidebar.jsx';
import StaffSidebar from '../cemetery/StaffSidebar.jsx';
import './NicheDetails.css';
import StaffSearch from '../cemetery/StaffSearch.jsx';
import useMaintenanceRequests from '../../../hooks/useMaintenanceRequests.js';
import MaintenanceRequests, { MaintenanceForm, MaintenanceDetail, activeMaintenance } from '../cemetery/MaintenanceRequests.jsx';
import StaffMapDetails from '../cemetery/StaffMapDetails.jsx';
import StaffMapViewControls from '../cemetery/StaffMapViewControls.jsx';
import { staffMapTarget, staffNicheColumns, staffMapStatus, staffMapInventory } from '../../../utils/cemetery-staff/staffMapDetails.js';
import PageGuide from '../../shared/PageGuide.jsx';
import { availableNichesInAssignmentOrder } from '../../../utils/cmo/nicheAssignment.js';
import { inventoryStatusLabel } from '../../../utils/shared/inventory/inventoryStatus.js';
import { applyPlotFilterStyle, bindPlotHover } from '../../../utils/shared/maps/mapPlotStyle.js';
import { closeBoundaryFeatures } from '../../../utils/shared/maps/mapGeometry.js';
import oldCemeteryBoundary from '../../../data/oldCemeteryBoundary.json';
import { alignSectionCollection } from '../../../utils/shared/maps/sectionAlignment.js';
import { originalPathwayFeature } from '../../../utils/shared/maps/pathwayAlignment.js';
import { officePathwayFeatures, renderCemeteryPathways } from '../../../utils/shared/maps/cemeteryPathways.js';
import './StaffMapControls.css';
import MapLoadingOverlay from '../cemetery/MapLoadingOverlay.jsx';
import { isReportReady } from '../../../utils/shared/reports/reportReadiness.js';
import { fetchNotificationRecipient } from '../../../api.js';
import { downloadReportWorkbook } from '../../../utils/shared/reports/reportWorkbook.js';
import { burialCapacity, occupancyBucket } from '../../../utils/shared/inventory/burialCapacity.js';
import StaffDashboard from '../cemetery/StaffDashboard.jsx';
import CPDOAnalytics from '../cpdo/CPDOAnalytics.jsx';
import '../mayor/MayorDashboard.css';
import MayorTrends from '../mayor/MayorTrends.jsx';
import CauseOfDeathAnalytics from '../mayor/CauseOfDeathAnalytics.jsx';
import MayorSummaryCards from '../mayor/MayorSummaryCards.jsx';
import MayorNotifications from '../mayor/MayorNotifications.jsx';
import { analyticsCemetery, mayorMonthlyReport } from '../../../utils/shared/analytics/mayorAnalytics.js';
import '../mayor/UserManagement.css';
import MayorSidebar from '../mayor/MayorSidebar.jsx';
import SectionLayoutPreview from '../cpdo/SectionLayoutPreview.jsx';
import '../cpdo/SectionModal.css';
import { getSectionLayout, getNichePosition } from '../../../utils/shared/maps/sectionLayout.js';
import { findPlanningSection, findSectionConflict, resolvePlanningSections } from '../../../utils/shared/maps/planningSections.js';
import { findSectionGeometryConflict, sectionOverlapMessage } from '../../../utils/cpdo/sectionOverlap.js';
import { sectionMeasurements, sectionMeasurementSummary } from '../../../utils/cpdo/sectionMeasurements.js';
import { findPlanningMapTarget } from '../../../utils/cpdo/planningMapInteraction.js';
import CPDOPlotManager from '../cpdo/CPDOPlotManager.jsx';
import { activeInventoryForZones, buildInventory, buildStackInventory, compareInventorySections, inventorySectionTotals, inventoryTotals } from '../../../utils/shared/inventory/cpdoInventory.js';
import ApartmentNicheWall, { memorialLabel } from '../cemetery/ApartmentNicheWall.jsx';
import NicheSearch from '../cemetery/NicheSearch.jsx';
import graveTrakLogo from '../../../assets/gravetrak-logo.svg';
import { selectApplicationList, applicationWaitingLabel } from '../../../utils/cmo/applicationSearch.js';
import { getElapsedMilliseconds, getAverageApprovalTiming } from '../../../utils/shared/analytics/applicationTiming.js';
import { buildUserPatch } from '../../../utils/shared/userManagement.js';
import './AdminSettings.css';
import './AdminApplications.css';
import './PlanningMap.css';
import { lazy, startTransition, Suspense, useCallback, useDeferredValue, useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet-draw'; // Import Leaflet.draw JS
import 'leaflet-draw/dist/leaflet.draw.css'; // Import Leaflet.draw CSS
import { CEMETERY_CENTER, navConfigs, normalizeAppRole, roleInfo } from '../../../data/data.js';
import { makeIcon, makeColIcon, sanitizeLatLng, useLeafletMap } from '../../../hooks/useLeafletMap.jsx'; // Corrected import path
import {
  API_BASE,
  replyCitizenRequest,
  readCitizenRequest,
  createGrave,
  deleteGrave,
  fetchGraves,
  fetchBurialApplications,
  fetchBurialAnalytics,
  coalesceOfficeRead,
  fetchReportAnalytics,
  fetchBurialApplication,
  notifyApplicationIssue,
  reviewBurialDocument,
  completeDocumentReview,
  rescheduleAppointment,
  cancelAppointment,
  fetchUsers,
  fetchOfficeAuditExport,
  rejectBurialApplication,
  createUser,
  getProfile,
  updateUser,
  fetchCompactColumbariums,
  fetchNicheCapacity,
  fetchPlotCapacity,
  fetchMayorApplicationQueue,
  fetchMayorWorkspaceRevision,
  saveNicheOccupants,
  archiveNicheOccupants,
  restoreNicheOccupants,
  transferColumbarium,
  createColumbarium,
  createColumbariumSection,
  fetchCemeterySections,
  fetchCemeteries,
  fetchBurialPlots,
  fetchBurialPlotSummary,
  generateBurialPlotLayout,
  createCemeterySection,
  updateCemeterySection,
  deleteCemeterySection,
  fetchCemeteryPathways,
  createCemeteryPathway,
  updateCemeteryPathway,
  deleteCemeteryPathway
} from '../../../api.js';
import useCitizenRequests from '../../../hooks/useCitizenRequests.js';
import { requestMessages } from '../../../utils/shared/citizenRequests.js';
import CustomDatePicker from '../../CustomDatePicker.jsx';
import ScheduleInterviewModal from '../mayor/ScheduleInterviewModal.jsx';
import ApplicationsWorkspace, { ApplicationCard, ApplicationAppointment, ApplicationEmptyState, ApplicationTransferCard, ApplicationSelectionBar, ApplicationIcon } from '../mayor/ApplicationsWorkspace.jsx';
import UserSettings from '../../UserSettings.jsx';
import EmailVerificationPanel from '../../EmailVerificationPanel.jsx';
import rawAnotherMapData from '../../../../anothermap.json';
import { buildSavedSectionPlotFeatures, getSavedSectionStatusColor, legacyTwoSidedCorners, useFirstToFourthGridEdges } from '../../../utils/shared/maps/savedSectionLayout.js';

function lazyOfficePanel(load) {
  const Panel = lazy(load);
  return function OfficePanel(props) {
    return <Suspense fallback={<p className="office-panel-loading" role="status">Loading?</p>}><Panel {...props} /></Suspense>;
  };
}

const MayorApplicationArchive = lazyOfficePanel(() => import('../mayor/MayorApplicationArchive.jsx'));
const NicheRecords = lazyOfficePanel(() => import('../shared/NicheRecords.jsx'));
const CemeteryReports = lazyOfficePanel(() => import('../cemetery/CemeteryReports.jsx'));
const ReportSubmissions = lazyOfficePanel(() => import('../cemetery/ReportSubmissions.jsx'));
const ReportApplications = lazyOfficePanel(() => import('../cemetery/ReportApplications.jsx'));
const BurialRecords = lazyOfficePanel(() => import('../cemetery/BurialRecords.jsx'));
const NotificationLogs = lazyOfficePanel(() => import('../mayor/NotificationLogs.jsx'));
const CPDOPlotRecords = lazyOfficePanel(() => import('../cpdo/CPDOPlotRecords.jsx'));
const loadDocumentReview = () => import('../mayor/DocumentCompletenessReview.jsx');
const DocumentCompletenessReview = lazyOfficePanel(loadDocumentReview);
const OfficeAuditLogs = lazyOfficePanel(() => import('../shared/OfficeAuditLogs.jsx'));

const ANOTHER_CEMETERY_CENTER = [13.931237218126718, 121.62076352291137];
const FAST_PROCESSING_TARGET_MS = 15 * 60 * 1000;
const PLOT_STATUS_COLORS = {
  available: '#1687C9',
  occupied: '#075985',
  maintenance: '#DC3545',
};
const SECTION_UTILIZATION_COLORS = { low: '#1687C9', moderate: '#64748B', high: '#DC3545' };
// Staff and planning maps share status colors so switching roles is consistent.
const PLANNING_PLOT_COLORS = PLOT_STATUS_COLORS;
const STAFF_PLOT_COLORS = { ...PLOT_STATUS_COLORS, reserved: '#7c3aed' };
// Keep the overview calm; individual grave dividers become useful up close.
const planningPlotWeight = zoom => zoom >= 22 ? 0.65 : zoom >= 20 ? 0.3 : 0;
const UNKNOWN_PLOT_COLOR = '#CBD5E1';

const getRecordCemetery = analyticsCemetery;
const isAssignedStatus = status => status === 'slot_assigned' || status === 'fully_approved';
const isFinalizedApplication = app => isAssignedStatus(app.status) || app.status === 'completed';

function normalizeOfficeApplication(app) {
  // Approval/assignment/completion must come from the saved API record.
  const st = String(app.status || 'pending').toLowerCase();
  let display = app.status_display || st;

  if (st === 'approved') display = 'Approved';
  else if (st === 'documents_complete') display = 'Ready for Scheduling';
  else if (st === 'rejected') display = 'Disapproved';
  else if (['scheduled', 'for_interview'].includes(st)) display = 'Scheduled';
  else if (isAssignedStatus(st)) display = 'Approved & Assigned';
  else if (st === 'completed') display = 'Completed';
  else if (st === 'action_required') display = 'Action Required';
  else if (['pending_review', 'pending', 'review'].includes(st.toLowerCase())) display = 'In Review';

  let calcAge = app.deceased_age;
  if (app.deceased_date_of_birth) {
    const bDate = new Date(app.deceased_date_of_birth);
    const eDate = app.deceased_date_of_death ? new Date(app.deceased_date_of_death) : new Date();
    let age = eDate.getFullYear() - bDate.getFullYear();
    const m = eDate.getMonth() - bDate.getMonth();
    if (m < 0 || (m === 0 && eDate.getDate() < bDate.getDate())) {
      age--;
    }
    if (!isNaN(age) && age >= 0) calcAge = age;
  }

  const interview = app.interview_info;
  return {
    ...app,
    status: st,
    status_display: display,
    deceased_age: calcAge !== null && calcAge !== undefined && calcAge !== '' ? calcAge.toString() : '',
    interview_date: interview?.scheduled_date || app.interview_date,
    interview_time: interview?.scheduled_time || app.interview_time,
    interview_location: interview?.location || app.interview_location
  };
}

function belongsToCemeteryOrIsUnassigned(record, cemetery) {
  const recordCemetery = getRecordCemetery(record);
  return recordCemetery === null || recordCemetery === cemetery;
}

// The exported New Cemetery GeoJSON contains duplicate geometries with
// different style metadata. Drawing both copies duplicates every section,
// generated plot, and pathway hit area on the planning map.
const anotherMapData = (() => {
  const seen = new Set();
  return {
    ...rawAnotherMapData,
    features: (rawAnotherMapData.features || []).filter(feature => {
      const key = JSON.stringify(feature.geometry);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  };
})();

const RBAC_PERMISSION_OPTIONS = [
  ['manage_users', 'Manage users'],
  ['assign_roles', 'Assign roles'],
  ['manage_permissions', 'Manage permissions'],
  ['manage_applications', 'Manage applications'],
  ['review_documents', 'Review document completeness'],
  ['manage_burial_records', 'Manage burial records'],
  ['manage_appointments', 'Manage appointments'],
  ['manage_gis', 'Manage GIS information'],
  ['manage_zoning', 'Manage zoning and sections'],
  ['manage_plots', 'Manage plots and columbarium'],
  ['allocate_plots', 'Allocate plots'],
  ['manage_grave_status', 'Manage grave status'],
  ['generate_reports', 'Generate reports'],
];

const USER_ROLE_LABELS = { mayor: 'CMO Super Administrator', staff: 'Cemetery Staff', planning: 'CPDO Administrator', user: 'Citizen', admin: 'Administrator' };

const siteData = alignSectionCollection({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { type: 'boundary' }, geometry: oldCemeteryBoundary },
    { type: 'Feature', properties: { id: 'A', name: 'section A' }, geometry: { type: 'Polygon', coordinates: [[[121.6203214791338, 13.93855488284199], [121.6205836356741, 13.93870262747862], [121.6205599091991, 13.93874216581273], [121.6202991675655, 13.93860249552575], [121.6203214791338, 13.93855488284199]]] } },
    { type: 'Feature', properties: { id: 'B', name: 'section B' }, geometry: { type: 'Polygon', coordinates: [[[121.6203585162256, 13.93849364973904], [121.620619326257, 13.93863210524747], [121.6205960742709, 13.93867897263909], [121.6203320005097, 13.93853997960028], [121.6203585162256, 13.93849364973904]]] } },
    { type: 'Feature', properties: { id: 'C', name: 'section C' }, geometry: { type: 'Polygon', coordinates: [[[121.6203918539242, 13.93843281684503], [121.6206526371996, 13.9385704710939], [121.6206298176826, 13.93861144757171], [121.6203683462329, 13.93847625955412], [121.6203918539242, 13.93843281684503]]] } },
    { type: 'Feature', properties: { id: 'D', name: 'section D' }, geometry: { type: 'Polygon', coordinates: [[[121.6204229893675, 13.9383686592039], [121.6206906474492, 13.93850328632113], [121.6206657355948, 13.93854946151564], [121.6204018509775, 13.93841084974111], [121.6204229893675, 13.9383686592039]]] } },
    { type: 'Feature', properties: { id: 'E', name: 'section E' }, geometry: { type: 'Polygon', coordinates: [[[121.620458866835, 13.93830488512019], [121.6207246560416, 13.93843918736268], [121.6206990834441, 13.93848257222731], [121.6204354676256, 13.938346065936], [121.620458866835, 13.93830488512019]]] } },
    { type: 'Feature', properties: { id: 'F', name: 'section F' }, geometry: { type: 'Polygon', coordinates: [[[121.6204926576898, 13.93824001947731], [121.6207581789731, 13.93837881378557], [121.6207372737701, 13.938416721725], [121.6204693004073, 13.93828306627575], [121.6204926576898, 13.93824001947731]]] } },
    { type: 'Feature', properties: { id: 'G', name: 'section G' }, geometry: { type: 'Polygon', coordinates: [[[121.6207752074491, 13.93834197643966], [121.6205138194776, 13.93820770218513], [121.6205327819279, 13.93817321488939], [121.6207929600694, 13.93830395172877], [121.6207752074491, 13.93834197643966]]] } },
    { type: 'Feature', properties: { id: 'H', name: 'section H' }, geometry: { type: 'Polygon', coordinates: [[[121.6208044845237, 13.93828290291656], [121.6205460499875, 13.93814866899483], [121.6205664342077, 13.93811419562238], [121.6208288200862, 13.93823858571403], [121.6208044845237, 13.93828290291656]]] } },
    { type: 'Feature', properties: { id: 'I', name: 'section I' }, geometry: { type: 'Polygon', coordinates: [[[121.6205805688525, 13.93807695086402], [121.6208376068272, 13.93821696851735], [121.6208629281162, 13.93817737084802], [121.6206036455713, 13.93803629148019], [121.6205805688525, 13.93807695086402]]] } },
    { type: 'Feature', properties: { id: 'J', name: 'section J' }, geometry: { type: 'Polygon', coordinates: [[[121.6206105969996, 13.9380139951728], [121.6208746647334, 13.93815336837249], [121.6208978005792, 13.93811108737267], [121.6206368598003, 13.93797154249795], [121.6206105969996, 13.9380139951728]]] } },
    { type: 'Feature', properties: { id: 'K', name: 'section K' }, geometry: { type: 'Polygon', coordinates: [[[121.6206700242037, 13.93790621219462], [121.6209336626595, 13.93804440680938], [121.6209112588027, 13.93808784284815], [121.620648278562, 13.93795135801644], [121.6206700242037, 13.93790621219462]]] } },
    { type: 'Feature', properties: { id: 'L', name: 'section L' }, geometry: { type: 'Polygon', coordinates: [[[121.620706076701, 13.93784107389464], [121.6209663616919, 13.93798271996177], [121.6209440725993, 13.93802530582063], [121.6206816294046, 13.93788791211609], [121.620706076701, 13.93784107389464]]] } },
    { type: 'Feature', properties: { id: 'M', name: 'section M' }, geometry: { type: 'Polygon', coordinates: [[[121.6207401390505, 13.93777573012798], [121.6210046380642, 13.93791655736139], [121.6209795767243, 13.93795582643999], [121.6207175814478, 13.93782014619143], [121.6207401390505, 13.93777573012798]]] } },
    { type: 'Feature', properties: { id: 'N', name: 'section N' }, geometry: { type: 'Polygon', coordinates: [[[121.6207738097278, 13.93771875273085], [121.6210368182704, 13.9378529697783], [121.621013724712, 13.93789440987628], [121.6207527579764, 13.93775982722373], [121.6207738097278, 13.93771875273085]]] } }
  ],
});

function getSectionColor(id) {
  const colors = ['#1687C9', '#ce1126', '#0B67A0', '#ef4444', '#1687C9', '#b91c1c', '#1687C9'];
  return colors[id.charCodeAt(0) % colors.length];
}

function normalizeSectionName(section) {
  if (!section) return '';
  let text = String(section).trim();
  text = text.replace(/^Section\s+(?=Expansion Area)/i, '');
  text = text.replace(/^Expansion Area/i, 'Section');
  if (text.length === 1 && /[A-Za-z]/.test(text)) return `Section ${text.toUpperCase()}`;
  const upper = text.replace(/^(sec(?:tion)?\s*)/i, 'Section ');
  const match = upper.match(/^Section\s*([A-Za-z])$/i);
  if (match) return `Section ${match[1].toUpperCase()}`;
  return upper;
}

function formatElapsedDuration(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return '—';
  const totalMinutes = Math.floor(milliseconds / 60000);
  if (milliseconds > 0 && totalMinutes === 0) return '<1 min';
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours ? `${days} d ${remainingHours} hr` : `${days} d`;
}

function formatProcessingDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date unavailable';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function getMapType(section) {
  return 'old';
}

// Google Earth copies coordinates as degrees/minutes/seconds, while GeoJSON
// stores decimal longitude/latitude. Accept one pasted pair per corner.
function parseGoogleEarthCoordinatePair(value) {
  const matches = [...String(value).matchAll(/(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*["″”]?\s*([NSEW])/gi)];
  if (matches.length !== 2) return null;
  const converted = matches.map(match => {
    const degrees = Number(match[1]), minutes = Number(match[2]), seconds = Number(match[3]);
    const hemisphere = match[4].toUpperCase();
    if (minutes >= 60 || seconds >= 60) return null;
    const decimal = degrees + minutes / 60 + seconds / 3600;
    if (decimal > (hemisphere === 'N' || hemisphere === 'S' ? 90 : 180)) return null;
    return { hemisphere, decimal: hemisphere === 'S' || hemisphere === 'W' ? -decimal : decimal };
  });
  if (converted.includes(null)) return null;
  const latitude = converted.find(item => item.hemisphere === 'N' || item.hemisphere === 'S');
  const longitude = converted.find(item => item.hemisphere === 'E' || item.hemisphere === 'W');
  return latitude && longitude ? { lat: latitude.decimal.toFixed(8), lng: longitude.decimal.toFixed(8) } : null;
}

const processSlots = (slots) => slots.map(s => {
  let cMap = s.cemetery_map || s.cemeteryMap;
  if (s.id && s.id.includes('-new-')) cMap = 'new'; // Auto-repair corrupted records
  if (s.id && s.id.includes('-old-')) cMap = 'old'; // Auto-repair corrupted records
  return {
    ...s,
    cemeteryMap: cMap || 'old'
  };
});

const pathwaysGeoJson = {
  "type": "FeatureCollection",
  "features": [
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6203097766633, 13.93899233350628 ], [ 121.6203584928815, 13.93866505589906 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6203589624657, 13.93866570137616 ], [ 121.6202633991534, 13.9386157604762 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6202636336396, 13.93861599133661 ], [ 121.6207691259841, 13.93768972950759 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6207696626524, 13.93768844156369 ], [ 121.6210990304713, 13.93785539984345 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6210988777536, 13.93785570890425 ], [ 121.6205429698922, 13.9388352505232 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6203102036869, 13.93899271768179 ], [ 121.620542510091, 13.93883577310531 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6205693025217, 13.93878730958559 ], [ 121.6203585210953, 13.9386656315023 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6206169233314, 13.93870519321376 ], [ 121.6203040047124, 13.93854128185203 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6203401274686, 13.9384832545099 ], [ 121.620645619438, 13.93864156157817 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6203699208617, 13.93841603949021 ], [ 121.6206882841611, 13.93857896318904 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6204089369007, 13.93835273026727 ], [ 121.6207266606266, 13.93851093509283 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6204447661765, 13.93828480202759 ], [ 121.620765687285, 13.93844332484876 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6207986009202, 13.93838313067971 ], [ 121.6204845516553, 13.93821377737424 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6208361631577, 13.93831639836455 ], [ 121.6205207165578, 13.93814063083429 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6208719831922, 13.93825444009267 ], [ 121.6205554134991, 13.93808348036579 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6209115950159, 13.93818775444382 ], [ 121.6205857579615, 13.93801831042932 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6209447733714, 13.93812333800867 ], [ 121.6206199135002, 13.93795400783719 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6209809616032, 13.93806441225721 ], [ 121.6206536863501, 13.93788730897051 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6210206418197, 13.93799310174213 ], [ 121.6206948283482, 13.93782388134606 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6210545088034, 13.93793320622179 ], [ 121.6207310628712, 13.93776074103812 ] ] } },
    { "type": "Feature", "geometry": { "type": "LineString", "coordinates": [ [ 121.6203102062417, 13.93899248769833 ], [ 121.6197641462361, 13.93933006880536 ] ] } }
  ]
};

const gravePlotsCache = {};

function generateGravePlots(sectionPolygon, sectionId, rows = 42, cemeteryMap = 'old') {
    // A map may contain separate polygons with the same section label (for
    // example, New Cemetery's two Section R areas). Geometry must be part of
    // the key or the second area reuses plots drawn at the first area.
    const cacheKey = `${sectionId}-${rows}-${cemeteryMap}-${JSON.stringify(sectionPolygon.coordinates)}`;
    if (gravePlotsCache[cacheKey]) return gravePlotsCache[cacheKey];
    if (typeof window.turf === 'undefined') return { type: "FeatureCollection", features: [] };
    const turf = window.turf;
    const coords = sectionPolygon.coordinates[0];

    const get2D = (c) => [c[0], c[1]];
    const p0 = get2D(coords[0]); 
    const p1 = get2D(coords[1]); 
    const p2 = get2D(coords[2]); 
    const p3 = get2D(coords[3]); 

    const rightEdge = turf.lineString([p0, p1]);
    const leftEdge = turf.lineString([p3, p2]);

    const leftLength = turf.length(leftEdge, {units: 'meters'});
    const rightLength = turf.length(rightEdge, {units: 'meters'});
    
    const leftStep = leftLength / rows;
    const rightStep = rightLength / rows;
    
    const leftPts = [];
    const rightPts = [];
    const centerPts = [];
    
    for (let i = 0; i <= rows; i++) {
        const lPt = turf.along(leftEdge, i * leftStep, {units: 'meters'}).geometry.coordinates;
        const rPt = turf.along(rightEdge, i * rightStep, {units: 'meters'}).geometry.coordinates;
        leftPts.push(lPt);
        rightPts.push(rPt);
        const cPt = turf.midpoint(turf.point(lPt), turf.point(rPt)).geometry.coordinates;
        centerPts.push(cPt);
    }

    const gravePlots = [];
    for (let i = 0; i < rows; i++) {
        const baseName = sectionId.toLowerCase().startsWith('section') ? sectionId : `Section ${sectionId}`;
        const leftFrontCoord = [leftPts[i][1], leftPts[i][0]]; 
        const rightFrontCoord = [rightPts[i][1], rightPts[i][0]];
        const leftPlot = turf.polygon([[leftPts[i], leftPts[i+1], centerPts[i+1], centerPts[i], leftPts[i]]], {
            "plotNumber": i + 1, "side": "Front", "name": `${baseName}-C${i + 1}`, "section": sectionId, "row": 1, "column": i + 1, "frontCoord": leftFrontCoord, "cemeteryMap": cemeteryMap // Added cemeteryMap
        });
        const rightPlot = turf.polygon([[centerPts[i], centerPts[i+1], rightPts[i+1], rightPts[i], centerPts[i]]], {
            "plotNumber": i + 1, "side": "Back", "name": `${baseName}-C${i + (rows + 1)}`, "section": sectionId, "row": 2, "column": i + 1, "frontCoord": rightFrontCoord, "cemeteryMap": cemeteryMap // Added cemeteryMap
        });
        gravePlots.push(leftPlot);
        gravePlots.push(rightPlot);
    }
    const result = { "type": "FeatureCollection", "features": gravePlots };
    gravePlotsCache[cacheKey] = result;
    return result;
}

const getIcon = (id, panel) => {
  const defaultProps = { viewBox: "0 0 24 24", width: "22", height: "22", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" };
  if (id === 'cemetery-map') return <svg {...defaultProps}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>;
  if (panel === 'panel-settings') return <svg {...defaultProps}><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1 0-2.83 2 2 0 0 1 0-2.83l.06.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>;
  if (id === 'transfer-plot' || panel === 'panel-transfer-plot') return <svg {...defaultProps}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
  
  if (id === 'columbarium') return <svg {...defaultProps}><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="2"></line><line x1="15" y1="22" x2="15" y2="2"></line><line x1="4" y1="10" x2="20" y2="10"></line><line x1="4" y1="16" x2="20" y2="16"></line></svg>;
  if (id === 'columbarium-records') return <svg {...defaultProps}><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="2"></line><line x1="15" y1="22" x2="15" y2="2"></line><line x1="4" y1="10" x2="20" y2="10"></line><line x1="4" y1="16" x2="20" y2="16"></line></svg>;
  if (id === 'approvals') return <svg {...defaultProps}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>;
  if (id === 'mayor-dash') return <svg {...defaultProps}><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>;
  if (id === 'notification-logs') return <svg {...defaultProps}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></svg>;
  if (id === 'planning') return <svg {...defaultProps}><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon><line x1="8" y1="2" x2="8" y2="18"></line><line x1="16" y1="6" x2="16" y2="22"></line></svg>;
  if (id === 'graves') return <svg {...defaultProps}><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="7" y1="9" x2="17" y2="9"></line><line x1="7" y1="13" x2="17" y2="13"></line><line x1="7" y1="17" x2="13" y2="17"></line></svg>;
  if (id === 'users') return <svg {...defaultProps}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>;
  if (id === 'reports') return <svg {...defaultProps}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
  if (id === 'archive' || id === 'planning-archive') return <svg {...defaultProps}><polyline points="21 8 21 21 3 21 3 8"></polyline><rect x="1" y="3" width="22" height="5"></rect><line x1="10" y1="12" x2="14" y2="12"></line></svg>;
  if (id === 'admin-dash') return <svg {...defaultProps}><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>;
  if (id === 'planning-dash') return <svg {...defaultProps}><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>;
  return null;
};

/**
 * Compatibility workspace retained while office features are migrated into the
 * dedicated admin modules. It deliberately owns its state per mounted office,
 * so switching offices cannot leak transient state between roles.
 */
export function LegacyAdminWorkspace({ active, role, roleInfo: currentRoleInfo, onLogout, theme, onToggleTheme, onShowLanding, accountId, account, onAccountUpdate, appearance }) {
  const appRole = normalizeAppRole(role);
  const basePanels = navConfigs[appRole] || navConfigs.staff || [];
  const panels = useMemo(() => {
    let p = [...basePanels];

    // Inject Dashboard for Admin
    if (appRole === 'staff' && !p.some(item => item.id === 'admin-dash')) {
      p.unshift({ id: 'admin-dash', label: 'Admin Dashboard', ico: '📊', panel: 'panel-admin-dash' });
    }

    // Inject Dashboard for Planning
    if (appRole === 'planning' && !p.some(item => item.id === 'planning-dash')) {
      p.unshift({ id: 'planning-dash', label: 'Planning Dashboard', ico: '📈', panel: 'panel-planning-dash' });
    }

    if (appRole === 'planning' && !p.some(item => item.id === 'columbarium')) {
      const insertIdx = p.findIndex(item => item.id === 'graves');
      const newItems = [
        { id: 'columbarium-records', label: 'Niche Records', ico: '🏛', panel: 'panel-columbarium-records' },
        { id: 'columbarium', label: 'Apartment Niches', ico: '🗄️', panel: 'panel-columbarium' }
      ];
      if (insertIdx !== -1) {
        p.splice(insertIdx + 1, 0, ...newItems);
      } else {
        p.push(...newItems);
      }
    }
    return p;
  }, [basePanels, appRole]);

  const [selectedPanel, setSelectedPanel] = useState(panels[0]?.panel || 'panel-planning');
  const isPlanningRole = appRole === 'planning';
  const isStaffRole = appRole === 'staff';
  const isMayorRole = appRole === 'mayor';
  const maintenance = useMaintenanceRequests(active && (isStaffRole || isPlanningRole));
  const [maintenanceTarget, setMaintenanceTarget] = useState(null);
  const [maintenanceDetailId, setMaintenanceDetailId] = useState(null);
  const maintenanceDetail = maintenance.rows.find(item => item.id === maintenanceDetailId);
  const maintenanceNicheIds = useMemo(() => new Set(maintenance.rows.filter(activeMaintenance).map(item => item.niche_id).filter(Boolean)), [maintenance.rows]);
  const openMaintenance = report => {
    setMaintenanceDetailId(report.id);
    maintenance.markRead(report.id).catch(() => {});
  };
  const [graveData, setGraveData] = useState([]);
  const [cemeteries, setCemeteries] = useState([]);
  const [sharedMapSections, setSharedMapSections] = useState([]);
  const [staffMapReady, setStaffMapReady] = useState(false);
  const [staffMapRenderState, setStaffMapRenderState] = useState('loading');
  const [planningMapRenderState, setPlanningMapRenderState] = useState('loading');
  const [staffMapLoadError, setStaffMapLoadError] = useState('');
  const [sharedMapPathways, setSharedMapPathways] = useState([]);
  const [groundPlots, setGroundPlots] = useState([]);
  const groundPlotsBySection = useMemo(() => {
    const groups = new Map();
    for (const plot of groundPlots) {
      const key = String(plot.section_record);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(plot);
    }
    return groups;
  }, [groundPlots]);
  const [plotManagerTarget, setPlotManagerTarget] = useState(null);
  const [groundPlotSummary, setGroundPlotSummary] = useState({ total: 0, available: 0, occupied: 0, maintenance: 0, sections: [] });
  const [plotStatusFilter, setPlotStatusFilter] = useState('all');
  const [plotSectionFilter, setPlotSectionFilter] = useState('all');
  const planningMapFiltersRef = useRef({ section: plotSectionFilter, status: plotStatusFilter });
  useEffect(() => {
    planningMapFiltersRef.current = { section: plotSectionFilter, status: plotStatusFilter };
  }, [plotSectionFilter, plotStatusFilter]);
  const [plotDataError, setPlotDataError] = useState('');
  const [groundPlotsLoading, setGroundPlotsLoading] = useState(false);
  const groundPlotsRef = useRef([]);
  const lucenaGraveData = useMemo(() => {
    return graveData.filter(g => {
      const lat = parseFloat(g.latitude || g.latlng?.[0] || 0);
      // Assuming Lucena City is within this latitude range (adjust if needed)
      return lat > 0 && lat < 14.0; 
    });
  }, [graveData]);

  const occupiedGraveCount = useMemo(() => lucenaGraveData.filter((grave) => grave.status === 'occupied').length, [lucenaGraveData]);
  const availableGraveCount = useMemo(() => lucenaGraveData.filter((grave) => grave.status === 'available').length, [lucenaGraveData]);
  const [newGrave, setNewGrave] = useState({
    grave_id: '',
    name: '',
    dates: '',
    location: '',
    status: 'available',
    latitude: 14.48,
    longitude: 120.897,
    notes: '',
  });
  const [error, setError] = useState('');
  const [columbariumSection, setColumbariumSection] = useState('Section A');
  const [nicheFocusTarget, setNicheFocusTarget] = useState(null);
  const [staffMapSearchTarget, setStaffMapSearchTarget] = useState(null);
  const [staffMapSelection, setStaffMapSelection] = useState(null);
  const [staffMapFiltersOpen, setStaffMapFiltersOpen] = useState(true);
  const closeStaffMapDetails = useCallback(() => setStaffMapSelection(null), []);
  const [columbariumFilter, setColumbariumFilter] = useState('all');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [editingGraveId, setEditingGraveId] = useState(null);
  const [viewingGrave, setViewingGrave] = useState(null);
  const [assigningGraveId, setAssigningGraveId] = useState(null);
  const adminMapContainer = useRef(null); // This is correct for the DOM element
  const staffBasemapTarget = useRef(null);
  const [activeColumbariumMap, setActiveColumbariumMap] = useState('old'); // 'old' or 'new'

  const planningMapContainer = useRef(null);
  const planningBasemapTarget = useRef(null);
  const [approvedApps, setApprovedApps] = useState([]);
  const [scheduledApps, setScheduledApps] = useState([]);
  const [cancelledApps, setCancelledApps] = useState([]);
  const [allBurialApplications, setAllBurialApplications] = useState([]);
  const assignedApps = useMemo(() => allBurialApplications.filter(app => isAssignedStatus(app.status)), [allBurialApplications]);
  const [mayorApplicationsLoading, setMayorApplicationsLoading] = useState(true);
  const mayorAppPollSnapshot = useRef(null);
  const causeAnalyticsContainer = useRef(null);
  const [causeAnalyticsVisible, setCauseAnalyticsVisible] = useState(false);
  useEffect(() => {
    if (!active || !isMayorRole || selectedPanel !== 'panel-mayor-dash' || causeAnalyticsVisible) return;
    const container = causeAnalyticsContainer.current;
    if (!container) return;
    if (!window.IntersectionObserver) { setCauseAnalyticsVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setCauseAnalyticsVisible(true);
    }, { rootMargin: '200px' });
    observer.observe(container);
    return () => observer.disconnect();
  }, [active, isMayorRole, selectedPanel, causeAnalyticsVisible]);
  const [mayorNicheCapacity, setMayorNicheCapacity] = useState(null);
  const [mayorNicheCapacityError, setMayorNicheCapacityError] = useState('');
  const [mayorPlotCapacity, setMayorPlotCapacity] = useState(null);
  const [mayorPlotCapacityError, setMayorPlotCapacityError] = useState('');
  useEffect(() => {
    if (!active || !isMayorRole || selectedPanel !== 'panel-mayor-dash') return;
    const controller = new AbortController();
    fetchPlotCapacity(controller.signal).then(result => {
      if (!Array.isArray(result.capacity)) throw new Error('Plot totals could not be loaded.');
      if (!controller.signal.aborted) {
        setMayorPlotCapacity(result.capacity);
        setMayorPlotCapacityError('');
      }
    }).catch(error => {
      if (!controller.signal.aborted) setMayorPlotCapacityError(error.message);
    });
    return () => controller.abort();
  }, [active, isMayorRole, selectedPanel]);
  useEffect(() => {
    if (!active || !isMayorRole || selectedPanel !== 'panel-mayor-dash') return;
    const controller = new AbortController();
    fetchNicheCapacity(controller.signal).then(result => {
      const rows = Array.isArray(result) ? result : result.capacity;
      if (!Array.isArray(rows)) throw new Error('Niche capacity could not be loaded.');
      if (!controller.signal.aborted) {
        setMayorNicheCapacity(rows);
        setMayorNicheCapacityError('');
      }
    }).catch(error => {
      if (!controller.signal.aborted) setMayorNicheCapacityError(error.message);
    });
    return () => controller.abort();
  }, [active, isMayorRole, selectedPanel]);
  const [mayorApplicationsError, setMayorApplicationsError] = useState('');
  const [mayorGravesReady, setMayorGravesReady] = useState(false);
  const [mayorGravesError, setMayorGravesError] = useState('');
  const [confirmedBurialRecords, setConfirmedBurialRecords] = useState([]);
  const [burialRecordsLoading, setBurialRecordsLoading] = useState(true);
  const [burialRecordsError, setBurialRecordsError] = useState('');
  const [burialAnalyticsReloadToken, setBurialAnalyticsReloadToken] = useState(0);
  useEffect(() => {
    if (!active || !(isMayorRole && selectedPanel === 'panel-mayor-dash' || isStaffRole && selectedPanel === 'panel-admin-dash')) return;
    const controller = new AbortController();
    let timer;
    let pending = false;
    setBurialRecordsLoading(true);
    const refresh = async () => {
      if (pending || document.hidden || controller.signal.aborted) return;
      clearTimeout(timer);
      pending = true;
      try {
        const rows = await fetchBurialAnalytics(controller.signal);
        if (!Array.isArray(rows)) throw new Error('Unexpected burial records response.');
        if (!controller.signal.aborted) { setConfirmedBurialRecords(rows); setBurialRecordsError(''); }
      } catch {
        if (!controller.signal.aborted) setBurialRecordsError('Burial records could not be loaded. Refresh to retry.');
      } finally {
        pending = false;
        if (!controller.signal.aborted) {
          setBurialRecordsLoading(false);
          if (!document.hidden) timer = setTimeout(refresh, 15000);
        }
      }
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort(); clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, isMayorRole, isStaffRole, selectedPanel, burialAnalyticsReloadToken]);
  const [archivedCancelledApps, setArchivedCancelledApps] = useState(() => JSON.parse(localStorage.getItem('gravetrak_archived_cancelled_apps') || '[]'));
  const [selectedCancelledApps, setSelectedCancelledApps] = useState([]);
  const [selectedPendingApps, setSelectedPendingApps] = useState([]);
  const [cancelledNotifs, setCancelledNotifs] = useState([]);
  const requestInbox = useCitizenRequests(active && isMayorRole);
  const mayorArchive = useMayorRecordArchive(active && isMayorRole);
  const [transferRecordView, setTransferRecordView] = useState('open');
  const closedTransferRequests = useMemo(() => requestMessages(requestInbox.rows).filter(closedTransfer), [requestInbox.rows]);
  const supportMessages = useMemo(() => requestMessages(requestInbox.rows).filter(row => !row.resolved), [requestInbox.rows]);
  const [replyBusy, setReplyBusy] = useState(false);
  const replyPending = useRef(false);
  const [viewSupportMsg, setViewSupportMsg] = useState(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [appTab, setAppTab] = useState('pending');
  const [applicationPages, setApplicationPages] = useState({});

  const allTransferRequests = useMemo(() => supportMessages.filter(m => m.message && m.message.includes('TRANSFER PLOT REQUEST')), [supportMessages]);
  const regularMessages = useMemo(() => supportMessages.filter(m => !(m.message && m.message.includes('TRANSFER PLOT REQUEST'))), [supportMessages]);
  
  // States for the assignment modal
  const [pendingApps, setPendingApps] = useState([]);
  const [applicationSearch, setApplicationSearch] = useState('');
  const [applicationFilters, setApplicationFilters] = useState({ from: '', to: '', order: 'newest' });
  const changeApplicationFilters = patch => {
    setApplicationFilters(current => ({ ...current, ...patch }));
    setApplicationPages({});
    setSelectedPendingApps([]);
    setSelectedCancelledApps([]);
  };
  useEffect(() => {
    setSelectedPendingApps([]);
    setSelectedCancelledApps([]);
  }, [appTab, applicationPages]);
  const [officeSearchQuery, setOfficeSearchQuery] = useState('');
  const changeApplicationSearch = value => {
    setApplicationSearch(value);
    setApplicationPages({});
    setSelectedPendingApps([]);
    setSelectedCancelledApps([]);
  };
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const inboxRef = useRef(null);
  const isMountedRef = useRef(false);
  const passiveTimeoutsRef = useRef([]);

  // States for documents modal and notify modal
  const [isDocumentsModalOpen, setIsDocumentsModalOpen] = useState(false);
  const [selectedAppForDocs, setSelectedAppForDocs] = useState(null);
  const [openingDocumentsId, setOpeningDocumentsId] = useState(null);
  const openingDocumentsRequest = useRef(null);
  useEffect(() => () => openingDocumentsRequest.current?.controller.abort(), []);
  const [rejectReason, setRejectReason] = useState('');
  const [isNotifyModalOpen, setIsNotifyModalOpen] = useState(false);
  const [selectedAppForNotify, setSelectedAppForNotify] = useState(null);
  const [notifyMessage, setNotifyMessage] = useState('');
  const [notifyRecipient, setNotifyRecipient] = useState('Loading recipient…');
  const [notifyBusy, setNotifyBusy] = useState(false);
  const notifyKey = useRef(null);

  // States for Interview Modal
  const [isInterviewModalOpen, setIsInterviewModalOpen] = useState(false);
  const [selectedAppForInterview, setSelectedAppForInterview] = useState(null);

  // States for Columbarium Slot Modal
  const [isSlotModalOpen, setIsSlotModalOpen] = useState(false);
  const [nicheRecordBusy, setNicheRecordBusy] = useState(false);
  const nicheRecordPending = useRef(false);
  const [selectedSlotDetails, setSelectedSlotDetails] = useState(null);
  const [transferNote, setTransferNote] = useState('');
  const [isNicheTransferOpen, setIsNicheTransferOpen] = useState(false);
  const [isTransferringNiche, setIsTransferringNiche] = useState(false);
  const [isEditingSlotName, setIsEditingSlotName] = useState(false);
  const [editSlotName, setEditSlotName] = useState('');
  const [isManualAssignOpen, setIsManualAssignOpen] = useState(false);
  const [manualAssignFirstName, setManualAssignFirstName] = useState('');
  const [manualAssignLastName, setManualAssignLastName] = useState('');
  const [manualAssignMI, setManualAssignMI] = useState('');
  const [manualAssignSuffix, setManualAssignSuffix] = useState('');
  const [manualAssignDOB, setManualAssignDOB] = useState('');
  const [manualAssignDOD, setManualAssignDOD] = useState('');

  // States for Audit Logs and Records Table
  const [isAuditLogsModalOpen, setIsAuditLogsModalOpen] = useState(false);

  const [recordSearch, setRecordSearch] = useState('');
  const [recordSectionFilter, setRecordSectionFilter] = useState('All Sections');
  const [columbariumPage, setColumbariumPage] = useState(1);
  const [gravePage, setGravePage] = useState(1);
  // Removed recordTab state as this panel now exclusively shows columbarium records

  // States for Rule-Based Assign Confirmation
  const [isAssignConfirmOpen, setIsAssignConfirmOpen] = useState(false);
  const [assignConfirmData, setAssignConfirmData] = useState(null);

  // States for Reports
  const [reportTab, setReportTab] = useState('pending');
  const localReportDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const reportToday = localReportDate();
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [appliedReportFilter, setAppliedReportFilter] = useState(() => ({ period: 'overall' }));
  const [reportAnalytics, setReportAnalytics] = useState(null);
  const [submittedReportPage, setSubmittedReportPage] = useState(1);
  const submittedReportTableRef = useRef(null);
  const submittedReportRows = reportAnalytics?.records || [];
  const submittedReportPageCount = Math.max(1, Math.ceil(submittedReportRows.length / 10));
  const currentSubmittedReportPage = Math.min(submittedReportPage, submittedReportPageCount);
  const visibleSubmittedReportRows = role === 'mayor'
    ? submittedReportRows.slice((currentSubmittedReportPage - 1) * 10, currentSubmittedReportPage * 10)
    : submittedReportRows;
  useEffect(() => { setSubmittedReportPage(1); }, [reportAnalytics, role]);
  const changeSubmittedReportPage = page => {
    setSubmittedReportPage(Math.max(1, Math.min(page, submittedReportPageCount)));
    submittedReportTableRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
  };
  const [reportAnalyticsError, setReportAnalyticsError] = useState('');
  const [reportAnalyticsLoading, setReportAnalyticsLoading] = useState(false);
  const [reportExporting, setReportExporting] = useState(false);
  const [reports, setReports] = useState([]);
  const [archivedReports, setArchivedReports] = useState(() => {
    const saved = localStorage.getItem('gravetrak_archived_reports');
    return saved ? JSON.parse(saved) : [];
  });
  const [archiveTab, setArchiveTab] = useState('columbarium');
  const [staffArchivedReportCount, setStaffArchivedReportCount] = useState(null);
  const [submittedReportTab, setSubmittedReportTab] = useState('pending');
  const [planningArchiveCategory, setPlanningArchiveCategory] = useState('sections');
  const nicheArchiveVisible = (selectedPanel === 'panel-archive' && archiveTab === 'columbarium')
    || (selectedPanel === 'panel-planning-archive' && planningArchiveCategory === 'columbarium');
  const nicheArchive = useNicheOccupantArchive(active && (isStaffRole || isMayorRole || isPlanningRole), nicheArchiveVisible);
  const clearedRecords = nicheArchive.rows;
  const nicheArchiveCount = nicheArchive.loading || nicheArchive.error ? '' : ` (${clearedRecords.length})`;
  const [archivedPlanningSections, setArchivedPlanningSections] = useState([]);
  const [isPlanningArchiveLoading, setIsPlanningArchiveLoading] = useState(false);
  const [planningArchiveError, setPlanningArchiveError] = useState('');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [newReport, setNewReport] = useState({ title: '', content: '' });
  
  // States for User Management
  const [users, setUsers] = useState([]);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const [userFetchError, setUserFetchError] = useState('');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [editingUser, setEditingUser] = useState(null);
  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [originalUser, setOriginalUser] = useState(null);
  const [userManager, setUserManager] = useState(null);
  const [userSaveError, setUserSaveError] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const userSaveLock = useRef(false);
  const managerCan = capability => Boolean(userManager && (userManager.permissions?.length
    ? userManager.permissions.includes(capability)
    : ['mayor', 'admin'].includes(userManager.role)));

  const [activeAdminCemetery, setActiveAdminCemetery] = useState('old'); // 'old' or 'new'
  const [staffMapStatusFilter, setStaffMapStatusFilter] = useState('all');
  const [staffMapSectionFilter, setStaffMapSectionFilter] = useState('all');
  const newCemeteryGeoJson = anotherMapData;
  
  const [activeMayorCemetery, setActiveMayorCemetery] = useState('old');

  const [activePlanningCemetery, setActivePlanningCemetery] = useState(() =>
    localStorage.getItem('gravetrak_planning_cemetery') === 'new' ? 'new' : 'old'
  );
  const [planningOverlaysReady, setPlanningOverlaysReady] = useState(false);
  const [planningReloadToken, setPlanningReloadToken] = useState(0);
  useEffect(() => {
    localStorage.setItem('gravetrak_planning_cemetery', activePlanningCemetery);
  }, [activePlanningCemetery]);
  const visibleGroundPlots = useMemo(() => groundPlots.filter((plot) => {
    if ((plot.cemetery_code || 'old') !== activePlanningCemetery) return false;
    if (plotSectionFilter !== 'all' && (plot.section_name || plot.section) !== plotSectionFilter) return false;
    if (plotStatusFilter !== 'all' && plot.status !== plotStatusFilter) return false;
    if (recordSearch) {
      const query = recordSearch.toLowerCase();
      return plot.plot_id.toLowerCase().includes(query) || (plot.location_description || '').toLowerCase().includes(query);
    }
    return true;
  }), [groundPlots, activePlanningCemetery, plotSectionFilter, plotStatusFilter, recordSearch]);
  const activeGroundPlotSummary = useMemo(() => {
    const rows = groundPlots.filter(plot => (plot.cemetery_code || 'old') === activePlanningCemetery);
    return {
      total: rows.length,
      available: rows.filter(plot => plot.status === 'available').length,
      occupied: rows.filter(plot => plot.status === 'occupied').length,
      maintenance: rows.filter(plot => plot.status === 'maintenance').length,
    };
  }, [groundPlots, activePlanningCemetery]);
  const groundPlotSectionOptions = useMemo(() => Array.from(new Set(
    groundPlots.filter(plot => (plot.cemetery_code || 'old') === activePlanningCemetery)
      .map(plot => plot.section_name || plot.section).filter(Boolean)
  )).sort(), [groundPlots, activePlanningCemetery]);
  // State to track which reports are expanded/opened
  const [expandedReports, setExpandedReports] = useState([]);

  // States for Drawing Tool
  const [isDrawingMode, setIsDrawingMode] = useState(false);
  const [newSectionGeometry, setNewSectionGeometry] = useState(null);
  const unsavedSectionLayerRef = useRef(null);
  const [isSavingSection, setIsSavingSection] = useState(false);
  const [sectionFormError, setSectionFormError] = useState('');
  const [drawPointCount, setDrawPointCount] = useState(0);
  const [isNewSectionModalOpen, setIsNewSectionModalOpen] = useState(false);
  const [isSectionMethodOpen, setIsSectionMethodOpen] = useState(false);
  const [isCoordinateModalOpen, setIsCoordinateModalOpen] = useState(false);
  const [collapsedPlanningPanels, setCollapsedPlanningPanels] = useState({ capacity: false, tools: false, zones: false });
  const [mobilePlanningPanel, setMobilePlanningPanel] = useState(null);
  const togglePlanningPanel = (panel) => {
    if (window.matchMedia('(max-width: 768px)').matches) { setMobilePlanningPanel(null); return; }
    setCollapsedPlanningPanels(current => ({ ...current, [panel]: !current[panel] }));
  };
  const [sectionCorners, setSectionCorners] = useState(Array.from({ length: 4 }, () => ({ lat: '', lng: '' })));
  const [cemeterySections, setCemeterySections] = useState([]); // Fallback Initial State: Initialize as empty array
  const activeCemeterySections = useMemo(
    () => cemeterySections.filter(section => section.properties?.is_active !== false),
    [cemeterySections]
  );
  const planningSectionsByCemetery = useMemo(() => ({
    old: resolvePlanningSections(cemeterySections, siteData.features, 'old'),
    new: resolvePlanningSections(cemeterySections, (newCemeteryGeoJson || anotherMapData)?.features || [], 'new'),
  }), [cemeterySections, newCemeteryGeoJson]);
  const zonesSidebarSections = planningSectionsByCemetery[activePlanningCemetery];
  const [cemeterySectionsError, setCemeterySectionsError] = useState('');
  const [newSectionData, setNewSectionData] = useState({ name: '', zone_code: '', description: '', is_active: true, status: 'active', estimated_stack_height: 1, rows: 1, columns: 8, orientation: 'horizontal' });
  const [editingZone, setEditingZone] = useState(null);
  const sectionOverlapContext = useRef(null);
  sectionOverlapContext.current = { sections: cemeterySections, cemetery: activePlanningCemetery, editing: editingZone };
  const warnSectionOverlap = geometry => {
    const { sections, cemetery, editing } = sectionOverlapContext.current;
    const originals = cemetery === 'new' ? anotherMapData.features : siteData.features;
    const conflict = findSectionGeometryConflict(geometry, sections, originals, {
      cemetery, excludeId: editing?.id, legacySourceName: editing?.legacySourceName,
    });
    const message = sectionOverlapMessage(conflict);
    if (message) {
      setSectionFormError(message);
      unsavedSectionLayerRef.current?.setStyle?.({ color: '#ce1126', fillColor: '#ce1126' });
      showToast(message, 'error');
    }
    return Boolean(message);
  };
  const [cemeteryPathways, setCemeteryPathways] = useState([]);
  const [isDrawingPathway, setIsDrawingPathway] = useState(false);
  const isDrawingPathwayRef = useRef(false);
  useEffect(() => {
    if ((isDrawingMode || isDrawingPathway) && window.matchMedia('(max-width: 768px)').matches) {
      setMobilePlanningPanel('tools');
      setCollapsedPlanningPanels(current => ({ ...current, tools: false }));
    }
  }, [isDrawingMode, isDrawingPathway]);
  const [pathwayPointCount, setPathwayPointCount] = useState(0);
  const [newPathwayGeometry, setNewPathwayGeometry] = useState(null);
  const [isPathwayModalOpen, setIsPathwayModalOpen] = useState(false);
  const [isSavingPathway, setIsSavingPathway] = useState(false);
  const [newPathwayData, setNewPathwayData] = useState({ name: '', pathway_type: 'walkway', width_meters: 2, description: '' });
  const [editingPathway, setEditingPathway] = useState(null);
  const planningBrowserRef = useRef(null);
  const unsavedPathwayLayerRef = useRef(null);
  useEffect(() => {
    isDrawingPathwayRef.current = isDrawingPathway;
  }, [isDrawingPathway]);
  const pathwaysSidebarItems = useMemo(() => {
    const importedIds = new Set(cemeteryPathways.map(pathway => {
      const match = String(pathway.properties?.description || '').match(/\[legacy-path:([^\]]+)\]/);
      return match?.[1];
    }).filter(Boolean));
    const sourceFeatures = activePlanningCemetery === 'new'
      ? (anotherMapData?.features || []).filter(feature => feature.geometry?.type === 'LineString' && feature.properties?.name === 'path')
      : pathwaysGeoJson.features;
    const originalPaths = sourceFeatures.map((feature, index) => {
      const sourceId = `${activePlanningCemetery}-${feature.id || index}`;
      if (importedIds.has(sourceId)) return null;
      return {
        ...feature,
        id: `legacy-path-${sourceId}`,
        isLegacyPathway: true,
        legacySourceId: sourceId,
        properties: {
          ...feature.properties,
          name: `Existing Pathway ${index + 1}`,
          pathway_type: 'road',
          width_meters: 4,
          cemetery_code: activePlanningCemetery,
        },
      };
    }).filter(Boolean);
    return [...cemeteryPathways.filter(pathway => (pathway.properties?.cemetery_code || 'old') === activePlanningCemetery), ...originalPaths];
  }, [cemeteryPathways, activePlanningCemetery]);
  const revealPathwayInSidebar = useCallback((key) => {
    if (window.matchMedia('(max-width: 768px)').matches) setMobilePlanningPanel('zones');
    setCollapsedPlanningPanels(current => ({ ...current, zones: false }));
    planningBrowserRef.current?.revealPathway(key, activePlanningCemetery);
  }, [activePlanningCemetery]);
  const revealZoneInSidebar = useCallback((name, cemetery = activePlanningCemetery) => {
    const zone = findPlanningSection(planningSectionsByCemetery[cemetery] || [], name);
    if (!zone) return;
    if (window.matchMedia('(max-width: 768px)').matches) setMobilePlanningPanel('zones');
    setActivePlanningCemetery(cemetery);
    setCollapsedPlanningPanels(current => ({ ...current, zones: false }));
    planningBrowserRef.current?.revealSection(zone.properties.name, cemetery);
  }, [activePlanningCemetery, planningSectionsByCemetery]);

  const [layoutZone, setLayoutZone] = useState(null);
  const [isGraveLayoutModalOpen, setIsGraveLayoutModalOpen] = useState(false);
  const [graveLayoutData, setGraveLayoutData] = useState({ rows: 4, columns: 8, floors: 1, orientation: 'horizontal' });
  const [isGeneratingGraveLayout, setIsGeneratingGraveLayout] = useState(false);
  const graveLayoutPreviewCount = useMemo(() => {
    const rows = Number(graveLayoutData.rows);
    const columns = Number(graveLayoutData.columns);
    const geometry = layoutZone?.geometry;
    const ring = geometry?.coordinates?.[0];
    if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || columns < 1 || !Array.isArray(ring) || ring.length < 4) return 0;
    const vertices = ring.slice(0, -1);
    if (vertices.length === 4) return rows * columns;
    const longitudes = vertices.map(point => Number(point[0]));
    const latitudes = vertices.map(point => Number(point[1]));
    const minLng = Math.min(...longitudes), maxLng = Math.max(...longitudes);
    const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes);
    let count = 0;
    for (let row = 1; row <= rows; row += 1) {
      const lat = maxLat - ((row - 0.5) / rows) * (maxLat - minLat);
      for (let column = 1; column <= columns; column += 1) {
        const lng = graveLayoutData.orientation === 'vertical'
          ? minLng + ((column - 0.5) / columns) * (maxLng - minLng)
          : minLng + ((row - 0.5) / rows) * (maxLng - minLng);
        const orientedLat = graveLayoutData.orientation === 'vertical'
          ? lat
          : maxLat - ((column - 0.5) / columns) * (maxLat - minLat);
        if (!window.turf?.booleanPointInPolygon || window.turf.booleanPointInPolygon(window.turf.point([lng, orientedLat]), geometry)) count += 1;
      }
    }
    return count;
  }, [graveLayoutData.rows, graveLayoutData.columns, graveLayoutData.orientation, layoutZone]);
  const toggleReportExpand = (id) => {
    setExpandedReports(prev => prev.includes(id) ? prev.filter(rId => rId !== id) : [...prev, id]);
  };
  const [uiScale, setUiScale] = useState(() => localStorage.getItem('gravetrak_ui_scale') || 'standard');
  const [highContrast, setHighContrast] = useState(() => localStorage.getItem('gravetrak_high_contrast') === 'true');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.innerWidth <= 768);

  // States for Top Level Toast Notifications
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const showToast = useCallback((message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast(prev => ({ ...prev, show: false })), 4000);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      passiveTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
      passiveTimeoutsRef.current = [];
    };
  }, []);

  const schedulePassiveTimeout = (callback, delay) => {
    const timeoutId = setTimeout(() => {
      passiveTimeoutsRef.current = passiveTimeoutsRef.current.filter((id) => id !== timeoutId);
      if (isMountedRef.current) callback();
    }, delay);
    passiveTimeoutsRef.current.push(timeoutId);
    return timeoutId;
  };

  const safeInvalidateMap = (mapInstance) => {
    if (!mapInstance) return;
    try {
      mapInstance.invalidateSize();
    } catch (_) {
      // Leaflet may be between layout transitions or teardown.
    }
  };

  const safeFlyToMap = (mapInstance, coords, zoom = 21) => {
    if (!mapInstance) return;
    const target = sanitizeLatLng(coords, null);
    if (!target) return;
    try {
      mapInstance.flyTo(target, zoom);
    } catch (_) {
      // Leaflet may be between panel transitions or teardown.
    }
  };

  // Function to activate drawing mode
  const removeUnsavedSectionLayer = () => {
    const layer = unsavedSectionLayerRef.current;
    const map = planningMapRef.current;
    if (layer && map?.__drawnItems?.hasLayer(layer)) map.__drawnItems.removeLayer(layer);
    unsavedSectionLayerRef.current = null;
    setDrawPointCount(0);
    setNewSectionGeometry(null);
  };

  const stopManualSectionDrawing = () => {
    const map = planningMapRef.current;
    if (map?.__sectionDrawingClickHandler) map.off('click', map.__sectionDrawingClickHandler);
    if (map) {
      map.__sectionDrawingClickHandler = null;
      map.__sectionDraftLatLngs = [];
    }
  };

  const cancelSectionDrawing = () => {
    const map = planningMapRef.current;
    stopManualSectionDrawing();
    if (map?.__activePolygonDrawer) {
      map.__activePolygonDrawer.disable();
      map.__activePolygonDrawer = null;
    }
    if (map?.__currentDrawControl) {
      map.removeControl(map.__currentDrawControl);
      map.__currentDrawControl = null;
    }
    removeUnsavedSectionLayer();
    setIsDrawingMode(false);
    setIsNewSectionModalOpen(false);
    setEditingZone(null);
    showToast('Section drawing cancelled. Nothing was saved.', 'info');
  };

  const renderSectionDraft = (map, points) => {
    if (unsavedSectionLayerRef.current && map.__drawnItems?.hasLayer(unsavedSectionLayerRef.current)) {
      map.__drawnItems.removeLayer(unsavedSectionLayerRef.current);
    }
    unsavedSectionLayerRef.current = null;
    if (!points.length) return;

    const draftGroup = L.featureGroup();
    const previewOptions = {
      color: '#1687C9',
      weight: 4,
      dashArray: points.length < 3 ? '8 6' : null,
      fillColor: '#1687C9',
      fillOpacity: points.length >= 3 ? 0.25 : 0,
      interactive: false,
    };
    const preview = points.length >= 3
      ? L.polygon(points, previewOptions)
      : L.polyline(points, previewOptions);
    draftGroup.addLayer(preview);

    points.forEach((point, index) => {
      const isFirst = index === 0;
      const marker = L.circleMarker(point, {
        radius: isFirst ? 8 : 6,
        color: '#FFFFFF',
        weight: 3,
        fillColor: isFirst ? '#F59E0B' : '#1687C9',
        fillOpacity: 1,
        opacity: 1,
        interactive: false,
      });
      marker.bindTooltip(String(index + 1), {
        permanent: true,
        direction: 'center',
        className: 'section-point-label',
        opacity: 1,
      });
      draftGroup.addLayer(marker);
    });

    map.__drawnItems.addLayer(draftGroup);
    unsavedSectionLayerRef.current = draftGroup;
  };

  const activateDrawing = () => {
    setSectionFormError('');
    if (planningMapRef.current && L.polygon && L.polyline) {
      const map = planningMapRef.current;
      stopManualSectionDrawing();
      removeUnsavedSectionLayer();
      setEditingZone(null);
      setNewSectionData({ name: '', zone_code: '', description: '', is_active: true, status: 'active', estimated_stack_height: 1, rows: 1, columns: 8, orientation: 'horizontal' });
      if (map.__activePolygonDrawer) {
        map.__activePolygonDrawer.disable();
        map.__activePolygonDrawer = null;
      }
      map.__sectionDraftLatLngs = [];
      const handleDraftClick = (event) => {
        const target = event.originalEvent?.target;
        if (target?.closest?.('.map-fab, .cemetery-switcher-container, .leaflet-control')) return;
        map.__sectionDraftLatLngs.push(event.latlng);
        setDrawPointCount(map.__sectionDraftLatLngs.length);
        renderSectionDraft(map, map.__sectionDraftLatLngs);
      };
      map.__sectionDrawingClickHandler = handleDraftClick;
      map.on('click', handleDraftClick);
      setIsDrawingMode(true);
      showToast('Click as many boundary points as needed, then press Finish Section.', 'info');
    } else {
      console.error("Leaflet map or drawing library not ready.");
      showToast('Map drawing tool not available.', 'error');
    }
  };

  const redrawSectionBoundary = () => {
    setSectionFormError('');
    const map = planningMapRef.current;
    if (!editingZone || !map || !L.polygon || !L.polyline) return showToast('Map drawing tool not available.', 'error');
    stopManualSectionDrawing();
    removeUnsavedSectionLayer();
    map.__sectionDraftLatLngs = [];
    const handleDraftClick = (event) => {
      const target = event.originalEvent?.target;
      if (target?.closest?.('.map-fab, .cemetery-switcher-container, .leaflet-control')) return;
      map.__sectionDraftLatLngs.push(event.latlng);
      setDrawPointCount(map.__sectionDraftLatLngs.length);
      renderSectionDraft(map, map.__sectionDraftLatLngs);
    };
    map.__sectionDrawingClickHandler = handleDraftClick;
    map.on('click', handleDraftClick);
    setIsNewSectionModalOpen(false);
    setIsDrawingMode(true);
    showToast('Draw the replacement boundary, then press Finish Section.', 'info');
  };

  const chooseSectionMethod = () => {
    setSelectedPanel('panel-planning');
    setCollapsedPlanningPanels(current => ({ ...current, tools: false }));
    setIsSectionMethodOpen(true);
  };

  const openCoordinateSection = () => {
    setSectionFormError('');
    const map = planningMapRef.current;
    if (!map?.__drawnItems) return showToast('Map drawing tool not available.', 'error');
    stopManualSectionDrawing();
    removeUnsavedSectionLayer();
    setEditingZone(null);
    setNewSectionData({ name: '', zone_code: '', description: '', is_active: true, status: 'active', estimated_stack_height: 1, rows: 1, columns: 8, orientation: 'horizontal' });
    setSectionCorners(Array.from({ length: 4 }, () => ({ lat: '', lng: '' })));
    setIsCoordinateModalOpen(true);
  };

  const selectSectionMethod = (method) => {
    setIsSectionMethodOpen(false);
    if (method === 'coordinates') openCoordinateSection();
    else activateDrawing();
  };

  const previewCoordinateSection = () => {
    setSectionFormError('');
    const points = sectionCorners.map(corner => ({ lat: Number(corner.lat), lng: Number(corner.lng) }));
    if (sectionCorners.some(corner => !String(corner.lat).trim() || !String(corner.lng).trim()) ||
        points.some(point => !Number.isFinite(point.lat) || !Number.isFinite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180)) {
      return showToast('Enter valid latitude and longitude for all four corners.', 'error');
    }
    if (new Set(points.map(point => `${point.lat},${point.lng}`)).size !== 4) {
      return showToast('All four corners must be different.', 'error');
    }
    const ring = [...points.map(point => [point.lng, point.lat]), [points[0].lng, points[0].lat]];
    const geometry = { type: 'Polygon', coordinates: [ring] };
    try {
      const polygon = window.turf?.polygon([ring]);
      if (polygon && (window.turf.area(polygon) < 0.01 || window.turf.kinks?.(polygon)?.features?.length)) {
        return showToast('Corners form an invalid or crossing polygon. Enter them in boundary order.', 'error');
      }
      const boundary = cemeteries.find(cemetery => cemetery.code === activePlanningCemetery)?.boundary_geometry?.coordinates;
      if (polygon && Array.isArray(boundary) && boundary.length >= 3) {
        const closed = boundary[0][0] === boundary[boundary.length - 1][0] && boundary[0][1] === boundary[boundary.length - 1][1]
          ? boundary : [...boundary, boundary[0]];
        if (!window.turf.booleanWithin(polygon, window.turf.polygon([closed]))) {
          return showToast('This section must be inside the selected cemetery boundary.', 'error');
        }
      }
    } catch (_) {
      return showToast('Invalid polygon. Check the corner order and coordinates.', 'error');
    }
    const map = planningMapRef.current;
    if (!map?.__drawnItems) return showToast('Map drawing tool not available.', 'error');
    if (warnSectionOverlap(geometry)) return;
    renderSectionDraft(map, points);
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 21 });
    setNewSectionGeometry(geometry);
    setIsCoordinateModalOpen(false);
    setIsNewSectionModalOpen(true);
  };

  const finishSectionDrawing = () => {
    setSectionFormError('');
    const map = planningMapRef.current;
    const points = map?.__sectionDraftLatLngs || [];
    if (points.length < 3) {
      showToast('Add at least three points before finishing the section.', 'error');
      return;
    }
    const coordinates = points.map(point => [point.lng, point.lat]);
    coordinates.push([...coordinates[0]]);
    const geometry = { type: 'Polygon', coordinates: [coordinates] };
    const selectedCemetery = cemeteries.find(cemetery => cemetery.code === activePlanningCemetery);
    const boundaryCoordinates = selectedCemetery?.boundary_geometry?.coordinates;
    if (window.turf && Array.isArray(boundaryCoordinates) && boundaryCoordinates.length >= 3) {
      const first = boundaryCoordinates[0];
      const last = boundaryCoordinates[boundaryCoordinates.length - 1];
      const closedBoundary = first[0] === last[0] && first[1] === last[1] ? boundaryCoordinates : [...boundaryCoordinates, first];
      try {
        if (!window.turf.booleanWithin(window.turf.polygon(geometry.coordinates), window.turf.polygon([closedBoundary]))) {
          showToast('This section must be inside the selected cemetery boundary.', 'error');
          return;
        }
      } catch (_) {
        showToast('The polygon geometry is invalid. Adjust the points and try again.', 'error');
        return;
      }
    }
    if (warnSectionOverlap(geometry)) return;
    stopManualSectionDrawing();
    setNewSectionGeometry(geometry);
    setIsDrawingMode(false);
    setIsNewSectionModalOpen(true);
  };

  const undoSectionPoint = () => {
    const map = planningMapRef.current;
    const points = map?.__sectionDraftLatLngs || [];
    if (!points.length) return;
    points.pop();
    setDrawPointCount(points.length);
    renderSectionDraft(map, points);
  };

  const clearPathwayDraft = () => {
    const map = planningMapRef.current;
    if (map?.__pathwayDrawingClickHandler) map.off('click', map.__pathwayDrawingClickHandler);
    map && (map.__pathwayDrawingClickHandler = null);
    map && (map.__pathwayDraftLatLngs = []);
    if (unsavedPathwayLayerRef.current && map?.__drawnItems?.hasLayer(unsavedPathwayLayerRef.current)) {
      map.__drawnItems.removeLayer(unsavedPathwayLayerRef.current);
    }
    unsavedPathwayLayerRef.current = null;
    setPathwayPointCount(0);
  };

  const renderPathwayDraft = (map, points) => {
    if (unsavedPathwayLayerRef.current && map.__drawnItems?.hasLayer(unsavedPathwayLayerRef.current)) {
      map.__drawnItems.removeLayer(unsavedPathwayLayerRef.current);
    }
    const group = L.featureGroup();
    if (points.length) group.addLayer(L.polyline(points, { color: '#0ea5e9', weight: 7, opacity: .9, dashArray: points.length < 2 ? '6 6' : null, lineCap: 'round', lineJoin: 'round', interactive: false }));
    points.forEach((point, index) => group.addLayer(L.circleMarker(point, { radius: index === 0 ? 7 : 5, color: '#fff', weight: 2, fillColor: index === 0 ? '#f59e0b' : '#0ea5e9', fillOpacity: 1, interactive: false })));
    map.__drawnItems.addLayer(group);
    unsavedPathwayLayerRef.current = group;
  };

  const activatePathwayDrawing = () => {
    const map = planningMapRef.current;
    if (!map || !L.polyline) return showToast('Map drawing tool not available.', 'error');
    if (isDrawingMode) cancelSectionDrawing();
    clearPathwayDraft();
    setEditingPathway(null);
    setNewPathwayData({ name: '', pathway_type: 'walkway', width_meters: 2, description: '' });
    map.__pathwayDraftLatLngs = [];
    const handler = (event) => {
      const target = event.originalEvent?.target;
      if (target?.closest?.('.map-fab, .cemetery-switcher-container, .leaflet-control')) return;
      map.__pathwayDraftLatLngs.push(event.latlng);
      setPathwayPointCount(map.__pathwayDraftLatLngs.length);
      renderPathwayDraft(map, map.__pathwayDraftLatLngs);
    };
    map.__pathwayDrawingClickHandler = handler;
    map.on('click', handler);
    isDrawingPathwayRef.current = true;
    setIsDrawingPathway(true);
    showToast('Click along the pathway, then press Finish Pathway.', 'info');
  };

  const undoPathwayPoint = () => {
    const map = planningMapRef.current;
    const points = map?.__pathwayDraftLatLngs || [];
    if (!points.length) return;
    points.pop();
    setPathwayPointCount(points.length);
    renderPathwayDraft(map, points);
  };

  const cancelPathwayDrawing = () => {
    clearPathwayDraft();
    isDrawingPathwayRef.current = false;
    setIsDrawingPathway(false);
    setIsPathwayModalOpen(false);
    setNewPathwayGeometry(null);
    setEditingPathway(null);
    showToast('Pathway drawing cancelled. Nothing was saved.', 'info');
  };

  const openEditPathwayModal = (pathway) => {
    const props = pathway.properties || {};
    setEditingPathway({
      id: pathway.id || props.id,
      isLegacy: Boolean(pathway.isLegacyPathway),
      legacySourceId: pathway.legacySourceId,
      geometry: pathway.geometry,
    });
    setNewPathwayGeometry(pathway.geometry);
    setNewPathwayData({
      name: props.name || 'Cemetery Pathway',
      pathway_type: props.pathway_type || 'road',
      width_meters: Number(props.width_meters || 4),
      description: props.description || '',
    });
    setIsPathwayModalOpen(true);
  };

  const redrawPathway = () => {
    const map = planningMapRef.current;
    if (!editingPathway || !map || !L.polyline) return showToast('Map drawing tool not available.', 'error');
    clearPathwayDraft();
    map.__pathwayDraftLatLngs = [];
    const handler = (event) => {
      const target = event.originalEvent?.target;
      if (target?.closest?.('.map-fab, .cemetery-switcher-container, .leaflet-control')) return;
      map.__pathwayDraftLatLngs.push(event.latlng);
      setPathwayPointCount(map.__pathwayDraftLatLngs.length);
      renderPathwayDraft(map, map.__pathwayDraftLatLngs);
    };
    map.__pathwayDrawingClickHandler = handler;
    map.on('click', handler);
    setIsPathwayModalOpen(false);
    isDrawingPathwayRef.current = true;
    setIsDrawingPathway(true);
    showToast('Draw the replacement route, then press Finish Pathway.', 'info');
  };

  const finishPathwayDrawing = () => {
    const map = planningMapRef.current;
    const points = map?.__pathwayDraftLatLngs || [];
    if (points.length < 2) return showToast('Add at least two points before finishing the pathway.', 'error');
    const uniquePoints = new Set(points.map(point => `${point.lat.toFixed(8)},${point.lng.toFixed(8)}`));
    if (uniquePoints.size < 2) return showToast('The pathway needs two different points.', 'error');
    const geometry = { type: 'LineString', coordinates: points.map(point => [point.lng, point.lat]) };
    // A pathway is an open LineString. Unlike a section Polygon, its last
    // point must not be forced back to the first point. The API performs the
    // cemetery-boundary validation when the completed route is saved.
    if (map.__pathwayDrawingClickHandler) map.off('click', map.__pathwayDrawingClickHandler);
    map.__pathwayDrawingClickHandler = null;
    setNewPathwayGeometry(geometry);
    isDrawingPathwayRef.current = false;
    setIsDrawingPathway(false);
    setIsPathwayModalOpen(true);
  };

  const savePathway = async () => {
    if (!newPathwayData.name.trim()) return showToast('Pathway name is required.', 'error');
    if (!newPathwayGeometry) return showToast('Draw the pathway before saving.', 'error');
    setIsSavingPathway(true);
    try {
      const description = editingPathway?.isLegacy
        ? `${newPathwayData.description || ''} [legacy-path:${editingPathway.legacySourceId}]`.trim()
        : newPathwayData.description;
      const payload = {
        cemetery: cemeteries.find(cemetery => cemetery.code === activePlanningCemetery)?.id,
        ...newPathwayData,
        description,
        width_meters: Number(newPathwayData.width_meters),
        geometry: newPathwayGeometry,
      };
      if (editingPathway && !editingPathway.isLegacy) {
        await updateCemeteryPathway(editingPathway.id, payload);
      } else {
        await createCemeteryPathway(payload);
      }
      const refreshed = await fetchCemeteryPathways();
      setCemeteryPathways((Array.isArray(refreshed?.features) ? refreshed.features : []).map(feature => isPlanningRole ? originalPathwayFeature(feature) : feature));
      clearPathwayDraft();
      setNewPathwayGeometry(null);
      setEditingPathway(null);
      setIsPathwayModalOpen(false);
      showToast(`Pathway "${newPathwayData.name}" ${editingPathway ? 'updated' : 'saved'} successfully!`);
    } catch (err) { showToast(`Failed to save pathway: ${err.message}`, 'error'); }
    finally { setIsSavingPathway(false); }
  };

  const archivePathway = async (pathway) => {
    try {
      await updateCemeteryPathway(pathway.id || pathway.properties?.id, { is_active: false });
      setCemeteryPathways(current => current.filter(item => (item.id || item.properties?.id) !== (pathway.id || pathway.properties?.id)));
      showToast('Pathway archived successfully.');
    } catch (err) { showToast(`Unable to archive pathway: ${err.message}`, 'error'); }
  };

  const normalizeUserPayload = (payload) => {
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.results)
        ? payload.results
        : Array.isArray(payload?.data)
          ? payload.data
          : [];

    if (!Array.isArray(payload) && !Array.isArray(payload?.results) && !Array.isArray(payload?.data)) {
      console.error('Unexpected users API payload shape:', payload);
    }

    return rows.map((user) => ({
      ...user,
      email: user.email || user.username || '',
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      role: String(user.role || 'user').toLowerCase(),
      contact_number: user.contact_number || '',
      is_active: user.is_active !== false,
    }));
  };

  const fetchAllUsers = async () => {
    setIsUsersLoading(true);
    setUserFetchError('');
    try {
      const [payload, manager] = await Promise.all([fetchUsers(), getProfile()]);
      setUserManager(manager);
      setUsers(normalizeUserPayload(payload));
    } catch (err) {
      console.error('User payload fetch failed:', {
        status: err.status,
        message: err.message,
        payload: err.data || err.response || err,
      });
      setUsers([]);
      const message = err.status === 401
        ? 'Unable to load users: authentication token was rejected.'
        : err.status === 403
          ? 'Unable to load users: this account is not authorized to view all users.'
          : `Unable to load users: ${err.message}`;
      setUserFetchError(message);
      showToast(message, 'error');
    } finally {
      setIsUsersLoading(false);
    }
  };

  useEffect(() => {
    if (selectedPanel === 'panel-users') {
      fetchAllUsers();
    }
  }, [selectedPanel]);

  const handleEditUser = (user) => {
    setOriginalUser(user);
    setUserSaveError('');
    setEditingUser({ ...user, permissions: Array.isArray(user.permissions) ? user.permissions : [] });
    setIsEditUserModalOpen(true);
  };

  const handleSaveUserEdit = async () => {
    if (!editingUser || userSaveLock.current) return;
    const creating = !editingUser.id;
    if (creating && editingUser.password !== editingUser.password_confirmation) {
      setUserSaveError('Passwords do not match.');
      return;
    }

    userSaveLock.current = true;
    setUserSaveError('');
    setIsSavingUser(true);
    try {
      const payload = {
        email: editingUser.email,
        first_name: editingUser.first_name,
        last_name: editingUser.last_name,
        role: editingUser.role,
        contact_number: editingUser.contact_number || '',
        permissions: editingUser.permissions || [],
        is_active: editingUser.is_active,
      };
      const savedUser = creating
        ? await createUser({ ...payload, password: editingUser.password })
        : await updateUser(editingUser.id, buildUserPatch(originalUser, payload));
      await fetchAllUsers();
      showToast(`User ${editingUser.first_name} ${editingUser.last_name} ${creating ? 'created' : 'updated'} successfully.`);
      
      setIsEditUserModalOpen(false);
      setEditingUser(null);
      setOriginalUser(null);
    } catch (err) {
      console.error('User update failed:', {
        status: err.status,
        message: err.message,
        payload: err.data || err.response || err,
      });
      showToast(`Failed to update user: ${err.message}`, 'error');
      setUserSaveError(err.message);
    } finally {
      userSaveLock.current = false;
      setIsSavingUser(false);
    }
  };

  const handleCancelUserEdit = () => {
    if (userSaveLock.current) return;
    setIsEditUserModalOpen(false);
    setEditingUser(null);
    setOriginalUser(null);
    setUserSaveError('');
  };

  const handleSetUserActive = async (user, isActive) => {
    if (userSaveLock.current) return;
    userSaveLock.current = true;
    setUpdatingUserId(user.id);
    try {
      await updateUser(user.id, { is_active: isActive });
      await fetchAllUsers();
      showToast(`${user.first_name || user.email} ${isActive ? 'activated' : 'deactivated'} successfully.`, 'info');
    } catch (err) {
      console.error('User active-state update failed:', {
        status: err.status,
        message: err.message,
        payload: err.data || err.response || err,
      });
      showToast(`Failed to update user status: ${err.message}`, 'error');
    } finally {
      userSaveLock.current = false;
      setUpdatingUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const query = String(userSearchQuery || '').trim().toLowerCase();
    const roleFilter = String(userRoleFilter || 'all').trim().toLowerCase();
    const showAllRoles = roleFilter === 'all' || roleFilter === 'all roles';

    return users.filter((user) => {
      const roleValue = String(user.role || 'user').trim().toLowerCase();
      const roleMatch = showAllRoles || roleValue === roleFilter;
      if (!roleMatch) return false;
      if (!query) return true;

      const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim().toLowerCase();
      const email = String(user.email || user.username || '').toLowerCase();
      return fullName.includes(query) || email.includes(query);
    });
  }, [users, userSearchQuery, userRoleFilter]);

// Pagination for Users (10 per page)
const USER_PAGE_SIZE = 10;
const [userPage, setUserPage] = useState(1);
const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / USER_PAGE_SIZE));
const paginatedUsers = filteredUsers.slice((userPage - 1) * USER_PAGE_SIZE, userPage * USER_PAGE_SIZE);

  useEffect(() => { setUserPage(1); }, [filteredUsers]);

// State for Custom Confirmation Modal
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, title: '', message: '', isDestructive: true, onConfirm: null });
  const showConfirm = useCallback((title, message, onConfirm, isDestructive = true) => {
    setConfirmDialog({ isOpen: true, title, message, isDestructive, onConfirm });
  }, []);

  const loadApps = useCallback((signal, { background = false } = {}) => {
    return fetchBurialApplications({ signal, view: 'workspace' })
      .then((data) => {
        if (signal?.aborted) return;
        if (!Array.isArray(data)) throw new Error('Unexpected application records response.');
        setMayorApplicationsError('');
        if (isMayorRole) {
          const snapshot = JSON.stringify(data);
          if (background && snapshot === mayorAppPollSnapshot.current) return;
          mayorAppPollSnapshot.current = snapshot;
        }
        if (Array.isArray(data)) {


          
          const mergedData = data.map(normalizeOfficeApplication);
          
          mergedData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

          const pending = mergedData.filter(app => ['pending_review', 'action_required', 'pending', 'review'].includes((app.status || 'pending').toLowerCase()));
          const approved = mergedData.filter(app => ['approved', 'documents_complete'].includes((app.status || 'pending').toLowerCase()));
          const scheduled = mergedData.filter(app => ['scheduled', 'for_interview'].includes((app.status || 'pending').toLowerCase()));
          const archivedIds = isMayorRole ? [] : JSON.parse(localStorage.getItem('gravetrak_archived_cancelled_apps') || '[]').map(a => String(a.id));
          const cancelled = mergedData.filter(app => ['cancelled', 'rejected'].includes((app.status || 'pending').toLowerCase()) && !archivedIds.includes(String(app.id)));
          startTransition(() => {
            setMayorApplicationsLoading(false);
            setAllBurialApplications(mergedData);
            setPendingApps(pending);
            setApprovedApps(approved);
            setScheduledApps(scheduled);
            setCancelledApps(cancelled);
            setCancelledNotifs(mergedData.filter(app => app.status === 'cancelled').map(app => ({
              id: app.id, appId: app.application_id, name: app.deceased_name, reason: app.cancellation_reason, date: app.cancelled_at,
            })));
          });
          return [...pending, ...approved, ...scheduled, ...mergedData.filter(app => isAssignedStatus(app.status)), ...cancelled];
        }
      })
      .catch(err => {
        if (!signal?.aborted) {
          console.error(err);
          setMayorApplicationsError('Application records could not be loaded. Refresh to retry.');
          setMayorApplicationsLoading(false);
        }
      });
  }, [isMayorRole]);

  useEffect(() => {
    if (!active || !isMayorRole || !['panel-mayor-dash', 'panel-reports'].includes(selectedPanel)) return;
    const controller = new AbortController();
    let timer;
    let revision;
    let lastFull = 0;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || document.hidden || controller.signal.aborted) return;
      refreshing = true;
      clearTimeout(timer);
      try {
        if (!lastFull) {
          const [current] = await Promise.allSettled([
            fetchMayorWorkspaceRevision(controller.signal), loadApps(controller.signal, { background: true }),
          ]);
          if (current.status === 'fulfilled') revision = JSON.stringify(current.value);
          lastFull = Date.now();
        } else {
          const next = JSON.stringify(await fetchMayorWorkspaceRevision(controller.signal));
          if (!controller.signal.aborted && (revision !== next || mayorAppPollSnapshot.current === null || Date.now() - lastFull >= 120000)) {
            await loadApps(controller.signal, { background: true });
            revision = next;
            lastFull = Date.now();
          }
        }
      } catch {
        if (!controller.signal.aborted && Date.now() - lastFull >= 60000) {
          await loadApps(controller.signal, { background: true });
          lastFull = Date.now();
        }
      } finally {
        refreshing = false;
        if (!document.hidden && !controller.signal.aborted) timer = setTimeout(refresh, 15000);
      }
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, isMayorRole, selectedPanel, loadApps]);

  // One-Time Auto Reset of Data for Fresh Start with new Date Fields
  useEffect(() => {
    if (!localStorage.getItem('gravetrak_v3_reset_cache')) {
      localStorage.removeItem('gravetrak_columbarium');
      localStorage.removeItem('gravetrak_assigned_apps');
      localStorage.removeItem('gravetrak_cancelled_notifs');
      localStorage.removeItem('gravetrak_support_messages');
      localStorage.removeItem('gravetrak_archived_reports');
      localStorage.removeItem('gravetrak_reports');
      localStorage.removeItem('gravetrak_archived_cancelled_apps');
      localStorage.removeItem('gravetrak_demo_statuses');
      localStorage.removeItem('gravetrak_demo_interviews');

      localStorage.setItem('gravetrak_v3_reset_cache', 'true');
      window.location.reload();
    }
  }, []);

  const [columbariumSlots, setColumbariumSlots] = useState([]);
  const [inventoryLoadReady, setInventoryLoadReady] = useState({ plots: false, niches: false });
  const [nicheRecordsError, setNicheRecordsError] = useState('');
  const cpdoInventoryRows = useMemo(() => isPlanningRole
    ? buildInventory(groundPlots, columbariumSlots) : [], [isPlanningRole, groundPlots, columbariumSlots]);
  const planningInventory = useMemo(() => activeInventoryForZones(
    cpdoInventoryRows, zonesSidebarSections, activePlanningCemetery
  ), [cpdoInventoryRows, zonesSidebarSections, activePlanningCemetery]);
  const planningStacks = useMemo(() => buildStackInventory(planningInventory), [planningInventory]);
  const planningNicheCounts = useMemo(() => inventoryTotals(planningInventory).niche, [planningInventory]);
  const planningSectionCounts = useMemo(() => new Map(inventorySectionTotals(planningInventory, []).map(
    item => [normalizeSectionName(item.name), item]
  )), [planningInventory]);
  const officeSearchRequest = useRef(0);
  const submitOfficeSearch = useCallback(async () => {
    const input = officeSearchQuery.trim();
    if (!input) return;
    const version = ++officeSearchRequest.current;
    const query = input.toLowerCase();
    const matches = value => String(value || '').toLowerCase().includes(query);
    let applicationMatch;
    if (isMayorRole) {
      try {
        const result = await fetchMayorApplicationQueue({ stage: 'all', search: input, page: 1, identity_only: true });
        if (version !== officeSearchRequest.current) return;
        applicationMatch = result.results?.[0];
      } catch (error) {
        if (version === officeSearchRequest.current) showToast(error.message, 'error');
        return;
      }
    } else {
      applicationMatch = allBurialApplications.find(app => matches(app.application_id) || matches(app.deceased_name) || matches(app.applicant_name));
    }
    const graveMatch = graveData.find(grave => matches(grave.grave_id) || matches(grave.name) || matches(grave.location));
    const nicheMatch = columbariumSlots.find(slot => matches(slot.id) || matches(slot.name) || matches(slot.section));

    if (applicationMatch) {
      changeApplicationSearch(input);
      changeApplicationFilters({ from: '', to: '' });
      setSelectedPanel('panel-approvals');
      const applicationStatus = String(applicationMatch.status || '').toLowerCase();
      setAppTab(isFinalizedApplication(applicationMatch)
        ? 'completed'
        : ['approved', 'documents_complete'].includes(applicationStatus)
        ? 'approved'
        : ['scheduled', 'for_interview'].includes(applicationStatus)
        ? 'scheduled'
        : ['cancelled', 'rejected'].includes(applicationStatus) ? 'cancelled' : 'pending');
      return;
    }
    if (graveMatch) {
      setRecordSearch(officeSearchQuery.trim());
      setSelectedPanel('panel-graves');
      return;
    }
    if (nicheMatch) {
      setActiveColumbariumMap(nicheMatch.cemeteryMap || 'old');
      setColumbariumSection(nicheMatch.section || 'Section A');
      setColumbariumFilter('all');
      setNicheFocusTarget({ ...nicheMatch });
      setSelectedPanel('panel-columbarium');
      return;
    }
    showToast(`No records found for “${officeSearchQuery.trim()}”.`, 'info');
  }, [officeSearchQuery, isMayorRole, allBurialApplications, graveData, columbariumSlots, showToast, changeApplicationSearch, changeApplicationFilters]);

  const sectionColorGetterRef = useRef(() => SECTION_UTILIZATION_COLORS.low);
  const graveDataRef = useRef([]);
  const columbariumSlotsRef = useRef([]);
  const occupiedNicheColumnRef = useRef(new Set());
  const columbariumLayoutSyncRef = useRef(new Set());

  useEffect(() => {
    graveDataRef.current = graveData;
  }, [graveData]);

  useEffect(() => {
    columbariumSlotsRef.current = columbariumSlots;
    occupiedNicheColumnRef.current = new Set(columbariumSlots
      .filter(slot => ['occupied', 'reserved'].includes(slot.status))
      .map(slot => `${slot.cemeteryMap}:${normalizeSectionName(slot.section)}:${slot.col}`));
  }, [columbariumSlots]);

  useEffect(() => {
    if (!active || !isPlanningRole || !inventoryLoadReady.plots || !inventoryLoadReady.niches || !cemeterySections.length) return;
    const slotCounts = new Map();
    const slotCountKey = (cemetery, section) => JSON.stringify([cemetery, normalizeSectionName(section)]);
    for (const slot of columbariumSlots) {
      const key = slotCountKey(slot.cemeteryMap, slot.section);
      slotCounts.set(key, (slotCounts.get(key) || 0) + 1);
    }
    cemeterySections.forEach(section => {
      const props = section.properties || {};
      if (props.is_active === false) return;
      const sectionId = section.id || props.id;
      const plots = groundPlotsBySection.get(String(sectionId)) || [];
      // Wait for confirmed dimensions; do not invent a two-sided layout while
      // the multi-step section save is still generating its map positions.
      const cemeteryMap = props.cemetery_code || 'old';
      const layout = getSectionLayout(section, plots);
      if (!layout || ![1, 2].includes(layout.rows)) return;
      const { rows, columns } = layout;
      const floors = Number(props.estimated_stack_height || 1);
      if (columbariumSlots.some(slot => slot.custom_layout && slot.cemeteryMap === cemeteryMap && normalizeSectionName(slot.section) === normalizeSectionName(props.name))) return;
      const currentSlotCount = slotCounts.get(slotCountKey(cemeteryMap, props.name)) || 0;
      const expectedCount = columns * rows * floors;
      const signature = `${sectionId}:${rows}:${columns}:${floors}:${currentSlotCount}`;
      if (currentSlotCount === expectedCount || columbariumLayoutSyncRef.current.has(signature)) return;
      columbariumLayoutSyncRef.current.add(signature);
      createColumbariumSection({ section: props.name, cemetery_map: cemeteryMap, floors, columns, rows })
        .then(rows => {
          const normalized = processSlots(Array.isArray(rows) ? rows : []);
          setColumbariumSlots(current => [
            ...current.filter(slot => !(
              normalizeSectionName(slot.section) === normalizeSectionName(props.name) &&
              slot.cemeteryMap === cemeteryMap
            )),
            ...normalized,
          ]);
        })
        .catch(error => {
          columbariumLayoutSyncRef.current.delete(signature);
          console.error(`Unable to synchronize columbarium layout for ${props.name}:`, error);
        });
    });
  }, [active, isPlanningRole, inventoryLoadReady, cemeterySections, groundPlotsBySection, columbariumSlots]);

  const getColumbariumSectionStats = useCallback((sectionId, cemeteryMap) => {
    const sectionName = normalizeSectionName(sectionId);
    const sectionSlots = columbariumSlotsRef.current.filter((slot) => normalizeSectionName(slot.section) === sectionName && slot.cemeteryMap === cemeteryMap);
    const total = sectionSlots.length || (cemeteryMap === 'new' ? 124 * 4 : 84 * 4);
    let occupied = sectionSlots.filter((slot) => slot.status === 'occupied').length;
    const reserved = sectionSlots.filter((slot) => slot.status === 'reserved').length;
    
    graveDataRef.current.forEach(g => {
      if (g.grave_id && g.grave_id.startsWith(sectionName + '-C')) {
         if (g.status === 'occupied') occupied++;
      }
    });

    return { total, occupied, reserved };
  }, []);

  const getPlotColor = useCallback((feature, cemeteryMap, palette = PLOT_STATUS_COLORS) => {
    const plotId = feature.properties.name;
    const isColFormat = plotId && plotId.includes('Section') && plotId.includes('-C');

    if (isColFormat) {
      const sectionName = plotId.split('-C')[0];
      const colNum = plotId.split('-C')[1];
      const normSec = normalizeSectionName(sectionName);
      let occupiedCount = occupiedNicheColumnRef.current.has(`${cemeteryMap}:${normSec}:${colNum}`) ? 1 : 0;
      
      // Also check graveDataRef for columbarium slots just in case
      graveDataRef.current.forEach(g => {
        if (g.grave_id === plotId && g.status === 'occupied' && g.cemeteryMap === cemeteryMap) {
          occupiedCount++;
        }
      });

      if (occupiedCount > 0) return palette.occupied;
      return palette.available;
    }
    for (let i = 0; i < groundPlotsRef.current.length; i++) {
      const g = groundPlotsRef.current[i];
      if (g.plot_id === plotId && (g.cemetery_code || 'old') === cemeteryMap) {
        return palette[g.status] || UNKNOWN_PLOT_COLOR;
      }
    }
    return UNKNOWN_PLOT_COLOR; // Spatial layout exists, but no persistent ground-plot record is linked yet.
  }, []);

  useEffect(() => {
    sectionColorGetterRef.current = (sectionId, cemeteryMap, sectionRecordId) => {
      const normalizedName = normalizeSectionName(sectionId).toLowerCase();
      const sectionPlots = groundPlotsRef.current.filter(plot =>
        (plot.cemetery_code || plot.cemetery?.code || 'old') === cemeteryMap
        && (normalizeSectionName(plot.section_name || plot.section).toLowerCase() === normalizedName
          || (plot.section_record != null && String(plot.section_record) === String(sectionRecordId ?? sectionId)))
      );
      let total = sectionPlots.length;
      let used = sectionPlots.filter(plot => String(plot.status || '').toLowerCase() === 'occupied').length;
      if (!total) {
        const stats = getColumbariumSectionStats(sectionId, cemeteryMap);
        total = stats.total;
        used = stats.occupied;
      }
      const utilization = total ? Math.min(100, (used / total) * 100) : 0;
      if (utilization >= 80) return SECTION_UTILIZATION_COLORS.high;
      if (utilization >= 50) return SECTION_UTILIZATION_COLORS.moderate;
      return SECTION_UTILIZATION_COLORS.low;
    };
  }, [getColumbariumSectionStats, groundPlots]);
  
  const onEachPlotFeature = useCallback((f, layer, mapType, cemeteryMapContext, sideRows = 42) => {
    layer.options.isGravePlot = true;
    layer.options.cemeteryMap = cemeteryMapContext;

    bindPlotHover(layer);
    layer.on({
      click: (e) => {
        L.DomEvent.stopPropagation(e);
        if (mapType === 'admin') {
          layer._map?.closePopup();
          setStaffMapSelection(staffMapTarget(f.properties, cemeteryMapContext, columbariumSlotsRef.current));
          return;
        }
        
        const plotId = f.properties.niche_column ? `${f.properties.section_name}-C${f.properties.niche_column}` : f.properties.name;
        const isColFormat = plotId && plotId.includes('Section') && plotId.includes('-C');
        
        let html = '';
        let clickedSectionName = f.properties.section || '';
        if (isColFormat) {
          const sectionNameStr = plotId.split('-C')[0];
          clickedSectionName = sectionNameStr;
          const colNum = plotId.split('-C')[1]; // Changed from plotId.split('-C')[1]
          const floorData = [4, 3, 2, 1].map(floor => {
            const slot = columbariumSlotsRef.current.find(s => 
               normalizeSectionName(s.section) === normalizeSectionName(sectionNameStr) && 
               String(s.floor) === String(floor) && 
               String(s.col) === String(colNum) && 
               s.cemeteryMap === cemeteryMapContext
            ) || { status: 'available', name: '' };
            return { floor, ...slot };
          });

          html = `<div style="min-width: 200px; cursor: default;" onclick="event.stopPropagation()">
            <div style="font-weight: bold; margin-bottom: 8px; font-size: 14px; text-align: center; color: var(--text-primary);">${plotId}</div>
            <div style="display: flex; flex-direction: column; gap: 6px;">`;

          floorData.forEach(slot => {
            const statusColor = slot.status === 'occupied' ? 'var(--red)' : slot.status === 'maintenance' ? '#64748b' : slot.status === 'reserved' ? 'var(--amber)' : 'var(--emerald)';
            const occupantName = slot.name || (slot.status === 'maintenance' ? 'Under maintenance' : 'Empty Slot');
            html += `
              <div style="background: rgba(0,0,0,0.03); border: 1px solid rgba(0,0,0,0.05); padding: 6px 8px; border-radius: 4px; display: flex; justify-content: space-between; align-items: center;">
                <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 120px;">
                  <div style="font-size: 11px; font-weight: bold; color: var(--text-muted);">Floor ${slot.floor}</div>
                  <div style="font-size: 12px; color: var(--text-primary); font-weight: 600; overflow: hidden; text-overflow: ellipsis;" title="${occupantName}">${occupantName}</div>
                </div>
                <div style="font-size: 10px; background: ${statusColor}; color: white; padding: 2px 6px; border-radius: 4px; text-transform: uppercase; flex-shrink: 0;">
                  ${inventoryStatusLabel(slot.status)}
                </div>
              </div>
            `;
          });

          html += `</div>
            <button class="btn btn-primary btn-sm" style="width: 100%; margin-top: 10px;" onclick="window.dispatchEvent(new CustomEvent('gravetrak_manage_section', { detail: { sectionName: '${sectionNameStr}', cemeteryMap: '${cemeteryMapContext}' } }));">Manage Graves</button>
            ${mapType === 'plan' ? `<button class="btn btn-ghost btn-sm" style="width: 100%; margin-top: 6px;" onclick="window.dispatchEvent(new CustomEvent('gravetrak_edit_legacy_section', { detail: { sectionName: '${sectionNameStr}', cemeteryMap: '${cemeteryMapContext}' } }));">Edit Boundary &amp; Layout</button>` : ''}
          </div>`;
        } else {
          const plot = groundPlotsRef.current.find(g => g.plot_id === plotId && (g.cemetery_code || 'old') === cemeteryMapContext) || { status: 'unrecorded' };
          clickedSectionName = plot.section_name || plot.section || clickedSectionName;
          const statusColor = plot.status === 'occupied' ? 'var(--red)' : plot.status === 'maintenance' ? 'var(--amber)' : plot.status === 'available' ? 'var(--emerald)' : '#64748b';
          
          html = `<div style="min-width: 160px; text-align: center; cursor: default;" onclick="event.stopPropagation()">
            <div style="font-weight: bold; margin-bottom: 4px; font-size: 14px; color: var(--text-primary);">${plotId.startsWith('Expansion') ? 'New Plot ' : 'Plot '}${plotId}</div>
            <div style="font-size: 12px; color: var(--text-primary); font-weight: 600; margin-bottom: 2px;">${plot.cemetery_name || (cemeteryMapContext === 'new' ? 'Lucena New Public Cemetery' : 'Lucena Old Public Cemetery')}</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-bottom: 8px;">${plot.section_name || plot.section || 'No section recorded'}</div>
            <div style="font-size: 10px; background: ${statusColor}; color: white; padding: 4px 8px; border-radius: 4px; text-transform: uppercase; display: inline-block;">
              ${inventoryStatusLabel(plot.status)}
            </div>
          </div>`;
        }
        if (mapType === 'plan' && clickedSectionName) revealZoneInSidebar(clickedSectionName, cemeteryMapContext);
        
        if (layer._map) {
          L.popup().setLatLng(e.latlng).setContent(html).openOn(layer._map);
        } else {
          layer.bindPopup(html).openPopup();
        }
      }
    });
  }, [revealZoneInSidebar]);

  useEffect(() => {
    const handleManageSection = (e) => {
      const { sectionName, cemeteryMap } = e.detail; // Destructure detail
      setColumbariumSlots(current => {
        const exists = current.some(s => normalizeSectionName(s.section) === sectionName && s.cemeteryMap === cemeteryMap);
        if (!exists) { 
          const newSlots = [];
          const slotsCount = cemeteryMap === 'new' ? 132 : 84;
          for (let f = 1; f <= 4; f++) {
            for (let c = 1; c <= slotsCount; c++) {
              newSlots.push({ id: `${sectionName}-F${f}-C${c}`, section: sectionName, floor: f, col: c, status: 'available', name: '' });
            } 
          }
          return [...current, ...newSlots.map(s => ({...s, cemeteryMap}))];
        } 
        return current;
      });
      setActiveColumbariumMap(cemeteryMap); // Set active map
      setColumbariumSection(sectionName);
      setSelectedPanel('panel-columbarium');
    };
    window.addEventListener('gravetrak_manage_section', handleManageSection);
    return () => window.removeEventListener('gravetrak_manage_section', handleManageSection);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
      if (inboxRef.current && !inboxRef.current.contains(event.target)) {
        setInboxOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleStorageSync = (e) => {
      if (e.key && e.key.startsWith('gravetrak_')) {


        if (isNicheInventoryChange(e)) {
          fetchCompactColumbariums().then(rows => {
            if (Array.isArray(rows)) setColumbariumSlots(processSlots(rows));
          }).catch(error => console.warn('Niche inventory refresh failed:', error.message));

        } else if (e.key === 'gravetrak_new_app_trigger' && active) {
          if (isMayorRole) window.dispatchEvent(new Event('gravetrak:mayor-queue-changed'));
          setToast({ show: true, message: 'New application received! Dashboard updated.', type: 'success' });
          setTimeout(() => setToast(p => ({ ...p, show: false })), 4000);
          } else if (e.key === 'gravetrak_new_service_request' && active) {
            setToast({ show: true, message: 'New Service Request received from user.', type: 'success' });
            setTimeout(() => setToast(p => ({ ...p, show: false })), 4000);
          } else if (e.key === 'gravetrak_new_transfer_request' && active) {
            setToast({ show: true, message: 'New Transfer Plot Request received from user.', type: 'success' });
            setTimeout(() => setToast(p => ({ ...p, show: false })), 4000);
          } else {
        }
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  useEffect(() => {
    localStorage.setItem('gravetrak_reports', JSON.stringify(reports));
  }, [reports]);

  useEffect(() => {
    if (role === 'staff') return;
    localStorage.setItem('gravetrak_ui_scale', uiScale);
    const scaleMap = { 'standard': 1, 'medium': 1.08, 'large': 1.18 };
    const scale = scaleMap[uiScale] || 1;
    
    // Clean up old/previous scaling attempts to prevent conflicts
    document.documentElement.style.transform = '';
    document.documentElement.style.transformOrigin = '';
    document.documentElement.style.width = '';
    document.documentElement.style.height = '';
    document.documentElement.style.overflow = '';
    document.body.style.zoom = '';
    document.body.style.width = '';
    document.body.style.height = '';
    const oldStyleEl = document.getElementById('zoom-responsive-fix');
    if (oldStyleEl) oldStyleEl.remove();

    let styleEl = document.getElementById('gravetrak-zoom-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'gravetrak-zoom-style';
      document.head.appendChild(styleEl);
    }

    if (scale !== 1) {
      styleEl.innerHTML = `
        body { zoom: ${scale}; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }
        .screen, .modal-overlay, #screen-app, #screen-public { width: calc(100vw / ${scale}) !important; height: calc(100vh / ${scale}) !important; max-width: calc(100vw / ${scale}) !important; max-height: calc(100vh / ${scale}) !important; }
        .pub-sidebar, .sidebar { height: calc(100vh / ${scale}) !important; }
        @media (max-width: 768px) { .pub-sidebar, .sidebar { max-width: calc(85vw / ${scale}) !important; } }
      `;
    } else {
      styleEl.innerHTML = '';
    }

    const timeout = setTimeout(() => window.dispatchEvent(new Event('resize')), 100);
    return () => clearTimeout(timeout);
  }, [uiScale]);

  useEffect(() => {
    if (role === 'staff') return;
    localStorage.setItem('gravetrak_high_contrast', highContrast);
    if (highContrast) {
      document.body.classList.add('high-contrast-mode');
    } else {
      document.body.classList.remove('high-contrast-mode');
    }
  }, [highContrast]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth <= 768) {
        setSidebarCollapsed(true);
      } else {
        setSidebarCollapsed(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 300);
    return () => clearTimeout(timeout);
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!active) return;

    coalesceOfficeRead('graves', () => fetchGraves())
      .then(async (data) => {
        if (!Array.isArray(data)) throw new Error('Unexpected grave inventory response.');
        setGraveData(data);
        setMayorGravesReady(true);
        setMayorGravesError('');
      })
      .catch((err) => { setError(err.message); setMayorGravesError('Grave inventory could not be loaded. Refresh to retry.'); });

    const timeout = setTimeout(() => {
      if (isStaffRole) safeInvalidateMap(adminMapRef.current);
      if (isPlanningRole) safeInvalidateMap(planningMapRef.current);
    }, 120);
    return () => clearTimeout(timeout);
  }, [active, isPlanningRole, isStaffRole]);

  const mayorPlotsRequested = useRef(false);
  const mayorNichesRequested = useRef(false);
  const mayorNeedsNicheRecords = isMayorRole && ['panel-columbarium', 'panel-columbarium-records', 'panel-reports'].includes(selectedPanel);
  const mayorNeedsPlots = isMayorRole && mayorNeedsNicheRecords;
  useEffect(() => {
    if (!active || (isMayorRole && (!mayorNeedsPlots || mayorPlotsRequested.current))) return;
    if (isMayorRole) mayorPlotsRequested.current = true;
    setInventoryLoadReady(current => ({ ...current, plots: false }));

    if (isPlanningRole || isMayorRole) {
      Promise.all([fetchCemeteries(), coalesceOfficeRead('plots', fetchBurialPlots), fetchBurialPlotSummary()])
        .then(([cemeteryRows, plotRows, summary]) => {
          if (!Array.isArray(plotRows)) throw new Error('Unexpected plot inventory response.');
          setInventoryLoadReady(current => ({ ...current, plots: true }));
          setCemeteries(Array.isArray(cemeteryRows) ? cemeteryRows : []);
          setGroundPlots(Array.isArray(plotRows) ? plotRows : []);
          setGroundPlotSummary(summary || { total: 0, available: 0, occupied: 0, maintenance: 0, sections: [] });
          setPlotDataError('');
        })
        .catch((err) => {
          setPlotDataError(`Ground plot data could not be loaded: ${err.message}`);
          setGroundPlots([]);
        });
    }
  }, [active, isPlanningRole, isMayorRole, mayorNeedsPlots]);

  useEffect(() => {
    if (!active || (isMayorRole && (!mayorNeedsNicheRecords || mayorNichesRequested.current))) return;
    if (isMayorRole) mayorNichesRequested.current = true;
    setInventoryLoadReady(current => ({ ...current, niches: false }));
    setNicheRecordsError('');

    fetchCompactColumbariums()
      .then(data => {
        // A successful API response, including an empty array, is authoritative.
        // Falling back to a browser cache here made deleted CPDO trial sections
        // reappear in Apartment Niches.
        if (Array.isArray(data)) {
          const backendSlots = processSlots(data);
          setColumbariumSlots(backendSlots);
          setInventoryLoadReady(current => ({ ...current, niches: true }));
          setNicheRecordsError('');
        } else {
          setColumbariumSlots([]);
          setPlotDataError('Active niche records could not be loaded. Refresh Records to retry.');
          setNicheRecordsError('Active niche records could not be loaded. Retry loading records.');
        }
      })
      .catch((err) => {
        console.error("Failed to sync with database or load columbarium data:", err);
        setColumbariumSlots([]);
        setPlotDataError('Active niche records could not be loaded. Refresh Records to retry.');
        setNicheRecordsError('Active niche records could not be loaded. Retry loading records.');
      });

  }, [active, isMayorRole, mayorNeedsNicheRecords]);

  useEffect(() => {
    if (!active || !isStaffRole) return undefined;
    let cancelled = false;
    setGroundPlotsLoading(true);
    setPlotDataError('');
    Promise.all([coalesceOfficeRead('plots', fetchBurialPlots), coalesceOfficeRead('sections', fetchCemeterySections)])
      .then(([data, sections]) => {
        if (cancelled) return;
        setSharedMapSections(sections.features || []);
        if (!Array.isArray(data)) throw new Error('Unexpected ground plot response.');
        setGroundPlots(data);
      })
      .catch(error => {
        if (cancelled) return;
        setGroundPlots([]);
        setPlotDataError(`Ground plot data could not be loaded: ${error.message}`);
      })
      .finally(() => { if (!cancelled) setGroundPlotsLoading(false); });
    return () => { cancelled = true; };
  }, [active, isStaffRole]);


  useEffect(() => {
    localStorage.setItem('gravetrak_reports', JSON.stringify(reports));
  }, [reports]);

  useEffect(() => {
    if (role === 'staff') return;
    localStorage.setItem('gravetrak_ui_scale', uiScale);
    const scaleMap = { 'standard': 1, 'medium': 1.08, 'large': 1.18 };
    const scale = scaleMap[uiScale] || 1;
    
    // Clean up old/previous scaling attempts to prevent conflicts
    document.documentElement.style.transform = '';
    document.documentElement.style.transformOrigin = '';
    document.documentElement.style.width = '';
    document.documentElement.style.height = '';
    document.documentElement.style.overflow = '';
    document.body.style.zoom = '';
    document.body.style.width = '';
    document.body.style.height = '';
    const oldStyleEl = document.getElementById('zoom-responsive-fix');
    if (oldStyleEl) oldStyleEl.remove();

    let styleEl = document.getElementById('gravetrak-zoom-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'gravetrak-zoom-style';
      document.head.appendChild(styleEl);
    }

    if (scale !== 1) {
      styleEl.innerHTML = `
        body { zoom: ${scale}; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }
        .screen, .modal-overlay, #screen-app, #screen-public { width: calc(100vw / ${scale}) !important; height: calc(100vh / ${scale}) !important; max-width: calc(100vw / ${scale}) !important; max-height: calc(100vh / ${scale}) !important; }
        .pub-sidebar, .sidebar { height: calc(100vh / ${scale}) !important; }
        @media (max-width: 768px) { .pub-sidebar, .sidebar { max-width: calc(85vw / ${scale}) !important; } }
      `;
    } else {
      styleEl.innerHTML = '';
    }

    const timeout = setTimeout(() => window.dispatchEvent(new Event('resize')), 100);
    return () => clearTimeout(timeout);
  }, [uiScale]);

  useEffect(() => {
    if (role === 'staff') return;
    localStorage.setItem('gravetrak_high_contrast', highContrast);
    if (highContrast) {
      document.body.classList.add('high-contrast-mode');
    } else {
      document.body.classList.remove('high-contrast-mode');
    }
  }, [highContrast]);

  const usesPlanningOverlays = (isPlanningRole && ['panel-planning', 'panel-planning-dash', 'panel-columbarium', 'panel-graves'].includes(selectedPanel))
    || ((isStaffRole || isMayorRole) && selectedPanel === 'panel-columbarium');
  useEffect(() => {
    // Apartment Niches uses active CPDO zones as its section source.  Load the
    // same current zoning data when that panel is opened, not only after the
    // user has first visited the Planning Map or dashboard.
    if (active && usesPlanningOverlays) {
      let cancelled = false;
      setPlanningOverlaysReady(false);

      const loadCemeterySections = async () => {
        try {
          setCemeterySectionsError('');
          const [sectionResult, pathwayResult] = await Promise.allSettled([
            coalesceOfficeRead('sections', fetchCemeterySections),
            coalesceOfficeRead('pathways', fetchCemeteryPathways),
          ]);
          if (cancelled) return;
          if (sectionResult.status === 'rejected') throw sectionResult.reason;
          const data = sectionResult.value;
          const pathwayData = pathwayResult.status === 'fulfilled' ? pathwayResult.value : null;
          if (pathwayResult.status === 'rejected') console.warn('Saved pathways could not be loaded:', pathwayResult.reason);
          setCemeteryPathways((Array.isArray(pathwayData?.features) ? pathwayData.features : []).filter(feature => feature.properties?.is_active !== false).map(feature => isPlanningRole ? originalPathwayFeature(feature) : feature));
          if (data && Array.isArray(data.features)) {
            setCemeterySections(data.features);
          } else if (Array.isArray(data)) {
            setCemeterySections(data);
          } else {
            throw new Error('Saved sections returned an invalid response.');
          }
          setPlanningOverlaysReady(true);
        } catch (err) {
          if (cancelled) return;
          console.error('Failed to fetch cemetery sections:', {
            status: err.status,
            message: err.message,
            payload: err.data || err.response || err,
          });
          setCemeterySections([]);
          setCemeteryPathways([]);
          setPlanningOverlaysReady(false);
          if (err.status === 404) {
            setCemeterySectionsError('Saved planning sections are unavailable. Please retry.');
          } else if (err.status === 401 || err.status === 403) {
            setCemeterySectionsError('Your session could not load saved planning sections. Please sign in again or retry.');
          } else {
            setCemeterySectionsError('Saved planning sections could not be loaded. Please retry.');
          }
        }
      };

      loadCemeterySections();
      return () => { cancelled = true; };
    }
  }, [active, isPlanningRole, usesPlanningOverlays, planningReloadToken]);

  useEffect(() => {
    if (!active || !isStaffRole || selectedPanel !== 'panel-admin-map') return;
    let cancelled = false;
    setStaffMapReady(false);
    setStaffMapLoadError('');
    Promise.all([
      coalesceOfficeRead('sections', fetchCemeterySections),
      coalesceOfficeRead('pathways', fetchCemeteryPathways),
      coalesceOfficeRead('plots', fetchBurialPlots),
    ])
      .then(([sectionData, pathwayData, plotRows]) => {
        if (cancelled) return;
        setSharedMapSections(Array.isArray(sectionData?.features) ? sectionData.features : []);
        setSharedMapPathways((Array.isArray(pathwayData?.features) ? pathwayData.features : []).filter(feature => feature.properties?.is_active !== false));
        setGroundPlots(Array.isArray(plotRows) ? plotRows : []);
        setStaffMapReady(true);
      })
      .catch(err => {
        if (cancelled) return;
        setStaffMapLoadError('Unable to load map records. Please retry.');
        console.error('Unable to load CPDO map overlays for Cemetery Office:', err);
      });
    return () => { cancelled = true; setStaffMapReady(false); };
  }, [active, isStaffRole, selectedPanel, planningReloadToken]);

  useEffect(() => {
    if (!active || !isPlanningRole || selectedPanel !== 'panel-planning-archive') return;
    let cancelled = false;
    setIsPlanningArchiveLoading(true);
    setPlanningArchiveError('');
    fetchCemeterySections()
      .then(data => {
        if (cancelled) return;
        const features = Array.isArray(data?.features) ? data.features : Array.isArray(data) ? data : [];
        setArchivedPlanningSections(features.filter(feature => feature.properties?.is_active === false && !feature.properties?.is_retired));
      })
      .catch(err => {
        if (cancelled) return;
        setArchivedPlanningSections([]);
        setPlanningArchiveError(`Archived sections could not be loaded: ${err.message}`);
      })
      .finally(() => {
        if (!cancelled) setIsPlanningArchiveLoading(false);
      });
    return () => { cancelled = true; };
  }, [active, isPlanningRole, selectedPanel]);

  useEffect(() => {
    if (isPlanningRole && ['panel-planning', 'panel-planning-dash'].includes(selectedPanel)) return;
    if (planningMapRef.current?.__currentDrawControl) {
      planningMapRef.current.removeControl(planningMapRef.current.__currentDrawControl);
      planningMapRef.current.__currentDrawControl = null;
    }
    setIsDrawingMode(false);
    setNewSectionGeometry(null);
    setIsNewSectionModalOpen(false);
    clearPathwayDraft();
    setIsDrawingPathway(false);
    setIsPathwayModalOpen(false);
  }, [isPlanningRole, selectedPanel]);

  // Filter grave data for admin map
  const filteredGraveData = graveData.filter((item) => {
    if (item.status === 'available' || item.status === 'reserved') return false; // Hide available and reserved dots on React map
    
    // Filter out stray markers from Cavite City mock data
    const lat = parseFloat(item.latitude || item.latlng?.[0] || 0);
    if (lat >= 14.0) return false;
    
    return true;
  });

  // Plot Records and the planning map intentionally share this BurialPlot dataset.
  const ITEMS_PER_PAGE = 50;
  const filteredGraveRecords = isPlanningRole ? visibleGroundPlots : lucenaGraveData.filter((grave) => {
    if (grave.status !== 'occupied') return false;
    if (recordSearch) {
      const query = recordSearch.toLowerCase();
      if (!grave.grave_id.toLowerCase().includes(query) && !(grave.name && grave.name.toLowerCase().includes(query))) return false;
    }
    return true;
  });

  // Pagination for grave records
  const paginatedGraveRecords = filteredGraveRecords.slice((gravePage - 1) * ITEMS_PER_PAGE, gravePage * ITEMS_PER_PAGE);
  const totalGravePages = Math.max(1, Math.ceil(filteredGraveRecords.length / ITEMS_PER_PAGE));

  const sectionFeatures = siteData.features.filter((feature) => feature.properties.id);

  const adminMapRef = useLeafletMap({
    containerRef: adminMapContainer,
    basemapTargetRef: staffBasemapTarget,
    basemapPreview: true,
    locateControl: false,
    onRenderStateChange: setStaffMapRenderState,
    active: active && isStaffRole && selectedPanel === 'panel-admin-map' && staffMapReady,
    center: activeAdminCemetery === 'old' ? CEMETERY_CENTER : ANOTHER_CEMETERY_CENTER,
    markers: filteredGraveData,
    markerIcon: useCallback((grave) => makeIcon(grave.status), []),
    onMapReady: useCallback((map) => {
      // Keep section fills below plot cells even when SVG overlays are added later.
      // bringToFront only reorders paths within the same renderer, not SVG vs Canvas.
      const plotPane = map.createPane('staffPlotCells');
      plotPane.style.zIndex = '450';
      const mapCanvasRenderer = L.canvas({ pane: 'staffPlotCells' });
      const staffPlotCells = [];
      const staffNiches = staffNicheColumns(columbariumSlotsRef.current);
      // Saved layouts and tombstones supersede the original browser-only grid.
      const savedPlotSectionIds = new Set(groundPlots.map(plot => String(plot.section_record)));
      const managedOldSections = new Set(sharedMapSections.flatMap(section => {
        const props = section.properties || {};
        if ((props.cemetery_code || 'old') !== 'old') return [];
        if (props.is_active !== false && !savedPlotSectionIds.has(String(section.id || props.id))) return [];
        return [props.name, props.legacy_source_name].filter(Boolean).map(name => normalizeSectionName(name).toLowerCase());
      }));
      const isManagedOldSection = feature => managedOldSections.has(normalizeSectionName(feature.properties?.id || feature.properties?.name).toLowerCase());
      const updateStaffPlotDetail = () => {
        const weight = planningPlotWeight(map.getZoom());
        staffPlotCells.forEach(layer => layer.setStyle({ weight }));
      };
      map.on('zoomend', updateStaffPlotDetail);
      map.once('unload', () => map.off('zoomend', updateStaffPlotDetail));
      const managedLegacyPathIds = new Set(sharedMapPathways.map(pathway => {
        const match = String(pathway.properties?.description || '').match(/\[legacy-path:([^\]]+)\]/);
        return match?.[1];
      }).filter(Boolean));
      const oldMapLayerGroup = L.layerGroup();
      const newMapLayerGroup = L.layerGroup();
      
      // Load new map data for admin map
      // Integrate Another Cemetery Map
      const loadNewMapData = (data) => {
          L.geoJSON(data, {
            filter: (feature) => !(feature.geometry?.type === 'LineString' && feature.properties?.name === 'path'),
            style: (feature) => {
              if (feature.geometry.type === 'LineString') {
                if (feature.properties && (feature.properties.type === 'boundary' || feature.properties.name === 'boundary')) {
                  return { color: '#64748b', weight: 4, opacity: 1.0 };
                }
                return { color: '#64748b', weight: 3, opacity: 1.0 };
              }
              const sName = feature.properties.name || 'Unnamed Area';
              let sLabel = normalizeSectionName(sName).replace('Expansion Area ', 'Section ');
              const origLabel = sLabel.toLowerCase();
              if (origLabel === 'section n') sLabel = 'Section A';
              if (origLabel === 'section o') sLabel = 'Section B';
              return {
                fillColor: sectionColorGetterRef.current(sLabel, 'new'),
                fillOpacity: 0.6,
                color: '#475569',
                weight: 2, 
              };
            },
            onEachFeature: (feature, layer) => {
              if (feature.properties && feature.properties.name && feature.geometry && feature.geometry.type.includes('Polygon')) {
                const sectionName = feature.properties.name;
                const normalizedSectionName = normalizeSectionName(sectionName);
                let label = normalizedSectionName.replace('Expansion Area ', 'Section ');
                const origLabel = label.toLowerCase();
                if (origLabel === 'section n') label = 'Section A';
                if (origLabel === 'section o') label = 'Section B';
                layer.bindTooltip(label, { 
                  permanent: true, 
                  direction: 'center', 
                  className: 'leaflet-tooltip-own',
                  opacity: 0.9 
                });

                if (origLabel === 'section n' || origLabel === 'section o') {
                  const popupContent = document.createElement('div');
                  popupContent.innerHTML = `
                    <div style="text-align: center; min-width: 160px;">
                      <strong style="font-size: 14px; color: var(--text-primary);">${label}</strong><br>
                      <div style="margin: 10px 0; padding: 8px; background: rgba(0,0,0,0.05); border-radius: 8px; border: 1px solid rgba(0,0,0,0.05);">
                        <span style="font-size: 10px; text-transform: uppercase; color: var(--text-muted); display: block; margin-bottom: 2px;">Records & Capacity</span>
                        <div id="stats-container-${label.replace(/\s/g, '-') }-new" style="font-size: 13px; font-weight: 800; color: var(--text-primary);">
                          Loading stats...
                        </div>
                      </div>
                      <button class="btn btn-primary btn-sm" style="width: 100%;" id="btn-admin-manage-${label.replace(/\s/g, '-')}-new">Manage Section</button>
                    </div>
                  `;
                  layer.bindPopup(popupContent);
                  layer.on('popupopen', () => {
                    const stats = getColumbariumSectionStats(label, 'new');
                    const statsEl = document.getElementById(`stats-container-${label.replace(/\s/g, '-')}-new`);
                    if (statsEl) {
                      statsEl.innerHTML = `${stats.occupied} / ${stats.total} Slots Interred`;
                      statsEl.style.color = stats.occupied === stats.total ? 'var(--red)' : 'var(--text-primary)';
                    }
                    const btn = document.getElementById(`btn-admin-manage-${label.replace(/\s/g, '-')}-new`);
                    if (btn) {
                      btn.onclick = () => {
                        setColumbariumSlots(current => {
                          const exists = current.some(s => normalizeSectionName(s.section) === label && s.cemeteryMap === 'new');
                          if (!exists) {
                            const newSlots = [];
                            for (let f = 1; f <= 4; f++) {
                              for (let c = 1; c <= 124; c++) {
                                newSlots.push({ id: `${label}-F${f}-C${c}`, section: label, floor: f, col: c, status: 'available', name: '', cemeteryMap: 'new' });
                              }
                            }
                            return [...current, ...newSlots];
                          }
                          return current;
                        });
                        setColumbariumSection(label);
                        setActiveColumbariumMap('new');
                        setSelectedPanel('panel-columbarium');
                        map.closePopup();
                      };
                    }
                  });
                  
                  layer.on({
                      mouseover: function(e) { e.target.setStyle({ fillOpacity: 0.9 }); },
                      mouseout: function(e) { e.target.setStyle({ fillColor: sectionColorGetterRef.current(label, 'new'), weight: 2, color: '#475569', fillOpacity: 0.7 }); }
                  });

                  // Generate columbarium grids for new map sections using Canvas
                  const plotsGeoJSON = generateGravePlots(feature.geometry, label, 62, 'new');
                  L.geoJSON(plotsGeoJSON, {
                    renderer: mapCanvasRenderer,
                    style: (f) => { 
                      const fillColor = getPlotColor(f, 'new');
                      return { fillColor, fillOpacity: 0.7, color: '#d0e7f4', weight: planningPlotWeight(map.getZoom()) };
                    },
                    onEachFeature: (f, layer) => { staffPlotCells.push(layer); onEachPlotFeature(f, layer, 'admin', 'new', 62); }
                  }).addTo(newMapLayerGroup);
                } else {
                  // New map is static for now, no interactivity
                  layer.options.interactive = false;
                }
              } else if (feature.geometry && feature.geometry.type.includes('LineString')) {
              }
            } 
          }).addTo(newMapLayerGroup);
      };
      
      if (typeof anotherMapData === 'string') {
        fetch(anotherMapData).then(res => res.json()).then(loadNewMapData).catch(err => console.error("Error loading GeoJSON:", err));
      } else {
        loadNewMapData(anotherMapData);
      } //

      const sectionLayer = L.geoJSON(closeBoundaryFeatures(siteData), {
        smoothFactor: 0,
        filter: feature => feature.geometry?.type !== 'Polygon' || !isManagedOldSection(feature),
        style: (feature) => {
          if (feature.properties.type === 'boundary') {
              return { color: '#64748b', weight: 3, fillOpacity: 0 };
          }
          return {
            fillColor: sectionColorGetterRef.current(feature.properties.id, 'old'),
            weight: 2,
            color: '#475569',
            fillOpacity: 0.7,
          };
        },
        onEachFeature: (feature, layer) => {
          if (feature.properties.id) {
              const sectionName = `Section ${feature.properties.id}`;
              const popupContent = document.createElement('div');
              popupContent.innerHTML = `
                <div style="text-align: center; min-width: 160px;">
                  <strong style="font-size: 14px; color: var(--text-primary);">Section ${feature.properties.id}</strong><br>
                  <div style="margin: 10px 0; padding: 8px; background: rgba(0,0,0,0.05); border-radius: 8px; border: 1px solid rgba(0,0,0,0.05);">
                    <span style="font-size: 10px; text-transform: uppercase; color: var(--text-muted); display: block; margin-bottom: 2px;">Records & Capacity</span>
                    <div id="stats-container-${feature.properties.id}" style="font-size: 13px; font-weight: 800; color: var(--text-primary);">
                      Loading stats...
                    </div>
                  </div>
                  <button class="btn btn-primary btn-sm" style="width: 100%;" id="btn-admin-manage-${feature.properties.id}">Manage Section</button>
                </div>
              `;
              layer.bindPopup(popupContent); 
              layer.on('popupopen', () => {
                const stats = getColumbariumSectionStats(feature.properties.id, 'old');
                const statsEl = document.getElementById(`stats-container-${feature.properties.id}`);
                if (statsEl) {
                  statsEl.innerHTML = `${stats.occupied} / ${stats.total} Slots Interred`;
                  statsEl.style.color = stats.occupied === stats.total ? 'var(--red)' : 'var(--text-primary)';
                }
                const btn = document.getElementById(`btn-admin-manage-${feature.properties.id}`);
                if (btn) {
                  btn.onclick = () => {
                    setColumbariumSlots(current => { 
                      const exists = current.some(s => normalizeSectionName(s.section) === sectionName);
                      if (!exists) {
                        const newSlots = [];
                        for (let f = 1; f <= 4; f++) {
                          for (let c = 1; c <= 84; c++) {
                            newSlots.push({ id: `${sectionName}-F${f}-C${c}`, section: sectionName, floor: f, col: c, status: 'available', name: '' });
                          }
                        } 
                        return [...current, ...newSlots];
                      }
                      return current;
                    });
                    setColumbariumSection(sectionName);
                    setSelectedPanel('panel-columbarium');
                    map.closePopup();
                  };
                }
              });
            layer.bindTooltip(`Section ${feature.properties.id}`, {
              permanent: true,
              direction: 'center',
              className: 'leaflet-tooltip-own',
            });
              
              layer.on({
                  mouseover: function(e) { e.target.setStyle({ fillOpacity: 0.9 }); },
                  mouseout: function(e) { e.target.setStyle({ fillColor: sectionColorGetterRef.current(feature.properties.id, 'old'), weight: 2, color: '#475569', fillOpacity: 0.7 }); }
              });
          }
        },
      }).addTo(oldMapLayerGroup);

      // Generate columbarium grids for ALL sections (Restored Old Map)
      siteData.features.forEach(feature => {
        if (feature.properties.id && feature.geometry.type === 'Polygon' && !isManagedOldSection(feature)) { // Old cemetery sections
          const plotsGeoJSON = generateGravePlots(feature.geometry, feature.properties.id, 42, 'old');
          L.geoJSON(plotsGeoJSON, {
            renderer: mapCanvasRenderer,
            style: (f) => {
              const fillColor = getPlotColor(f, 'old'); // Pass 'old' for old map plots
              return { fillColor, fillOpacity: 0.7, color: '#d0e7f4', weight: planningPlotWeight(map.getZoom()) };
            },
            onEachFeature: (f, layer) => { staffPlotCells.push(layer); onEachPlotFeature(f, layer, 'admin', 'old', 42); }
          }).addTo(oldMapLayerGroup);
        }
      });

      sharedMapSections.forEach(feature => {
        const props = feature.properties || {};
        if (!feature.geometry || props.is_active === false) return;
        const statusColor = getSavedSectionStatusColor(props.status);
        L.geoJSON(feature, {
          style: { fillColor: statusColor, color: statusColor, weight: 3, fillOpacity: 0.42 },
          onEachFeature: (_savedFeature, layer) => {
            layer.options.isSavedSection = true;
            layer.bindTooltip(`${props.zone_code || 'Zone'} — ${props.name}`, { direction: 'center', className: 'leaflet-tooltip-own' });
            layer.bindPopup(`<strong>${props.zone_code || 'Zone'} — ${props.name}</strong><br>Status: ${props.status === 'planned' ? 'Planning' : props.status === 'maintenance' ? 'Maintenance' : 'Active'}<br>Graves: ${props.total_plots || 0}<br>Floors per grave: ${props.estimated_stack_height || 1}`);
          },
        }).addTo(props.cemetery_code === 'new' ? newMapLayerGroup : oldMapLayerGroup);
      });
      const renderOfficePaths = (cemetery, group) => renderCemeteryPathways(L, map,
        officePathwayFeatures(cemetery === 'old' ? pathwaysGeoJson.features : anotherMapData.features, sharedMapPathways, cemetery), {
          group,
          onEachFeature: (feature, layer) => {
            const props = feature.properties || {};
            const content = document.createElement('div');
            content.textContent = props.name || props._pathwayLabel || 'Cemetery pathway';
            layer.bindPopup(content);
          },
        });
      renderOfficePaths('old', oldMapLayerGroup);
      renderOfficePaths('new', newMapLayerGroup);
      const sharedPlotFeatures = buildSavedSectionPlotFeatures(sharedMapSections, groundPlots);
      L.geoJSON(sharedPlotFeatures, {
        renderer: mapCanvasRenderer,
        style: feature => {
          const props = feature.properties;
          const status = staffMapStatus(props, props.cemetery_code, staffNiches);
          const color = STAFF_PLOT_COLORS[status] || UNKNOWN_PLOT_COLOR;
          return { fillColor: color, color: '#d0e7f4', weight: planningPlotWeight(map.getZoom()), fillOpacity: 0.78, opacity: 1 };
        },
        onEachFeature: (feature, layer) => {
          const props = feature.properties || {};
          layer.options.isGravePlot = true;
          onEachPlotFeature(feature, layer, 'admin', props.cemetery_code);
        },
      }).eachLayer(layer => {
        const cemeteryCode = layer.feature?.properties?.cemetery_code;
        staffPlotCells.push(layer);
        (cemeteryCode === 'new' ? newMapLayerGroup : oldMapLayerGroup).addLayer(layer);
      });

      // Both cemeteries share the same map; the toggle only focuses the camera.
      oldMapLayerGroup.addTo(map);
      newMapLayerGroup.addTo(map);
      const raisePlotLayers = layer => {
        if (layer.options?.isGravePlot) layer.bringToFront?.();
        if (layer.eachLayer) layer.eachLayer(raisePlotLayers);
      };
      oldMapLayerGroup.eachLayer(raisePlotLayers);
      newMapLayerGroup.eachLayer(raisePlotLayers);

      if (activeAdminCemetery === 'new') {
        const newMapBounds = L.geoJSON(anotherMapData).getBounds();
        if (newMapBounds.isValid()) {
          map.fitBounds(newMapBounds, { padding: [18, 18] });
        } else {
          map.setView(ANOTHER_CEMETERY_CENTER, 19);
        }
      } else {
        const boundaryFeature = siteData.features.find((feature) => feature.properties.type === 'boundary');
        if (boundaryFeature) {
          const siteBounds = L.geoJSON(boundaryFeature).getBounds();
          map.fitBounds(siteBounds, { padding: [18, 18] });
        } else {
          map.setView(CEMETERY_CENTER, 19);
        }
      }

      return sectionLayer;
    }, [activeAdminCemetery, getColumbariumSectionStats, getPlotColor, onEachPlotFeature, sharedMapSections, sharedMapPathways, groundPlots]),
  });


  useEffect(() => {
    setStaffMapSelection(null);
  }, [activeAdminCemetery, selectedPanel]);

  // The shared hook draws geographic overlays; staff record markers are kept
  // here so their click behavior does not change the planning workspace.
  useEffect(() => {
    const map = adminMapRef.current;
    if (!map || !active || !isStaffRole || selectedPanel !== 'panel-admin-map' || staffMapRenderState !== 'ready') return;
    const markers = graveData.filter(record => record.status === 'occupied').flatMap(record => {
      const point = sanitizeLatLng([record.latitude, record.longitude], null);
      if (!point || point[0] >= 14) return [];
      const marker = L.marker(point, { icon: makeIcon(record.status), title: record.name || record.grave_id });
      marker.on('click', () => {
        map.closePopup();
        setStaffMapSelection({ kind: 'grave', id: record.id, plotId: record.grave_id });
      });
      marker.addTo(map);
      return [marker];
    });
    return () => markers.forEach(marker => marker.remove());
  }, [active, isStaffRole, selectedPanel, staffMapRenderState, graveData, activeAdminCemetery, adminMapRef]);

  useEffect(() => {
    if (!active || !isStaffRole || selectedPanel !== 'panel-admin-map' || !staffMapReady
      || staffMapRenderState !== 'ready' || !staffMapSearchTarget) return;
    const map = adminMapRef.current;
    const slot = staffMapSearchTarget;
    if (!map || activeAdminCemetery !== slot.cemeteryMap) return;
    if (slot.kind === 'niche') setStaffMapSelection({ ...slot });
    else if (slot.kind === 'plot') setStaffMapSelection({ ...slot, plotId: slot.id });
    else setStaffMapSelection(null);
    const catalogue = resolvePlanningSections(sharedMapSections,
      slot.cemeteryMap === 'new' ? anotherMapData.features || [] : siteData.features, slot.cemeteryMap);
    const section = findPlanningSection(catalogue, slot.section);
    let columnLayer = null;
    // Imported legacy layouts retain their verified niche-column mapping.
    const inspect = layer => {
      const props = layer.feature?.properties;
      if (layer.options?.isGravePlot && props?.niche_column
        && props.cemetery_code === slot.cemeteryMap
        && normalizeSectionName(props.section_name) === normalizeSectionName(slot.section)
        && Number(props.niche_column) === Number(slot.col) && layer.getBounds) columnLayer = layer;
      const match = String(props?.name || '').match(/^(.*)-C(\d+)$/);
      if (layer.options?.isGravePlot && match && props.cemeteryMap === slot.cemeteryMap
        && normalizeSectionName(match[1]) === normalizeSectionName(slot.section)
        && Number(match[2]) === Number(slot.col) && layer.getBounds) columnLayer = layer;
    };
    map.eachLayer(inspect);
    const sectionLayer = section?.geometry ? L.geoJSON(section) : null;
    const plotFeature = slot.kind === 'plot' ? buildSavedSectionPlotFeatures(sharedMapSections, groundPlots).features.find(feature => String(feature.properties.id) === String(slot.plotId)) : null;
    const plotBounds = plotFeature ? L.geoJSON(plotFeature).getBounds() : null;
    const bounds = plotBounds || columnLayer?.getBounds() || sectionLayer?.getBounds();
    if (!bounds?.isValid()) {
      showToast('This record has no mapped location yet. Check its section in Apartment Niches.', 'info');
      return;
    }
    const content = document.createElement('div');
    content.className = 'staff-map-search-result';
    const badge = document.createElement('span');
    badge.className = 'staff-search-result-badge';
    badge.textContent = plotBounds ? 'PLOT LOCATION' : columnLayer ? 'LOCATED COLUMN' : 'SECTION LOCATION';
    const title = document.createElement('strong');
    title.textContent = slot.name || slot.id;
    const location = document.createElement('p');
    location.textContent = slot.kind === 'section' || slot.kind === 'plot' ? `${slot.cemeteryMap === 'new' ? 'New' : 'Old'} Cemetery ? ${slot.section}` : `${slot.section} ? Floor ${slot.floor} ? Column ${slot.col}`;
    const detail = document.createElement('p');
    detail.textContent = plotBounds ? 'Marker shows the selected plot.' : slot.kind === 'section' ? 'Marker shows the selected section.' : columnLayer ? 'Marker shows the column containing this niche.' : 'Section location only. Exact position is not mapped.';
    detail.className = 'staff-search-location-note';
    content.append(badge, title, location, detail);
    const marker = L.marker(bounds.getCenter(), { title: slot.name || slot.id, icon: L.divIcon({ className: 'staff-search-pin', html: '<span class="staff-search-halo" aria-hidden="true"></span><svg viewBox="0 0 40 48" aria-hidden="true"><path d="M20 2C10.1 2 2 10.1 2 20c0 13 18 26 18 26s18-13 18-26C38 10.1 29.9 2 20 2Z" fill="#1687c9" stroke="white" stroke-width="2.5"/><circle cx="20" cy="19" r="7" fill="white"/><circle cx="20" cy="19" r="3" fill="#1687c9"/></svg>', iconSize: [40, 48], iconAnchor: [20, 46], popupAnchor: [0, -42] }), zIndexOffset: 1200 })
      .addTo(map).bindPopup(content, { maxWidth: 300, minWidth: 230, className: 'staff-search-popup' });
    const open = () => marker.openPopup();
    marker.on('click', () => {
      if (slot.kind === 'niche') setStaffMapSelection({ ...slot });
      else if (slot.kind === 'plot') setStaffMapSelection({ ...slot, plotId: slot.id });
    });
    map.once('moveend', open);
    map.fitBounds(bounds, { padding: [80, 80], maxZoom: plotBounds || columnLayer ? 22 : 20, animate: false });
    marker.openPopup();
    return () => { map.off('moveend', open); marker.remove(); };
  }, [active, isStaffRole, selectedPanel, staffMapReady, staffMapRenderState, staffMapSearchTarget, activeAdminCemetery, sharedMapSections, groundPlots, adminMapRef, showToast]);

  const focusPlanningOverview = useCallback((map) => {
    if (!map) return;
    const source = activePlanningCemetery === 'new'
      ? newCemeteryGeoJson || anotherMapData
      : siteData.features.find(feature => feature.properties.type === 'boundary');
    const bounds = source && L.geoJSON(source).getBounds();
    map.stop();
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [18, 18] });
    else map.setView(activePlanningCemetery === 'new' ? ANOTHER_CEMETERY_CENTER : CEMETERY_CENTER, 19);
  }, [activePlanningCemetery, newCemeteryGeoJson]);

  const planningMapRef = useLeafletMap({
    containerRef: planningMapContainer,
    basemapTargetRef: planningBasemapTarget,
    basemapPreview: true,
    onRenderStateChange: setPlanningMapRenderState,
    active: active && isPlanningRole && selectedPanel === 'panel-planning' && planningOverlaysReady,
    locateControl: false,
    zoomControl: false, // Leaflet.draw has its own zoom controls, so we disable the default one.
    center: activePlanningCemetery === 'old' ? CEMETERY_CENTER : ANOTHER_CEMETERY_CENTER,
    markers: filteredGraveData,
    onMapReady: useCallback((map) => {
      // Filters restyle the existing cells. They must not recreate the map and
      // overwrite View on Map's camera move with the initial cemetery overview.
      const { section: sectionFilter, status: statusFilter } = planningMapFiltersRef.current;
      const mapCanvasRenderer = L.canvas();
      // Sections, plots and pathway hit areas must share one interactive
      // canvas. A separate plot canvas covers the section canvas and swallows
      // clicks even where its decorative cells are non-interactive.
      map.options.renderer = mapCanvasRenderer;
      const outlinePane = map.createPane('planning-section-outlines');
      outlinePane.style.zIndex = '425';
      outlinePane.style.pointerEvents = 'none';
      const sectionLabels = [];
      const sectionHitTargets = [];
      const planningCells = [];
      const cellWeight = () => planningPlotWeight(map.getZoom());
      const decorateSection = (feature, layer, name, group, cemeteryCode) => {
        sectionHitTargets.push({ ...feature, mapMeasurements: sectionMeasurements(feature.geometry), properties: {
          ...feature.properties, name: feature.properties?.name || name, cemetery_code: cemeteryCode,
        } });
        // Draw boundaries above the dense plot grid without intercepting clicks.
        L.geoJSON(feature, {
          pane: 'planning-section-outlines',
          interactive: false,
          style: { color: '#075985', weight: 1.25, opacity: 0.85, fill: false },
          onEachFeature: (_feature, outline) => { outline.options.isSavedSection = true; },
        }).addTo(group);
        const label = document.createElement('span');
        label.textContent = name;
        layer.bindTooltip(label, {
          permanent: true, direction: 'center', className: 'planning-section-label', opacity: 1,
        });
        sectionLabels.push(layer);
      };
      const updatePlanningDetail = () => {
        for (const layer of sectionLabels) {
          const bounds = layer.getBounds();
          const width = Math.abs(map.latLngToLayerPoint(bounds.getNorthEast()).x - map.latLngToLayerPoint(bounds.getSouthWest()).x);
          if (map.getZoom() >= 20 && width >= 140) layer.openTooltip();
          else layer.closeTooltip();
        }
        for (const cell of planningCells) cell.setStyle({ weight: cellWeight() });
      };
      map.on('zoomend', updatePlanningDetail);
      map.once('unload', () => map.off('zoomend', updatePlanningDetail));
      // Match legacy section IDs/names (including renamed sections) only when
      // a saved polygon and its linked plot records can supply the grid.
      const savedPlotSectionIds = new Set(groundPlots
        .filter(plot => Number.isFinite(Number(plot.latitude)) && Number.isFinite(Number(plot.longitude)))
        .map(plot => String(plot.section_record)));
      const savedLayoutSectionKeys = new Set();
      cemeterySections.forEach(section => {
        const props = section.properties || {};
        const ring = section.geometry?.coordinates?.[0];
        const hasLayout = section.geometry?.type === 'Polygon' && Array.isArray(ring) && ring.length >= 4
          && savedPlotSectionIds.has(String(section.id || props.id));
        // Archived sections must not reappear as a legacy grid.
        if (!hasLayout && props.is_active !== false) return;
        [props.name, props.legacy_source_name].filter(Boolean).forEach(name => {
          savedLayoutSectionKeys.add(`${props.cemetery_code || 'old'}:${normalizeSectionName(name).toLowerCase()}`);
        });
      });
      const hasSavedLayout = (name, cemeteryCode) => savedLayoutSectionKeys.has(
        `${cemeteryCode}:${normalizeSectionName(name).toLowerCase()}`
      );
      const managedLegacyPathIds = new Set(cemeteryPathways.map(pathway => {
        const match = String(pathway.properties?.description || '').match(/\[legacy-path:([^\]]+)\]/);
        return match?.[1];
      }).filter(Boolean));
      
      const oldMapLayerGroup = L.layerGroup();
      const newMapLayerGroup = L.layerGroup();



      L.geoJSON(pathwaysGeoJson, {
          filter: (feature) => !managedLegacyPathIds.has(`old-${pathwaysGeoJson.features.indexOf(feature)}`),
          style: { color: '#6b7280', weight: 14, opacity: 1.0, lineCap: 'round', lineJoin: 'round' },
          interactive: false
      }).addTo(oldMapLayerGroup);

      L.geoJSON(pathwaysGeoJson, {
          filter: (feature) => !managedLegacyPathIds.has(`old-${pathwaysGeoJson.features.indexOf(feature)}`),
          style: { color: '#ffffff', weight: 3, opacity: 1.0, dashArray: '10, 15', lineCap: 'round', lineJoin: 'round' },
          interactive: true,
          onEachFeature: (feature, layer) => {
            const key = `legacy-path-old-${pathwaysGeoJson.features.indexOf(feature)}`;
            layer.on('click', () => { if (!isDrawingPathwayRef.current) revealPathwayInSidebar(key); });
            layer.bindTooltip('Click to locate this pathway in the sidebar', { sticky: true });
          },
      }).addTo(oldMapLayerGroup);

      // Safely initialize Leaflet.draw with existence checks
      if (L.Control && L.Control.Draw) {
        const planningDrawnItems = new L.FeatureGroup();
        map.addLayer(planningDrawnItems);
        map.__drawnItems = planningDrawnItems; // Attach to map instance for external access

        const planningDrawControl = new L.Control.Draw({
          edit: { featureGroup: planningDrawnItems, poly: { allowIntersection: false } },
          draw: {
            polygon: {
              allowIntersection: false,
              showArea: true,
              drawError: { color: '#b00b00', message: 'Overlap not allowed' },
              shapeOptions: { color: '#1687C9' }
            },
            polyline: false, rectangle: false, circle: false, marker: false, circlemarker: false
          }
        });
        // Do NOT add drawControl to map here. It will be added by activateDrawing.
        // map.addControl(planningDrawControl); // Removed this line

        map.on(L.Draw.Event.CREATED, (event) => {
          const layer = event.layer;
          map.__activePolygonDrawer = null;
          const geometry = layer.toGeoJSON().geometry;
          const ring = geometry?.coordinates?.[0] || [];
          const uniquePoints = new Set(ring.slice(0, -1).map(point => `${point[0]},${point[1]}`));
          if (geometry?.type !== 'Polygon' || uniquePoints.size < 3) {
            showToast('Invalid section polygon. Draw at least three unique points.', 'error');
            setIsDrawingMode(false);
            return;
          }
          const selectedCemetery = cemeteries.find(cemetery => cemetery.code === activePlanningCemetery);
          const boundaryCoordinates = selectedCemetery?.boundary_geometry?.coordinates;
          if (window.turf && Array.isArray(boundaryCoordinates) && boundaryCoordinates.length >= 3) {
            const closedBoundary = boundaryCoordinates[0][0] === boundaryCoordinates[boundaryCoordinates.length - 1][0] && boundaryCoordinates[0][1] === boundaryCoordinates[boundaryCoordinates.length - 1][1]
              ? boundaryCoordinates : [...boundaryCoordinates, boundaryCoordinates[0]];
            try {
              const isInside = window.turf.booleanWithin(window.turf.polygon(geometry.coordinates), window.turf.polygon([closedBoundary]));
              if (!isInside) {
                showToast('This section must be inside the selected cemetery boundary.', 'error');
                setIsDrawingMode(false);
                return;
              }
            } catch (_) {
              showToast('The polygon geometry is invalid. Please draw the section again.', 'error');
              setIsDrawingMode(false);
              return;
            }
          }
          if (warnSectionOverlap(geometry)) { setIsDrawingMode(false); return; }
          planningDrawnItems.addLayer(layer);
          unsavedSectionLayerRef.current = layer;
          setNewSectionGeometry(geometry);
          setIsNewSectionModalOpen(true);
          setIsDrawingMode(false); // Exit drawing mode after creation
          // Remove the draw control after drawing is complete
          if (map.__currentDrawControl) {
            map.removeControl(map.__currentDrawControl);
            map.__currentDrawControl = null;
          }
        });

        map.on(L.Draw.Event.DRAWSTART, () => setIsDrawingMode(true));
        map.on(L.Draw.Event.DRAWSTOP, () => {
          setIsDrawingMode(false);
          map.__activePolygonDrawer = null;
          // If drawing was stopped without creating a shape, remove the control
          if (map.__currentDrawControl) {
            map.removeControl(map.__currentDrawControl);
            map.__currentDrawControl = null;
          }
        });
      }
      
      const loadNewMapDataPlanning = (data) => {
          L.geoJSON(data, {
            filter: (feature) => feature.geometry?.type === 'LineString' && feature.properties?.name === 'path' && !managedLegacyPathIds.has(`new-${feature.id || data.features.indexOf(feature)}`),
            style: { color: '#6b7280', weight: 14, opacity: 1.0, lineCap: 'round', lineJoin: 'round' },
            interactive: false,
          }).addTo(newMapLayerGroup);

          L.geoJSON(data, {
            filter: (feature) => {
              if (feature.geometry?.type === 'LineString' && feature.properties?.name === 'path') {
                return !managedLegacyPathIds.has(`new-${feature.id || data.features.indexOf(feature)}`);
              }
              if (feature.geometry?.type === 'Polygon' && feature.properties?.name) {
                return !hasSavedLayout(feature.properties.name, 'new');
              }
              return true;
            },
            style: (f) => {
              if (f.geometry.type === 'LineString') {
                if (f.properties?.type === 'boundary' || f.properties?.name === 'boundary') return { color: '#2196F3', weight: 4 };
                if (f.properties?.name === 'path') return { color: '#ffffff', weight: 3, opacity: 1.0, dashArray: '10, 15', lineCap: 'round', lineJoin: 'round' };
                return { color: '#2196F3', weight: 4 };
              }
              const sLabel = normalizeSectionName(f.properties.name || '');
              return { fillColor: sectionColorGetterRef.current(sLabel, 'new'), fillOpacity: 0.18, color: '#075985', weight: 2 };
            },
            onEachFeature: (feature, layer) => {
              if (feature.geometry?.type === 'LineString' && feature.properties?.name === 'path') {
                const key = `legacy-path-new-${feature.id || data.features.indexOf(feature)}`;
                layer.on('click', () => { if (!isDrawingPathwayRef.current) revealPathwayInSidebar(key); });
                layer.bindTooltip('Click to locate this pathway in the sidebar', { sticky: true });
                return;
              }
              if (feature.properties?.name && feature.geometry?.type.includes('Polygon')) {
                const label = normalizeSectionName(feature.properties.name).replace('Expansion Area ', 'Section ');
                
                decorateSection(feature, layer, label, newMapLayerGroup, 'new');
                layer.bindPopup(`<strong>${label}</strong><br>Existing cemetery section<br><button class="btn btn-primary btn-sm" style="width:100%;margin-top:8px" onclick="window.dispatchEvent(new CustomEvent('gravetrak_edit_legacy_section',{detail:{sectionName:'${label}',cemeteryMap:'new'}}))">Edit Boundary & Layout</button>`);
                layer.on('click', () => {
                  if (!isDrawingPathwayRef.current && !map.__sectionDrawingClickHandler) revealZoneInSidebar(label, 'new');
                });
                
                const plots = generateGravePlots(feature.geometry, label, 62, 'new');
                L.geoJSON(plots, {
                    renderer: mapCanvasRenderer,
                    interactive: false,
                    style: (plot) => ({ fillColor: getPlotColor(plot, 'new', PLANNING_PLOT_COLORS), fillOpacity: 0.8, color: '#d0e7f4', weight: cellWeight(), opacity: 0.75 }),
                    onEachFeature: (_feature, cell) => planningCells.push(cell),
                }).addTo(newMapLayerGroup);
              }
            } 
          }).addTo(newMapLayerGroup);
      };
      
      if (newCemeteryGeoJson) {
        loadNewMapDataPlanning(newCemeteryGeoJson);
      } else if (anotherMapData) {
        if (typeof anotherMapData === 'string') {
          fetch(anotherMapData).then(res => res.json()).then(loadNewMapDataPlanning).catch(e => console.error(e));
        } else {
          loadNewMapDataPlanning(anotherMapData);
        }
      }

      const sectionLayer = L.geoJSON(closeBoundaryFeatures(siteData), {
        smoothFactor: 0,
        filter: (feature) => {
          if (feature.geometry?.type !== 'Polygon' || !feature.properties?.id) return true;
          const label = normalizeSectionName(`Section ${feature.properties.id}`);
          return !hasSavedLayout(label, 'old');
        },
        style: (feature) => {
          if (feature.properties.type === 'boundary') return { color: '#2196F3', weight: 3, fillOpacity: 0 };
          return { fillColor: sectionColorGetterRef.current(feature.properties.id, 'old'), weight: 2, color: '#075985', fillOpacity: 0.18 };
        },
        onEachFeature: (feature, layer) => {
          if (feature.properties.id) {
            layer.bindPopup(`<strong>Section ${feature.properties.id}</strong><br>Existing cemetery section<br><button class="btn btn-primary btn-sm" style="width:100%;margin-top:8px" onclick="window.dispatchEvent(new CustomEvent('gravetrak_edit_legacy_section',{detail:{sectionName:'Section ${feature.properties.id}',cemeteryMap:'old'}}))">Edit Boundary & Layout</button>`);
            layer.on('click', () => {
              if (!isDrawingPathwayRef.current && !map.__sectionDrawingClickHandler) revealZoneInSidebar(`Section ${feature.properties.id}`, 'old');
            });
            decorateSection(feature, layer, `Section ${feature.properties.id}`, oldMapLayerGroup, 'old');
          }
        },
      }).addTo(oldMapLayerGroup);

      siteData.features.forEach(feature => {
        if (feature.properties.id && feature.geometry.type === 'Polygon') {
          const label = normalizeSectionName(`Section ${feature.properties.id}`);
          if (hasSavedLayout(label, 'old')) return;
          const plotsGeoJSON = generateGravePlots(feature.geometry, feature.properties.id, 42, 'old');
          L.geoJSON(plotsGeoJSON, {
            renderer: mapCanvasRenderer,
            interactive: false,
            style: (f) => ({ fillColor: getPlotColor(f, 'old', PLANNING_PLOT_COLORS), fillOpacity: 0.8, color: '#d0e7f4', weight: cellWeight(), opacity: 0.75 }),
            onEachFeature: (_feature, cell) => planningCells.push(cell),
          }).addTo(oldMapLayerGroup);
        }
      });

      // Keep both cemetery groups attached.  The cemetery switcher relies on
      // this established behavior so the New Cemetery map remains available
      // immediately after switching views.
      oldMapLayerGroup.addTo(map);
      newMapLayerGroup.addTo(map);

      focusPlanningOverview(map);

      // Safe Marker Mapping: Render existing cemetery sections from state
      if (cemeterySections && Array.isArray(cemeterySections)) {
        cemeterySections.forEach(f => {
            if (f?.geometry?.type === 'Polygon' && f.geometry.coordinates?.[0]?.length >= 4 && f.properties?.is_active !== false) { // Archived sections stay recoverable in the list but are hidden from the active map
              const sectionStatusColor = getSavedSectionStatusColor(f.properties?.status);
              L.geoJSON(f, {
                style: { fillColor: sectionStatusColor, weight: 2, color: '#075985', fillOpacity: 0.18 },
                onEachFeature: (feature, layer) => {
                  const props = feature.properties || {};
                  layer.options.isSavedSection = true;
                  decorateSection(feature, layer, props.zone_code || props.name || 'Section', f.properties?.cemetery_code === 'old' ? oldMapLayerGroup : newMapLayerGroup, props.cemetery_code || 'old');
                  layer.on('click', () => {
                    if (!isDrawingPathwayRef.current && !map.__sectionDrawingClickHandler) revealZoneInSidebar(props.name, props.cemetery_code || 'old');
                  });
                  layer.bindPopup(`<strong>${props.zone_code || 'Zone'} — ${props.name}</strong><br>Cemetery: ${props.cemetery_code === 'new' ? 'Lucena New Public Cemetery' : 'Lucena Old Public Cemetery'}<br>Status: ${props.is_active === false ? 'Inactive' : 'Active'}<br>Ground plots: ${props.total_plots || 0}<br>Available: ${props.available_plots || 0}<br>Occupied: ${props.occupied_plots || 0}<br>Boundary: ${props.has_geometry ? 'Available' : 'Not available'}`);
                }
              }).addTo(f.properties?.cemetery_code === 'old' ? oldMapLayerGroup : newMapLayerGroup);
            }
        });
      }

      // CPDO retains its original editing-map pathway style and source geometry.
      cemeteryPathways.forEach(feature => {
        if (!feature?.geometry || feature.properties?.is_active === false) return;
        const roadWidth = Math.max(10, Math.min(22, Number(feature.properties?.width_meters || 4) * 3.5));
        const centerWidth = Math.max(2.5, Math.min(5, roadWidth * 0.22));
        const targetGroup = feature.properties?.cemetery_code === 'new' ? newMapLayerGroup : oldMapLayerGroup;
        L.geoJSON(feature, { style: { color: '#6b7280', weight: roadWidth, opacity: 1, lineCap: 'round', lineJoin: 'round' }, interactive: false }).addTo(targetGroup);
        L.geoJSON(feature, {
          style: { color: '#ffffff', weight: centerWidth, opacity: 1, dashArray: '10, 15', lineCap: 'round', lineJoin: 'round' },
          onEachFeature: (savedFeature, layer) => {
            const props = savedFeature.properties || {};
            layer.on('click', () => { if (!isDrawingPathwayRef.current) revealPathwayInSidebar(feature.id || props.id); });
            const content = document.createElement('div');
            content.textContent = (props.name || 'Pathway') + ' · ' + (props.pathway_type || 'walkway') + ' · Width: ' + (props.width_meters || 2) + ' m';
            layer.bindPopup(content);
          },
        }).addTo(targetGroup);
      });

      const sectionLayoutMetrics = new Map();
      const sectionById = new Map(cemeterySections.map(section => [String(section.id || section.properties?.id), section]));
      const plotsBySection = new Map();
      groundPlots.forEach(plot => {
        const key = String(plot.section_record);
        if (!plotsBySection.has(key)) plotsBySection.set(key, []);
        plotsBySection.get(key).push(plot);
      });
      cemeterySections.forEach(section => {
        const sectionId = section.id || section.properties?.id;
        const ring = section.geometry?.coordinates?.[0];
        if (!sectionId || !Array.isArray(ring) || ring.length < 4) return;
        const sectionPlots = plotsBySection.get(String(sectionId)) || [];
        let maxRow = Number(section.properties?.layout_rows) || 1;
        let maxColumn = Number(section.properties?.layout_columns) || 1;
        const plotGridPositions = new Map();
        sectionPlots.forEach(plot => {
          const match = String(plot.location_description || '').match(/Row\s+(\d+),\s*Column\s+(\d+)/i)
            || String(plot.plot_id || '').match(/R(\d+)-C(\d+)$/i);
          if (match) {
            const row = Number(match[1]), column = Number(match[2]);
            maxRow = Math.max(maxRow, row);
            maxColumn = Math.max(maxColumn, column);
            plotGridPositions.set(String(plot.id), { row, column });
          }
        });
        const vertices = ring.slice(0, -1);
        const lngs = vertices.map(point => Number(point[0]));
        const lats = vertices.map(point => Number(point[1]));
        const orientation = section.properties?.layout_orientation || 'horizontal';
        sectionLayoutMetrics.set(String(sectionId), {
          halfHeight: ((Math.max(...lats) - Math.min(...lats)) / (orientation === 'vertical' ? maxRow : maxColumn)) * 0.36,
          halfWidth: ((Math.max(...lngs) - Math.min(...lngs)) / (orientation === 'vertical' ? maxColumn : maxRow)) * 0.36,
          quadrilateral: vertices.length === 4 ? vertices : null,
          maxRow,
          maxColumn,
          plotGridPositions,
        });
      });

      groundPlots.forEach(plot => {
        if (!Number.isFinite(Number(plot.latitude)) || !Number.isFinite(Number(plot.longitude))) return;
        const cemeteryCode = plot.cemetery_code || 'old';
        const section = sectionById.get(String(plot.section_record));
        // Grave markers inherit their parent section's archive visibility.
        if (!section || section.properties?.is_active === false) return;
        const floors = Number(section?.properties?.estimated_stack_height || 1);
        const color = plot.status === 'available' && section.geometry?.plot_layout === 'legacy-two-sided'
          ? getPlotColor({ properties: { name: `${plot.section_name}-C${plot.plot_number}` } }, cemeteryCode, PLANNING_PLOT_COLORS)
          : PLANNING_PLOT_COLORS[plot.status] || UNKNOWN_PLOT_COLOR;
        const metrics = sectionLayoutMetrics.get(String(plot.section_record));
        if (!metrics || metrics.halfHeight <= 0 || metrics.halfWidth <= 0) return;
        const latitude = Number(plot.latitude), longitude = Number(plot.longitude);
        const matchesSection = sectionFilter === 'all' || (plot.section_name || plot.section) === sectionFilter;
        const matchesStatus = statusFilter === 'all' || plot.status === statusFilter;
        let graveCell;
        const gridPosition = metrics.plotGridPositions.get(String(plot.id));
        if (metrics.quadrilateral && gridPosition && section.geometry?.plot_layout === 'legacy-two-sided') {
          graveCell = L.polygon(legacyTwoSidedCorners(metrics.quadrilateral, gridPosition.row, gridPosition.column).map(point => [point[1], point[0]]), {
            renderer: mapCanvasRenderer, color: '#d0e7f4', weight: cellWeight(), fillColor: color,
            fillOpacity: matchesSection && matchesStatus ? 0.8 : 0.08, opacity: matchesSection && matchesStatus ? 1 : 0.18,
          });
        } else if (metrics.quadrilateral && gridPosition) {
          const [p0, p1, p2, p3] = metrics.quadrilateral;
          const orientation = section.properties?.layout_orientation || 'horizontal';
          const useFirstToFourth = useFirstToFourthGridEdges(metrics.quadrilateral, orientation);
          const interpolate = (start, end, amount) => [
            start[0] + (end[0] - start[0]) * amount,
            start[1] + (end[1] - start[1]) * amount,
          ];
          const rowStart = (gridPosition.row - 1) / metrics.maxRow;
          const rowEnd = gridPosition.row / metrics.maxRow;
          const leftStart = useFirstToFourth ? interpolate(p0, p3, rowStart) : interpolate(p3, p2, rowStart);
          const rightStart = useFirstToFourth ? interpolate(p1, p2, rowStart) : interpolate(p0, p1, rowStart);
          const leftEnd = useFirstToFourth ? interpolate(p0, p3, rowEnd) : interpolate(p3, p2, rowEnd);
          const rightEnd = useFirstToFourth ? interpolate(p1, p2, rowEnd) : interpolate(p0, p1, rowEnd);
          const columnStart = (gridPosition.column - 1) / metrics.maxColumn;
          const columnEnd = gridPosition.column / metrics.maxColumn;
          const corners = [
            interpolate(leftStart, rightStart, columnStart),
            interpolate(leftStart, rightStart, columnEnd),
            interpolate(leftEnd, rightEnd, columnEnd),
            interpolate(leftEnd, rightEnd, columnStart),
          ].map(point => [point[1], point[0]]);
          graveCell = L.polygon(corners, {
            renderer: mapCanvasRenderer,
            color: '#d0e7f4',
            weight: cellWeight(),
            fillColor: color,
            fillOpacity: matchesSection && matchesStatus ? 0.8 : 0.08,
            opacity: matchesSection && matchesStatus ? 1 : 0.18,
          });
        } else {
          graveCell = L.rectangle([
            [latitude - metrics.halfHeight, longitude - metrics.halfWidth],
            [latitude + metrics.halfHeight, longitude + metrics.halfWidth],
          ], {
            renderer: mapCanvasRenderer,
            color: '#d0e7f4',
            weight: cellWeight(),
            fillColor: color,
            fillOpacity: matchesSection && matchesStatus ? 0.8 : 0.08,
            opacity: matchesSection && matchesStatus ? 1 : 0.18,
          });
        }
        // Register saved cells with the existing live filter/style effect.
        graveCell.options.isGravePlot = true;
        graveCell.feature = { ...graveCell.toGeoJSON(), properties: {
          ...plot, name: plot.plot_id, cemetery_code: cemeteryCode,
          section_name: plot.section_name || plot.section,
          niche_column: section.geometry?.plot_layout === 'legacy-two-sided' ? plot.plot_number : null,
        } };
        graveCell.bindPopup(`<strong>${plot.plot_id}</strong><br>${plot.location_description || plot.section_name || plot.section}<br>Floors: ${floors}<br>Status: ${inventoryStatusLabel(plot.status)}`);
        graveCell.on('click', () => {
          if (isDrawingPathwayRef.current || map.__sectionDrawingClickHandler) return;
          revealZoneInSidebar(plot.section_name || plot.section, cemeteryCode);
        });
        graveCell.addTo(cemeteryCode === 'old' ? oldMapLayerGroup : newMapLayerGroup);
        planningCells.push(graveCell);
      });
      updatePlanningDetail();

      // Add wide, nearly invisible hit areas after every grave layer so roads
      // remain easy to select without requiring a pixel-perfect click.
      const addPathwayHitArea = (feature, targetGroup, key, label) => {
        const hitArea = L.geoJSON(feature, {
          interactive: true,
          style: { color: '#0ea5e9', weight: 26, opacity: 0.01, lineCap: 'round', lineJoin: 'round' },
          onEachFeature: (_path, layer) => {
            layer.on('mouseover', () => {
              if (isDrawingPathwayRef.current) return;
              layer.setStyle({ color: '#64748b', weight: 28, opacity: 0.12 });
              const element = layer.getElement?.();
              if (element) element.style.cursor = 'pointer';
            });
            layer.on('mouseout', () => {
              if (!isDrawingPathwayRef.current) layer.setStyle({ color: '#64748b', weight: 26, opacity: 0.01 });
            });
            layer.on('click', (event) => {
              if (isDrawingPathwayRef.current) return;
              L.DomEvent.stopPropagation(event);
              revealPathwayInSidebar(key);
            });
            const tooltipContent = document.createElement('div');
            const tooltipName = document.createElement('strong');
            tooltipName.textContent = label;
            const tooltipHint = document.createElement('div');
            tooltipHint.textContent = 'Click to locate in Pathways';
            tooltipHint.style.fontSize = '10px';
            tooltipContent.append(tooltipName, tooltipHint);
            layer.bindTooltip(tooltipContent, { sticky: true, direction: 'top', opacity: 0.96 });
          },
        }).addTo(targetGroup);
        hitArea.eachLayer(layer => layer.bringToFront?.());
      };

      pathwaysGeoJson.features.forEach((feature, index) => {
        const sourceId = `old-${index}`;
        if (!managedLegacyPathIds.has(sourceId)) addPathwayHitArea(feature, oldMapLayerGroup, `legacy-path-${sourceId}`, `Existing Pathway ${index + 1}`);
      });
      (anotherMapData?.features || []).forEach((feature, index) => {
        if (feature.geometry?.type !== 'LineString' || feature.properties?.name !== 'path') return;
        const sourceId = `new-${feature.id || index}`;
        if (!managedLegacyPathIds.has(sourceId)) addPathwayHitArea(feature, newMapLayerGroup, `legacy-path-${sourceId}`, `Existing Pathway ${index + 1}`);
      });
      cemeteryPathways.forEach(feature => {
        if (!feature?.geometry || feature.properties?.is_active === false) return;
        addPathwayHitArea(
          feature,
          feature.properties?.cemetery_code === 'new' ? newMapLayerGroup : oldMapLayerGroup,
          feature.id || feature.properties?.id,
          feature.properties?.name || 'Cemetery Pathway'
        );
      });

      // Resolve both sections and pathways at the map container, independently
      // of canvas ordering. A section's interior takes priority over the broad
      // pathway proximity halo.
      const proximityPaths = [];
      pathwaysGeoJson.features.forEach((feature, index) => {
        const sourceId = `old-${index}`;
        if (!managedLegacyPathIds.has(sourceId)) proximityPaths.push({ feature, key: `legacy-path-${sourceId}`, label: `Existing Pathway ${index + 1}` });
      });
      (anotherMapData?.features || []).forEach((feature, index) => {
        if (feature.geometry?.type !== 'LineString' || feature.properties?.name !== 'path') return;
        const sourceId = `new-${feature.id || index}`;
        if (!managedLegacyPathIds.has(sourceId)) proximityPaths.push({ feature, key: `legacy-path-${sourceId}`, label: `Existing Pathway ${index + 1}` });
      });
      cemeteryPathways.forEach(feature => {
        if (feature?.geometry && feature.properties?.is_active !== false) proximityPaths.push({ feature, key: feature.id || feature.properties?.id, label: feature.properties?.name || 'Cemetery Pathway' });
      });

      const container = map.getContainer();
      const hoverTooltip = L.tooltip({ direction: 'top', offset: [0, -12], opacity: 0.96, className: 'pathway-hover-tooltip' });
      // Native pointer events can outlive a Leaflet map for one render frame
      // while React is replacing map overlays. Do not use Leaflet projection
      // methods after that map instance has been disposed.
      const isPathwayMapActive = () => Boolean(map._loaded && map._mapPane && container.isConnected);
      const findMapTarget = event => {
        const point = map.mouseEventToContainerPoint(event);
        const coordinate = map.containerPointToLatLng(point);
        return { point, target: findPlanningMapTarget({
          point, coordinate: [coordinate.lng, coordinate.lat], sections: sectionHitTargets, paths: proximityPaths,
          project: coordinate => map.latLngToContainerPoint([coordinate[1], coordinate[0]]),
        }) };
      };
      const isDrawingOnMap = () => Boolean(isDrawingPathwayRef.current || map.__sectionDrawingClickHandler || map.__activePolygonDrawer);
      const ignoresMapClick = event => event.target?.closest?.('.map-fab, .cemetery-switcher-container, .leaflet-control, .leaflet-popup');
      const handlePlanningPointerMove = event => {
        if (!isPathwayMapActive()) return;
        if (isDrawingOnMap()) {
          container.style.cursor = 'crosshair';
          if (map.hasLayer(hoverTooltip)) map.removeLayer(hoverTooltip);
          return;
        }
        if (ignoresMapClick(event)) return;
        const { target, point } = findMapTarget(event);
        container.style.cursor = target ? 'pointer' : '';
        if (!target) {
          if (map.hasLayer(hoverTooltip)) map.removeLayer(hoverTooltip);
          return;
        }
        const content = document.createElement('div');
        const name = document.createElement('strong');
        const isSection = target.type === 'section';
        name.textContent = isSection ? target.section.properties.name : target.pathway.label;
        const hint = document.createElement('div');
        hint.textContent = isSection ? 'Click for size and details in Zones' : 'Click to locate in Pathways';
        hint.style.fontSize = '10px';
        content.append(name);
        if (isSection && target.section.mapMeasurements) {
          const size = document.createElement('div');
          size.textContent = sectionMeasurementSummary(target.section.mapMeasurements);
          size.style.fontSize = '11px';
          size.style.marginTop = '4px';
          content.append(size);
        }
        content.append(hint);
        hoverTooltip.setContent(content).setLatLng(map.containerPointToLatLng(point));
        if (!map.hasLayer(hoverTooltip)) hoverTooltip.addTo(map);
      };
      const handlePlanningContainerClick = event => {
        if (!isPathwayMapActive() || isDrawingOnMap() || ignoresMapClick(event)) return;
        if (event.button !== 0 || map.dragging?.moved() || map.boxZoom?.moved()) return;
        const { target } = findMapTarget(event);
        if (!target) return;
        event.preventDefault();
        event.stopPropagation();
        if (target.type === 'section') {
          const props = target.section.properties;
          revealZoneInSidebar(props.name, props.cemetery_code);
        } else {
          revealPathwayInSidebar(target.pathway.key);
        }
      };
      container.addEventListener('pointermove', handlePlanningPointerMove, true);
      container.addEventListener('click', handlePlanningContainerClick, true);
      map.once('unload', () => {
        container.removeEventListener('pointermove', handlePlanningPointerMove, true);
        container.removeEventListener('click', handlePlanningContainerClick, true);
      });

      return sectionLayer;
    }, [sectionColorGetterRef, getColumbariumSectionStats, getPlotColor, onEachPlotFeature, newCemeteryGeoJson, activePlanningCemetery, cemeterySections, cemeteryPathways, cemeteries, groundPlots, focusPlanningOverview, revealPathwayInSidebar, revealZoneInSidebar]),
  });

  // Inilipat natin ang useEffect na ito DITO sa ibaba para siguradong exist na ang adminMapRef at planningMapRef
  useEffect(() => {
    if (!active) return;
    const updateMapColors = (mapRef) => {
      if (!mapRef.current) return;
      const staffNiches = mapRef === adminMapRef ? staffNicheColumns(columbariumSlots) : null;
      const colLookup = {};
      columbariumSlots.forEach(s => {
        if(['occupied', 'reserved'].includes(s.status)) {
          const key = `${normalizeSectionName(s.section)}-${s.col}-${s.cemeteryMap}`;
          colLookup[key] = (colLookup[key] || 0) + 1;
        }
      });
      const graveLookup = {};
      const plotLookup = new Map();
      groundPlots.forEach(plot => {
        const key = `${plot.cemetery_code || 'old'}:${plot.plot_id}`;
        graveLookup[key] = plot.status;
        plotLookup.set(key, plot);
      });

      mapRef.current.eachLayer((layer) => {
        const checkAndStyleLayer = (l) => {
            if (l.options && l.options.isGravePlot) {
                const plotId = l.feature.properties.name || l.feature.properties.plot_id;
                const cemeteryMapContext = l.feature.properties.cemeteryMap || l.feature.properties.cemetery_code || l.options.cemeteryMap || 'old';
                const palette = mapRef === planningMapRef ? PLANNING_PLOT_COLORS : PLOT_STATUS_COLORS;
                let fillColor = palette.available;
                if (plotId && plotId.includes('Section') && plotId.includes('-C')) {
                  const parts = plotId.split('-C');
                  const key = `${normalizeSectionName(parts[0])}-${parts[1]}-${cemeteryMapContext}`;
                  let occupiedCount = colLookup[key] || 0;
                  if (graveLookup[`${cemeteryMapContext}:${plotId}`] === 'occupied') occupiedCount++;
                  if (occupiedCount > 0) fillColor = palette.occupied;
                } else {
                  const status = graveLookup[`${cemeteryMapContext}:${plotId}`];
                  fillColor = palette[status] || UNKNOWN_PLOT_COLOR;
                }
                const plotRecord = plotLookup.get(`${cemeteryMapContext}:${plotId}`);
                const props = l.feature.properties;
                if (props.niche_column && plotRecord?.status === 'available'
                  && colLookup[`${normalizeSectionName(props.section_name)}-${props.niche_column}-${cemeteryMapContext}`]) fillColor = palette.occupied;
                const sectionFilter = mapRef === adminMapRef ? staffMapSectionFilter : plotSectionFilter;
                const statusFilter = mapRef === adminMapRef ? staffMapStatusFilter : plotStatusFilter;
                const effectiveStatus = staffNiches ? staffMapStatus(props, cemeteryMapContext, staffNiches, plotRecord) : plotRecord?.status;
                if (staffNiches) fillColor = STAFF_PLOT_COLORS[effectiveStatus] || UNKNOWN_PLOT_COLOR;
                const matchesZone = sectionFilter === 'all' || (staffNiches
                  ? normalizeSectionName(plotRecord?.section_name || plotRecord?.section || props.section_name || props.section) === normalizeSectionName(sectionFilter)
                  : plotRecord && (plotRecord.section_name || plotRecord.section) === sectionFilter);
                const matchesStatus = statusFilter === 'all' || effectiveStatus === statusFilter;
                const matchesCemetery = mapRef !== adminMapRef || cemeteryMapContext === activeAdminCemetery;
                const isVisible = matchesZone && matchesStatus && matchesCemetery;
                const isPlanningMap = mapRef === planningMapRef;
                applyPlotFilterStyle(l, {
                  fillColor,
                  color: '#d0e7f4',
                  weight: planningPlotWeight(mapRef.current.getZoom()),
                  fillOpacity: isVisible ? (isPlanningMap ? 0.8 : 0.78) : (isPlanningMap ? 0.06 : 0.38),
                  opacity: isVisible ? 1 : (isPlanningMap ? 0.12 : 0.45),
                }, isVisible);
            } else if (!l.options?.isSavedSection && l.feature && l.feature.properties && l.feature.geometry && l.feature.geometry.type.includes('Polygon')) {
                const props = l.feature.properties;

                if (props.id) {
                    l.setStyle({ fillColor: sectionColorGetterRef.current(props.name || props.id, props.cemetery_code || 'old', props.id) });
                } else if (props.name) {
                    let sName = props.name || '';
                    let sLabel = normalizeSectionName(sName).replace('Expansion Area ', 'Section ');
                    if (sLabel.toLowerCase() === 'section n') sLabel = 'Section A';
                    if (sLabel.toLowerCase() === 'section o') sLabel = 'Section B';
                    
                    if (sLabel === 'Section A' || sLabel === 'Section B') {
                        l.setStyle({ fillColor: sectionColorGetterRef.current(sLabel, 'new') });
                    }
                }
            }
            
            if (l.eachLayer) {
                l.eachLayer(checkAndStyleLayer);
            }
        };
        checkAndStyleLayer(layer);
      });
    };
    if (isStaffRole) updateMapColors(adminMapRef);
    if (isPlanningRole) updateMapColors(planningMapRef);
  }, [groundPlots, columbariumSlots, plotSectionFilter, plotStatusFilter, staffMapSectionFilter, staffMapStatusFilter, activeAdminCemetery, staffMapRenderState, planningMapRenderState, selectedPanel, active, isStaffRole, isPlanningRole, adminMapRef, planningMapRef]);

  useEffect(() => {
    groundPlotsRef.current = groundPlots;
  }, [groundPlots]);


  useEffect(() => {
    if (active && panels.length > 0 && !panels.some(item => item.panel === selectedPanel)) {
      setSelectedPanel(panels[0]?.panel || 'panel-admin-map');
    }
  }, [active, appRole, panels, selectedPanel]);

  const info = currentRoleInfo || roleInfo[appRole] || roleInfo.staff;
  // CPDO zoning is the source of truth for which apartment-niche sections
  // are navigable.  Slot records supply capacity and occupants, but cannot
  // introduce a section that is not an active section on the cemetery map.
  const zonedSectionOptionsByCemetery = useMemo(() => Object.fromEntries(
    ['old', 'new'].map(code => [code, planningSectionsByCemetery[code]
      .map(section => section.properties.name).sort(compareInventorySections)])
  ), [planningSectionsByCemetery]);
  const sectionOptions = useMemo(() => {
    return zonedSectionOptionsByCemetery[activeColumbariumMap] || [];
  }, [zonedSectionOptionsByCemetery, activeColumbariumMap]);
  const zonedColumbariumSlots = useMemo(() => {
    const names = Object.fromEntries(Object.entries(zonedSectionOptionsByCemetery).map(([cemetery, sections]) =>
      [cemetery, new Set(sections.map(normalizeSectionName))]));
    return columbariumSlots.filter(slot => names[slot.cemeteryMap]?.has(normalizeSectionName(slot.section)));
  }, [columbariumSlots, zonedSectionOptionsByCemetery]);
  useEffect(() => {
    if (!sectionOptions.length) return;
    const isCurrentSectionMapped = sectionOptions.some(section =>
      normalizeSectionName(section) === normalizeSectionName(columbariumSection)
    );
    if (!isCurrentSectionMapped) setColumbariumSection(sectionOptions[0]);
  }, [sectionOptions, columbariumSection]);
  const sectionStatusCounts = useMemo(() => {
    const counts = new Map();
    for (const slot of columbariumSlots) {
      if (slot.cemeteryMap !== activeColumbariumMap) continue;
      const key = normalizeSectionName(slot.section);
      const sectionCounts = counts.get(key) || { available: 0, occupied: 0, maintenance: 0 };
      if (slot.status in sectionCounts) sectionCounts[slot.status] += 1;
      counts.set(key, sectionCounts);
    }
    return counts;
  }, [columbariumSlots, activeColumbariumMap]);
  const selectedColumbariumSlots = useMemo(() => columbariumSlots.filter(slot =>
    normalizeSectionName(slot.section) === normalizeSectionName(columbariumSection) && slot.cemeteryMap === activeColumbariumMap
  ), [columbariumSlots, columbariumSection, activeColumbariumMap]);
  const colCount = Math.max(1, ...selectedColumbariumSlots.map(slot => Number(slot.col) || 0));
  const floorCount = Math.max(1, ...selectedColumbariumSlots.map(slot => Number(slot.floor) || 0));
  const isLegacyDoubleSidedLayout = colCount === 84 || colCount === 124 || colCount === 132;
  const matchingPlanningSection = cemeterySections.find(section =>
    normalizeSectionName(section.properties?.name) === normalizeSectionName(columbariumSection) &&
    (section.properties?.cemetery_code || 'old') === activeColumbariumMap
  );
  const matchingSectionId = matchingPlanningSection?.id || matchingPlanningSection?.properties?.id;
  const matchingGroundPlots = groundPlotsBySection.get(String(matchingSectionId)) || [];
  const configuredSectionLayout = getSectionLayout(matchingPlanningSection, matchingGroundPlots);
  const isDoubleSidedLayout = configuredSectionLayout
    ? configuredSectionLayout.rows === 2
    : colCount > 1 && (isLegacyDoubleSidedLayout || colCount % 2 === 0);
  const slotsPerSide = isDoubleSidedLayout ? colCount / 2 : colCount;
  const floorLabels = useMemo(() => Array.from({ length: floorCount }, (_, index) => floorCount - index), [floorCount]);
  const slotNumbers = useMemo(() => Array.from({ length: colCount }, (_, index) => index + 1), [colCount]);
  const columbariumSlotGroups = useMemo(() => isDoubleSidedLayout
    ? [slotNumbers.slice(0, slotsPerSide), slotNumbers.slice(slotsPerSide, colCount)]
    : [slotNumbers], [isDoubleSidedLayout, slotNumbers, slotsPerSide, colCount]);
  const nicheLayouts = useMemo(() => {
    const layouts = new Map();
    for (const section of cemeterySections) {
      const props = section.properties || {};
      const plots = groundPlotsBySection.get(String(section.id || props.id)) || [];
      const layout = getSectionLayout(section, plots);
      if (layout) layouts.set(`${props.cemetery_code || 'old'}:${normalizeSectionName(props.name)}`, layout);
    }
    return layouts;
  }, [cemeterySections, groundPlotsBySection]);
  const getSlotPosition = slot => getNichePosition(slot, nicheLayouts.get(`${slot.cemeteryMap || slot.cemetery_map || 'old'}:${normalizeSectionName(slot.section)}`));
  const getColumbariumSide = slot => getSlotPosition(slot).side;
  const getColumbariumDisplayCol = slot => getSlotPosition(slot).column;

  const staffSearchSections = useMemo(() => [
    ...resolvePlanningSections(sharedMapSections, siteData.features, 'old'),
    ...resolvePlanningSections(sharedMapSections, anotherMapData.features, 'new'),
  ], [sharedMapSections]);
  const staffInventory = useMemo(() => staffMapInventory(
    isStaffRole ? groundPlots : [], isStaffRole ? columbariumSlots : [], activeAdminCemetery
  ), [isStaffRole, groundPlots, columbariumSlots, activeAdminCemetery]);
  const staffMapPlots = staffInventory.positions;
  const staffMapSections = useMemo(() => [...new Set(staffMapPlots.map(plot => plot.section_name || plot.section).filter(Boolean))].sort(compareInventorySections), [staffMapPlots]);
  const staffMapCounts = useMemo(() => staffMapPlots.reduce((counts, plot) => {
    const key = String(plot.status || '').toLowerCase();
    if (Object.hasOwn(counts, key)) counts[key]++;
    return counts;
  }, { available: 0, occupied: 0, reserved: 0, maintenance: 0 }), [staffMapPlots]);
  const staffMapUnrecordedCount = Math.max(0, staffMapPlots.length - staffMapCounts.available - staffMapCounts.occupied - staffMapCounts.reserved - staffMapCounts.maintenance);
  const staffMapVisibleCount = useMemo(() => staffMapPlots.filter(plot => {
    const statusMatch = staffMapStatusFilter === 'all' || plot.status === staffMapStatusFilter;
    const sectionMatch = staffMapSectionFilter === 'all' || (plot.section_name || plot.section) === staffMapSectionFilter;
    return statusMatch && sectionMatch;
  }).length, [staffMapPlots, staffMapStatusFilter, staffMapSectionFilter]);

  const handleCreateGrave = async () => {
    try {
      const created = await createGrave(newGrave);
      setGraveData((current) => [...current, created]);
      setNewGrave({
        grave_id: '',
        name: '',
        dates: '',
        location: '',
        status: 'available',
        latitude: 14.48,
        longitude: 120.897,
        notes: '',
      });
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteGrave = async (id) => {
    try {
      await deleteGrave(id);
      setGraveData((current) => current.filter((grave) => grave.id !== id));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddColumbarium = () => { 
    const currentSections = sectionOptions;
    let newSectionName;

    if (activeColumbariumMap === 'old') {
      let nextLetter = 'A';
      if (currentSections.length > 0) {
        const lastSection = currentSections.filter(s => s.startsWith('Section ')).pop();
        if (lastSection) {
          const lastLetter = lastSection.replace('Section ', '');
          nextLetter = String.fromCharCode(lastLetter.charCodeAt(0) + 1);
        }
      }
      newSectionName = `Section ${nextLetter}`;
    } else { // activeColumbariumMap === 'new'
      let nextNumber = 1;
      if (currentSections.length > 0) {
        const lastSection = currentSections.filter(s => s.startsWith('New Section ')).pop();
        if (lastSection) {
          const match = lastSection.match(/New Section (\d+)/);
          if (match) {
            nextNumber = parseInt(match[1], 10) + 1;
          }
        }
      }
      newSectionName = `New Section ${nextNumber}`;
    }
    
    const countPerSection = activeColumbariumMap === 'new' ? 132 : 84;
    showConfirm('Add New Section', `Are you sure you want to add a new building/section (${newSectionName}) with ${countPerSection * 4} new slots?`, () => {
      const newSlots = [];
      for (let f = 1; f <= 4; f++) {
        for (let c = 1; c <= countPerSection; c++) {
          newSlots.push({
            id: `${newSectionName}-F${f}-C${c}`,
            section: newSectionName,
            floor: f,
            col: c,
            status: 'available',
            name: '',
            cemeteryMap: activeColumbariumMap
          });
        }
      }
      newSlots.forEach(s => createColumbarium(s).catch(() => {}));
      setColumbariumSlots(current => [...current, ...newSlots]);
      setColumbariumSection(newSectionName);
      showToast(`Success! ${newSectionName} has been added with 336 available slots.`);
      

    }, false);
  };

  const handleColumbariumFilterChange = (filter) => {
    setColumbariumFilter(filter);
  };

  const handleSlotClick = useCallback((slotId, floor, slot, status, name, section, cemeteryMap) => {
    const sec = section || columbariumSection;
    if (isPlanningRole) {
      setPlotManagerTarget({ cemetery: cemeteryMap || activeColumbariumMap, kind: 'niche', id: slotId, section: sec, column: slot });
      return;
    }
    if (status === 'maintenance' && !isStaffRole) {
      showToast('This niche is under maintenance. CPDO must complete maintenance before occupant changes.', 'error');
      return;
    }
    const savedSlot = columbariumSlots.find(item => item.id === slotId);
    setSelectedSlotDetails(savedSlot || { id: slotId, floor, col: slot, slot_index: 1, status, name, section: sec, cemeteryMap: cemeteryMap || activeColumbariumMap });
    setTransferNote('');
    setIsNicheTransferOpen(false);
    setIsSlotModalOpen(true);
    setIsEditingSlotName(false);
    setIsManualAssignOpen(false);
    setManualAssignFirstName('');
    setManualAssignLastName('');
  }, [columbariumSection, activeColumbariumMap, isPlanningRole, isStaffRole, columbariumSlots]);

  const beginNicheTransfer = () => {
    if (!selectedSlotDetails || selectedSlotDetails.status !== 'occupied') return;
    const cemetery = selectedSlotDetails.cemeteryMap;
    const availableSections = Array.from(new Set(
      columbariumSlots
        .filter(slot => slot.cemeteryMap === cemetery && slot.status === 'available' && slot.id !== selectedSlotDetails.id)
        .map(slot => slot.section)
    )).sort((a, b) => a.localeCompare(b));
    const sourceSectionHasSpace = availableSections.some(section =>
      normalizeSectionName(section) === normalizeSectionName(selectedSlotDetails.section)
    );
    setActiveColumbariumMap(cemetery);
    setColumbariumSection(sourceSectionHasSpace ? selectedSlotDetails.section : (availableSections[0] || selectedSlotDetails.section));
    setColumbariumFilter('available');
    setNicheFocusTarget(null);
    setIsNicheTransferOpen(true);
    setIsSlotModalOpen(false);
    setSelectedPanel('panel-columbarium');
  };

  const handleNicheTransferDestination = useCallback((slotId, floor, col, status, name) => {
    if (!selectedSlotDetails || !isNicheTransferOpen || isTransferringNiche) return;
    if (status !== 'available') {
      showToast('Please choose an available niche.', 'error');
      return;
    }
    const target = columbariumSlots.find(slot =>
      slot.id === slotId && slot.cemeteryMap === activeColumbariumMap
      && normalizeSectionName(slot.section) === normalizeSectionName(columbariumSection)
      && slot.status === 'available'
    );
    if (!target) {
      showToast('That niche is no longer available. Refresh the Apartment Niches list and try again.', 'error');
      return;
    }

    showConfirm(
      'Transfer Occupant',
      `Move ${selectedSlotDetails.name} from ${selectedSlotDetails.id} to ${target.id}? The source niche will become available.`,
      async () => {
        setIsTransferringNiche(true);
        try {
          const result = await transferColumbarium(selectedSlotDetails.id, target.id);
          setColumbariumSlots(current => current.map(slot => {
            if (slot.id === selectedSlotDetails.id) return { ...slot, name: result.source.name, status: result.source.status };
            if (slot.id === target.id) return { ...slot, name: result.destination.name, status: result.destination.status };
            return slot;
          }));
          setSelectedSlotDetails(null);
          setIsNicheTransferOpen(false);
          showToast(`Occupant transferred to ${target.id}.`);
        } catch (error) {
          showToast(error.message || 'The niche transfer could not be completed.', 'error');
        } finally {
          setIsTransferringNiche(false);
        }
      },
      false
    );
  }, [selectedSlotDetails, isNicheTransferOpen, isTransferringNiche, columbariumSlots, activeColumbariumMap, columbariumSection, showConfirm, showToast]);

  const handleSaveNewSection = async () => {
    if (isSavingSection) return;
    setSectionFormError('');
    if (!newSectionData.name.trim() || !newSectionData.zone_code.trim()) {
      setSectionFormError('Zone name and zone code are required.');
      return;
    }
    if (newSectionData.name.trim().length > 50) {
      setSectionFormError('Zone name must be 50 characters or fewer.');
      return;
    }
    const requestedName = normalizeSectionName(newSectionData.name.trim()).toLowerCase();
    const duplicateSavedName = findSectionConflict(cemeterySections, {
      cemetery: activePlanningCemetery, name: requestedName, excludeId: editingZone?.id,
    });
    if (duplicateSavedName) {
      setSectionFormError(`Section name is already used by ${duplicateSavedName.properties?.name} in this cemetery.`);
      return;
    }
    const mapSections = activePlanningCemetery === 'new' ? anotherMapData.features : siteData.features;
    const duplicateMappedName = resolvePlanningSections(cemeterySections, mapSections, activePlanningCemetery).find(feature => {
      if (!feature.isLegacySidebar) return false;
      if (feature.geometry?.type !== 'Polygon') return false;
      const mapName = feature.properties?.name;
      const normalized = normalizeSectionName(mapName).replace('Expansion Area ', 'Section ').toLowerCase();
      return normalized === requestedName && normalized !== normalizeSectionName(editingZone?.legacySourceName).toLowerCase();
    });
    if (duplicateMappedName) {
      setSectionFormError('This name is already used by another mapped section in the selected cemetery.');
      return;
    }
    const zoneCode = newSectionData.zone_code.trim().toUpperCase();
    if (zoneCode.length > 32) {
      setSectionFormError('Zone code must be 32 characters or fewer.');
      return;
    }
    const duplicateZone = findSectionConflict(cemeterySections, {
      cemetery: activePlanningCemetery, zoneCode, excludeId: editingZone?.id,
    });
    if (duplicateZone) {
      setSectionFormError(`Zone code ${zoneCode} is already used by ${duplicateZone.properties?.name || 'another section'} in this cemetery. Please choose a different code.`);
      return;
    }
    if (!editingZone && !newSectionGeometry) {
      showToast('Draw the section boundary before saving.', 'error');
      return;
    }
    const candidateGeometry = newSectionGeometry || editingZone?.geometry;
    const geometryChanged = !editingZone || JSON.stringify(candidateGeometry?.coordinates) !== JSON.stringify(editingZone.geometry?.coordinates);
    if (geometryChanged && warnSectionOverlap(candidateGeometry)) return;
    const layoutRows = Number(newSectionData.rows);
    const layoutOrientation = newSectionData.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const layoutColumns = Number(newSectionData.columns);
    const layoutFloors = Number(newSectionData.estimated_stack_height);
    if (![1, 2].includes(layoutRows) || !Number.isInteger(layoutColumns) || layoutColumns < 1 || layoutColumns > 132 || layoutRows * layoutColumns > 500) {
      showToast('Choose 1 or 2 rows and 1–132 columns.', 'error');
      return;
    }
    if (!Number.isInteger(layoutFloors) || layoutFloors < 1 || layoutFloors > 10) {
      showToast('Stack height must be between 1 and 10 floors.', 'error');
      return;
    }
    let remountPlanningMapAfterSave = false;
    setIsSavingSection(true);
    try {
      const dataToSave = {
        cemetery: cemeteries.find(cemetery => cemetery.code === activePlanningCemetery)?.id || null,
        name: newSectionData.name.trim(),
        legacy_source_name: editingZone?.legacySourceName || '',
        zone_code: newSectionData.zone_code.trim().toUpperCase(),
        description: newSectionData.description,
        is_active: newSectionData.is_active,
        status: newSectionData.status,
        estimated_stack_height: newSectionData.estimated_stack_height,
        geometry: newSectionGeometry || editingZone?.geometry || {},
      };
      if (editingZone && !editingZone.isLegacy) {
        const boundaryChanged = JSON.stringify(newSectionGeometry || {}) !== JSON.stringify(editingZone.geometry || {});
        const plotLayoutChanged = !editingZone.hasPlots || boundaryChanged || (editingZone.isQuadrilateral && editingZone.plotCount !== layoutRows * layoutColumns) || layoutRows !== editingZone.rows || layoutColumns !== editingZone.columns || layoutOrientation !== editingZone.orientation;
        const floorsChanged = layoutFloors !== editingZone.floors;
        if (plotLayoutChanged && editingZone.hasProtectedPlots) {
          throw new Error('Boundary, rows, columns, and orientation cannot be changed while this section has occupied or assigned graves. Floors can still be increased safely.');
        }
        await updateCemeterySection(editingZone.id, dataToSave);
        if (plotLayoutChanged) {
          // Fully unmount Leaflet before replacing its complete polygon data.
          // Updating coordinates while the canvas renderer is active can leave
          // the map in a blank/white teardown state.
          remountPlanningMapAfterSave = true;
          setSelectedPanel('panel-planning-dash');
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await generateBurialPlotLayout({ section: editingZone.id, rows: layoutRows, columns: layoutColumns, floors: layoutFloors, orientation: layoutOrientation, replace_existing: editingZone.hasPlots });
        }
        if (plotLayoutChanged || floorsChanged) {
          const resizedColumbariumSlots = await createColumbariumSection({ section: newSectionData.name.trim(), cemetery_map: activePlanningCemetery, floors: layoutFloors, columns: layoutColumns, rows: layoutRows });
          const normalizedSlots = processSlots(Array.isArray(resizedColumbariumSlots) ? resizedColumbariumSlots : []);
          setColumbariumSlots(current => [...current.filter(slot => !(slot.section === newSectionData.name.trim() && slot.cemeteryMap === activePlanningCemetery)), ...normalizedSlots]);
        }
        showToast(`Zone "${newSectionData.name}" and its grave layout updated successfully!`);
      } else {
        let createdSection;
        let recoveredExistingSection = false;
        try {
          createdSection = await createCemeterySection(dataToSave);
        } catch (createError) {
          if (createError.data?.geometry) throw createError;
          // A previous multi-step save may have created the section and grave
          // grid before the columbarium request failed. Recover that same
          // section on retry instead of trapping the user in a duplicate error.
          const existingData = await fetchCemeterySections(activePlanningCemetery);
          const existingFeatures = Array.isArray(existingData?.features) ? existingData.features : [];
          createdSection = existingFeatures.find(feature =>
            feature.properties?.name?.trim().toLowerCase() === newSectionData.name.trim().toLowerCase() &&
            feature.properties?.zone_code?.trim().toUpperCase() === newSectionData.zone_code.trim().toUpperCase() &&
            JSON.stringify(feature.geometry?.coordinates) === JSON.stringify(dataToSave.geometry?.coordinates)
          );
          if (!createdSection) throw createError;
          recoveredExistingSection = true;
        }
        const createdSectionId = createdSection?.id || createdSection?.properties?.id;
        if (!createdSectionId) throw new Error('The saved section ID was not returned by the API.');
        if (!recoveredExistingSection || Number(createdSection.properties?.total_plots || 0) === 0) {
          await generateBurialPlotLayout({
            section: createdSectionId,
            rows: layoutRows,
            columns: layoutColumns,
            floors: layoutFloors,
            orientation: layoutOrientation,
            replace_existing: false,
          });
        }
        const createdColumbariumSlots = await createColumbariumSection({
          section: newSectionData.name.trim(),
          previous_section: editingZone?.isLegacy ? editingZone.originalName : '',
          cemetery_map: activePlanningCemetery,
          rows: layoutRows,
          floors: layoutFloors,
          columns: layoutColumns,
        });
        const normalizedNewSlots = processSlots(Array.isArray(createdColumbariumSlots) ? createdColumbariumSlots : []);
        setColumbariumSlots(current => {
          const slotMap = new Map(current.map(slot => [`${slot.id}:${slot.cemeteryMap}`, slot]));
          normalizedNewSlots.forEach(slot => slotMap.set(`${slot.id}:${slot.cemeteryMap}`, slot));
          return Array.from(slotMap.values());
        });
        showToast(`${editingZone?.isLegacy ? 'Existing section upgraded' : 'Zone created'}: "${newSectionData.name}" now has an editable layout and ${normalizedNewSlots.length} niche slots.`);
      }
      setIsNewSectionModalOpen(false);
      setEditingZone(null);
      removeUnsavedSectionLayer();
      setNewSectionData({ name: '', zone_code: '', description: '', is_active: true, status: 'active', estimated_stack_height: 1, rows: 1, columns: 8, orientation: 'horizontal' });
      setCemeterySectionsError('');
      const [refreshed, refreshedPlots, refreshedSummary, refreshedSlots] = await Promise.all([
        fetchCemeterySections(),
        fetchBurialPlots(),
        fetchBurialPlotSummary(),
        fetchCompactColumbariums(),
      ]);
      // Commit the mutually dependent section geometry/orientation and plot
      // coordinates together, preventing an intermediate invalid map frame.
      setCemeterySections(Array.isArray(refreshed?.features) ? refreshed.features : []);
      setGroundPlots(Array.isArray(refreshedPlots) ? refreshedPlots : []);
      setGroundPlotSummary(refreshedSummary || { total: 0, available: 0, occupied: 0, maintenance: 0, sections: [] });
      if (Array.isArray(refreshedSlots)) {
        const normalizedSlots = processSlots(refreshedSlots);
        setColumbariumSlots(normalizedSlots);
      }
      if (editingZone?.originalName && normalizeSectionName(columbariumSection) === normalizeSectionName(editingZone.originalName)) {
        setColumbariumSection(newSectionData.name.trim());
      }
    } catch (err) {
      const saveError = `Could not complete section save: ${err.message}`;
      setCemeterySectionsError(saveError);
      setSectionFormError(saveError);
      showToast(`Failed to create section: ${err.message}`, 'error');
    } finally {
      setIsSavingSection(false);
      if (remountPlanningMapAfterSave) {
        schedulePassiveTimeout(() => setSelectedPanel('panel-planning'), 120);
      }
    }
  };

  const openCreateZoneModal = () => {
    chooseSectionMethod();
  };

  const openEditZoneModal = (feature, layoutOnly = false) => {
    if (!inventoryLoadReady.plots || !inventoryLoadReady.niches) {
      showToast('Section inventory is still loading. Please try again in a moment.', 'info');
      return;
    }
    setSectionFormError('');
    const props = feature.properties || {};
    const sectionId = feature.id || props.id;
    const sourceFeatures = (props.cemetery_code || 'old') === 'new' ? anotherMapData.features : siteData.features;
    const matchingLegacy = sourceFeatures.find(source =>
      source.geometry?.type === 'Polygon' &&
      (JSON.stringify(source.geometry) === JSON.stringify(feature.geometry) ||
        normalizeSectionName(source.properties?.name || `Section ${source.properties?.id || ''}`) === normalizeSectionName(props.name))
    );
    const legacySourceName = props.legacy_source_name || (matchingLegacy
      ? normalizeSectionName(matchingLegacy.properties?.name || `Section ${matchingLegacy.properties?.id || ''}`).replace('Expansion Area ', 'Section ')
      : '');
    const sectionPlots = groundPlots.filter(plot => String(plot.section_record) === String(sectionId));
    const { rows, columns } = getSectionLayout(feature, sectionPlots) || { rows: 2, columns: 8 };
    const floors = Number(props.estimated_stack_height || 1);
    const orientation = props.layout_orientation || 'horizontal';
    const hasProtectedPlots = sectionPlots.some(plot => plot.status !== 'available' || plot.assigned_to || plot.occupied_by_application)
      || columbariumSlots.some(slot => slot.cemeteryMap === activePlanningCemetery
        && normalizeSectionName(slot.section) === normalizeSectionName(props.name)
        && (slot.status !== 'available' || slot.name));
    setEditingZone({ layoutOnly, id: sectionId, originalName: props.name || '', legacySourceName, geometry: feature.geometry || {}, rows, columns, floors, orientation, hasPlots: sectionPlots.length > 0, hasProtectedPlots, plotCount: sectionPlots.length, isQuadrilateral: feature.geometry?.coordinates?.[0]?.slice(0, -1).length === 4 });
    setNewSectionGeometry(feature.geometry || null);
    setNewSectionData({
      name: props.name || '', zone_code: props.zone_code || '', description: props.description || '',
      is_active: props.is_active !== false, status: props.status || 'active',
      estimated_stack_height: props.estimated_stack_height || 1,
      rows, columns, orientation,
    });
    setIsNewSectionModalOpen(true);
  };

  const openLegacyZoneModal = (sectionName, cemeteryMap, layoutOnly = false) => {
    const normalizedName = normalizeSectionName(sectionName);
    const saved = cemeterySections.find(section =>
      (section.properties?.cemetery_code || 'old') === cemeteryMap &&
      (normalizeSectionName(section.properties?.name) === normalizedName || normalizeSectionName(section.properties?.legacy_source_name) === normalizedName)
    );
    if (saved) {
      setActivePlanningCemetery(cemeteryMap);
      openEditZoneModal(saved, layoutOnly);
      return;
    }

    const newMapSource = newCemeteryGeoJson || (typeof anotherMapData === 'object' ? anotherMapData : null);
    const sourceFeatures = cemeteryMap === 'new' ? (newMapSource?.features || []) : siteData.features;
    const source = sourceFeatures.find(feature =>
      feature.geometry?.type === 'Polygon' &&
      normalizeSectionName(feature.properties?.name || `Section ${feature.properties?.id || ''}`).replace('Expansion Area ', 'Section ') === normalizedName
    );
    if (!source) {
      showToast('The selected existing section could not be loaded.', 'error');
      return;
    }

    const codePart = normalizedName.replace(/^Section\s+/i, '').replace(/[^A-Za-z0-9]+/g, '-').toUpperCase();
    const codePrefix = `${cemeteryMap === 'new' ? 'NEW' : 'OLD'}-${codePart}`;
    let availableCode = codePrefix;
    let codeSuffix = 2;
    const usedCodes = new Set(cemeterySections
      .filter(section => (section.properties?.cemetery_code || 'old') === cemeteryMap)
      .map(section => String(section.properties?.zone_code || '').trim().toUpperCase()));
    while (usedCodes.has(availableCode)) availableCode = `${codePrefix}-${codeSuffix++}`;
    const columns = cemeteryMap === 'new' ? 62 : 42;
    setActivePlanningCemetery(cemeteryMap);
    setEditingZone({
      id: null,
      isLegacy: true,
      layoutOnly,
      originalName: normalizedName,
      legacySourceName: normalizedName,
      geometry: source.geometry,
      rows: 2,
      columns,
      floors: 4,
      orientation: 'horizontal',
      hasPlots: false,
      hasProtectedPlots: false,
      plotCount: 0,
      isQuadrilateral: source.geometry?.coordinates?.[0]?.slice(0, -1).length === 4,
    });
    setNewSectionGeometry(source.geometry);
    setNewSectionData({
      name: normalizedName,
      zone_code: availableCode,
      description: 'Existing cemetery section upgraded for CPDO management.',
      is_active: true,
      status: 'active',
      estimated_stack_height: 4,
      rows: 2,
      columns,
      orientation: 'horizontal',
    });
    setSectionFormError('');
    setIsNewSectionModalOpen(true);
  };

  useEffect(() => {
    const handleLegacyEdit = event => {
      openLegacyZoneModal(event.detail?.sectionName, event.detail?.cemeteryMap || 'old');
    };
    window.addEventListener('gravetrak_edit_legacy_section', handleLegacyEdit);
    return () => window.removeEventListener('gravetrak_edit_legacy_section', handleLegacyEdit);
  }, [cemeterySections, groundPlots, activePlanningCemetery]);

  const toggleZoneActive = async (feature) => {
    const props = feature.properties || {};
    try {
      await updateCemeterySection(feature.id || props.id, { is_active: props.is_active === false });
      const refreshed = await fetchCemeterySections();
      setCemeterySections(Array.isArray(refreshed?.features) ? refreshed.features : []);
      showToast(`Zone ${props.is_active === false ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      showToast(`Unable to update zone: ${err.message}`, 'error');
    }
  };

  const refreshNicheRecords = async () => {
    try {
      const rows = await fetchCompactColumbariums();
      if (!Array.isArray(rows)) throw new Error('Unexpected niche inventory response.');
      setColumbariumSlots(processSlots(rows));
      setInventoryLoadReady(current => ({ ...current, niches: true }));
      setNicheRecordsError('');
      setPlotDataError(current => current.startsWith('Active niche records could not be loaded.') ? '' : current);
    } catch (error) {
      setNicheRecordsError('Active niche records could not be loaded. Retry loading records.');
      throw error;
    }
  };

  const refreshActiveInventory = async () => {
    const [sections, plots, niches, summary] = await Promise.all([
      fetchCemeterySections(), fetchBurialPlots(), fetchCompactColumbariums(), fetchBurialPlotSummary(),
    ]);
    setCemeterySections(sections.features || []);
    setGroundPlots(plots);
    setInventoryLoadReady({ plots: true, niches: true });
    const activeSlots = processSlots(niches);
    setColumbariumSlots(activeSlots);
    setNicheRecordsError('');
    setGroundPlotSummary(summary);
    setPlotDataError(''); setCemeterySectionsError('');
  };

  const archiveZone = (feature) => {
    const props = feature.properties || {};
    const zoneId = feature.id || props.id;
    showConfirm(
      'Archive Section',
      `Archive "${props.name || props.zone_code || 'this section'}"? Its geometry and records will be preserved and it can be restored later.`,
      async () => {
        try {
          await updateCemeterySection(zoneId, { is_active: false });
          await refreshActiveInventory();
          if (plotSectionFilter === props.name) setPlotSectionFilter('all');
          showToast(`Zone "${props.name || props.zone_code}" archived successfully.`);
        } catch (err) {
          showToast(`Unable to archive zone: ${err.message}`, 'error');
        }
      },
      false
    );
  };

  const restoreArchivedPlanningSection = async (feature) => {
    const props = feature.properties || {};
    const zoneId = feature.id || props.id;
    try {
      await updateCemeterySection(zoneId, { is_active: true });
      await refreshActiveInventory();
      setArchivedPlanningSections(current => current.filter(item => (item.id || item.properties?.id) !== zoneId));
      showToast(`Section "${props.name || props.zone_code}" restored successfully.`);
    } catch (err) {
      showToast(`Unable to restore section: ${err.message}`, 'error');
    }
  };

  const permanentlyDeleteArchivedSection = (feature) => {
    const props = feature.properties || {};
    const zoneId = feature.id || props.id;
    showConfirm(
      'Permanently Delete Section',
      `Permanently delete "${props.name || props.zone_code}" and its unused grave layout? This cannot be undone. Sections with occupied or assigned graves will be protected.`,
      async () => {
        try {
          const result = await deleteCemeterySection(zoneId);
          await refreshActiveInventory();
          setArchivedPlanningSections(current => current.filter(item => (item.id || item.properties?.id) !== zoneId));
          setGroundPlots(current => current.filter(plot => plot.section_record !== zoneId));
          const cemeteryCode = props.cemetery_code || 'old';
          setColumbariumSlots(current => current.filter(slot => !(
            slot.cemeteryMap === cemeteryCode &&
            normalizeSectionName(slot.section) === normalizeSectionName(props.name)
          )));
          const deletedItems = [
            result?.deleted_graves ? `${result.deleted_graves} unused graves` : '',
            result?.deleted_niches ? `${result.deleted_niches} available apartment niches` : '',
          ].filter(Boolean);
          showToast(`${props.name || props.zone_code} permanently deleted${deletedItems.length ? ` with ${deletedItems.join(' and ')}` : ''}.`);
        } catch (err) {
          showToast(`Unable to permanently delete section: ${err.message}`, 'error');
        }
      }
    );
  };

  const openGraveLayoutModal = (feature) => {
    const props = feature.properties || {};
    const sectionId = feature.id || props.id;
    const existingPlots = groundPlots.filter(plot => String(plot.section_record) === String(sectionId));
    let rows = existingPlots.length ? 1 : 4, columns = existingPlots.length ? 1 : 8;
    existingPlots.forEach(plot => {
      const match = String(plot.location_description || '').match(/Row\s+(\d+),\s*Column\s+(\d+)/i);
      if (match) {
        rows = Math.max(rows, Number(match[1]));
        columns = Math.max(columns, Number(match[2]));
      }
    });
    setLayoutZone(feature);
    setGraveLayoutData({ rows, columns, floors: Number(props.estimated_stack_height || 1), orientation: props.layout_orientation || 'horizontal' });
    setIsGraveLayoutModalOpen(true);
  };

  const handleGenerateGraveLayout = async () => {
    if (!layoutZone || isGeneratingGraveLayout) return;
    const rows = Number(graveLayoutData.rows);
    const columns = Number(graveLayoutData.columns);
    const floors = Number(graveLayoutData.floors);
    if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || columns < 1 || rows > 50 || columns > 50) {
      showToast('Rows and columns must each be whole numbers between 1 and 50.', 'error');
      return;
    }
    if (rows * columns > 500) {
      showToast('A layout can contain at most 500 grave positions.', 'error');
      return;
    }
    if (!Number.isInteger(floors) || floors < 1 || floors > 10) {
      showToast('Floors per grave must be a whole number between 1 and 10.', 'error');
      return;
    }
    setIsGeneratingGraveLayout(true);
    try {
      const result = await generateBurialPlotLayout({
        section: layoutZone.id || layoutZone.properties?.id,
        rows,
        columns,
        floors,
        orientation: graveLayoutData.orientation,
        replace_existing: Number(layoutZone.properties?.total_plots || 0) > 0,
      });
      const [refreshedSections, refreshedPlots, refreshedSummary] = await Promise.all([
        fetchCemeterySections(),
        fetchBurialPlots(),
        fetchBurialPlotSummary(),
      ]);
      setCemeterySections(Array.isArray(refreshedSections?.features) ? refreshedSections.features : []);
      setGroundPlots(Array.isArray(refreshedPlots) ? refreshedPlots : []);
      setGroundPlotSummary(refreshedSummary || { total: 0, available: 0, occupied: 0, maintenance: 0, sections: [] });
      setIsGraveLayoutModalOpen(false);
      setLayoutZone(null);
      showToast(`${result.graves_created} graves ${Number(layoutZone.properties?.total_plots || 0) > 0 ? 'updated' : 'created'} with ${result.floors_per_grave} floor${result.floors_per_grave === 1 ? '' : 's'} each.`);
    } catch (err) {
      showToast(`Unable to generate grave layout: ${err.message}`, 'error');
    } finally {
      setIsGeneratingGraveLayout(false);
    }
  };

  const handleCancelDrawing = () => {
    setManualAssignMI('');
    setManualAssignSuffix('');
    setManualAssignDOB('');
    setManualAssignDOD('');
  };

  const runNicheMutation = async (request, onSaved) => {
    if (nicheRecordPending.current) return;
    nicheRecordPending.current = true;
    setNicheRecordBusy(true);
    try {
      const result = await request();
      const [saved] = processSlots([result.niche || result]);
      setColumbariumSlots(current => current.map(slot => slot.id === saved.id ? saved : slot));
      setSelectedSlotDetails(current => current?.id === saved.id ? saved : current);
      if (result.archive) nicheArchive.refresh();
      onSaved(saved);
    } catch (error) {
      showToast(error.message, 'error');
      if (error.status === 409 || error.status === 404) {
        nicheArchive.refresh();
        void refreshNicheRecords().catch(() => {});
      }
    } finally {
      nicheRecordPending.current = false;
      setNicheRecordBusy(false);
    }
  };

  const saveSelectedNiche = (slot, name, onSaved) => {
    if (!slot.updated_at) {
      showToast('Reload Niche Records before making changes to this niche.', 'error');
      return;
    }
    return runNicheMutation(() => saveNicheOccupants(slot, name), onSaved);
  };

  const handleSaveSlotName = () => {
    const name = editSlotName.trim();
    if (!name) {
      showToast('Enter at least one occupant name.', 'error');
      return;
    }
    void saveSelectedNiche(selectedSlotDetails, name, () => {
      setIsEditingSlotName(false);
      showToast('Occupant names saved.');
    });
  };

  const handleSaveManualOccupant = () => {
    if (!manualAssignFirstName.trim() || !manualAssignLastName.trim()) {
      showToast('Please enter both first and last name.', 'error');
      return;
    }
    const slot = selectedSlotDetails;
    const fullName = [manualAssignFirstName, manualAssignMI, manualAssignLastName, manualAssignSuffix]
      .map(part => part.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const birth = manualAssignDOB ? new Date(manualAssignDOB).toLocaleDateString() : '?';
    const death = manualAssignDOD ? new Date(manualAssignDOD).toLocaleDateString() : '?';
    const newEntry = manualAssignDOB || manualAssignDOD ? `${fullName} (${birth} - ${death})` : fullName;
    const adding = slot.status === 'occupied';
    const name = adding && slot.name ? `${slot.name}, ${newEntry}` : newEntry;
    const verb = adding ? 'Add' : 'Assign';
    showConfirm(`${verb} Occupant`, `${verb} ${fullName} to niche ${slot.id}?`, () => {
      void saveSelectedNiche(slot, name, () => {
        setIsManualAssignOpen(false);
        if (!adding) setIsSlotModalOpen(false);
        showToast(adding ? `Added ${fullName} to ${slot.id}.` : `Assigned ${fullName} to ${slot.id}.`);
      });
    }, false);
  };

  const handleArchiveNiche = () => {
    const slot = selectedSlotDetails;
    if (!slot.updated_at) {
      showToast('Reload Niche Records before archiving this niche.', 'error');
      return;
    }
    const reason = transferNote.trim();
    showConfirm('Archive niche occupants', `Archive the occupants of ${slot.id} and make the niche available?`, () => {
      void runNicheMutation(() => archiveNicheOccupants(slot, reason), () => {
        setIsSlotModalOpen(false);
        showToast('Occupants archived and niche cleared.');
      });
    });
  };

  const handleRestoreNiche = record => {
    showConfirm('Restore niche occupants', `Restore ${record.name} to ${record.niche_id}?`, () => {
      void runNicheMutation(() => restoreNicheOccupants(record.id), () => {
        showToast(`Record restored to ${record.niche_id} for burial verification.`);
      });
    }, false);
  };

  const handleEditGrave = (grave) => {
    setEditingGraveId(grave.id);
    console.log('Editing grave:', grave.grave_id);
    showToast(`Edit grave: ${grave.grave_id} - Updating functionality...`, 'info');
  };

  const handleViewGrave = (grave) => {
    setViewingGrave(grave);
    console.log('Viewing grave:', grave);
    showToast(`Viewing grave: ${grave.grave_id} - ${grave.name}`, 'info');
  };

  const handleAssignGrave = (grave) => {
    setAssigningGraveId(grave.id);
    console.log('Assigning grave:', grave.grave_id);
    showToast(`Plot ${grave.grave_id} is now ready for assignment.`, 'info');
  };

  const handleApproveApplication = async (id) => {
    const token = getAuthToken();
    try {
      const res = await fetch(`${API_BASE}/burial-applications/${id}/approve/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Token ${token}` },
        body: JSON.stringify({ reason: '' }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.error || 'Unable to update application.');
      }
    } catch (err) {
      showToast(err.message, 'error');
      return;
    }

    const appToApprove = pendingApps.find((a) => a.id === id);
    if (appToApprove) {
      setApprovedApps((current) => [{ ...appToApprove, status: 'approved', status_display: 'Approved' }, ...current]);
    }

    const statuses = JSON.parse(localStorage.getItem('gravetrak_demo_statuses') || '{}');
    statuses[String(id)] = 'approved';
    localStorage.setItem('gravetrak_demo_statuses', JSON.stringify(statuses));

    setPendingApps((current) => current.filter((app) => app.id !== id));
    showToast(`Application ${id} approved successfully.`);
  };

  const handleDisapproveApplication = async (id) => {
    const token = getAuthToken();
    try {
      const res = await fetch(`${API_BASE}/burial-applications/${id}/reject/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Token ${token}` },
        body: JSON.stringify({ reason: '' }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.error || 'Unable to update application.');
      }
    } catch (err) {
      showToast(err.message, 'error');
      return;
    }
    
    setPendingApps((current) => current.filter((app) => app.id !== id));

    const statuses = JSON.parse(localStorage.getItem('gravetrak_demo_statuses') || '{}');
    statuses[String(id)] = 'rejected';
    localStorage.setItem('gravetrak_demo_statuses', JSON.stringify(statuses));

    showToast(`Application ${id} rejected.`, 'info');
  };

  const handleOpenInterviewModal = (app) => {
    setSelectedAppForInterview(app);
    setIsInterviewModalOpen(true);
  };

  const submitInterviewSchedule = async (interviewDetails) => {
    if (!interviewDetails.date || !interviewDetails.time) {
      showToast('Please select a date and time for the five-minute appointment.', 'error');
      throw new Error('Please select a date and time for the five-minute appointment.');
    }

    const id = selectedAppForInterview.id;
    const hasActiveAppointment = Boolean(
      selectedAppForInterview.interview_info?.id &&
      selectedAppForInterview.interview_info?.status !== 'cancelled'
    );
    const token = getAuthToken();
    let scheduleResult;
    try {
      const payload = {
          scheduled_date: interviewDetails.date,
          scheduled_time: interviewDetails.time,
          duration_minutes: 5,
          location: interviewDetails.location,
          notes: interviewDetails.notes,
      };
      if (hasActiveAppointment) {
        const appointmentId = selectedAppForInterview.interview_info?.id;
        if (!appointmentId) throw new Error('Existing appointment record was not found. Refresh and try again.');
        const result = await rescheduleAppointment(appointmentId, payload);
        scheduleResult = { status: 'for_interview', schedule_id: result.appointment.id };
      } else {
        const res = await fetch(`${API_BASE}/burial-applications/${id}/schedule-interview/`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Token ${token}` }, body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || errData.error || 'Unable to save the interview schedule.');
        }
        scheduleResult = await res.json();
      }
    } catch (err) {
      showToast(`Scheduling failed: ${err.message}`, 'error');
      throw err;
    }

    const appToSchedule = selectedAppForInterview;
    if (appToSchedule) {
      const scheduledApp = {
        ...appToSchedule, 
        status: scheduleResult?.status || 'for_interview',
        status_display: 'Interview Scheduled',
        interview_date: interviewDetails.date,
        interview_time: interviewDetails.time,
        interview_location: interviewDetails.location,
        interview_info: { ...(appToSchedule.interview_info || {}), id: scheduleResult.schedule_id, scheduled_date: interviewDetails.date, scheduled_time: interviewDetails.time, duration_minutes: 5, location: interviewDetails.location, notes: interviewDetails.notes, status: 'scheduled' }
      };
      setScheduledApps((current) => [scheduledApp, ...current.filter(app => app.id !== id)]);
      setApprovedApps((current) => current.filter((app) => app.id !== id));
    }
    setPendingApps((current) => current.filter((app) => app.id !== id));

    try {
      const statuses = JSON.parse(localStorage.getItem('gravetrak_demo_statuses') || '{}');
      statuses[String(id)] = 'for_interview';
      localStorage.setItem('gravetrak_demo_statuses', JSON.stringify(statuses));

      const interviews = JSON.parse(localStorage.getItem('gravetrak_demo_interviews') || '{}');
      interviews[String(id)] = {
        date: interviewDetails.date,
        time: interviewDetails.time,
        location: interviewDetails.location
      };
      localStorage.setItem('gravetrak_demo_interviews', JSON.stringify(interviews));
    } catch {
      // A saved appointment must still close successfully if browser storage is unavailable.
    }

    showToast(`Interview saved for ${interviewDetails.date}. Applicant notification recorded.`, 'success');
    setAppTab('scheduled');
    setIsInterviewModalOpen(false);
    setSelectedAppForInterview(null);
    applicationQueue.refresh();
  };

  const handleCancelInterview = (app) => {
    const appointmentId = app.interview_info?.id;
    if (!appointmentId) return showToast('Appointment record was not found. Refresh and try again.', 'error');
    showConfirm('Cancel Appointment', 'Cancel this appointment and return the application to the scheduling queue?', async () => {
      try {
        await cancelAppointment(appointmentId, 'Cancelled by CMO administrator.');
        const returnedApp = { ...app, status: 'documents_complete', status_display: 'Appointment Cancelled — Ready to Reschedule', interview_info: { ...app.interview_info, status: 'cancelled' } };
        setScheduledApps(current => current.filter(item => item.id !== app.id));
        setApprovedApps(current => [returnedApp, ...current.filter(item => item.id !== app.id)]);
        const statuses = JSON.parse(localStorage.getItem('gravetrak_demo_statuses') || '{}');
        statuses[String(app.id)] = 'documents_complete';
        localStorage.setItem('gravetrak_demo_statuses', JSON.stringify(statuses));
        setAppTab('approved');
        showToast('Appointment cancelled. Its slot is available again.', 'success');
      } catch (err) { showToast(`Cancellation failed: ${err.message}`, 'error'); }
    }, false);
  };

  const handleAutoAssignClick = async (app, cemeteryMap = 'old') => {
    let slotToAssign = null;
    let ruleDesc = '';
    let type = '';

    const availablePlots = graveData.filter(g => g.status === 'available' && (g.cemeteryMap === cemeteryMap || (cemeteryMap === 'old' && !g.cemeteryMap)));
    let freshSlots;
    try {
      freshSlots = processSlots(await fetchCompactColumbariums());
      setColumbariumSlots(freshSlots);
    } catch (error) {
      showToast(`Unable to check current slot availability: ${error.message}`, 'error');
      return;
    }
    const availableColumbarium = availableNichesInAssignmentOrder(freshSlots, cemeteryMap);

    if (availableColumbarium.length > 0) {
      type = 'columbarium';
      slotToAssign = availableColumbarium[0];
      ruleDesc = `Fill available Floor 1 slots across ${cemeteryMap === 'old' ? 'Old' : 'New'} Cemetery before moving to Floor 2, then Floor 3 and onward.\nWithin each floor, start with Section A, then B, C and the remaining sections; custom sections follow the lettered sections. Use the lowest available column first.\n\nNext slot: ${slotToAssign.section}, Floor ${slotToAssign.floor}, Column ${slotToAssign.col}, Slot ${Number(slotToAssign.slot_index || 1) === 2 ? 'B' : 'A'}.`;
    } else if (availablePlots.length > 0) {
      type = 'grave';
      slotToAssign = availablePlots[0];
      ruleDesc = `Rule #1: Scan for available plots in ${cemeteryMap === 'old' ? 'Old' : 'New'} Cemetery (status = 'available').\nRule #2: Select the first available plot sequentially.\n\nResult: The system automatically located Grave Plot ${slotToAssign.grave_id} at ${slotToAssign.location}.`;
    } else {
      showToast(`Error: No available grave plots or columbarium slots found in ${cemeteryMap === 'old' ? 'Old' : 'New'} Cemetery.`, 'error');
      return;
    }

    setAssignConfirmData({ app, type, slotToAssign, ruleDesc, cemeteryMap });
    setIsAssignConfirmOpen(true);
  };

  const executeAutoAssign = async () => {
    if (!assignConfirmData) return;
    const { app, type, slotToAssign } = assignConfirmData;
    const token = getAuthToken();
    try {
      if (type === 'columbarium') {
        const freshSlots = processSlots(await fetchCompactColumbariums());
        setColumbariumSlots(freshSlots);
        const next = availableNichesInAssignmentOrder(freshSlots, assignConfirmData.cemeteryMap)[0];
        if (!next || String(next.id) !== String(slotToAssign.id)) {
          throw new Error('Slot availability changed. Click Assign again to review the next available slot.');
        }
      }
      const response = await fetch(API_BASE + '/burial-applications/' + app.id + '/approve-and-assign/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Token ' + token },
        body: JSON.stringify({ type, target_id: slotToAssign.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || (Array.isArray(result) ? result.join(' ') : 'Approval and assignment could not be saved.'));
      const savedApp = result.application;
      const savedLocation = result.location;
      if (type === 'columbarium') {
        setColumbariumSlots(current => current.map(s => s.id === savedLocation.id ? processSlots([savedLocation])[0] : s));
        setActiveColumbariumMap(savedLocation.cemetery_map);
        setColumbariumSection(savedLocation.section);
        setSelectedPanel('panel-columbarium');
      } else {
        setGraveData(current => current.map(g => g.id === savedLocation.id ? savedLocation : g));
      }
      setPendingApps(current => current.filter(a => String(a.id) !== String(app.id)));
      setApprovedApps(current => current.filter(a => String(a.id) !== String(app.id)));
      setScheduledApps(current => current.filter(a => String(a.id) !== String(app.id)));
      setAllBurialApplications(current => [savedApp, ...current.filter(a => String(a.id) !== String(app.id))]);
      // Retire only this application's stale browser override after a confirmed save.
      try {
        const localStatuses = JSON.parse(localStorage.getItem('gravetrak_demo_statuses') || '{}');
        delete localStatuses[String(app.id)];
        localStorage.setItem('gravetrak_demo_statuses', JSON.stringify(localStatuses));
        const localAssigned = JSON.parse(localStorage.getItem('gravetrak_assigned_apps') || '[]');
        localStorage.setItem('gravetrak_assigned_apps', JSON.stringify(localAssigned.filter(id => String(id) !== String(app.id))));
      } catch {
        // Browser cache cleanup must not report a successful backend save as a failure.
      }
      showToast('Final approval and location assignment saved. Reports will include this approval.', 'success');
    } catch (err) {
      showToast(err.message || 'Approval and assignment could not be saved.', 'error');
    } finally {
      setIsAssignConfirmOpen(false);
      setAssignConfirmData(null);
    }
  };

  const handleViewDocuments = async (app) => {
    if (openingDocumentsRequest.current?.id === app.id) return false;
    openingDocumentsRequest.current?.controller.abort();
    const controller = new AbortController();
    openingDocumentsRequest.current = { id: app.id, controller };
    setOpeningDocumentsId(app.id);
    try {
      const [fullApp] = await Promise.all([
        fetchBurialApplication(app.id, { signal: controller.signal }),
        loadDocumentReview(),
      ]);
      if (controller.signal.aborted) return false;
      setSelectedAppForDocs(fullApp);
      setRejectReason('');
      setIsDocumentsModalOpen(true);
      return fullApp;
    } catch (err) {
      if (!controller.signal.aborted) showToast(`Failed to load documents: ${err.message}`, 'error');
      return false;
    } finally {
      if (openingDocumentsRequest.current?.controller === controller) {
        openingDocumentsRequest.current = null;
        if (!controller.signal.aborted) setOpeningDocumentsId(null);
      }
    }
  };

  const handleDocumentReview = async (doc, verificationStatus, remarks = '') => {
    const applicationId = selectedAppForDocs.id;
    try {
      const result = await reviewBurialDocument(doc.id, verificationStatus, remarks);
      if (result?.document?.id === doc.id && result.document_completeness) {
        setSelectedAppForDocs(current => current?.id === applicationId ? {
          ...current,
          documents: current.documents.map(item => item.id === doc.id ? result.document : item),
          document_completeness: result.document_completeness,
        } : current);
      } else {
        const refreshed = await fetchBurialApplication(applicationId);
        setSelectedAppForDocs(current => current?.id === applicationId ? refreshed : current);
      }
      showToast(verificationStatus === 'complete' ? 'Document marked complete.' : 'Document marked Needs Correction. Finalize the review to notify the applicant.', 'success');
    } catch (err) {
      showToast(`Document review failed: ${err.message}`, 'error');
      throw err;
    }
  };

  const handleCompleteDocumentReview = async () => {
    if (!selectedAppForDocs?.document_completeness?.ready_for_further_processing && !selectedAppForDocs?.document_completeness?.needs_correction_count) {
      showToast('All required documents must be complete first.', 'error');
      throw new Error('Review the required documents before finalizing.');
    }

    try {
      const result = await completeDocumentReview(selectedAppForDocs.id);
      if (result.status === 'action_required') {
        setPendingApps(current => current.map(app => app.id === selectedAppForDocs.id ? { ...app, status: result.status } : app));
        setIsDocumentsModalOpen(false);
        setSelectedAppForDocs(null);
        showToast(result.detail, 'success');
        return;
      }
      const readyApp = {
        ...selectedAppForDocs,
        status: result.status || 'documents_complete',
        status_display: result.status_display || 'Documents Complete — Ready for Scheduling',
      };
      setPendingApps(current => current.filter(app => app.id !== readyApp.id));
      setApprovedApps(current => [readyApp, ...current.filter(app => app.id !== readyApp.id)]);
      try {
        const demoStatuses = JSON.parse(localStorage.getItem('gravetrak_demo_statuses') || '{}');
        demoStatuses[String(readyApp.id)] = 'documents_complete';
        localStorage.setItem('gravetrak_demo_statuses', JSON.stringify(demoStatuses));
      } catch {
        // The backend review is already saved; browser cache cannot block navigation.
      }
      setIsDocumentsModalOpen(false);
      setSelectedAppForDocs(null);
      setIsInterviewModalOpen(false);
      setSelectedAppForInterview(null);
      setApplicationPages(current => ({ ...current, approved: 1 }));
      setSelectedPanel('panel-approvals');
      setAppTab('approved');
      showToast('Document review completed. Application moved to For Scheduling.', 'success');
    } catch (err) {
      showToast(`Unable to finish document review: ${err.message}`, 'error');
      throw err;
    }
  };

  const handleOpenNotifyModal = async (app) => {
    setSelectedAppForNotify(app);
    setNotifyMessage('');
    notifyKey.current = crypto.randomUUID();
    setNotifyRecipient('Loading recipient…');
    setIsNotifyModalOpen(true);
    try {
      const result = await fetchNotificationRecipient(app.id);
      setNotifyRecipient(result.recipient);
    } catch (error) {
      setNotifyRecipient('Recipient unavailable');
      showToast(error.message, 'error');
    }
  };

  const handleSendNotification = async () => {
    if (notifyBusy || !selectedAppForNotify || !notifyMessage.trim() || notifyMessage.trim().length > 1000) return;
    setNotifyBusy(true);
    try {
      const result = await notifyApplicationIssue(selectedAppForNotify.id, notifyMessage, notifyKey.current);
      showToast(result.detail + (result.sms_status === 'invalid_recipient' ? ' Applicant mobile number is missing or invalid.' : ''), 'success');
      setIsNotifyModalOpen(false);
      setSelectedAppForNotify(null);
      setNotifyMessage('');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setNotifyBusy(false);
    }
  };

  const handleExportMasterCSV = async () => {
    let officeAuditCsv, allApps;
    try {
      const [{ blob }, applications] = await Promise.all([fetchOfficeAuditExport(), loadApps()]);
      if (!Array.isArray(applications)) throw new Error('Unable to load applications for export. Please retry.');
      officeAuditCsv = await blob.text();
      allApps = applications;
    } catch (error) {
      showToast(error.message || 'Unable to export your office audit logs.', 'error');
      return;
    }
    let csvString = '';
    const escapeCsv = (str) => `"${String(str || '').replace(/"/g, '""')}"`;

    csvString += '--- COLUMBARIUM RECORDS ---\n';
    csvString += ['Slot ID', 'Section', 'Floor', 'Column', 'Status', 'Occupant Name'].join(',') + '\n';
    columbariumSlots.forEach(slot => {
      csvString += [escapeCsv(slot.id), escapeCsv(slot.section), escapeCsv(slot.floor), escapeCsv(slot.col), escapeCsv(inventoryStatusLabel(slot.status)), escapeCsv(slot.name)].join(',') + '\n';
    });
    csvString += '\n\n';

    csvString += '--- GRAVE RECORDS ---\n';
    csvString += ['Grave ID', 'Name', 'Location', 'Dates', 'Status'].join(',') + '\n';
    graveData.forEach(grave => {
      csvString += [escapeCsv(grave.grave_id), escapeCsv(grave.name), escapeCsv(grave.location), escapeCsv(grave.dates), escapeCsv(inventoryStatusLabel(grave.status))].join(',') + '\n';
    });
    csvString += '\n\n';

    csvString += '--- BURIAL APPLICATIONS ---\n';
    csvString += ['Application ID', 'Applicant', 'Deceased', 'Date Submitted', 'Status'].join(',') + '\n';
    allApps.forEach(app => {
      csvString += [escapeCsv(app.application_id), escapeCsv(app.applicant_name), escapeCsv(app.deceased_name), escapeCsv(new Date(app.created_at).toLocaleDateString()), escapeCsv(app.status_display)].join(',') + '\n';
    });
    csvString += '\n\n';

    csvString += '--- SYSTEM REPORTS ---\n';
    csvString += ['Report ID', 'Date', 'Author', 'Title', 'Status', 'Content'].join(',') + '\n';
    reports.forEach(report => {
      csvString += [escapeCsv(report.id), escapeCsv(report.date), escapeCsv(report.author), escapeCsv(report.title), escapeCsv(report.status), escapeCsv(report.content)].join(',') + '\n';
    });
    csvString += '\n\n';

    csvString += '--- ARCHIVED COLUMBARIUM RECORDS ---\n';
    if (clearedRecords.length === 0) {
      csvString += 'No archived columbarium records.\n';
    } else {
      csvString += ['Archive Date', 'Slot ID', 'Occupant Name', 'Archive Reason'].join(',') + '\n';
      clearedRecords.forEach(rec => {
        csvString += [escapeCsv(new Date(rec.archived_at).toLocaleString()), escapeCsv(rec.niche_id), escapeCsv(rec.name), escapeCsv(rec.reason)].join(',') + '\n';
      });
    }
    csvString += '\n\n';

    csvString += '--- ARCHIVED REPORTS ---\n';
    if (archivedReports.length === 0) {
      csvString += 'No archived reports.\n';
    } else {
      csvString += ['Report ID', 'Date', 'Author', 'Title', 'Status', 'Content'].join(',') + '\n';
      archivedReports.forEach(report => {
        csvString += [escapeCsv(report.id), escapeCsv(report.date), escapeCsv(report.author), escapeCsv(report.title), escapeCsv('archived'), escapeCsv(report.content)].join(',') + '\n';
      });
    }
    csvString += '\n\n';

    csvString += '--- AUDIT LOGS ---\n';
    csvString += officeAuditCsv;

    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `GraveTrak_Master_Export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);



    showToast('Master system data exported successfully as CSV.');
  };

  // These overview panels use the full slot total across both cemeteries.
  const nicheOverview = useMemo(() => {
    const result = { available: 0, byCemetery: new Map() };
    for (const slot of columbariumSlots) {
      if (!result.byCemetery.has(slot.cemeteryMap)) result.byCemetery.set(slot.cemeteryMap, { total: 0, occupied: 0, available: 0 });
      const counts = result.byCemetery.get(slot.cemeteryMap);
      counts.total++;
      if (slot.status === 'occupied') counts.occupied++;
      if (slot.status === 'available') { counts.available++; result.available++; }
    }
    return result;
  }, [columbariumSlots]);
  const availableCountCol = nicheOverview.available;
  const { total: colTotalSlots, occupied: colTotalOccupied, available: colTotalAvailable } =
    nicheOverview.byCemetery.get(activeAdminCemetery) || { total: 0, occupied: 0, available: 0 };
  const colOccupancyPct = colTotalSlots > 0 ? Math.round((colTotalOccupied / colTotalSlots) * 100) : 0;

  // Review work belongs to the office before a cemetery is assigned. Keep
  // this queue independent of cemetery-specific historical analytics.
  const officePendingApps = pendingApps;
  const processedMayorApps = useMemo(
    () => [...approvedApps, ...scheduledApps, ...assignedApps],
    [approvedApps, scheduledApps, assignedApps]
  );
  const mayorApprovedApps = useMemo(
    () => approvedApps.filter(app => getRecordCemetery(app) === activeMayorCemetery),
    [approvedApps, activeMayorCemetery]
  );
  const mayorScheduledApps = useMemo(
    () => scheduledApps.filter(app => getRecordCemetery(app) === activeMayorCemetery),
    [scheduledApps, activeMayorCemetery]
  );
  const mayorAssignedApps = useMemo(
    () => assignedApps.filter(app => getRecordCemetery(app) === activeMayorCemetery),
    [assignedApps, activeMayorCemetery]
  );
  const mayorCancelledApps = useMemo(
    () => cancelledApps.filter(app => getRecordCemetery(app) === activeMayorCemetery),
    [cancelledApps, activeMayorCemetery]
  );
  const mayorApplications = useMemo(() => allBurialApplications.filter(app => getRecordCemetery(app) === activeMayorCemetery), [allBurialApplications, activeMayorCemetery]);
  const unassignedMayorApplications = useMemo(() => allBurialApplications.filter(app => !getRecordCemetery(app)), [allBurialApplications]);
  const mayorProcessingMetrics = useMemo(() => {
    const records = allBurialApplications.filter(app => getRecordCemetery(app) === activeMayorCemetery);
    const getFastest = (endField) => records
      .map(app => {
        const elapsedMs = getElapsedMilliseconds(app.submitted_at || app.created_at, app[endField]);
        return elapsedMs === null ? null : { app, elapsedMs, completedAt: app[endField] };
      })
      .filter(Boolean)
      .sort((a, b) => a.elapsedMs - b.elapsedMs)[0] || null;
    const approvedRecords = records.filter(app => app.approved_at);
    const completedRecords = records.filter(app => app.completed_at);
    return {
      averageApproval: getAverageApprovalTiming(records),
      fastestApproval: getFastest('approved_at'),
      fastestBurial: getFastest('completed_at'),
      approvedWithinTarget: approvedRecords.filter(app => {
        const elapsed = getElapsedMilliseconds(app.submitted_at || app.created_at, app.approved_at);
        return elapsed !== null && elapsed <= FAST_PROCESSING_TARGET_MS;
      }).length,
      completedWithinTarget: completedRecords.filter(app => {
        const elapsed = getElapsedMilliseconds(app.submitted_at || app.created_at, app.completed_at);
        return elapsed !== null && elapsed <= FAST_PROCESSING_TARGET_MS;
      }).length,
      totalApproved: approvedRecords.length,
      totalCompleted: completedRecords.length,
    };
  }, [allBurialApplications, activeMayorCemetery]);
  const mayorInventoryAnalytics = useMemo(() => {
    const counts = {};
    for (const cemetery of ['old', 'new']) {
      const local = item => getRecordCemetery(item) === cemetery;
      const plotRows = selectedPanel === 'panel-mayor-dash' && mayorPlotCapacity !== null
        ? mayorPlotCapacity : groundPlots;
      const inventory = burialCapacity(graveData.filter(local));
      for (const row of plotRows) {
        if (!local(row)) continue;
        const count = row.count ?? 1;
        inventory.total += count;
        inventory[occupancyBucket(row)] += count;
      }
      const rows = selectedPanel === 'panel-mayor-dash' && mayorNicheCapacity !== null
        ? mayorNicheCapacity : columbariumSlots;
      const niches = burialCapacity([]);
      for (const row of rows) {
        if (!local(row)) continue;
        const count = row.count ?? 1;
        niches.total += count;
        niches[occupancyBucket(row)] += count;
      }
      for (const key of Object.keys(inventory)) inventory[key] += niches[key];
      counts[cemetery] = { ...inventory, occupied: inventory.confirmed,
        nicheTotal: niches.total, nicheOccupied: niches.confirmed, nicheAvailable: niches.available,
        nicheReserved: niches.reserved, nicheUnverified: niches.unverified, nicheMaintenance: niches.maintenance };
    }
    return { counts, capacity: ['old', 'new'].map(cemetery => ({ cemetery, ...counts[cemetery],
      rate: counts[cemetery].total ? Math.round((counts[cemetery].total - counts[cemetery].available) / counts[cemetery].total * 100) : 0 })) };
  }, [graveData, groundPlots, columbariumSlots, mayorNicheCapacity, mayorPlotCapacity, selectedPanel]);
  const cemeteryCapacity = mayorInventoryAnalytics.capacity;
  const mayorPlotsReady = inventoryLoadReady.plots ||
    (selectedPanel === 'panel-mayor-dash' && mayorPlotCapacity !== null);
  const mayorNichesReady = inventoryLoadReady.niches ||
    (selectedPanel === 'panel-mayor-dash' && mayorNicheCapacity !== null);
  const overallCapacity = cemeteryCapacity.find(row => row.cemetery === activeMayorCemetery)
    || { total: 0, occupied: 0, available: 0, rate: 0 };
  const overallOccupancyRate = overallCapacity.total > 0 ? Math.round((overallCapacity.occupied / overallCapacity.total) * 100) : 0;

  const mayorStatusDistribution = useMemo(() => [
    { label: 'In Review', statuses: ['pending_review', 'pending', 'review'], color: 'var(--amber)' },
    { label: 'Needs Action', statuses: ['action_required'], color: 'var(--red)' },
    { label: 'Ready / Approved', statuses: ['approved', 'documents_complete'], color: 'var(--accent)' },
    { label: 'Scheduled', statuses: ['scheduled', 'for_interview'], color: 'var(--violet)' },
    { label: 'Assigned', statuses: ['slot_assigned', 'fully_approved'], color: 'var(--emerald)' },
    { label: 'Burial Completed', statuses: ['completed'], color: 'var(--accent)' },
    { label: 'Closed', statuses: ['cancelled', 'rejected'], color: 'var(--text-muted)' },
  ].map(group => ({ ...group, value: mayorApplications.filter(app => group.statuses.includes(String(app.status).toLowerCase())).length })), [mayorApplications]);
  const mayorApplicationTotal = mayorStatusDistribution.reduce((sum, item) => sum + item.value, 0);
  const mayorStatusGradient = mayorApplicationTotal > 0 ? mayorStatusDistribution.reduce((gradient, item, index) => {
    const start = mayorStatusDistribution.slice(0, index).reduce((sum, entry) => sum + entry.value, 0) / mayorApplicationTotal * 100;
    const end = start + item.value / mayorApplicationTotal * 100;
    return `${gradient}${item.color} ${start}% ${end}%${index < mayorStatusDistribution.length - 1 ? ', ' : ''}`;
  }, '') : 'var(--border) 0% 100%';

  const pendingAging = useMemo(() => {
    const aging = [
    { label: '0–3 days', min: 0, max: 3, value: 0, color: 'var(--emerald)' },
    { label: '4–7 days', min: 4, max: 7, value: 0, color: 'var(--accent)' },
    { label: '8–14 days', min: 8, max: 14, value: 0, color: 'var(--amber)' },
    { label: '15+ days', min: 15, max: Infinity, value: 0, color: 'var(--red)' },
    ];
    officePendingApps.forEach(app => {
      const submitted = new Date(app.submitted_at || app.created_at);
      if (Number.isNaN(submitted.getTime())) return;
      const days = Math.max(0, Math.floor((Date.now() - submitted.getTime()) / 86400000));
      const bucket = aging.find(item => days >= item.min && days <= item.max);
      if (bucket) bucket.value += 1;
    });
    return aging;
  }, [officePendingApps]);
  const pendingAgingMax = Math.max(1, ...pendingAging.map(item => item.value));

  const loadReportAnalytics = useCallback(async (filter = appliedReportFilter) => {
    setReportAnalyticsLoading(true);
    setReportAnalyticsError('');
    try {
      setReportAnalytics(await fetchReportAnalytics(filter));
    } catch (err) {
      setReportAnalyticsError(err.message || 'Unable to load report data.');
    } finally {
      setReportAnalyticsLoading(false);
    }
  }, [appliedReportFilter]);

  useEffect(() => {
    if (selectedPanel === 'panel-reports' && (role === 'mayor' || role === 'admin' || role === 'staff')) {
      loadReportAnalytics();
    }
  }, [selectedPanel, role, loadReportAnalytics]);

  const reportReady = isReportReady(reportAnalytics, { from: reportFrom, to: reportTo, loading: reportAnalyticsLoading, error: reportAnalyticsError });

  const applyReportPeriod = () => {
    if (!reportFrom && !reportTo) {
      setAppliedReportFilter({ period: 'overall' });
      return;
    }
    if (!reportFrom || !reportTo) return showToast('Select both From and To dates, or leave both empty for Overall.', 'error');
    if (reportFrom > reportTo) return showToast('Start date cannot be later than end date.', 'error');
    if (reportFrom > localReportDate() || reportTo > localReportDate()) return showToast('Report dates cannot be in the future.', 'error');
    setAppliedReportFilter({ period: 'custom', from: reportFrom, to: reportTo });
  };

  const formatReportDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const activeReportPeriodLabel = reportAnalytics?.period === 'overall'
    ? 'Overall records'
    : reportAnalytics
    ? `${formatReportDate(reportAnalytics.from)} – ${formatReportDate(reportAnalytics.to)}`
    : 'Loading reporting period…';
  const reportActivityChartItems = reportAnalytics ? (role === 'mayor' ? [
    { label: 'Submitted', value: reportAnalytics.metrics.applications_submitted, color: 'var(--accent)' },
    { label: 'Approved', value: reportAnalytics.metrics.applications_approved, color: 'var(--emerald)' },
    { label: 'Documents Verified', value: reportAnalytics.metrics.documents_verified, color: 'var(--violet)' },
    { label: 'Appointments', value: reportAnalytics.metrics.appointments_scheduled, color: 'var(--amber)' },
  ] : [
    { label: 'Burials', value: reportAnalytics.metrics.burials, color: 'var(--accent)' },
    { label: 'Pending verification', value: reportAnalytics.metrics.pending_verification || 0, color: 'var(--amber)' },
    { label: 'Maintenance', value: reportAnalytics.metrics.maintenance_records || 0, color: 'var(--violet)' },
  ]) : [];
  const reportActivityMax = Math.max(1, ...reportActivityChartItems.map(item => item.value));
  const reportInventory = reportAnalytics?.current_snapshot;
  const reportInventoryOccupied = reportInventory
    ? reportInventory.occupied_graves + reportInventory.occupied_plots + reportInventory.occupied_columbarium_slots
    : 0;
  const reportInventoryAvailable = reportInventory
    ? reportInventory.available_graves + reportInventory.available_plots + reportInventory.available_columbarium_slots
    : 0;
  const reportInventoryTotal = reportInventoryOccupied + reportInventoryAvailable;
  const reportOccupancyPercent = reportInventoryTotal ? Math.round((reportInventoryOccupied / reportInventoryTotal) * 100) : 0;
  const funeralHomeBreakdown = reportAnalytics?.funeral_home_breakdown || [];
  const funeralHomeMax = Math.max(1, ...funeralHomeBreakdown.map(item => item.count));

  const exportSelectedReport = async () => {
    if (!reportAnalytics || reportExporting) return;
    setReportExporting(true);
    try { await downloadReportWorkbook(reportAnalytics, role); }
    catch (error) { showToast('Unable to export the Excel report. Please try again.', 'error'); console.error(error); }
    finally { setReportExporting(false); }
  };

  const mayorStatCards = [
    { id: 'applications', tone: 'blue', label: 'Cemetery Applications', value: mayorApplications.length.toLocaleString(), note: 'Applications assigned to the selected cemetery', accent: 'var(--accent)' },
    { id: 'pending', tone: 'amber', label: 'Pending Reviews', value: mayorApplicationsLoading ? '…' : mayorApplicationsError ? '—' : officePendingApps.length.toString(), note: 'Office-wide queue, including unassigned applications', accent: 'var(--amber)' },
    { id: 'approval', tone: 'violet', label: 'Average Approval Time', value: formatElapsedDuration(mayorProcessingMetrics.averageApproval.averageMs), note: mayorProcessingMetrics.averageApproval.count ? `Submission to approval · ${mayorProcessingMetrics.averageApproval.count} timed application${mayorProcessingMetrics.averageApproval.count === 1 ? '' : 's'}` : 'No valid approval timing recorded yet', accent: 'var(--violet)' },
    { id: 'available', tone: 'blue', label: 'Available Capacity', value: overallCapacity.available.toLocaleString(), note: 'Ground plots and niches', accent: 'var(--emerald)' },
    { id: 'reserved', tone: 'amber', label: 'Assigned — Awaiting Burial', value: String(overallCapacity.reserved || 0), note: 'Assigned location; burial not yet confirmed', accent: 'var(--amber)' },
    { id: 'occupied', tone: 'green', label: 'Confirmed Occupied Slots', value: String(overallCapacity.confirmed || 0), note: 'Verified occupied inventory', accent: 'var(--accent)' },
    { id: 'verification', tone: 'violet', label: 'Occupancy to Verify', value: String(overallCapacity.unverified || 0), note: 'Unavailable until staff verification', accent: 'var(--violet)' },
  ];

  const mayorCemeteryInventory = mayorInventoryAnalytics.counts[activeMayorCemetery];
  const mayorCemeteryColTotalSlots = mayorCemeteryInventory.nicheTotal;
  const mayorCemeteryColTotalOccupied = mayorCemeteryInventory.nicheOccupied;
  const mayorCemeteryColTotalAvailable = mayorCemeteryInventory.nicheAvailable;
  const columbariumDistribution = [
    { label: 'Confirmed occupied', value: mayorCemeteryColTotalOccupied, color: 'var(--red)' },
    { label: 'Awaiting burial', value: mayorCemeteryInventory.nicheReserved, color: 'var(--amber)' },
    { label: 'Needs verification', value: mayorCemeteryInventory.nicheUnverified, color: 'var(--violet)' },
    { label: 'Maintenance', value: mayorCemeteryInventory.nicheMaintenance, color: 'var(--text-muted)' },
    { label: 'Available', value: mayorCemeteryColTotalAvailable, color: 'var(--emerald)' },
  ];

  const autoFillReport = () => {
    // Refreshing a trend report must retain its scope even after the office
    // has visited the separate reporting page and loaded its period metrics.
    if (newReport.analyticsScope) {
      if (mayorApplicationsError || burialRecordsError || plotDataError || mayorGravesError || mayorApplicationsLoading || burialRecordsLoading || !mayorPlotsReady || !mayorNichesReady || !mayorGravesReady) {
        showToast('Wait for application, burial and inventory records to load successfully before preparing a report.', 'error');
        return;
      }
      setNewReport(mayorMonthlyReport({ applications: allBurialApplications, burials: confirmedBurialRecords, capacity: cemeteryCapacity, scope: newReport.analyticsScope }));
      return;
    }
    if (reportAnalytics) {
      const metrics = reportAnalytics.metrics;
      const snapshot = reportAnalytics.current_snapshot;
      const content = `GRAVETRAK OPERATIONS REPORT
Reporting Period: ${activeReportPeriodLabel}
==================================================

PERIOD ACTIVITY
Applications Submitted: ${metrics.applications_submitted}
Applications Approved: ${metrics.applications_approved}
Applications Rejected: ${metrics.applications_rejected}
Documents Verified: ${metrics.documents_verified}
Appointments Scheduled: ${metrics.appointments_scheduled}
Burials: ${metrics.burials}

CURRENT INVENTORY SNAPSHOT (NOT DATE-FILTERED)
Available Graves: ${snapshot.available_graves}
Occupied Graves: ${snapshot.occupied_graves}
Available Plots: ${snapshot.available_plots}
Occupied Plots: ${snapshot.occupied_plots}
Available Columbarium Slots: ${snapshot.available_columbarium_slots}
Occupied Columbarium Slots: ${snapshot.occupied_columbarium_slots}

Generated by GraveTrak Analytics Engine
Date: ${new Date().toLocaleString()}`;
      setNewReport({ title: `Operations Report - ${activeReportPeriodLabel}`, content });
      return;
    }
    if (mayorApplicationsError || burialRecordsError || plotDataError || mayorGravesError || mayorApplicationsLoading || burialRecordsLoading || !mayorPlotsReady || !mayorNichesReady || !mayorGravesReady) {
      showToast('Wait for application, burial and inventory records to load successfully before preparing a report.', 'error');
      return;
    }
    setNewReport(mayorMonthlyReport({ applications: allBurialApplications, burials: confirmedBurialRecords, capacity: cemeteryCapacity, scope: activeMayorCemetery }));
  };

  const mayorColDistributionTotal = columbariumDistribution.reduce((sum, item) => sum + item.value, 0);
  const mayorColGradient = mayorColDistributionTotal > 0 ? columbariumDistribution
    .reduce((acc, item, index) => {
      const start = columbariumDistribution
        .slice(0, index)
        .reduce((sum, prev) => sum + prev.value, 0) / mayorColDistributionTotal * 100;
      const end = start + item.value / mayorColDistributionTotal * 100;
      return acc + `${item.color} ${start}% ${end}%${index < columbariumDistribution.length - 1 ? ', ' : ''}`;
    }, '') : 'var(--border) 0% 100%';

  const [archiveActionBusy, setArchiveActionBusy] = useState(false);
  const archiveActionLock = useRef(false);
  const archiveOfficeRows = (kind, ids) => {
    if (!ids.length || archiveActionBusy || mayorArchive.busy) return;
    if (mayorArchive.loading || mayorArchive.error) {
      showToast('Wait for the office archive to load, or retry loading the archive.', 'error');
      return;
    }
    showConfirm('Archive Closed Records', 'Move the selected closed record(s) to the office archive? Original status, schedules, assigned niches and history will be retained. You can restore them later.', async () => {
      if (archiveActionLock.current) return;
      archiveActionLock.current = true; setArchiveActionBusy(true);
      try {
        await mayorArchive.archive(kind, ids);
        setSelectedCancelledApps([]);
        showToast(ids.length + ' closed record(s) moved to the office archive.', 'success');
      } catch (error) { showToast(error.message || 'The records could not be archived.', 'error'); }
      finally { archiveActionLock.current = false; setArchiveActionBusy(false); }
    }, false);
  };
  const handleArchiveCancelledApps = () => archiveOfficeRows('application', selectedCancelledApps);
  const handleBulkRejectPending = () => {
    if (!selectedPendingApps.length || archiveActionBusy || mayorArchive.busy) return;
    showConfirm('Reject & Archive Pending Applications', 'Reject the selected pending applications as spam or duplicate submissions, then archive only the successfully rejected records? Applications that cannot be rejected will remain in Pending.', async () => {
      if (archiveActionLock.current) return;
      archiveActionLock.current = true; setArchiveActionBusy(true);
      const rejected = [], errors = [];
      const reason = 'Rejected as spam / duplicate submission by the Mayor’s Office.';
      try {
        for (const id of selectedPendingApps) {
          try { await rejectBurialApplication(id, reason); rejected.push(id); }
          catch (error) { errors.push(error.message); }
        }
        if (rejected.length) {
          const rejectedSet = new Set(rejected);
          const closed = pendingApps.filter(app => rejectedSet.has(app.id)).map(app => ({ ...app, status: 'rejected', status_display: 'Rejected', rejection_reason: reason }));
          setPendingApps(current => current.filter(app => !rejectedSet.has(app.id)));
          setCancelledApps(current => [...closed, ...current.filter(app => !rejectedSet.has(app.id))]);
          try {
            await mayorArchive.archive('application', rejected, reason);
            showToast(rejected.length + ' application(s) rejected and archived.', 'success');
          } catch (error) { errors.push('Rejected records remain in Cancelled / Rejected: ' + error.message); }
        }
        setSelectedPendingApps([]);
        applicationQueue.refresh();
        if (errors.length) showToast(errors.join(' '), 'error');
      } finally { archiveActionLock.current = false; setArchiveActionBusy(false); }
    });
  };

  const applicationSearchResultsQuery = useDeferredValue(applicationSearch);
  const finalizedApps = useMemo(() => visibleOfficeRecords(allBurialApplications.filter(isFinalizedApplication), mayorArchive.rows, 'application'), [allBurialApplications, mayorArchive.rows]);
  const finalizedCompleted = finalizedApps.filter(app => app.status === 'completed').length;
  const filteredTransfers = useMemo(() => selectApplicationList(visibleOfficeRecords(transferRecordView === 'closed' ? closedTransferRequests : allTransferRequests, mayorArchive.rows, 'transfer'), applicationSearchResultsQuery, applicationFilters), [transferRecordView, closedTransferRequests, allTransferRequests, mayorArchive.rows, applicationSearchResultsQuery, applicationFilters]);
  const viewingTransfers = appTab === 'transfer';
  const requestedApplicationPage = applicationPages[appTab] || 1;
  const applicationQueue = useMayorApplicationQueue(active && isMayorRole && selectedPanel === 'panel-approvals', {
    stage: viewingTransfers ? 'pending' : appTab,
    query: applicationSearchResultsQuery,
    from: applicationFilters.from,
    to: applicationFilters.to,
    order: applicationFilters.order,
    page: viewingTransfers ? 1 : requestedApplicationPage,
  });
  const queueData = applicationQueue.data;
  const queueRows = useMemo(() => queueData?.results.map(normalizeOfficeApplication) || [], [queueData]);
  const transferPageSize = 10;
  const currentApplicationCount = viewingTransfers ? filteredTransfers.length : (queueData?.count || 0);
  const currentApplicationPages = viewingTransfers
    ? Math.max(1, Math.ceil(filteredTransfers.length / transferPageSize))
    : (queueData?.pages || 1);
  const currentApplicationPage = viewingTransfers
    ? Math.min(requestedApplicationPage, currentApplicationPages) : (queueData?.page || requestedApplicationPage);
  const applicationPageSize = viewingTransfers ? transferPageSize : (queueData?.page_size || 25);
  const currentApplicationRows = viewingTransfers
    ? filteredTransfers.slice((currentApplicationPage - 1) * applicationPageSize, currentApplicationPage * applicationPageSize)
    : queueRows;
  const setCurrentApplicationPage = page => setApplicationPages(current => ({ ...current, [appTab]: page }));

  const dashboardApproved = useMemo(() => [...approvedApps, ...scheduledApps, ...assignedApps]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)), [approvedApps, scheduledApps, assignedApps]);
  const dashboardTransferRequests = allTransferRequests.filter(req => belongsToCemeteryOrIsUnassigned(req, activeMayorCemetery));

  const unreadSupportCount = regularMessages.filter(m => !m.isRead).length;
  const mayorNotifications = useMemo(() => [
    ...allTransferRequests.map(record => ({
      id: 'transfer-' + record.id, kind: 'transfer', record,
      title: 'Transfer Plot Request',
      message: (record.user || 'An applicant') + ' requested a transfer for ' + (record.deceased || record.appId || 'a burial record') + '.',
      date: record.date, action: 'View request',
    })),
    ...pendingApps.map(record => ({
      id: 'pending-' + record.id, kind: 'pending', record,
      title: record.status === 'action_required' ? 'Application Needs Attention' : 'New Burial Application',
      message: (record.applicant_name || record.name || 'An applicant') + ' — ' + (record.application_id || record.id) + '. Review the application for the next step.',
      date: record.submitted_at || record.created_at, action: 'View application',
    })),
    ...assignedApps.map(record => ({
      id: 'assigned-' + record.id, kind: 'assigned', record,
      title: 'Plot Assigned — Awaiting Burial',
      message: 'A burial space has been assigned to ' + (record.deceased_name || 'this application') + ' (' + (record.application_id || record.id) + '). Cemetery staff will confirm the actual burial.',
      action: 'View niche records',
    })),
    ...clearedRecords.map(record => ({
      id: 'cleared-' + record.id, kind: 'cleared', record,
      title: 'Niche record archived',
      message: record.name + ' was archived from ' + record.niche_id + '.',
      date: record.archived_at, action: 'View archive',
    })),
    ...cancelledNotifs.map(record => ({
      id: 'cancelled-' + record.id, kind: 'cancelled', record,
      title: 'Application Cancelled',
      message: (record.name || 'Application') + ' (' + (record.appId || record.id) + ').' + (record.reason ? ' Reason: ' + record.reason : ''),
      date: record.date, action: 'View application',
    })),
  ], [allTransferRequests, pendingApps, assignedApps, clearedRecords, cancelledNotifs]);

  const openMayorNotification = async notice => {
    if (notice.kind === 'assigned') {
      setActiveColumbariumMap(getRecordCemetery(notice.record) || 'old');
      setSelectedPanel('panel-columbarium-records');
    } else if (notice.kind === 'cleared') {
      setArchiveTab('columbarium');
      setSelectedPanel('panel-archive');
    } else {
      changeApplicationSearch(notice.record.application_id || notice.record.appId || notice.record.applicant_name || notice.record.user || notice.record.name || '');
      changeApplicationFilters({ from: '', to: '' });
      setSelectedPanel('panel-approvals');
      setAppTab(notice.kind === 'cancelled' ? 'cancelled' : notice.kind === 'transfer' ? 'transfer' : 'pending');
      if (notice.kind === 'pending' || notice.kind === 'cancelled') {
        const application = await handleViewDocuments(notice.record);
        if (!application) return false;
      }
      if (notice.kind === 'transfer') {
        setTransferRecordView(notice.record.resolved ? 'closed' : 'open');
        setReplyMessage('');
        setViewSupportMsg(notice.record);
      }
      if (notice.kind === 'cancelled') {
        const updated = cancelledNotifs.filter(item => item.id !== notice.record.id);
        setCancelledNotifs(updated);
      }
    }
    setNotifOpen(false);
    return true;
  };

  const todayStr = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0');
  const todaysInterviews = scheduledApps
    .filter(app => app.interview_date === todayStr)
    .sort((a, b) => (a.interview_time || '').localeCompare(b.interview_time || ''));

  const recentGisActivity = [...activeCemeterySections].sort((a, b) =>
    new Date(b.properties?.updated_at || 0) - new Date(a.properties?.updated_at || 0)
  ).slice(0, 5).map(zone => ({
    label: `${zone.properties?.zone_code || 'Zone'} — ${zone.properties?.name || 'Unnamed zone'}`,
    detail: `${zone.properties?.is_active === false ? 'Inactive' : 'Active'} · ${zone.properties?.has_geometry ? 'Mapped boundary' : 'No boundary'} · ${zone.properties?.total_plots || 0} plots`,
    time: zone.properties?.updated_at ? new Date(zone.properties.updated_at).toLocaleString() : 'No update timestamp',
    tone: zone.properties?.is_active === false ? 'muted' : 'accent',
  }));

  return (
    <div className={`screen ${active ? 'active' : ''} ${role === 'staff' ? 'staff-settings-surface' : ''} ${isPlanningRole && selectedPanel === 'panel-settings' ? 'cpdo-settings-active' : ''}`} id="screen-app" data-text-size={role === 'staff' ? appearance?.preferences.text_size : undefined} data-contrast={role === 'staff' && appearance?.preferences.high_contrast ? 'high' : undefined}>
      <style>{`
        [data-theme='light'] {
          --bg-base: #ffffff;
          --bg-surface: #ffffff;
          --bg-card: #f8fafc;
          --border: #e2e8f0;
          --text-primary: #0f172a;
          --text-secondary: #475569;
          --text-muted: #64748b;
          --accent: #1687C9;
          --accent-light: #5BB5E8;
          --red: #ce1126;
          --emerald: #1687C9;
          --amber: #ef4444;
          --violet: #002d86;
        }
        body.high-contrast-mode {
          filter: contrast(130%) saturate(130%) brightness(0.95);
        }
        body.high-contrast-mode .btn, body.high-contrast-mode .filter-chip {
          border-width: 2px !important;
          font-weight: 800 !important;
        }
        .leaflet-control-attribution { display: none !important; }
        /* Google Maps Style UI Overrides */
        .panel-map-overlay, .legend-fab, .map-fab {
          background: var(--bg-surface) !important;
          border: 1px solid var(--border) !important;
          border-radius: 12px !important;
          box-shadow: 0 4px 15px rgba(0,0,0,0.1) !important;
          z-index: 1001 !important;
          backdrop-filter: blur(8px) !important;
        }
        .panel-map-overlay {
          position: absolute !important;
          bottom: 30px !important;
          left: 20px !important;
          top: auto !important;
          padding: 16px !important;
          border-radius: 16px !important;
        }
        .legend-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px 16px;
          max-height: 180px;
          overflow-y: auto;
          padding-right: 4px;
        }
        .panel-map-header { display: none !important; }
        .color-key { border-radius: 50% !important; width: 10px !important; height: 10px !important; }
        .legend-title { font-size: 12px !important; font-weight: 800 !important; color: var(--text-primary) !important; margin-bottom: 12px !important; text-transform: uppercase; letter-spacing: 0.5px; }
        .legend-item {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          color: var(--text-secondary);
          white-space: nowrap;
        }
        
        .map-action-pill {
          position: absolute !important;
          top: 80px !important;
          right: 16px !important;
          display: flex;
          flex-direction: column;
          background: rgba(15, 22, 41, 0.88) !important;
          backdrop-filter: blur(24px) !important;
          -webkit-backdrop-filter: blur(24px) !important;
          border: 1px solid rgba(255, 255, 255, 0.12) !important;
          border-radius: 24px !important;
          box-shadow: 0 8px 32px rgba(0,0,0,0.3) !important;
          z-index: 1001 !important;
          overflow: hidden;
        }
        .map-action-pill .pill-btn {
          width: 40px !important;
          height: 40px !important;
          background: transparent !important;
          color: var(--text-primary) !important;
          border: none !important;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.2s ease, color 0.2s ease !important;
        }
        .map-action-pill .pill-btn:last-child { border-bottom: none !important; }
        .map-action-pill .pill-btn:hover { background: rgba(255, 255, 255, 0.1) !important; color: var(--accent-light) !important; }
        .map-action-pill .pill-btn:active { background: var(--accent) !important; color: #ffffff !important; }
        .legend-fab {
          top: 16px !important;
          right: 16px !important;
          bottom: auto !important;
          padding: 12px 16px !important;
        }
        .map-fab {
          top: 16px !important;
          left: 16px !important;
          background: var(--bg-surface) !important;
          border: 1px solid var(--border) !important;
          border-radius: 28px !important;
          padding: 8px 20px !important;
          box-shadow: 0 8px 32px rgba(0,0,0,0.15) !important;
          backdrop-filter: blur(12px) !important;
        }
        #panel-admin-map .staff-map-toolbar {
          top: 16px !important; left: 16px !important; right: auto !important; bottom: auto !important;
          width: min(310px, calc(100vw - 32px)); min-width: 0; padding: 16px !important; border-radius: 16px !important;
          display: grid; gap: 12px; max-height: calc(100% - 32px); overflow: auto;
        }
        .staff-map-toolbar-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
        .staff-map-toolbar-heading > div { display: grid; gap: 3px; }
        .staff-map-toolbar-heading strong { color: var(--text-primary); font-size: 13px; }
        .staff-map-toolbar-heading span { color: var(--text-muted); font-size: 10px; }
        .staff-map-toolbar .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
        .staff-map-clear { border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; padding: 6px; }
        .staff-map-search input { width: 100%; height: 38px; padding: 0 11px; border: 1px solid var(--border); border-radius: 9px; background: var(--bg-card); color: var(--text-primary); font: inherit; font-size: 12px; outline: none; }
        .staff-map-search input:focus-visible, .staff-map-section-select select:focus-visible, .staff-map-toolbar button:focus-visible, .cemetery-switcher-container button:focus-visible, .map-action-pill button:focus-visible { outline: 3px solid var(--accent-light); outline-offset: 2px; }
        .staff-map-status-filters { display: flex; gap: 6px; flex-wrap: wrap; }
        #panel-admin-map .staff-map-status-filters .filter-chip { border: 1px solid var(--border); border-radius: 999px; background: var(--bg-card); color: var(--text-secondary); padding: 7px 10px; font: inherit; font-size: 10px; font-weight: 700; cursor: pointer; }
        #panel-admin-map .staff-map-status-filters .filter-chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
        .staff-map-section-select { display: grid; grid-template-columns: 52px minmax(0,1fr); gap: 8px; align-items: center; color: var(--text-secondary); font-size: 11px; }
        .staff-map-section-select select { min-width: 0; height: 36px; padding: 0 9px; border: 1px solid var(--border); border-radius: 9px; background: var(--bg-card); color: var(--text-primary); font: inherit; font-size: 11px; }
        .staff-map-summary { display: flex; flex-wrap: wrap; gap: 7px 12px; padding-top: 10px; border-top: 1px solid var(--border); }
        .staff-map-summary span { display: inline-flex; align-items: center; gap: 5px; color: var(--text-secondary); font-size: 10px; }
        .staff-map-summary i { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
        .staff-map-summary i.available { background: ${PLOT_STATUS_COLORS.available}; }
        .staff-map-summary i.occupied { background: ${PLOT_STATUS_COLORS.occupied}; }
        .staff-map-summary i.maintenance { background: ${PLOT_STATUS_COLORS.maintenance}; }
        #panel-admin-map .staff-map-legend { left: 16px !important; right: auto !important; top: auto !important; bottom: 16px !important; width: 230px; }
        .staff-map-legend-total { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); color: var(--text-muted); font-size: 10px; }
        .staff-map-section-legend { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border); }
        .staff-map-section-legend-title { margin-bottom: 7px; color: var(--text-primary); font-size: 10px; font-weight: 800; }
        .staff-map-section-legend-note { margin: -3px 0 6px; color: var(--text-muted); font-size: 9px; }
        .staff-map-section-legend-row { display: flex; align-items: center; gap: 7px; padding: 3px 0; color: var(--text-secondary); font-size: 10px; }
        .staff-map-section-swatch { width: 12px; height: 12px; flex: 0 0 12px; border: 1px solid rgba(15,23,42,.28); border-radius: 3px; }
        #panel-admin-map .map-action-pill { top: 50% !important; transform: translateY(-50%); }
        #panel-planning .planning-capacity-fab {
          top: 16px !important; left: 16px !important; right: auto !important; bottom: auto !important;
          padding: 16px !important; border-radius: 12px !important;
        }
        #panel-planning .planning-draw-fab {
          top: auto !important; left: 16px !important; right: auto !important; bottom: 20px !important;
          padding: 10px !important; border-radius: 10px !important;
        }
        #panel-planning .planning-zones-fab {
          top: 72px !important; left: auto !important; right: 16px !important; bottom: auto !important;
          padding: 14px !important; border-radius: 12px !important;
        }
        #panel-planning .planning-error-fab {
          top: 72px !important; left: 16px !important; right: auto !important; bottom: auto !important;
          padding: 12px 14px !important; border-radius: var(--radius) !important;
        }
        #panel-planning .section-point-label {
          background: transparent !important;
          border: 0 !important;
          box-shadow: none !important;
          color: #fff !important;
          font-size: 9px !important;
          font-weight: 800 !important;
          line-height: 1 !important;
          margin: 0 !important;
          padding: 0 !important;
          pointer-events: none !important;
        }
        #panel-planning .section-point-label::before { display: none !important; }
        .cemetery-switcher-container {
          position: absolute !important;
          top: 16px !important;
          right: 16px !important;
          z-index: 1010 !important;
          background: var(--bg-surface) !important;
          border: 1px solid var(--border) !important;
          padding: 4px !important;
          border-radius: 14px !important;
          display: flex !important;
          gap: 4px !important;
          box-shadow: 0 8px 32px rgba(0,0,0,0.2) !important;
          backdrop-filter: blur(24px) !important;
        }
        .cemetery-switcher-container .btn {
          border-radius: 10px !important;
          border: none !important;
          font-size: 11px !important;
          font-weight: 800 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.5px !important;
          height: 34px !important;
          padding: 0 16px !important;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
        }
        .cemetery-switcher-container .btn[aria-pressed='true'] { background: var(--accent) !important; color: #fff !important; }
        @media (max-width: 700px) {
          #panel-admin-map .staff-map-toolbar { top: 8px !important; left: 8px !important; width: min(290px, calc(100vw - 16px)); padding: 12px !important; gap: 9px; max-height: 48%; }
          #panel-admin-map .staff-map-legend { display: block !important; left: 8px !important; right: auto !important; bottom: 76px !important; width: 195px; max-height: 34%; overflow: auto; padding: 10px !important; }
          #panel-admin-map .cemetery-switcher-container { top: auto !important; right: auto !important; bottom: 16px !important; left: 50% !important; transform: translateX(-50%); max-width: calc(100% - 24px); }
          #panel-admin-map .cemetery-switcher-container .btn { padding: 0 11px !important; font-size: 10px !important; white-space: nowrap; }
          #panel-admin-map .map-action-pill { top: auto !important; right: 10px !important; bottom: 82px !important; transform: none; }
        }
        .responsive-app-grid {
          flex: 1;
          display: grid;
          grid-template-columns: 1.2fr 1fr 1fr 1fr 1fr;
          gap: 12px;
          align-items: center;
        min-width: 0;
      }
      .responsive-app-grid > div {
        min-width: 0;
        }
        .mayor-dash-grid {
          display: grid;
          grid-template-columns: 2fr 1fr;
          gap: 16px;
          margin-bottom: 20px;
          align-items: stretch;
        }
        .mayor-dash-grid-2 {
          display: grid;
          grid-template-columns: 1.4fr 1fr;
          gap: 16px;
        }
        .app-card-wrapper {
          display: flex;
          gap: 16px;
          align-items: center;
          padding: 16px;
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-lg);
          box-shadow: var(--shadow-sm);
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .app-card-wrapper:hover {
          transform: translateY(-4px);
          box-shadow: 0 10px 25px rgba(0,0,0,0.15);
          border-color: var(--accent);
        }
        .mayor-stat-card {
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          min-width: 0;
          overflow: hidden;
        }
        #panel-mayor-dash:not(.active) .mayor-stat-card { animation: none; }
        #panel-mayor-dash.active .mayor-stat-card { animation: mayor-card-enter .52s cubic-bezier(.2,.8,.2,1) both; }
        #panel-mayor-dash:not(.active) :is(.mayor-status-donut, .mayor-aging-track > div, .mayor-capacity-track > div, .mayor-trend-bar, .mayor-trend-value, .mayor-slots-donut, .mayor-status-row, .donut-legend-row) { animation: none; }
        #panel-mayor-dash.active .mayor-status-donut { animation: mayor-donut-enter .8s cubic-bezier(.2,.8,.2,1) both; }
        #panel-mayor-dash.active .mayor-aging-track > div { animation: mayor-bar-grow .8s cubic-bezier(.2,.8,.2,1) var(--aging-delay) both; }
        #panel-mayor-dash.active .mayor-capacity-track > div { animation: mayor-bar-grow .9s cubic-bezier(.2,.8,.2,1) var(--capacity-delay) both; }
        #panel-mayor-dash.active .mayor-stat-card:nth-child(2) { animation-delay: .07s; }
        #panel-mayor-dash.active .mayor-stat-card:nth-child(3) { animation-delay: .14s; }
        .mayor-stat-card:hover {
          transform: translateY(-5px);
          box-shadow: 0 12px 24px rgba(0,0,0,0.12);
          border-color: var(--accent);
        }
        .mayor-analytics-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin-bottom: 20px;
        }
        .mayor-analytics-card {
          padding: 20px;
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-lg);
          box-shadow: var(--shadow-sm);
        }
        .mayor-analytics-grid .mayor-analytics-card:nth-child(2) { animation-delay: .08s; }
        .mayor-analytics-grid .mayor-analytics-card:nth-child(3) { animation-delay: .16s; }
        .mayor-analytics-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 20px;
        }
        .mayor-analytics-title { color: var(--text-primary); font-size: 14px; font-weight: 800; }
        .mayor-analytics-subtitle { margin-top: 4px; color: var(--text-muted); font-size: 11px; }
        .mayor-analytics-badge {
          flex: 0 0 auto;
          padding: 5px 9px;
          border: 1px solid rgba(22,135,201,.2);
          border-radius: 999px;
          background: rgba(22,135,201,.09);
          color: var(--accent);
          font-size: 10px;
          font-weight: 800;
        }
        .mayor-analytics-badge.warning { border-color: rgba(245,158,11,.24); background: rgba(245,158,11,.1); color: var(--amber); }
        .mayor-status-layout { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 18px; align-items: center; }
        .mayor-status-donut {
          display: grid;
          width: 126px;
          height: 126px;
          padding: 12px;
          place-items: center;
          border-radius: 50%;
          background: var(--status-gradient);
          box-shadow: 0 8px 24px rgba(22,135,201,.14);
          animation: mayor-donut-enter .8s cubic-bezier(.2,.8,.2,1) both;
        }
        .mayor-status-donut > div {
          display: flex;
          width: 100%;
          height: 100%;
          align-items: center;
          justify-content: center;
          flex-direction: column;
          border-radius: 50%;
          background: var(--bg-card);
        }
        .mayor-status-donut strong { color: var(--text-primary); font-size: 24px; line-height: 1; }
        .mayor-status-donut span { margin-top: 5px; color: var(--text-muted); font-size: 9px; }
        .mayor-status-legend { display: grid; gap: 7px; min-width: 0; }
        .mayor-status-row { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; gap: 8px; align-items: center; font-size: 10px; }
        .mayor-status-row i { width: 8px; height: 8px; border-radius: 3px; }
        .mayor-status-row span { overflow: hidden; color: var(--text-secondary); text-overflow: ellipsis; white-space: nowrap; }
        .mayor-status-row strong { color: var(--text-primary); font-variant-numeric: tabular-nums; }
        #panel-mayor-dash.active .mayor-status-row,
        #panel-mayor-dash.active .donut-legend-row { animation: mayor-legend-enter .38s ease-out both; }
        #panel-mayor-dash.active .mayor-status-row:nth-child(2),
        #panel-mayor-dash.active .donut-legend-row:nth-child(2) { animation-delay: .07s; }
        #panel-mayor-dash.active .mayor-status-row:nth-child(3),
        #panel-mayor-dash.active .donut-legend-row:nth-child(3) { animation-delay: .14s; }
        #panel-mayor-dash.active .mayor-status-row:nth-child(4),
        #panel-mayor-dash.active .donut-legend-row:nth-child(4) { animation-delay: .21s; }
        #panel-mayor-dash.active .mayor-status-row:nth-child(5),
        #panel-mayor-dash.active .donut-legend-row:nth-child(5) { animation-delay: .28s; }
        .mayor-trend-bar { transform-origin: bottom; }
        #panel-mayor-dash.active .mayor-trend-bar { animation: mayor-trend-rise .72s cubic-bezier(.2,.8,.2,1) var(--trend-delay, 0ms) both; }
        #panel-mayor-dash.active .mayor-trend-value:not(.is-empty) { animation: mayor-value-enter .42s ease-out var(--trend-delay, 0ms) both; }
        #panel-mayor-dash.active .mayor-slots-donut { animation: mayor-donut-enter .85s cubic-bezier(.2,.8,.2,1) both; }
        .mayor-aging-chart { display: grid; gap: 14px; min-height: 136px; align-content: center; }
        .mayor-aging-row { display: grid; grid-template-columns: 62px minmax(0, 1fr) 22px; gap: 9px; align-items: center; }
        .mayor-aging-row > span { color: var(--text-secondary); font-size: 10px; font-weight: 700; }
        .mayor-aging-row > strong { color: var(--text-primary); font-size: 11px; text-align: right; }
        .mayor-aging-track { height: 10px; overflow: hidden; border-radius: 999px; background: rgba(148,163,184,.16); }
        .mayor-aging-track > div {
          width: var(--aging-width);
          height: 100%;
          border-radius: inherit;
          background: var(--aging-color);
          transform-origin: left;
          animation: mayor-bar-grow .8s cubic-bezier(.2,.8,.2,1) var(--aging-delay) both;
        }
        .mayor-aging-footnote { margin-top: 15px; padding-top: 12px; border-top: 1px solid var(--border); color: var(--text-muted); font-size: 9px; line-height: 1.45; }
        .mayor-capacity-list { display: grid; gap: 20px; }
        .mayor-capacity-row { display: grid; gap: 9px; }
        .mayor-capacity-label { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
        .mayor-capacity-label > div { display: grid; gap: 3px; min-width: 0; }
        .mayor-capacity-label strong { color: var(--text-primary); font-size: 12px; }
        .mayor-capacity-label span { overflow: hidden; color: var(--text-muted); font-size: 9px; text-overflow: ellipsis; white-space: nowrap; }
        .mayor-capacity-label b { color: var(--accent); font-size: 13px; }
        .mayor-capacity-track { height: 10px; overflow: hidden; border-radius: 999px; background: rgba(16,185,129,.13); }
        .mayor-capacity-track > div {
          width: var(--capacity-width);
          height: 100%;
          border-radius: inherit;
          background: var(--accent);
          transform-origin: left;
          animation: mayor-bar-grow .9s cubic-bezier(.2,.8,.2,1) var(--capacity-delay) both;
        }
        .mayor-capacity-summary { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 22px; padding-top: 13px; border-top: 1px solid var(--border); }
        .mayor-capacity-summary span { display: flex; align-items: center; gap: 6px; color: var(--text-secondary); font-size: 9px; }
        .mayor-capacity-summary i { width: 8px; height: 8px; border-radius: 2px; }
        .mayor-capacity-summary i.available { background: var(--emerald); }
        .mayor-capacity-summary i.occupied { background: var(--red); }
        @keyframes mayor-card-enter { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes mayor-legend-enter { from { opacity: 0; transform: translateX(8px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes mayor-trend-rise { from { opacity: .35; transform: scaleY(.08); } to { opacity: 1; transform: scaleY(1); } }
        @keyframes mayor-value-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes mayor-donut-enter { from { opacity: 0; transform: scale(.76) rotate(-30deg); } to { opacity: 1; transform: scale(1) rotate(0); } }
        @keyframes mayor-bar-grow { from { opacity: .25; transform: scaleX(0); } to { opacity: 1; transform: scaleX(1); } }
        @media (max-width: 1180px) {
          .mayor-analytics-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .mayor-analytics-grid .mayor-analytics-card:last-child { grid-column: 1 / -1; }
        }
        @media (max-width: 720px) {
          .mayor-analytics-grid { grid-template-columns: 1fr; }
          .mayor-analytics-grid .mayor-analytics-card:last-child { grid-column: auto; }
          .mayor-status-layout { grid-template-columns: 1fr; justify-items: center; }
          .mayor-status-legend { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
          .mayor-stat-card, .mayor-status-donut, .mayor-aging-track > div, .mayor-capacity-track > div,
          .mayor-trend-bar, .mayor-trend-value, .mayor-slots-donut, .mayor-status-row, .donut-legend-row { animation: none !important; transition: none !important; }
        }
        .planning-dashboard-grid {
          display: grid;
          grid-template-columns: minmax(320px, 1.25fr) minmax(280px, .95fr) minmax(300px, 1fr);
          gap: 16px;
          align-items: stretch;
        }
        .planning-card {
          min-width: 0;
          padding: 20px;
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-lg);
          box-shadow: var(--shadow-sm);
          overflow: hidden;
        }
        .planning-card-title {
          font-size: 15px;
          font-weight: 800;
          color: var(--text-primary);
          margin-bottom: 6px;
        }
        .planning-card-subtitle {
          font-size: 12px;
          color: var(--text-secondary);
          line-height: 1.5;
          margin-bottom: 16px;
        }
        .planning-capacity-list,
        .planning-forecast-list,
        .planning-alert-list {
          display: grid;
          gap: 12px;
        }
        .planning-forecast-item {
          padding: 13px;
          border-radius: var(--radius);
          background: rgba(255,255,255,.025);
          border: 1px solid rgba(255,255,255,.07);
        }
        .planning-forecast-top {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: baseline;
          margin-bottom: 9px;
        }
        .planning-forecast-section {
          font-size: 13px;
          font-weight: 800;
          color: var(--text-primary);
        }
        .planning-forecast-months {
          font-size: 11px;
          font-weight: 800;
          color: var(--accent-light);
          white-space: nowrap;
        }
        .planning-forecast-bar {
          height: 7px;
          background: rgba(255,255,255,.06);
          border-radius: 999px;
          overflow: hidden;
          margin-bottom: 8px;
        }
        .planning-forecast-fill {
          height: 100%;
          border-radius: inherit;
          background: var(--accent);
        }
        .planning-forecast-fill.warning {
          background: var(--accent);
        }
        .planning-forecast-fill.critical {
          background: var(--red);
        }
        .planning-forecast-note {
          font-size: 11px;
          color: var(--text-muted);
        }
        .planning-activity-list {
          display: grid;
          gap: 10px;
          max-height: 292px;
          overflow-y: auto;
          padding-right: 4px;
        }
        .planning-activity-card {
          grid-column: span 2;
        }
        .planning-activity-item {
          display: grid;
          grid-template-columns: auto 1fr;
          gap: 10px;
          padding: 11px;
          border-radius: var(--radius);
          background: rgba(255,255,255,.025);
          border: 1px solid rgba(255,255,255,.06);
        }
        .planning-activity-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: var(--accent);
          margin-top: 4px;
          box-shadow: 0 0 0 4px rgba(22,135,201,.1);
        }
        .planning-activity-dot.emerald {
          background: var(--emerald);
          box-shadow: 0 0 0 4px rgba(22,135,201,.1);
        }
        .planning-activity-dot.amber {
          background: var(--amber);
          box-shadow: 0 0 0 4px rgba(245,158,11,.1);
        }
        .planning-activity-dot.muted {
          background: var(--text-muted);
          box-shadow: 0 0 0 4px rgba(148,163,184,.1);
        }
        .planning-activity-title {
          font-size: 12px;
          font-weight: 800;
          color: var(--text-primary);
          margin-bottom: 3px;
        }
        .planning-activity-detail {
          font-size: 11px;
          color: var(--text-secondary);
          line-height: 1.4;
        }
        .planning-activity-time {
          font-size: 10px;
          color: var(--text-muted);
          margin-top: 5px;
        }
        .planning-zoning-column {
          display: grid;
          gap: 16px;
        }
        .quick-gis-actions {
          display: grid;
          gap: 10px;
        }
        .quick-gis-action-btn {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 11px;
          justify-content: flex-start;
          padding: 12px 13px;
          border-radius: var(--radius);
          border: 1px solid rgba(255,255,255,.08);
          background: rgba(255,255,255,.025);
          color: var(--text-primary);
          font-size: 13px;
          font-weight: 800;
          line-height: 1.2;
          cursor: pointer;
          transition: background .18s ease, border-color .18s ease, transform .18s ease;
        }
        .quick-gis-action-btn:hover:not(:disabled) {
          background: rgba(22,135,201,.1);
          border-color: rgba(96,165,250,.28);
          transform: translateY(-1px);
        }
        .quick-gis-action-btn:disabled {
          cursor: not-allowed;
          opacity: .65;
        }
        .quick-gis-action-icon {
          width: 28px;
          height: 28px;
          flex: 0 0 28px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 8px;
          background: rgba(22,135,201,.12);
          border: 1px solid rgba(96,165,250,.18);
          color: var(--accent-light);
          font-size: 14px;
          font-weight: 900;
        }
        .quick-gis-action-btn.export .quick-gis-action-icon {
          background: rgba(22,135,201,.12);
          border-color: rgba(22,135,201,.22);
          color: var(--emerald);
        }
        .app-card-actions-wrapper {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-shrink: 0;
        }
        .sidebar {
          transition: transform 0.3s ease, width 0.3s ease, padding 0.3s ease, opacity 0.3s ease;
        }
        .sidebar.collapsed {
          width: 0 !important;
          padding-left: 0 !important;
          padding-right: 0 !important;
          overflow: hidden !important;
          opacity: 0;
          border-right: none !important;
        }
        .admin-hamburger:hover {
          background: rgba(255,255,255,0.2) !important;
        }
        .sidebar-overlay {
          display: none;
        }
        @media print {
          @page { size: landscape; margin: 10mm; }
          body { background: #fff !important; color: #000 !important; }
          .app-topbar, .sidebar, .notif-badge, .dropdown-menu { display: none !important; }
          .app-body, .main, .scroll-panel { overflow: visible !important; height: auto !important; width: 100% !important; display: block !important; }
          .panel:not(#panel-mayor-dash) { display: none !important; }
          #panel-mayor-dash { display: block !important; position: static !important; width: 100% !important; }
          .page-actions { display: none !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          
          /* Print-friendly overrides */
          .page-title { color: #000 !important; }
          .page-sub { color: #555 !important; }
          div[style*="var(--bg-card)"] { background: #f8f9fa !important; border: 1px solid #ddd !important; box-shadow: none !important; color: #000 !important; }
          div[style*="var(--text-primary)"] { color: #000 !important; }
          div[style*="var(--text-secondary)"], div[style*="var(--text-muted)"] { color: #444 !important; }
          div[style*="rgba(255,255,255,.02)"] { background: transparent !important; border: 1px solid #eee !important; }
          .donut-chart-center { background: #f8f9fa !important; color: #000 !important; }
          .donut-legend-list { color: #000 !important; }
        }
        @media (max-width: 1024px) {
          .responsive-app-grid {
            grid-template-columns: 1fr 1fr;
          }
          .responsive-app-grid > div:nth-child(1) { grid-column: span 2; }
          .responsive-app-grid > div:nth-child(5) { grid-column: span 2; }
          
          .mayor-dash-grid, .mayor-dash-grid-2 {
            grid-template-columns: 1fr;
          }
          .planning-dashboard-grid {
            grid-template-columns: 1fr 1fr;
          }
          .planning-zoning-column {
            grid-column: 1 / -1;
            grid-template-columns: 1fr 1fr;
          }
          .planning-activity-card {
            grid-column: 1 / -1;
          }
        }
        @media (max-width: 768px) {
          .responsive-app-grid {
            grid-template-columns: 1fr;
          }
          .responsive-app-grid > div { grid-column: span 1 !important; }
          .app-card-actions-wrapper {
            flex-direction: column;
            width: 100%;
            align-items: stretch;
            margin-top: 12px;
          }
          .app-card-wrapper {
            flex-direction: column !important;
            align-items: stretch !important;
          }
          .planning-dashboard-grid,
          .planning-zoning-column {
            grid-template-columns: 1fr;
          }
          .planning-zoning-column {
            grid-column: auto;
          }
          .planning-activity-card {
            grid-column: auto;
          }
          .admin-hamburger {
            display: none !important;
          }
          .sidebar {
            position: fixed !important;
            top: auto !important;
            bottom: 0 !important;
            left: 0 !important;
            width: 100% !important;
            height: calc(72px + env(safe-area-inset-bottom, 0px)) !important;
            max-width: 100vw !important;
            transform: none !important;
            z-index: 10000 !important;
            background: rgba(15, 22, 41, 0.95) !important;
            backdrop-filter: blur(20px) !important;
            -webkit-backdrop-filter: blur(20px) !important;
            border-top: 1px solid rgba(255, 255, 255, 0.08) !important;
            border-right: none !important;
            display: flex !important;
            flex-direction: row !important;
            opacity: 1 !important;
            padding: 0 8px env(safe-area-inset-bottom, 0px) 8px !important;
            box-shadow: 0 -8px 24px rgba(0,0,0,0.3) !important;
            visibility: visible !important;
          }
          .sidebar.collapsed {
            transform: none !important;
            width: 100% !important;
            opacity: 1 !important;
            visibility: visible !important;
          }
          .sidebar-overlay.mobile-only {
            display: none !important;
          }
          .sidebar-scroll {
            flex-direction: row !important;
            padding: 0 8px !important;
            width: 100% !important;
            height: 100% !important;
            align-items: center !important;
            justify-content: space-around !important;
            overflow-x: auto !important;
            overflow-y: hidden !important;
            gap: 4px !important;
            scrollbar-width: none;
          }
          .sidebar-scroll::-webkit-scrollbar {
            display: none;
          }
          .nav-item {
            flex-direction: column !important;
            justify-content: center !important;
            padding: 6px !important;
            height: 56px !important;
            border-radius: 12px !important;
            flex: 1 !important;
            min-width: 60px !important;
            background: transparent !important;
            box-shadow: none !important;
            border: none !important;
            position: relative;
            color: var(--text-secondary) !important;
          }
          .nav-item.active {
            background: transparent !important;
          }
          .nav-item .nav-content-wrapper {
            flex-direction: column !important;
            gap: 4px !important;
          }
          .nav-item .nav-icon-span {
            font-size: 20px !important;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            filter: grayscale(100%) opacity(0.6);
          }
          .nav-item.active .nav-icon-span {
            transform: translateY(-2px) scale(1.1);
            filter: grayscale(0%) opacity(1) drop-shadow(0 4px 8px rgba(25, 135, 101, 0.5));
          }
          .nav-item .nav-label-span {
            font-size: 10px !important;
            font-weight: 600 !important;
            transition: all 0.2s ease;
            white-space: normal !important;
            text-align: center;
            line-height: 1.1 !important;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            width: 100%;
          }
          .nav-item.active .nav-label-span {
            color: var(--text-primary) !important;
          }
          .nav-badge {
            position: absolute !important;
            top: 2px !important;
            right: 50% !important;
            transform: translateX(10px) !important;
            padding: 2px 5px !important;
            font-size: 9px !important;
            margin-top: 0 !important;
            border: 2px solid rgba(15, 22, 41, 0.95) !important;
            background: var(--red) !important;
            color: white !important;
            box-shadow: 0 2px 6px rgba(239, 68, 68, 0.4) !important;
          }
          .sidebar-footer {
            display: none !important;
          }
          .main {
            padding-bottom: 70px !important;
          }
          .panel-map-overlay {
            top: auto;
            bottom: 280px !important;
            left: 12px;
            right: auto;
            width: 140px;
            padding: 8px;
          }
          .panel-map-header {
            display: none;
          }
          .panel-map-legend .legend-title {
            font-size: 10px;
          }
          .panel-map-legend .legend-item {
            font-size: 11px;
          }
          .legend-fab {
            bottom: 12px;
            right: 12px;
            padding: 8px;
            font-size: 11px;
          }
          .legend-fab .legend-title {
            font-size: 10px;
          }
        }
        @keyframes bellRing {
          0%, 100% { transform: rotate(0); }
          15% { transform: rotate(15deg); }
          30% { transform: rotate(-10deg); }
          45% { transform: rotate(5deg); }
          60% { transform: rotate(-5deg); }
          75% { transform: rotate(0); }
        }
        .bell-ring-anim { animation: bellRing 2s infinite ease-in-out; transform-origin: top center; }
        .topbar-btn:hover svg { animation: bellRing 1s ease 1; transform-origin: top center; }
        @keyframes msgBounce {
          0%, 100% { transform: translateY(0); }
          25% { transform: translateY(-3px); }
          50% { transform: translateY(0); }
          75% { transform: translateY(-1px); }
        }
        .msg-bounce-anim { animation: msgBounce 2s infinite ease-in-out; }
      `}</style>
      {toast.show && (
        <div style={{
          position: 'fixed',
          top: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          background: toast.type === 'success' ? 'var(--emerald)' : toast.type === 'error' ? 'var(--red)' : 'var(--accent)',
          color: '#fff',
          padding: '12px 24px',
          borderRadius: 'var(--radius-lg)',
          boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
          zIndex: 100020,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontWeight: 600,
          fontSize: 14,
          pointerEvents: 'none',
          animation: 'slideDown 0.3s ease'
        }}>
          <span style={{ fontSize: 18 }}>{toast.type === 'success' ? '✓' : toast.type === 'error' ? '⚠' : 'ℹ'}</span>
          {toast.message}
        </div>
      )}
      {confirmDialog.isOpen && (
        <div className="modal-overlay open" style={{ zIndex: 100010 }} onClick={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}>
          <div className="modal" style={{ maxWidth: '400px', width: '95%' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {confirmDialog.isDestructive && <span style={{ color: 'var(--red)', fontSize: 18 }}>⚠</span>}
                {confirmDialog.title}
              </div>
              <button className="modal-close" onClick={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}>×</button>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 24, lineHeight: 1.5 }}>
                {confirmDialog.message}
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-ghost" onClick={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}>Cancel</button>
                <button className="btn btn-primary" style={confirmDialog.isDestructive ? { background: 'var(--red)', borderColor: 'var(--red)' } : {}} onClick={() => {
                  if (confirmDialog.onConfirm) confirmDialog.onConfirm();
                  setConfirmDialog({ ...confirmDialog, isOpen: false });
                }}>Confirm</button>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className={`app-topbar${isMayorRole ? ' mayor-topbar' : ''}${isStaffRole || isPlanningRole ? ' maintenance-topbar' : ''}`}>
        <div className="topbar-brand" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div 
            className="admin-hamburger" 
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'rgba(255,255,255,0.1)',
              cursor: 'pointer',
              flexShrink: 0
            }}
            title="Toggle Sidebar"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 12h18M3 6h18M3 18h18"/>
            </svg>
          </div>
          <button type="button" className="topbar-icon" onClick={onShowLanding} aria-label="GraveTrak homepage" title="Visit homepage" style={{ border: 0, padding: 0, cursor: 'pointer' }}>
            <img src={graveTrakLogo} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
          </button>
          <button className="topbar-name" style={{ border: 0, background: 'transparent', cursor: 'pointer' }} onClick={onShowLanding}>GraveTrak</button>
        </div>
        {!isPlanningRole && <div className="topbar-search">
          <div className="topbar-search-ico">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </div>
          {selectedPanel === 'panel-approvals' ? (
            <input type="search" aria-label="Search burial applications" placeholder="Search applicant, deceased name, or application ID..." value={applicationSearch} onChange={e => changeApplicationSearch(e.target.value)} />
          ) : isStaffRole ? <StaffSearch slots={columbariumSlots} plots={groundPlots}
            sections={staffSearchSections} loading={groundPlotsLoading} error={plotDataError}
            onClear={() => setStaffMapSearchTarget(null)} onChoose={result => {
              if (selectedPanel === 'panel-admin-map' || result.kind !== 'niche') {
                setStaffMapSearchTarget({ ...result });
                setActiveAdminCemetery(result.cemeteryMap);
                setStaffMapSectionFilter('all'); setStaffMapStatusFilter('all');
                setSelectedPanel('panel-admin-map');
                return;
              }
              setActiveColumbariumMap(result.cemeteryMap);
              setColumbariumSection(result.section);
              setColumbariumFilter('all');
              setNicheFocusTarget({ ...result });
              setSelectedPanel('panel-columbarium');
            }} /> : role === 'mayor' ? (
            <input type="search" aria-label="Search graves, records, and applications" placeholder="Search graves, records, applications..." value={officeSearchQuery} onChange={event => setOfficeSearchQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submitOfficeSearch(); }} />
          ) : (<input type="text" placeholder={role === 'planning' ? "Search graves and records\u2026" : "Search graves, records, applications\u2026"} />)}
        </div>}
        <div className="topbar-actions">
          {(isStaffRole || isPlanningRole) && <MaintenanceNotifications open={notifOpen} onToggle={() => { setNotifOpen(value => !value); setInboxOpen(false); setProfileOpen(false); }} onClose={() => setNotifOpen(false)} data={maintenance}
            onViewAll={() => { setSelectedPanel('panel-maintenance'); setNotifOpen(false); }}
            onOpen={notice => {
              const report = maintenance.rows.find(item => item.id === notice.report_id);
              if (!report) { showToast('This request is unavailable. Refresh notifications and try again.', 'error'); maintenance.refresh(); return; }
              setSelectedPanel('panel-maintenance'); setNotifOpen(false); setMaintenanceDetailId(report.id);
              maintenance.markRead(report.id).catch(error => showToast(`Could not mark notification as read: ${error.message}`, 'error'));
            }} />}
          {role === 'mayor' && (
            <>
              <div className="topbar-btn" ref={inboxRef} onClick={(e) => { e.stopPropagation(); setInboxOpen((v) => !v); setNotifOpen(false); setProfileOpen(false); }} title="Messages" style={{ position: 'relative', width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.05)', cursor: 'pointer', transition: 'all 0.2s ease', color: 'var(--text-secondary)' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'var(--text-primary)'; e.currentTarget.style.transform = 'translateY(-2px)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.transform = 'translateY(0)'; }}>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg className={unreadSupportCount > 0 ? "msg-bounce-anim" : ""} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20" style={{ display: 'block' }}><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
            </div>
            {unreadSupportCount > 0 && <span className="notif-badge" style={{ position: 'absolute', top: -2, right: -2, padding: '3px 6px', fontSize: 10, fontWeight: 800, background: 'var(--accent)', color: '#fff', borderRadius: '12px', border: '2px solid var(--bg-surface)', minWidth: 18, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, boxShadow: '0 2px 6px rgba(25, 135, 101, 0.5)' }}>{unreadSupportCount}</span>}
            
            {inboxOpen && (
              <div className="dropdown-menu" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: -10, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)', width: 340, zIndex: 100, padding: 8, cursor: 'default' }} onClick={(e) => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, padding: '4px 8px' }}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>Messages</span>
                  {unreadSupportCount > 0 && <span style={{ fontSize: 11, background: 'var(--accent)', color: '#fff', padding: '2px 8px', borderRadius: 12, fontWeight: 700 }}>{unreadSupportCount} new</span>}
                </div>
                {requestInbox.error && <div role="alert" style={{ padding: 12, color: 'var(--red)' }}>{requestInbox.error}<button onClick={requestInbox.refresh}>Retry inbox</button></div>}
                {regularMessages.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 380, overflowY: 'auto' }}>
                    {regularMessages.map(msg => {
                      const initials = msg.user ? msg.user.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U';
                      return (
                      <div key={`sup-${msg.id}`} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px', background: msg.isRead ? 'transparent' : 'rgba(25,135,101,.05)', borderRadius: 'var(--radius-lg)', cursor: 'pointer', transition: 'background 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.background = msg.isRead ? 'rgba(255,255,255,.04)' : 'rgba(25,135,101,.1)'} onMouseLeave={(e) => e.currentTarget.style.background = msg.isRead ? 'transparent' : 'rgba(25,135,101,.05)'} onClick={(e) => { 
                        e.stopPropagation();
                        
                        readCitizenRequest(msg.id).then(requestInbox.refresh).catch(error => showToast(error.message, 'error'));

                        setReplyMessage('');
                        setViewSupportMsg(msg);
                        setInboxOpen(false); 
                      }}>
                        <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--accent)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, flexShrink: 0 }}>
                          {initials}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: msg.isRead ? 600 : 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: 2 }}>
                            {msg.user}
                          </div>
                          <div style={{ fontSize: 13, color: msg.isRead ? 'var(--text-muted)' : 'var(--text-primary)', fontWeight: msg.isRead ? 400 : 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {msg.message ? msg.message : (msg.appId ? `Re: ${msg.deceased || msg.appId}` : 'General Inquiry')}
                          </div>
                        </div>
                        {!msg.isRead && <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent)', flexShrink: 0, marginLeft: 4 }} />}
                      </div>
                    )})}
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: '30px 0' }}>No new messages.</div>
                )}
              </div>
            )}
          </div>
          <MayorNotifications
            open={notifOpen} containerRef={notifRef} notices={mayorNotifications}
            loading={mayorApplicationsLoading} error={mayorApplicationsError}
            onToggle={() => { if (!notifOpen) loadApps(); setNotifOpen(value => !value); setInboxOpen(false); setProfileOpen(false); }}
            onClose={() => setNotifOpen(false)} onOpen={openMayorNotification}
            onRetry={() => { setMayorApplicationsLoading(true); loadApps(); }}
          />
            </>
          )}
          <button 
            className="topbar-btn" 
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            style={{ marginLeft: 8 }}
          >
            {theme === 'dark' ? '\u2600\uFE0F' : '\uD83C\uDF19'}
          </button>
          <span className={`role-badge ${info.rb}`}>{info.badge}</span>
          <div style={{ position: 'relative' }} ref={profileRef}>
            <div className="avatar" onClick={(e) => { e.stopPropagation(); setProfileOpen((v) => !v); setNotifOpen(false); setInboxOpen(false); }} style={{ cursor: 'pointer' }}>{info.av}</div>
            {profileOpen && (
              <div className="dropdown-menu" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)', width: 220, zIndex: 100, padding: 8 }}>
                <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{info.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{info.role}</div>
                </div>
                <div style={{ display: 'grid', gap: 4 }}>
                  <button className="btn btn-ghost" onClick={() => { setProfileOpen(false); onShowLanding(); }}>Visit Homepage</button>
                  {panels.some(p => p.panel === 'panel-settings') && (
                    <button className="btn btn-ghost" style={{ justifyContent: 'flex-start', padding: '8px 12px', fontSize: 12, width: '100%' }} onClick={() => { setSelectedPanel('panel-settings'); setProfileOpen(false); }}>Profile Settings</button>
                  )}
                  <button className="btn btn-ghost" style={{ justifyContent: 'flex-start', padding: '8px 12px', fontSize: 12, width: '100%', color: 'var(--red)' }} onClick={() => { setProfileOpen(false); onLogout(); }}>Logout</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="app-body">
        {!sidebarCollapsed && (
          <div 
            className="sidebar-overlay mobile-only" 
            onClick={() => setSidebarCollapsed(true)} 
          />
        )}
        {isMayorRole ? <MayorSidebar panels={panels} collapsed={sidebarCollapsed} selectedPanel={selectedPanel} onSelect={setSelectedPanel} info={info} onLogout={onLogout} getIcon={getIcon} pendingApplications={pendingApps.length + allTransferRequests.length} pendingReports={reports.filter(report => report.status === 'pending').length} /> : isStaffRole ? <StaffSidebar panels={panels} collapsed={sidebarCollapsed} selectedPanel={selectedPanel} onSelect={setSelectedPanel} info={info} onLogout={onLogout} getIcon={getIcon} unreadMaintenance={maintenance.updates.length} /> : isPlanningRole ? <CPDOSidebar panels={panels} collapsed={sidebarCollapsed} selectedPanel={selectedPanel} onSelect={setSelectedPanel} info={info} onLogout={onLogout} getIcon={getIcon} unreadMaintenance={maintenance.updates.length} /> : <div className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
          <div className="sidebar-scroll" style={{ padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {panels.map((item) => {
              let badge = item.badge;
              if (item.id === 'approvals') {
                const count = pendingApps.length + allTransferRequests.length;
                badge = count > 0 ? count : null;
              }
              if (item.id === 'reports' && role === 'mayor') {
                const pendingReports = reports.filter(r => r.status === 'pending').length;
                badge = pendingReports > 0 ? pendingReports : null;
              }
              const isActive = selectedPanel === item.panel;
              return (
                <div
                  key={item.id}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => setSelectedPanel(item.panel)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 20px',
                    borderRadius: '14px',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: isActive ? 800 : 600,
                    background: isActive ? 'var(--accent)' : 'transparent',
                    color: isActive ? '#fff' : 'var(--text-secondary)',
                    boxShadow: isActive ? '0 6px 16px rgba(25, 135, 101, 0.35)' : 'none',
                    border: isActive ? '1px solid transparent' : '1px solid transparent',
                    transition: 'all 0.2s ease',
                    userSelect: 'none',
                    position: 'relative'
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                      e.currentTarget.style.color = 'var(--text-primary)';
                      e.currentTarget.style.border = '1px solid var(--border)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.color = 'var(--text-secondary)';
                      e.currentTarget.style.border = '1px solid transparent';
                    }
                  }}
                >
                  <div className="nav-content-wrapper" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span className="nav-icon-span" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px' }}>
                      {getIcon(item.id, item.panel) || <span style={{ fontSize: '20px' }}>{item.ico || '📍'}</span>}
                    </span>
                    <span className="nav-label-span" style={{ letterSpacing: '0.5px' }}>{item.label}</span>
                  </div>
                  {badge ? <span className="nav-badge" style={{ background: isActive ? '#fff' : 'var(--red)', color: isActive ? 'var(--accent)' : '#fff', fontSize: '13px', padding: '4px 10px', borderRadius: '12px', fontWeight: 800, marginLeft: 'auto' }}>{badge}</span> : null}
                </div>
              );
            })}
          </div>
          <div className="sidebar-footer">
            <div className="sidebar-user">
              <div className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>{info.av}</div>
              <div className="su-info">
                <div className="su-name">{info.name}</div>
                <div className="su-role">{info.role}</div>
              </div>
              <button type="button" className="btn-icon" style={{ marginLeft: 'auto', flexShrink: 0 }} onClick={onLogout} title="Sign out" aria-label="Sign out">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              </button>
            </div>
          </div>
        </div>
        }
        <div className="main" id="main-panels">
          {(isStaffRole || isMayorRole) && selectedPanel === 'panel-burial-records' && <div className="panel active"><div className="scroll-panel"><BurialRecords readOnly={!isStaffRole} onChanged={() => {
            if (isMayorRole) loadApps();
            fetchCompactColumbariums().then(rows => setColumbariumSlots(processSlots(rows))).catch(error => showToast(error.message, 'error'));
            fetchBurialPlots().then(setGroundPlots).catch(error => showToast(error.message, 'error'));
            fetchGraves().then(setGraveData).catch(error => showToast(error.message, 'error'));
          }} /></div></div>}
          <PageGuide key={`${appRole}:${selectedPanel}`} active={active} role={appRole} panel={selectedPanel} className="guide-toolbar" />
          <div className={`panel ${selectedPanel === 'panel-admin-dash' ? 'active' : ''}`} id="panel-admin-dash">
            <div className="scroll-panel">
              {isStaffRole && <PageGuide active={active && selectedPanel === 'panel-admin-dash'} role={appRole} panel="panel-admin-dash" quickStart />}
              {isStaffRole && selectedPanel === 'panel-admin-dash' && <StaffDashboard
                onBurials={() => setSelectedPanel('panel-burial-records')}
                slots={columbariumSlots}
                inventoryReady={inventoryLoadReady.niches} inventoryError={nicheRecordsError}
                burials={confirmedBurialRecords} burialsLoading={burialRecordsLoading} burialsError={burialRecordsError}
                onRetryBurials={() => setBurialAnalyticsReloadToken(value => value + 1)}
                groundPlots={groundPlots}
                groundPlotError={plotDataError}
                groundPlotsLoading={groundPlotsLoading}
                cemetery={activeAdminCemetery}
                onCemeteryChange={setActiveAdminCemetery}
                onSection={(section, cemetery) => { setActiveColumbariumMap(cemetery); setColumbariumSection(section); setColumbariumFilter('all'); setNicheFocusTarget(null); setSelectedPanel('panel-columbarium'); }}
                onReview={slot => handleSlotClick(slot.id, slot.floor, slot.col, slot.status, slot.name, slot.section, slot.cemeteryMap)}
                onRecords={cemetery => { setActiveColumbariumMap(cemetery); setSelectedPanel('panel-columbarium-records'); }}
                onNiches={cemetery => {
                  setActiveColumbariumMap(cemetery);
                  const first = columbariumSlots.find(slot => slot.cemeteryMap === cemetery);
                  if (first) setColumbariumSection(first.section);
                  setColumbariumFilter('all'); setNicheFocusTarget(null); setSelectedPanel('panel-columbarium');
                }}
                onMap={cemetery => { setActiveAdminCemetery(cemetery); setSelectedPanel('panel-admin-map'); requestAnimationFrame(() => { adminMapRef.current?.invalidateSize(); adminMapRef.current?.flyTo(cemetery === 'new' ? ANOTHER_CEMETERY_CENTER : CEMETERY_CENTER, 19); }); }}
              />}
            </div>
          </div>

          {isPlanningRole && (
          <div className={`panel ${selectedPanel === 'panel-planning-dash' ? 'active' : ''}`} id="panel-planning-dash">
            <div className="scroll-panel">
              <PageGuide active={active && selectedPanel === 'panel-planning-dash'} role={appRole} panel="panel-planning-dash" quickStart />
              <div className="page-hdr">
                <div>
                  <div className="page-title">City Planning Dashboard</div>
                  <div className="page-sub">Recorded cemetery capacity and section inventory</div>
                </div>
                <div className="page-actions">
                  {isDrawingMode ? <button className="btn btn-ghost" onClick={cancelSectionDrawing}>Cancel Drawing</button> : <button className="btn btn-primary" onClick={chooseSectionMethod}>+ Draw New Section</button>}
                </div>
              </div>

              <DeferredPanelContent active={selectedPanel === 'panel-planning-dash'}><CPDOAnalytics inventoryRows={cpdoInventoryRows} sectionsByCemetery={planningSectionsByCemetery} ready={inventoryLoadReady.plots && inventoryLoadReady.niches} /></DeferredPanelContent>

              <div style={{ margin: '8px 0 14px' }}>
                <div className="page-title" style={{ fontSize: 18 }}>Planning workspace</div>
                <div className="page-sub">Alerts, map actions, and recently updated sections</div>
              </div>
              <div className="cpdo-utility-grid">
                <div className="planning-zoning-column">
                <div className="planning-card">
                  <div className="planning-card-title">Zoning Alerts</div>
                  <div className="planning-card-subtitle">Areas requiring expansion or maintenance planning</div>
                  <div className="planning-alert-list">
                    {colOccupancyPct > 80 && (
                      <div style={{ padding: 12, background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 'var(--radius)', color: 'var(--red)', fontSize: 13 }}>
                        <strong>High Niche Occupancy:</strong> {activeAdminCemetery === 'old' ? 'Old' : 'New'} Cemetery apartment niches are {colOccupancyPct}% occupied ({colTotalOccupied} of {colTotalSlots}). Review available capacity.
                      </div>
                    )}
                    {activeCemeterySections.filter(zone => (zone.properties?.occupancy_percentage || 0) >= 80).map(zone => <div key={`capacity-${zone.id}`} style={{ padding: 12, background: 'rgba(245,158,11,.1)', border: '1px solid rgba(245,158,11,.2)', borderRadius: 'var(--radius)', color: 'var(--amber)', fontSize: 13 }}><strong>{zone.properties?.zone_code || zone.properties?.name}:</strong> {zone.properties?.occupancy_percentage}% of recorded ground plots are occupied.</div>)}
                    {activeCemeterySections.length === 0 && colOccupancyPct <= 80 && <div style={{ padding: 12, color: 'var(--text-muted)', fontSize: 12 }}>No database-backed zoning alerts.</div>}
                  </div>
                </div>

                <div className="planning-card">
                  <div className="planning-card-title">Quick GIS Actions</div>
                  <div className="planning-card-subtitle">Common spatial planning workflows</div>
                  <div className="quick-gis-actions">
                    <button className="quick-gis-action-btn" onClick={chooseSectionMethod} disabled={isDrawingMode}>
                      <span className="quick-gis-action-icon" aria-hidden="true">+</span>
                      <span>{isDrawingMode ? 'Drawing New Section...' : 'Draw New Section'}</span>
                    </button>
                    <button className="quick-gis-action-btn export" onClick={() => showToast('GIS shapefile export hook coming soon.', 'info')}>
                      <span className="quick-gis-action-icon" aria-hidden="true">v</span>
                      <span>Export GIS Shapefile</span>
                    </button>
                  </div>
                </div>
              </div>

                <div className="planning-card planning-activity-card">
                  <div className="planning-card-title">Recently Updated Sections</div>
                  <div className="planning-card-subtitle">Saved section records sorted by last update</div>
                  <div className="planning-activity-list">
                    {recentGisActivity.map((item) => (
                      <div key={`${item.label}-${item.time}`} className="planning-activity-item">
                        <span className={`planning-activity-dot ${item.tone}`} />
                        <div>
                          <div className="planning-activity-title">{item.label}</div>
                          <div className="planning-activity-detail">{item.detail}</div>
                          <div className="planning-activity-time">{item.time}</div>
                        </div>
                      </div>
                    ))}
                    {recentGisActivity.length === 0 && <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: 12, textAlign: 'center' }}>No saved sections yet.</div>}
                  </div>
                </div>
            </div>
          </div>
          </div>
          )}

          {isStaffRole && (
          <div className={`panel ${selectedPanel === 'panel-admin-map' ? 'active' : ''}`} id="panel-admin-map">
            <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
              <div id="admin-map" ref={adminMapContainer} style={{ width: '100%', height: '100%' }} />
              {(!staffMapReady || !inventoryLoadReady.niches || staffMapRenderState !== 'ready') && <MapLoadingOverlay cemetery={activeAdminCemetery} error={staffMapLoadError || nicheRecordsError || (staffMapRenderState === 'error' ? 'The map layers could not be drawn. Please retry.' : '')} onRetry={() => { refreshNicheRecords().catch(() => {}); setPlanningReloadToken(value => value + 1); }} />}

              <div className={`staff-map-panels${staffMapSelection ? ' has-details' : ''}`} hidden={!staffMapReady || !inventoryLoadReady.niches || staffMapRenderState !== 'ready'}>
              {staffMapSelection && <div className="staff-map-right-stack">
              <StaffMapDetails target={staffMapSelection} slots={columbariumSlots} plots={groundPlots} graves={graveData}
                loading={!inventoryLoadReady.niches} error={nicheRecordsError} onRetry={() => refreshNicheRecords().catch(() => {})}
                onClose={closeStaffMapDetails} onManage={slot => {
                  setActiveColumbariumMap(slot.cemeteryMap);
                  setColumbariumSection(slot.section);
                  setColumbariumFilter('all');
                  setNicheFocusTarget({ ...slot });
                  setSelectedPanel('panel-columbarium');
                  if (slot.status !== 'maintenance') handleSlotClick(slot.id, slot.floor, slot.col, slot.status, slot.name, slot.section, slot.cemeteryMap);
                }} />
              </div>}
              <div className="staff-map-left-stack">
              <section className="map-fab staff-map-toolbar" aria-label="Map position filters" onWheel={event => event.stopPropagation()}>
                <div className="staff-map-toolbar-heading"><div><strong>Map filters</strong><span>{staffMapVisibleCount.toLocaleString()} of {staffMapPlots.length.toLocaleString()} saved map positions</span></div>
                  <div className="staff-map-filter-heading-actions">
                    <button type="button" className="staff-map-clear" title="Clear filters and search marker" aria-label="Clear map filters and search marker" onClick={() => { setStaffMapStatusFilter('all'); setStaffMapSectionFilter('all'); setStaffMapSearchTarget(null); }}>Clear</button>
                    <button type="button" className="staff-map-filter-toggle" aria-label={staffMapFiltersOpen ? 'Minimize map filters' : 'Expand map filters'} aria-expanded={staffMapFiltersOpen} aria-controls="staff-map-filter-fields" onClick={() => setStaffMapFiltersOpen(value => !value)}>{staffMapFiltersOpen ? '−' : '+'}</button>
                  </div>
                </div>
                <div id="staff-map-filter-fields" hidden={!staffMapFiltersOpen} style={{ display: staffMapFiltersOpen ? 'grid' : 'none', gap: 10 }}>
                <div className="staff-map-status-filters" role="group" aria-label="Filter map positions by status">
                  {['all', 'available', 'occupied', 'reserved', 'maintenance'].map(status => <button type="button" key={status} className={`filter-chip ${staffMapStatusFilter === status ? 'on' : ''}`} aria-pressed={staffMapStatusFilter === status} onClick={() => setStaffMapStatusFilter(status)}>{status === 'all' ? 'All' : inventoryStatusLabel(status)}</button>)}
                </div>
                <label className="staff-map-section-select"><span>Section</span><select value={staffMapSectionFilter} onChange={event => setStaffMapSectionFilter(event.target.value)}><option value="all">All sections</option>{staffMapSections.map(section => <option key={section} value={section}>{section}</option>)}</select></label>
                <div className="staff-map-summary"><span><i className="available" />{staffMapCounts.available} available</span><span><i className="occupied" />{staffMapCounts.occupied} occupied</span><span><i className="maintenance" />{staffMapCounts.maintenance} maintenance</span></div>
                {staffMapCounts.reserved > 0 && <p className="staff-map-active-filter-note">{staffMapCounts.reserved} assigned map positions awaiting burial</p>}
                <p className="staff-map-details-hint" style={{ margin: 0 }}>Click a niche or plot to view its records.</p>
                </div>
                {!staffMapFiltersOpen && (staffMapStatusFilter !== 'all' || staffMapSectionFilter !== 'all') && <p className="staff-map-active-filter-note">Showing: {staffMapStatusFilter === 'all' ? 'All statuses' : inventoryStatusLabel(staffMapStatusFilter)} / {staffMapSectionFilter === 'all' ? 'All sections' : staffMapSectionFilter}</p>}
              </section>


              <details className="legend-fab staff-map-legend">
                <summary className="staff-map-legend-heading"><span>Map legend</span><small>Plot / apartment column status</small></summary>
                <div className="legend-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div className="legend-dot" style={{ background: PLOT_STATUS_COLORS.available }} />Available
                  </div>
                  <span className="legend-count">{staffMapCounts.available}</span>
                </div>
                <div className="legend-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div className="legend-dot" style={{ background: PLOT_STATUS_COLORS.occupied }} />Occupied
                  </div>
                  <span className="legend-count">{staffMapCounts.occupied}</span>
                </div>
                <div className="legend-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="legend-dot" style={{ background: PLOT_STATUS_COLORS.maintenance }} />Maintenance</div>
                  <span className="legend-count">{staffMapCounts.maintenance}</span>
                </div>
                {staffMapUnrecordedCount > 0 && <div className="legend-row"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="legend-dot" style={{ background: '#CBD5E1' }} />Unrecorded status</div><span className="legend-count">{staffMapUnrecordedCount}</span></div>}
                {staffMapCounts.reserved > 0 && <div className="legend-row"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="legend-dot" style={{ background: STAFF_PLOT_COLORS.reserved }} />Assigned — Awaiting Burial</div><span className="legend-count">{staffMapCounts.reserved}</span></div>}
                <div className="staff-map-legend-total">{staffMapPlots.length.toLocaleString()} saved map positions</div>
                <div className="staff-map-section-legend">
                  <div className="staff-map-section-legend-title">Individual apartment niches</div>
                  {inventoryLoadReady.niches ? <>
                    <div className="staff-map-section-legend-row">{staffInventory.niches.occupied.toLocaleString()} occupied / {staffInventory.niches.total.toLocaleString()} total</div>
                    <div className="staff-map-section-legend-row">{staffInventory.niches.available.toLocaleString()} available · {staffInventory.niches.reserved.toLocaleString()} awaiting burial · {staffInventory.niches.maintenance.toLocaleString()} maintenance</div>
                  </> : <div role={nicheRecordsError ? 'alert' : 'status'} className="staff-map-section-legend-row">{nicheRecordsError || 'Loading niche records…'}</div>}
                </div>
                <div className="staff-map-section-legend">
                  <div className="staff-map-section-legend-title">Section occupancy</div>
                  <div className="staff-map-section-legend-note">Color shows occupied share of each section.</div>
                  {[
                    [SECTION_UTILIZATION_COLORS.low, '0–49% · Low'],
                    ['#64748b', '50–79% · Moderate'],
                    ['#dc3545', '80–100% · High'],
                  ].map(([color, label]) => <div className="staff-map-section-legend-row" key={label}><i className="staff-map-section-swatch" style={{ background: color }} />{label}</div>)}
                </div>
              </details>
              </div>
              </div>
              <StaffMapViewControls cemetery={activeAdminCemetery} selection={staffMapSelection} basemapTargetRef={staffBasemapTarget}
                visible={active && selectedPanel === 'panel-admin-map' && staffMapReady && inventoryLoadReady.niches && staffMapRenderState === 'ready'}
                onCemeteryChange={cemetery => {
                  setStaffMapSearchTarget(null);
                  setStaffMapStatusFilter('all'); setStaffMapSectionFilter('all');
                  setActiveAdminCemetery(cemetery);
                }}
                onOverview={() => adminMapRef.current?.flyTo(activeAdminCemetery === 'new' ? ANOTHER_CEMETERY_CENTER : CEMETERY_CENTER, 19, { animate: true, duration: 0.8 })}
                onLocate={() => {
                  const map = adminMapRef.current;
                  if (!map) return;
                  if (!navigator.geolocation) return showToast('Geolocation is not supported by your browser.', 'error');
                  navigator.geolocation.getCurrentPosition(position => {
                    if (adminMapRef.current !== map) return;
                    const coords = sanitizeLatLng([position.coords.latitude, position.coords.longitude], null);
                    if (!coords) return showToast('Unable to determine location. Please try again.', 'error');
                    map.flyTo(coords, 17, { animate: true, duration: 0.9 });
                    L.circle(coords, { radius: 60, color: 'rgba(22,135,201,0.8)', fillColor: 'rgba(22,135,201,0.18)', weight: 2 }).addTo(map);
                  }, () => {
                    if (adminMapRef.current === map) showToast('Unable to determine location. Please allow location access.', 'error');
                  }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 });
                }}
              />
            </div>
          </div>
          )}
          {(selectedPanel === 'panel-columbarium' || isNicheTransferOpen) && (
          <div className={`panel ${selectedPanel === 'panel-columbarium' ? 'active' : ''}`} id="panel-columbarium">
            <div className="scroll-panel">
              {isNicheTransferOpen && selectedSlotDetails && (
                <div role="status" style={{ margin: '16px 0', padding: 16, border: '1px solid var(--accent)', borderRadius: 'var(--radius-lg)', background: 'rgba(22,135,201,.08)' }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Choose a destination niche</div>
                  <div style={{ marginTop: 5, fontSize: 13, color: 'var(--text-secondary)' }}>
                    Select an available niche for {selectedSlotDetails.name}. Source: {selectedSlotDetails.id} · {selectedSlotDetails.cemeteryMap === 'new' ? 'New' : 'Old'} Cemetery.
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                      setIsNicheTransferOpen(false);
                      setIsSlotModalOpen(true);
                    }}>Cancel Transfer</button>
                  </div>
                </div>
              )}
              <div className="page-hdr">
                <div>
                  <div className="page-title">{isNicheTransferOpen ? 'Select Destination Niche' : 'Apartment Niches'}</div>
                  <div className="page-sub">{isNicheTransferOpen ? 'Click an available niche in the layout below to move the occupant there.' : 'Apartment niches follow the active CPDO zoning map.'}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
                <div style={{ display: 'inline-flex', background: 'rgba(255,255,255,0.05)', padding: 4, borderRadius: 8, border: '1px solid var(--border)' }}>
                  <button className={`btn btn-sm ${activeColumbariumMap === 'old' ? 'btn-primary' : 'btn-ghost'}`} style={activeColumbariumMap === 'old' ? {boxShadow: 'var(--shadow-sm)'} : { border: 'none', background: 'transparent' }} onClick={() => {
                    setActiveColumbariumMap('old');
                    const opts = zonedSectionOptionsByCemetery.old || [];
                    const sectionsWithSpace = opts.filter(section => columbariumSlots.some(slot => slot.cemeteryMap === 'old' && normalizeSectionName(slot.section) === normalizeSectionName(section) && slot.status === 'available'));
                    if (opts.length > 0) setColumbariumSection(isNicheTransferOpen ? (sectionsWithSpace[0] || opts[0]) : opts[0]);
                  }}>Old Cemetery Map</button>
                  <button className={`btn btn-sm ${activeColumbariumMap === 'new' ? 'btn-primary' : 'btn-ghost'}`} style={activeColumbariumMap === 'new' ? {boxShadow: 'var(--shadow-sm)'} : { border: 'none', background: 'transparent' }} onClick={() => {
                    setActiveColumbariumMap('new');
                    const opts = zonedSectionOptionsByCemetery.new || [];
                    const sectionsWithSpace = opts.filter(section => columbariumSlots.some(slot => slot.cemeteryMap === 'new' && normalizeSectionName(slot.section) === normalizeSectionName(section) && slot.status === 'available'));
                    if (opts.length > 0) setColumbariumSection(isNicheTransferOpen ? (sectionsWithSpace[0] || opts[0]) : opts[0]);
                  }}>New Cemetery Map</button>
                </div>
              </div>

              {cemeterySectionsError && <div role="alert" className="cpdo-records-error">
                <p>{cemeterySectionsError} The section list may be incomplete.</p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPlanningReloadToken(value => value + 1)}>Retry sections</button>
              </div>}
              <NicheSearch slots={zonedColumbariumSlots} onChoose={slot => {
                setActiveColumbariumMap(slot.cemeteryMap);
                setColumbariumSection(slot.section);
                setColumbariumFilter('all');
                setNicheFocusTarget({ ...slot });
              }} />
              <div className="columbarium-label-line"> 
                <div className="columbarium-line" />
                <div className="columbarium-line-label">Select Section</div>
                <div className="columbarium-line" />
              </div>

              <div className="columbarium-control-row">
                <NicheSectionSelector sections={sectionOptions} selected={columbariumSection} cemetery={activeColumbariumMap}
                  counts={sectionStatusCounts} normalize={normalizeSectionName} onSelect={setColumbariumSection} />
                <div className="columbarium-section-title">{columbariumSection}</div>
                {isStaffRole && !isNicheTransferOpen && <div className="maintenance-section-actions">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={maintenance.loading || Boolean(maintenance.error)} onClick={() => {
                    const section = cemeterySections.find(item => {
                      const p = item.properties || item;
                      return p.cemetery_code === activeColumbariumMap && normalizeSectionName(p.name) === normalizeSectionName(columbariumSection) && p.is_active !== false;
                    });
                    if (!section) { showToast('This section needs a saved CPDO map record before reporting.', 'info'); return; }
                    const id = section.id || section.properties?.id;
                    const existing = maintenance.rows.find(item => item.section_record_id === id && !item.niche_id && activeMaintenance(item));
                    if (existing) { openMaintenance(existing); return; }
                    setMaintenanceTarget({ section_id: id, cemetery_code: activeColumbariumMap, section_name: columbariumSection });
                  }}>Report Section Issue</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedPanel('panel-maintenance')}>Maintenance history & updates</button>
                </div>}
                {isStaffRole && maintenance.error && <p role="alert" className="maintenance-error">{maintenance.error} <button type="button" onClick={() => maintenance.refresh()}>Retry maintenance</button></p>}
                {!isNicheTransferOpen && <div className="columbarium-filter-row">
                  <span className={`filter-chip ${columbariumFilter === 'all' ? 'on' : ''}`} onClick={() => handleColumbariumFilterChange('all')}>All</span>
                  <span className={`filter-chip ${columbariumFilter === 'occupied' ? 'on' : ''}`} onClick={() => handleColumbariumFilterChange('occupied')}>Occupied</span>
                  <span className={`filter-chip ${columbariumFilter === 'available' ? 'on' : ''}`} onClick={() => handleColumbariumFilterChange('available')}>Available</span>
                </div>}
              </div>

              <ApartmentNicheWall maintenanceNicheIds={maintenanceNicheIds} groups={columbariumSlotGroups} floors={floorLabels} slots={columbariumSlots} section={columbariumSection} cemetery={activeColumbariumMap} filter={isNicheTransferOpen ? 'available' : columbariumFilter} doubleSided={isDoubleSidedLayout} slotsPerSide={slotsPerSide} normalizeSectionName={normalizeSectionName} onSelect={isNicheTransferOpen ? handleNicheTransferDestination : handleSlotClick} focusTarget={nicheFocusTarget} selectableStatus={isNicheTransferOpen ? 'available' : undefined} />
            </div>
          </div>
          )}
          <div className={`panel ${selectedPanel === 'panel-columbarium-records' ? 'active' : ''}`} id="panel-columbarium-records">
            <DeferredPanelContent active={selectedPanel === 'panel-columbarium-records'}><NicheRecords
              slots={columbariumSlots} cemetery={activeColumbariumMap} onCemeteryChange={setActiveColumbariumMap}
              ready={inventoryLoadReady.niches} error={nicheRecordsError} onRefresh={refreshNicheRecords}
              getSide={getColumbariumSide} getColumn={getColumbariumDisplayCol}
              onManage={slot => handleSlotClick(slot.id, slot.floor, slot.col, slot.status, slot.name, slot.section, slot.cemeteryMap)}
              onViewMap={isStaffRole ? slot => {
                setStaffMapSearchTarget({ ...slot, kind: 'niche' });
                setActiveAdminCemetery(slot.cemeteryMap);
                setStaffMapSectionFilter('all');
                setStaffMapStatusFilter('all');
                setSelectedPanel('panel-admin-map');
              } : undefined}
              onViewNiche={slot => {
                setActiveColumbariumMap(slot.cemeteryMap); setColumbariumSection(slot.section);
                setColumbariumFilter('all'); setNicheFocusTarget({ ...slot }); setSelectedPanel('panel-columbarium');
              }}
            /></DeferredPanelContent>
          </div>
          <div className={`panel ${selectedPanel === 'panel-mayor-dash' ? 'active' : ''}`} id="panel-mayor-dash">
            <div className="scroll-panel mayor-dashboard-content">
              {isMayorRole && <PageGuide active={active && selectedPanel === 'panel-mayor-dash'} role={appRole} panel="panel-mayor-dash" quickStart />}
              <div className="page-hdr">
                <div>
                  <div className="page-title">Executive Dashboard — {activeMayorCemetery === 'old' ? 'Old' : 'New'} Cemetery</div>
                  <div className="page-sub">City Mayor's Office — {activeMayorCemetery === 'old' ? 'Lucena Old Public Cemetery' : 'Lucena New Public Cemetery'}</div>
                </div>
                <div className="page-actions" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <div role="group" aria-label="Choose cemetery dashboard" style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn ${activeMayorCemetery === 'old' ? 'btn-primary' : 'btn-ghost'}`}
                      aria-pressed={activeMayorCemetery === 'old'}
                      onClick={() => setActiveMayorCemetery('old')}
                    >Old Cemetery</button>
                    <button
                      type="button"
                      className={`btn ${activeMayorCemetery === 'new' ? 'btn-primary' : 'btn-ghost'}`}
                      aria-pressed={activeMayorCemetery === 'new'}
                      onClick={() => setActiveMayorCemetery('new')}
                    >New Cemetery</button>
                  </div>
                  <button className="btn btn-ghost" style={{ border: '1px solid var(--border)' }} onClick={() => window.print()}>🖨️ Print / Save as PDF</button>
                </div>
              </div>
              <div className="mayor-scope-note" style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', color: 'var(--text-secondary)', fontSize: 12 }}>
                <div><strong>Finalized applications · Office-wide</strong>{mayorApplicationsError || mayorArchive.error ? ' · Unavailable'
                  : mayorApplicationsLoading || mayorArchive.loading ? ' · Loading…'
                    : ` · ${finalizedApps.length.toLocaleString()} total · ${finalizedCompleted.toLocaleString()} completed · ${(finalizedApps.length - finalizedCompleted).toLocaleString()} awaiting burial`}</div>
                Cemetery totals use the selected cemetery. <strong>{unassignedMayorApplications.length} unassigned application{unassignedMayorApplications.length === 1 ? '' : 's'}</strong> appear under Unassigned in the trends.
                <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => { changeApplicationSearch(''); changeApplicationFilters({ from: '', to: '' }); setSelectedPanel('panel-approvals'); setAppTab('pending'); }}>Review applications</button>
              </div>
              <MayorSummaryCards cards={mayorStatCards} />
              <div className="mayor-timing-grid">
                {[
                  {
                    label: 'Approval Speed',
                    fastest: mayorProcessingMetrics.fastestApproval,
                    targetCount: mayorProcessingMetrics.approvedWithinTarget,
                    total: mayorProcessingMetrics.totalApproved,
                    milestone: 'Approved',
                    color: 'var(--emerald)',
                  },
                  {
                    label: 'Burial Confirmation Recording Time',
                    fastest: mayorProcessingMetrics.fastestBurial,
                    targetCount: mayorProcessingMetrics.completedWithinTarget,
                    total: mayorProcessingMetrics.totalCompleted,
                    milestone: 'Burial completed',
                    color: 'var(--accent)',
                  },
                ].map(metric => (
                  <div key={metric.label} className="mayor-stat-card" style={{ padding: 18, background: 'var(--bg-card)', border: '1px solid var(--border)', borderLeft: `4px solid ${metric.color}`, borderRadius: 'var(--radius-lg)' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{metric.label}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'center', marginTop: 10 }}>
                      <div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>Fastest from submission</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', marginTop: 3 }}>
                          {metric.fastest ? formatElapsedDuration(metric.fastest.elapsedMs) : '—'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Within 15 min</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>{metric.targetCount}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>of {metric.total}</div>
                      </div>
                    </div>
                    <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-secondary)' }}>
                      {metric.fastest
                        ? `${metric.milestone}: ${formatProcessingDate(metric.fastest.completedAt)} · ${metric.fastest.app.application_id}`
                        : `No ${metric.milestone.toLowerCase()} timing recorded yet.`}
                    </div>
                  </div>
                ))}
              </div>
              {isMayorRole && <DeferredPanelContent active={selectedPanel === 'panel-mayor-dash'}><MayorTrends
                cemetery={activeMayorCemetery} applications={allBurialApplications} burials={confirmedBurialRecords} capacity={cemeteryCapacity}
                applicationLoading={mayorApplicationsLoading} applicationError={mayorApplicationsError}
                burialLoading={burialRecordsLoading} burialError={burialRecordsError}
                inventoryLoading={!mayorPlotsReady || !mayorNichesReady || !mayorGravesReady}
                inventoryError={plotDataError || mayorGravesError || mayorNicheCapacityError || mayorPlotCapacityError}
                onPrepareReport={report => { setNewReport(report); setIsReportModalOpen(true); }}
              /></DeferredPanelContent>}
              {isMayorRole && <div ref={causeAnalyticsContainer}>
                <CauseOfDeathAnalytics active={active && selectedPanel === 'panel-mayor-dash' && causeAnalyticsVisible && !mayorApplicationsLoading} />
              </div>}
              <div key={activeMayorCemetery} className="mayor-analytics-grid">
                <div className="mayor-stat-card mayor-analytics-card">
                  <div className="mayor-analytics-header">
                    <div>
                      <div className="mayor-analytics-title">Application Status</div>
                      <div className="mayor-analytics-subtitle">Current workflow distribution</div>
                    </div>
                    <span className="mayor-analytics-badge">{mayorApplicationTotal} total</span>
                  </div>
                  <div className="mayor-status-layout">
                    <div className="mayor-status-donut" style={{ '--status-gradient': `conic-gradient(${mayorStatusGradient})` }} role="img" aria-label={`Application status: ${mayorStatusDistribution.map(item => `${item.label} ${item.value}`).join(', ')}`}>
                      <div><strong>{mayorApplicationTotal}</strong><span>applications</span></div>
                    </div>
                    <div className="mayor-status-legend">
                      {mayorStatusDistribution.map(item => (
                        <div className="mayor-status-row" key={item.label}>
                          <i style={{ background: item.color }} />
                          <span>{item.label}</span>
                          <strong>{item.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mayor-stat-card mayor-analytics-card">
                  <div className="mayor-analytics-header">
                    <div>
                      <div className="mayor-analytics-title">Pending Application Aging</div>
                      <div className="mayor-analytics-subtitle">Office-wide review queue, including unassigned applications</div>
                    </div>
                    <span className="mayor-analytics-badge warning">{mayorApplicationsLoading ? 'Loading…' : mayorApplicationsError ? 'Unavailable' : `${officePendingApps.length} pending`}</span>
                  </div>
                  {mayorApplicationsError ? <div role="alert">{mayorApplicationsError}</div> : mayorApplicationsLoading ? <div role="status">Loading pending applications…</div> : <div className="mayor-aging-chart" role="img" aria-label={`Pending application aging: ${pendingAging.map(item => `${item.label} ${item.value}`).join(', ')}`}>
                    {pendingAging.map((item, index) => (
                      <div className="mayor-aging-row" key={item.label}>
                        <span>{item.label}</span>
                        <div className="mayor-aging-track">
                          <div style={{ '--aging-width': `${item.value === 0 ? 0 : Math.max(8, item.value / pendingAgingMax * 100)}%`, '--aging-color': item.color, '--aging-delay': `${index * 100}ms` }} />
                        </div>
                        <strong>{item.value}</strong>
                      </div>
                    ))}
                  </div>}
                  <div className="mayor-aging-footnote">Applications aged 15+ days are highlighted for priority review.</div>
                </div>

                <div key={activeMayorCemetery} className="plot-distribution-card mayor-stat-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Slot Distribution</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Apartment niche occupancy breakdown</div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '6px 10px', background: 'rgba(255,255,255,.04)', borderRadius: '999px' }}>Total Slots: {mayorCemeteryColTotalSlots}</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 18, alignItems: 'center' }}>
                    <div className="donut-chart mayor-slots-donut" style={{ background: `conic-gradient(${mayorColGradient})` }}>
                      <div className="donut-chart-center">{mayorCemeteryColTotalSlots}</div>
                    </div>
                    <div className="donut-legend-list">
                      {columbariumDistribution.map((item) => (
                        <div key={item.label} className="donut-legend-row">
                          <span className="donut-legend-dot" style={{ background: item.color }} />
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{item.label}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.value} niches</div>
                          </div>
                          <div style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{mayorCemeteryColTotalSlots > 0 ? Math.round((item.value / mayorCemeteryColTotalSlots) * 100) : 0}%</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mayor-dash-grid-2 mayor-activity-grid">
                <div className="mayor-activity-column">
<div className="mayor-stat-card" style={{ padding: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Today's Interviews<span className="mayor-activity-count" aria-label="Today's Interviews count">{todaysInterviews.length}</span></div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Today's appointments across the entire office</div>
                    </div>
                    <button className="btn btn-ghost" style={{ padding: '6px 10px', fontSize: 11 }} onClick={() => { setSelectedPanel('panel-approvals'); setAppTab('scheduled'); }}>View all</button>
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {todaysInterviews.length > 0 ? todaysInterviews.slice(0, 5).map((app) => {
                      const timeParts = app.interview_time ? app.interview_time.split(':') : [];
                      const hour = timeParts.length > 0 ? parseInt(timeParts[0], 10) : 0;
                      const ampm = hour >= 12 ? 'PM' : 'AM';
                      const formattedHour = hour % 12 || 12;
                      const formattedTime = timeParts.length > 1 ? `${formattedHour}:${timeParts[1]} ${ampm}` : '--:--';
                      
                      return (
                      <div key={app.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,.05)', minWidth: 0 }}>
                        <div style={{ width: 44, height: 44, borderRadius: '8px', background: 'rgba(16,185,129,.15)', color: 'var(--emerald)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1 }}>{formattedHour}</div>
                          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', marginTop: 2 }}>{ampm}</div>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{app.applicant_name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>For: {app.deceased_name}</div>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 600, color: 'var(--emerald)' }}>{formattedTime}</div>
                          <div style={{ marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '90px' }}>📍 {app.interview_location || 'Office'}</div>
                        </div>
                      </div>
                    )}) : (
                      <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>No interviews scheduled for today.</div>
                    )}
                  </div>
                </div>
<div className="mayor-stat-card" style={{ padding: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Transfer Plot Requests<span className="mayor-activity-count" aria-label="Transfer Plot Requests count">{dashboardTransferRequests.length}</span></div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Review plot transfers and reassignments</div>
                    </div>
                    <button className="btn btn-ghost" style={{ padding: '6px 10px', fontSize: 11 }} onClick={() => { setSelectedPanel('panel-approvals'); setAppTab('transfer'); }}>View all</button>
                  </div>
                  <div style={{ display: 'grid', gap: 12 }}>
                    {dashboardTransferRequests.length > 0 ? dashboardTransferRequests.slice(0, 5).map(req => (
                      <div key={req.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,.05)', minWidth: 0 }}>
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent)', flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{req.user}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>For: {req.deceased}</div>
                        </div>
                        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', background: 'rgba(25,135,101,.15)', borderRadius: '4px', padding: '4px 8px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                          Transfer
                        </span>
                      </div>
                    )) : (
                      <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>No pending transfer requests.</div>
                    )}
                  </div>
                </div>
                </div>
                <div className="mayor-activity-column">
<div className="mayor-stat-card" data-mayor-queue="pending" style={{ padding: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Pending Applications<span className="mayor-activity-count" aria-label="Pending Applications count">{mayorApplicationsLoading ? '…' : mayorApplicationsError ? '—' : officePendingApps.length}</span></div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Office-wide review queue, including unassigned applications</div>
                    </div>
                  <button className="btn btn-ghost" style={{ padding: '6px 10px', fontSize: 11 }} onClick={() => { changeApplicationSearch(''); changeApplicationFilters({ from: '', to: '' }); setSelectedPanel('panel-approvals'); setAppTab('pending'); }}>View all</button>
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                  {mayorApplicationsError ? <div role="alert">{mayorApplicationsError} <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMayorApplicationsLoading(true); loadApps(); }}>Retry</button></div> : mayorApplicationsLoading ? <div role="status">Loading pending applications…</div> : officePendingApps.length > 0 ? officePendingApps.slice(0, 5).map((app) => (
                      <div key={app.id} className="mayor-application-record" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,.05)', minWidth: 0 }}>
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--amber)', flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{app.applicant_name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>For: {app.deceased_name} ({app.deceased_age || '?'} / {app.deceased_gender === 'M' ? 'M' : app.deceased_gender === 'F' ? 'F' : 'O'})</div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>{getRecordCemetery(app) === 'old' ? 'Old Cemetery' : getRecordCemetery(app) === 'new' ? 'New Cemetery' : 'Unassigned cemetery'} • {formatProcessingDate(app.submitted_at || app.created_at)}</div>
                        </div>
                        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--amber)', background: 'rgba(245,158,11,.15)', borderRadius: '4px', padding: '4px 8px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                          {app.status_display || 'Review'}
                        </span>
                      </div>
                  )) : (
                    <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>No pending applications.</div>
                  )}
                  </div>
                </div>
<div className="mayor-stat-card" style={{ padding: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Recently Approved<span className="mayor-activity-count" aria-label="Recently Approved count">{dashboardApproved.length}</span></div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Approved and scheduled applications across the entire office</div>
                  </div>
                  <button className="btn btn-ghost" style={{ padding: '6px 10px', fontSize: 11 }} onClick={() => { setSelectedPanel('panel-approvals'); setAppTab('approved'); }}>View all</button>
                </div>
                <div style={{ display: 'grid', gap: 12 }}>
                  {dashboardApproved.length > 0 ? dashboardApproved.slice(0, 5).map((app) => (
                    <div key={app.id} className="mayor-application-record" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid rgba(255,255,255,.05)', minWidth: 0 }}>
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--emerald)', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{app.applicant_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>For: {app.deceased_name}</div>
                      </div>
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--emerald)', background: 'rgba(16,185,129,.15)', borderRadius: '4px', padding: '4px 8px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {app.status_display}
                      </span>
                    </div>
                  )) : (
                    <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>No recently approved applications.</div>
                  )}
                  </div>
                </div>
                </div>
              </div>
            </div>
          </div>
          <div className={'panel ' + (selectedPanel === 'panel-approvals' ? 'active' : '')} id="panel-approvals">
            <div className="scroll-panel applications-content">
              <ApplicationsWorkspace
                stage={appTab} page={currentApplicationPage} counts={{ ...queueData?.counts, transfer: filteredTransfers.length }}
                totalActive={queueData?.total_active || 0}
                totalFinalized={queueData?.total_finalized || 0}
                search={applicationSearch} filters={applicationFilters} onSearch={changeApplicationSearch}
                onFilters={changeApplicationFilters} onStage={setAppTab}
                loading={applicationQueue.loading} error={applicationQueue.error}
                onRetry={applicationQueue.refresh}>
                {mayorArchive.error && <p role="alert" className="aw-archive-error">Office archive status could not be loaded.<button type="button" className="btn btn-ghost btn-sm" onClick={mayorArchive.refresh}>Retry archive</button></p>}
                {appTab === 'transfer' && <div className="aw-transfer-view" role="group" aria-label="Transfer request view">
                  <button type="button" className={'btn ' + (transferRecordView === 'open' ? 'btn-primary' : 'btn-ghost')} aria-pressed={transferRecordView === 'open'} onClick={() => { setTransferRecordView('open'); setApplicationPages(current => ({ ...current, transfer: 1 })); }}>Open requests</button>
                  <button type="button" className={'btn ' + (transferRecordView === 'closed' ? 'btn-primary' : 'btn-ghost')} aria-pressed={transferRecordView === 'closed'} onClick={() => { setTransferRecordView('closed'); setApplicationPages(current => ({ ...current, transfer: 1 })); }}>Closed requests</button>
                </div>}
                {currentApplicationCount === 0 && <ApplicationEmptyState stage={appTab}
                  filtered={Boolean(applicationSearch.trim() || applicationFilters.from || applicationFilters.to)}
                  closedTransfers={transferRecordView === 'closed'}
                  onClear={() => { changeApplicationSearch(''); changeApplicationFilters({ from: '', to: '' }); }}/>}
                {appTab === 'pending' && currentApplicationRows.length > 0 && <ApplicationSelectionBar
                  records={currentApplicationRows} selected={selectedPendingApps} onChange={setSelectedPendingApps}>
                  {selectedPendingApps.length > 0 && <button type="button" className="btn btn-sm btn-ghost aw-danger" style={{ color: 'var(--red)' }} disabled={archiveActionBusy || mayorArchive.busy || mayorArchive.loading || Boolean(mayorArchive.error)} onClick={handleBulkRejectPending}>Reject &amp; Archive {selectedPendingApps.length}</button>}
                </ApplicationSelectionBar>}
                {appTab === 'pending' && currentApplicationRows.map(app => <ApplicationCard key={app.id}
                  application={app} stage="pending" selected={selectedPendingApps.includes(app.id)}
                  onSelect={() => setSelectedPendingApps(current => current.includes(app.id) ? current.filter(id => id !== app.id) : [...current, app.id])}
                  dateLabel={formatProcessingDate} waiting={applicationWaitingLabel(app)}
                  footer={<><button type="button" className="btn btn-ghost" onClick={() => handleOpenNotifyModal(app)}>Notify applicant</button><button type="button" className="btn btn-primary" disabled={openingDocumentsId === app.id} onClick={() => handleViewDocuments(app)}>{openingDocumentsId === app.id ? 'Opening documents…' : 'Review Documents'}<ApplicationIcon name="arrow"/></button></>}/>)}
                {appTab === 'approved' && currentApplicationRows.map(app => <ApplicationCard key={app.id}
                  application={app} stage="approved" dateLabel={formatProcessingDate}
                  footer={<button type="button" className="btn btn-primary" onClick={() => handleOpenInterviewModal(app)}><ApplicationIcon name="calendar"/>Schedule Interview</button>}/>)}
                {appTab === 'scheduled' && currentApplicationRows.map(app => <ApplicationCard key={app.id}
                  application={app} stage="scheduled" dateLabel={formatProcessingDate}
                  footer={<><button type="button" className="btn btn-ghost" onClick={() => handleOpenInterviewModal(app)}>Reschedule</button><button type="button" className="btn btn-ghost aw-danger" onClick={() => handleCancelInterview(app)}>Cancel appointment</button><div className="aw-assignment-actions"><button type="button" className="btn btn-primary" onClick={() => handleAutoAssignClick(app, 'old')}>Assign · Old Cemetery</button><button type="button" className="btn btn-primary" onClick={() => handleAutoAssignClick(app, 'new')}>Assign · New Cemetery</button></div></>}>
                  <ApplicationAppointment application={app}/>
                </ApplicationCard>)}
                {appTab === 'completed' && currentApplicationRows.map(app => <ApplicationCard key={app.id}
                  application={app} stage="completed" dateLabel={formatProcessingDate}
                  elapsedLabel={(start, end) => formatElapsedDuration(getElapsedMilliseconds(start, end))}
                  footer={app.status === 'completed' && <button type="button" className="btn btn-ghost" disabled={archiveActionBusy || mayorArchive.busy || mayorArchive.loading || Boolean(mayorArchive.error)} onClick={() => archiveOfficeRows('application', [app.id])}>Archive application</button>}/>)}
                {appTab === 'cancelled' && currentApplicationRows.length > 0 && <ApplicationSelectionBar
                  records={currentApplicationRows} selected={selectedCancelledApps} onChange={setSelectedCancelledApps}>
                  {selectedCancelledApps.length > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={archiveActionBusy || mayorArchive.busy || mayorArchive.loading || Boolean(mayorArchive.error)} onClick={handleArchiveCancelledApps}>Move {selectedCancelledApps.length} to Archive</button>}
                </ApplicationSelectionBar>}
                {appTab === 'cancelled' && currentApplicationRows.map(app => {
                  let savedReasons = {};
                  try { savedReasons = JSON.parse(localStorage.getItem('gravetrak_demo_reasons') || '{}') || {}; } catch { /* The saved server reason takes priority over the optional local cache. */ }
                  return <ApplicationCard key={app.id} application={app} stage="cancelled"
                    selected={selectedCancelledApps.includes(app.id)}
                    onSelect={() => setSelectedCancelledApps(current => current.includes(app.id) ? current.filter(id => id !== app.id) : [...current, app.id])}
                    dateLabel={formatProcessingDate} reason={app.rejection_reason || app.cancellation_reason || savedReasons[String(app.id)] || 'No reason provided'}/>;
                })}
                {appTab === 'transfer' && currentApplicationRows.map(request => <ApplicationTransferCard
                  key={request.id} request={request} footer={request.resolved
                    ? <button type="button" className="btn btn-ghost" disabled={archiveActionBusy || mayorArchive.busy || mayorArchive.loading || Boolean(mayorArchive.error)} onClick={() => archiveOfficeRows('transfer', [request.id])}>Archive request</button>
                    : <button type="button" className="btn btn-primary" onClick={() => setViewSupportMsg(request)}>Review &amp; reply<ApplicationIcon name="arrow"/></button>}/>)}
                {currentApplicationCount > 0 && <nav className="admin-app-pagination" aria-label="Application pages">
                  <span aria-live="polite">Showing {(currentApplicationPage - 1) * applicationPageSize + 1}–{Math.min(currentApplicationPage * applicationPageSize, currentApplicationCount)} of {currentApplicationCount} · Page {currentApplicationPage} of {currentApplicationPages}</span>
                  <div><button type="button" className="btn btn-ghost btn-sm" disabled={currentApplicationPage === 1} onClick={() => setCurrentApplicationPage(currentApplicationPage - 1)}>Previous</button><button type="button" className="btn btn-ghost btn-sm" disabled={currentApplicationPage === currentApplicationPages} onClick={() => setCurrentApplicationPage(currentApplicationPage + 1)}>Next</button></div>
                </nav>}
              </ApplicationsWorkspace>
            </div>
          </div>

          {(isStaffRole || isPlanningRole) && selectedPanel === 'panel-maintenance' && <div className="panel active" id="panel-maintenance"><div className="scroll-panel"><MaintenanceRequests data={maintenance} onOpen={openMaintenance} /></div></div>}
          {maintenanceTarget && <MaintenanceForm target={maintenanceTarget} onClose={() => setMaintenanceTarget(null)} onSaved={async report => { setMaintenanceTarget(null); await maintenance.refresh(); setMaintenanceDetailId(report.id); }} />}
          {maintenanceDetail && <MaintenanceDetail key={maintenanceDetail.id} report={maintenanceDetail} role={appRole} onClose={() => setMaintenanceDetailId(null)} onChanged={async () => {
            await maintenance.refresh();
            try { setColumbariumSlots(processSlots(await fetchCompactColumbariums())); } catch (error) { showToast(error.message, 'error'); }
            setPlanningReloadToken(value => value + 1);
          }} />}
          {isMayorRole && selectedPanel === 'panel-notification-logs' && <div className="panel active" id="panel-notification-logs"><div className="scroll-panel"><NotificationLogs /></div></div>}

          <div className={`panel ${selectedPanel === 'panel-reports' ? 'active' : ''}`} id="panel-reports">
            <div className="scroll-panel">
              <div className="page-hdr">
                <div>
                  <div className="page-title">{role === 'mayor' ? "Received Reports" : "Cemetery Reports"}</div>
                  <div className="page-sub">{role === 'mayor' ? "Review operations reports from the Cemetery Admin." : "Generate and submit operations reports to the Mayor's Office."}</div>
                </div>
                {role === 'admin' && (
                  <div className="page-actions"><button className="btn btn-primary" onClick={() => setIsReportModalOpen(true)}>+ Generate Analytics Report</button></div>
                )}
              </div>

              <div style={{ padding: 16, marginBottom: 16, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                  <div className="field" style={{ minWidth: 170, margin: 0 }}><label className="field-label" htmlFor="report-from">From</label><input id="report-from" className="field-input" type="date" max={reportTo && reportTo < reportToday ? reportTo : reportToday} value={reportFrom} onChange={e => setReportFrom(e.target.value)} /></div>
                  <div className="field" style={{ minWidth: 170, margin: 0 }}><label className="field-label" htmlFor="report-to">To</label><input id="report-to" className="field-input" type="date" min={reportFrom || undefined} max={reportToday} value={reportTo} onChange={e => setReportTo(e.target.value)} /></div>
                  <button className="btn btn-primary" onClick={applyReportPeriod} disabled={reportAnalyticsLoading || Boolean((reportFrom && reportTo) && (reportFrom > reportTo || reportTo > reportToday))}>Generate Report</button>
                  <button className="btn btn-ghost" onClick={exportSelectedReport} disabled={reportExporting || !reportReady}>{reportExporting ? 'Preparing Excel...' : 'Export Excel'}</button>
                </div>
                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>Leave the calendar empty for an Overall report, or choose past dates and select Generate Report. Future dates are unavailable.</div>
                <div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-secondary)' }}><strong style={{ color: 'var(--text-primary)' }}>Showing records from:</strong> {activeReportPeriodLabel}</div>
              </div>

              {reportAnalyticsError && <div className="application-error" style={{ marginBottom: 16 }}>{reportAnalyticsError}</div>}
              {reportAnalyticsLoading && <div style={{ padding: 20, color: 'var(--text-muted)' }}>Generating report…</div>}
              {reportAnalytics && !reportAnalyticsLoading && (isStaffRole ? <CemeteryReports key={`${reportAnalytics.from}:${reportAnalytics.to}`} report={reportAnalytics} /> : <>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 10 }}>Report Summary</div>
                <div className="stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 20 }}>
                  {(role === 'mayor' ? [
                    ['Applications Submitted', reportAnalytics.metrics.applications_submitted],
                    ['Applications Approved', reportAnalytics.metrics.applications_approved],
                    ['Applications Rejected', reportAnalytics.metrics.applications_rejected],
                    ['Documents Verified', reportAnalytics.metrics.documents_verified],
                    ['Appointments Scheduled', reportAnalytics.metrics.appointments_scheduled],
                  ] : [
                    ['Burials During Period', reportAnalytics.metrics.burials],
                    ['Applications Approved', reportAnalytics.metrics.applications_approved],
                    ['Applications Rejected', reportAnalytics.metrics.applications_rejected],
                    ['Appointments Scheduled', reportAnalytics.metrics.appointments_scheduled],
                    ['Applications Submitted', reportAnalytics.metrics.applications_submitted],
                  ]).map(([label, value], index) => {
                    const colors = ['var(--accent)', 'var(--emerald)', 'var(--red)', 'var(--violet)', 'var(--amber)'];
                    return <div className="stat-card" key={label} style={{ padding: '16px 18px', minHeight: 104, background: 'var(--bg-card)', border: '1px solid var(--border)', borderTop: `3px solid ${colors[index % colors.length]}`, borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)' }}>
                      <div className="stat-label" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.35 }}>{label}</div>
                      <div className="stat-value" style={{ marginTop: 9, fontSize: 28, lineHeight: 1, fontWeight: 800, color: 'var(--text-primary)' }}>{value}</div>
                    </div>;
                  })}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 16 }}>
                  <div style={{ padding: 18, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Activity Comparison</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, marginBottom: 18 }}>{activeReportPeriodLabel}</div>
                    <div style={{ display: 'grid', gap: 13 }}>
                      {reportActivityChartItems.map(item => (
                        <div key={item.label}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 5, fontSize: 12 }}>
                            <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                            <strong style={{ color: 'var(--text-primary)' }}>{item.value}</strong>
                          </div>
                          <div style={{ height: 9, overflow: 'hidden', borderRadius: 999, background: 'rgba(255,255,255,.06)' }}>
                            <div role="img" aria-label={`${item.label}: ${item.value}`} style={{ width: `${item.value === 0 ? 0 : Math.max(5, (item.value / reportActivityMax) * 100)}%`, height: '100%', borderRadius: 999, background: item.color, transition: 'width 300ms ease' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ padding: 18, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Cemetery Space Overview</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>Current availability as of today</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 24, paddingTop: 18 }}>
                      <div role="img" aria-label={`${reportOccupancyPercent}% occupied`} style={{ width: 138, height: 138, borderRadius: '50%', background: `conic-gradient(var(--red) 0 ${reportOccupancyPercent}%, var(--emerald) ${reportOccupancyPercent}% 100%)`, display: 'grid', placeItems: 'center', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)' }}>
                        <div style={{ width: 96, height: 96, borderRadius: '50%', background: 'var(--bg-card)', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
                          <div><div style={{ fontSize: 25, fontWeight: 800, color: 'var(--text-primary)' }}>{reportOccupancyPercent}%</div><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>OCCUPIED</div></div>
                        </div>
                      </div>
                      <div style={{ display: 'grid', gap: 10, minWidth: 130, fontSize: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--red)' }} /><span style={{ color: 'var(--text-secondary)' }}>Occupied</span><strong style={{ marginLeft: 'auto' }}>{reportInventoryOccupied}</strong></div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--emerald)' }} /><span style={{ color: 'var(--text-secondary)' }}>Available</span><strong style={{ marginLeft: 'auto' }}>{reportInventoryAvailable}</strong></div>
                        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 9, display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Total</span><strong>{reportInventoryTotal}</strong></div>
                      </div>
                    </div>
                  </div>
                </div>
                <div style={{ padding: 18, marginBottom: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Applications by Funeral Home</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, marginBottom: 18 }}>Exact number of submitted applications from each funeral home for {activeReportPeriodLabel}</div>
                  {funeralHomeBreakdown.length > 0 ? (
                    <div style={{ display: 'grid', gap: 14 }}>
                      {funeralHomeBreakdown.map((item, index) => (
                        <div key={item.funeral_home} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 220px) 1fr 42px', gap: 12, alignItems: 'center' }}>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }} title={item.funeral_home}>{item.funeral_home}</div>
                          <div style={{ height: 12, overflow: 'hidden', borderRadius: 999, background: 'rgba(255,255,255,.06)' }}>
                            <div role="img" aria-label={`${item.funeral_home}: ${item.count} applications`} style={{ width: `${Math.max(5, (item.count / funeralHomeMax) * 100)}%`, height: '100%', borderRadius: 999, background: index % 2 === 0 ? 'var(--accent)' : 'var(--violet)', transition: 'width 300ms ease' }} />
                          </div>
                          <strong style={{ textAlign: 'right', fontSize: 14, color: 'var(--text-primary)' }}>{item.count}</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ padding: 18, textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)' }}>No funeral home applications found for this period.</div>
                  )}
                </div>
                <ReportApplications key={`${reportAnalytics.from}:${reportAnalytics.to}`} report={reportAnalytics} />
                <h3 ref={submittedReportTableRef}>{role === 'mayor' ? 'Submitted Applications' : 'Burial Records During Period'}</h3>
                <div style={{ marginBottom: 20, overflowX: 'auto' }}>
                  <table className="data-table"><thead><tr><th>Application</th><th>Deceased</th><th>{role === 'mayor' ? 'Submitted' : 'Burial Date'}</th><th>Status</th></tr></thead><tbody>
                    {visibleSubmittedReportRows.map(row => <tr key={row.id}><td>{row.id}</td><td>{row.deceased_name}</td><td>{formatReportDate(row.event_date)}</td><td>{row.status}</td></tr>)}
                  </tbody></table>
                  {reportAnalytics.records.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>{role === 'mayor' ? 'No applications submitted during this period.' : 'No applications have a burial date within this period. Occupied niches without a linked burial date do not appear here.'}</div>}
                </div>
                {role === 'mayor' && submittedReportRows.length > 0 && <nav aria-label="Submitted applications pages" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                  <span aria-live="polite" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Showing {(currentSubmittedReportPage - 1) * 10 + 1}–{Math.min(currentSubmittedReportPage * 10, submittedReportRows.length)} of {submittedReportRows.length} applications</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button className="btn btn-ghost btn-sm" disabled={currentSubmittedReportPage === 1} onClick={() => changeSubmittedReportPage(currentSubmittedReportPage - 1)}>Previous</button>
                    <span style={{ fontSize: 12 }}>Page {currentSubmittedReportPage} of {submittedReportPageCount}</span>
                    <button className="btn btn-ghost btn-sm" disabled={currentSubmittedReportPage === submittedReportPageCount} onClick={() => changeSubmittedReportPage(currentSubmittedReportPage + 1)}>Next</button>
                  </div>
                </nav>}
              </>)}

              {selectedPanel === 'panel-reports' && (isStaffRole || isMayorRole) && <ReportSubmissions role={isMayorRole ? 'mayor' : 'staff'} analytics={reportAnalytics} canSubmit={reportReady}
                initialTab={submittedReportTab} onArchiveCount={setStaffArchivedReportCount}
                onOpenArchive={() => { setArchiveTab('reports'); setSelectedPanel('panel-archive'); }} />}

            </div>
          </div>

          {isPlanningRole && (
          <div className={`panel ${selectedPanel === 'panel-planning-archive' ? 'active' : ''}`} id="panel-planning-archive">
            <div className="scroll-panel">
              <div className="page-hdr">
                <div>
                  <div className="page-title">CPDO Archive</div>
                  <div className="page-sub">Recover archived planning records without mixing them with active map data.</div>
                </div>
                <select className="admin-select" value={planningArchiveCategory} onChange={e => setPlanningArchiveCategory(e.target.value)} style={{ minWidth: 220 }}>
                  <option value="sections">Zoning Sections ({archivedPlanningSections.length})</option>
                  <option value="plots">Plot Records (0)</option>
                  <option value="columbarium">Niche Records{nicheArchiveCount}</option>
                </select>
              </div>

              {planningArchiveCategory === 'sections' && (
                <div style={{ display: 'grid', gap: 14 }}>
                  {isPlanningArchiveLoading && <div style={{ padding: 24, color: 'var(--text-muted)', textAlign: 'center' }}>Loading archived sections…</div>}
                  {planningArchiveError && <div style={{ padding: 14, color: 'var(--red)', border: '1px solid rgba(239,68,68,.25)', borderRadius: 'var(--radius)', background: 'rgba(239,68,68,.08)' }}>{planningArchiveError}</div>}
                  {!isPlanningArchiveLoading && !planningArchiveError && archivedPlanningSections.length === 0 && <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>No archived zoning sections.</div>}
                  {archivedPlanningSections.map(section => { const props = section.properties || {}; const graves = Number(props.total_plots || 0); const floors = Number(props.estimated_stack_height || 1); return <div key={section.id || props.id} style={{ padding: 18, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', display: 'flex', justifyContent: 'space-between', gap: 18, alignItems: 'center' }}><div><div style={{ fontSize: 14, fontWeight: 800 }}>{props.zone_code || 'No code'} — {props.name}</div><div style={{ marginTop: 5, fontSize: 12, color: 'var(--text-secondary)' }}>{props.cemetery_code === 'new' ? 'Lucena New Public Cemetery' : 'Lucena Old Public Cemetery'}</div><div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>{graves} graves · {floors} floor{floors === 1 ? '' : 's'} each · {graves * floors} total capacity</div></div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}><button className="btn btn-sm btn-primary" onClick={() => restoreArchivedPlanningSection(section)}>Restore</button><button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)', borderColor: 'rgba(239,68,68,.35)' }} onClick={() => permanentlyDeleteArchivedSection(section)}>Delete</button></div></div>; })}
                </div>
              )}

              {planningArchiveCategory === 'plots' && (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>No archived plot records. Plot Records currently have no destructive delete action; occupied and assigned grave data remains protected.</div>
              )}

              {selectedPanel === 'panel-planning-archive' && planningArchiveCategory === 'columbarium' && (
                <NicheOccupantArchive {...nicheArchive} busy={nicheRecordBusy} onRestore={handleRestoreNiche} />
              )}
            </div>
          </div>
          )}

          <div className={`panel ${selectedPanel === 'panel-archive' ? 'active' : ''}`} id="panel-archive">
            <div className="scroll-panel">
              <div className="page-hdr">
                <div>
                  <div className="page-title">System Archive</div>
                  <div className="page-sub">{isMayorRole ? 'Review archived records. Restore completed or closed applications and transfers with their original status.' : 'Review archived records and submitted operations reports. Restore reports to their original submission status.'}</div>
                </div>
              </div>
              
              <div className="office-archive-tabs">
                <button className={`btn btn-sm ${archiveTab === 'columbarium' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setArchiveTab('columbarium')}>Apartment Niches{nicheArchiveCount}</button>
                <button className={`btn btn-sm ${archiveTab === 'reports' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setArchiveTab('reports')}>Reports{isStaffRole ? staffArchivedReportCount !== null ? ` (${staffArchivedReportCount + archivedReports.length})` : '' : ` (${archivedReports.length})`}</button>
                <button className={`btn btn-sm ${archiveTab === 'applications' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setArchiveTab('applications')}>{isMayorRole ? 'Applications & Transfers' : 'Applications'} ({isMayorRole ? mayorArchive.rows.length : archivedCancelledApps.length})</button>
              </div>

              {selectedPanel === 'panel-archive' && archiveTab === 'columbarium' && (
                <NicheOccupantArchive {...nicheArchive} busy={nicheRecordBusy} onRestore={handleRestoreNiche} />
              )}

              {isStaffRole && selectedPanel === 'panel-archive' && archiveTab === 'reports' && <ReportSubmissions role="staff" archiveOnly
                onArchiveCount={setStaffArchivedReportCount}
                onRestored={report => { setSubmittedReportTab(report.status); setSelectedPanel('panel-reports'); showToast(`Report restored to ${report.status === 'acknowledged' ? 'Acknowledged' : 'Pending'}.`, 'success'); }} />}

              {archiveTab === 'reports' && (!isStaffRole || archivedReports.length > 0) && (
                <div style={{ display: 'grid', gap: 16 }}>
                  {isStaffRole && <h3>Previous reports saved on this device</h3>}
                  {archivedReports.length === 0 ? (
                    <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>No archived reports.</div>
                  ) : (
                    archivedReports.map(report => (
                      <div key={report.id} style={{ padding: 16, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>{report.title}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>Submitted by: {report.author} on {report.date}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button className="btn btn-sm btn-ghost" onClick={() => {
                            setReports(current => [report, ...current]);
                            const updated = archivedReports.filter(r => r.id !== report.id);
                            setArchivedReports(updated);
                            localStorage.setItem('gravetrak_archived_reports', JSON.stringify(updated));
                            showToast('Report restored successfully.');
                            

                          }}>Restore</button>
                          <button className="btn btn-sm btn-primary" style={{ background: 'var(--red)', borderColor: 'var(--red)' }} onClick={() => {
                          showConfirm('Permanent Delete', 'Permanently delete this report? This cannot be undone.', () => {
                              const updated = archivedReports.filter(r => r.id !== report.id);
                              setArchivedReports(updated);
                              localStorage.setItem('gravetrak_archived_reports', JSON.stringify(updated));
                              showToast('Report permanently deleted.');
                          });
                          }}>Delete</button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {archiveTab === 'applications' && (
                isMayorRole ? <MayorApplicationArchive data={{ ...mayorArchive, busy: mayorArchive.busy || archiveActionBusy }} legacyRows={archivedCancelledApps} onRestored={message => { showToast(message, 'success'); loadApps(); requestInbox.refresh(); }} /> : (<>
                <div style={{ display: 'grid', gap: 16 }}>
                  {archivedCancelledApps.length === 0 ? (
                    <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>No archived applications.</div>
                  ) : (
                    archivedCancelledApps.map(app => {
                      const demoReasons = JSON.parse(localStorage.getItem('gravetrak_demo_reasons') || '{}');
                      const cancelReason = demoReasons[String(app.id)] || 'No reason provided';
                      return (
                      <div key={app.id} style={{ padding: 16, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>{app.applicant_name} <span style={{fontSize: 12, color: 'var(--text-muted)', fontWeight: 400}}>({app.application_id})</span></div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>Deceased: <span style={{ color: 'var(--text-primary)' }}>{app.deceased_name}</span></div>
                          <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 4 }}>Reason: {cancelReason}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button className="btn btn-sm btn-ghost" onClick={() => {
                            const updated = archivedCancelledApps.filter(a => a.id !== app.id);
                            setArchivedCancelledApps(updated);
                            localStorage.setItem('gravetrak_archived_cancelled_apps', JSON.stringify(updated));
                            setCancelledApps(current => [app, ...current].sort((a,b) => new Date(b.created_at) - new Date(a.created_at)));
                            showToast(`Application for ${app.deceased_name} restored to Cancelled tab.`);
                          }}>Restore</button>
                          <button className="btn btn-sm btn-primary" style={{ background: 'var(--red)', borderColor: 'var(--red)' }} onClick={() => {
                          showConfirm('Permanent Delete', 'Permanently delete this application from archive? This cannot be undone.', () => {
                              const updated = archivedCancelledApps.filter(a => a.id !== app.id);
                              setArchivedCancelledApps(updated);
                              localStorage.setItem('gravetrak_archived_cancelled_apps', JSON.stringify(updated));
                              showToast('Application permanently deleted.');
                          });
                          }}>Delete</button>
                        </div>
                      </div>
                    )})
                  )}
                </div>
                              </>)
              )}
            </div>
          </div>

          <div className={`panel ${selectedPanel === 'panel-users' ? 'active' : ''}`} id="panel-users">
            <div className="scroll-panel user-management-content">
              <div className="page-hdr">
                <div>
                  <div className="users-eyebrow">ACCOUNTS & ACCESS</div>
                  <div className="page-title">User Management</div>
                  <div className="page-sub">Manage registered users and their roles.</div>
                </div>
                <div className="page-actions">
                  <button className="btn btn-primary" disabled={isUsersLoading || !userManager} onClick={() => {
                    setOriginalUser(null);
                    setUserSaveError('');
                    setEditingUser({ email: '', first_name: '', last_name: '', role: 'user', contact_number: '', permissions: [], is_active: true, password: '', password_confirmation: '' });
                    setIsEditUserModalOpen(true);
                  }}>+ Add New User</button>
                </div>
              </div>
              <div className="users-summary" aria-label="Account summary">
                {[
                  ['Registered users', users.length, 'All accounts in GraveTrak', 'all'],
                  ['Active accounts', users.filter(user => user.is_active).length, 'Enabled to sign in', 'active'],
                  ['Inactive accounts', users.filter(user => !user.is_active).length, 'Sign-in access disabled', 'inactive'],
                ].map(([label, count, hint, tone]) => <div className="users-summary-card" data-tone={tone} key={tone}>
                  <span>{label}</span><strong>{isUsersLoading || userFetchError ? '—' : count.toLocaleString()}</strong><small>{hint}</small>
                </div>)}
              </div>
              <section className="users-directory" aria-label="User directory">
              <div className="users-directory-heading"><div><h2>User directory</h2><p>Review account details and manage access.</p></div><span className="users-result-count">{isUsersLoading ? 'Loading…' : `${filteredUsers.length} ${filteredUsers.length === 1 ? 'user' : 'users'}`}</span></div>
              <div className="users-toolbar">
                <label className="users-search"><span>Search users</span>
                <input 
                  type="text" 
                  placeholder="Search by name or email" 
                  style={{ flex: 1, padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }} 
                  value={userSearchQuery}
                  onChange={(e) => setUserSearchQuery(e.target.value)}
                />
                </label>
                <label className="users-role-filter"><span>Account role</span>
                <select className="admin-select" value={userRoleFilter} onChange={(e) => setUserRoleFilter(e.target.value)}> 
                  <option value="all">All Roles</option>
                  <option value="mayor">CMO Super Administrator</option>
                  <option value="staff">Cemetery Staff</option>
                  <option value="planning">CPDO Administrator</option>
                  <option value="user">Citizen</option>
                </select>
                </label>
              </div>
              {userFetchError && (
                <div style={{ marginBottom: 14, padding: 12, background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.25)', borderRadius: 'var(--radius)', color: 'var(--red)', fontSize: 13 }}>
                  {userFetchError}
                </div>
              )}
              <div className="users-table-scroll" tabIndex={0} role="region" aria-label="User accounts table; scroll horizontally on smaller screens">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-surface)', zIndex: 1 }}>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Name</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Email</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Role</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Contact</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Last Login</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Status</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isUsersLoading ? (
                      <tr>
                        <td colSpan="7" style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading users...</td>
                      </tr>
                    ) : filteredUsers.length > 0 ? (
                      paginatedUsers.map((user) => (
                        <tr key={user.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '14px', fontWeight: 600, color: 'var(--text-primary)' }}><div className="users-identity"><span className="users-avatar" aria-hidden="true">{`${user.first_name?.[0] || user.email?.[0] || 'U'}${user.last_name?.[0] || ''}`.toUpperCase()}</span><span>{`${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Unnamed User'}<small>{user.id === userManager?.id ? 'Your account' : `Account #${user.id}`}</small></span></div></td>
                          <td style={{ padding: '14px', color: 'var(--text-secondary)' }}>{user.email || 'N/A'}</td>
                          <td style={{ padding: '14px', color: 'var(--text-secondary)' }}><span className="users-role-badge" data-role={user.role}>{USER_ROLE_LABELS[user.role] || user.role || 'Citizen'}</span></td>
                          <td style={{ padding: '14px', color: 'var(--text-secondary)' }}>{user.contact_number || 'N/A'}</td>
                          <td className="users-last-login" style={{ padding: '14px', color: 'var(--text-secondary)' }}>{user.last_login ? <time dateTime={user.last_login}>{new Date(user.last_login).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}<small>{new Date(user.last_login).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small></time> : 'Never signed in'}</td>
                          <td style={{ padding: '14px' }}>
                            <span className="user-status-label" data-status={user.is_active ? 'Active' : 'Inactive'} style={{
                              fontSize: 11,
                              padding: '4px 8px',
                              background: user.is_active ? 'rgba(16,185,129,.2)' : 'rgba(239,68,68,.2)',
                              color: user.is_active ? 'var(--emerald)' : 'var(--red)',
                              borderRadius: '4px',
                              fontWeight: 600
                            }}>
                              {user.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td style={{ padding: '14px', textAlign: 'right' }}>
                            <button className="btn btn-xs btn-ghost" disabled={updatingUserId !== null} onClick={() => handleEditUser(user)}>Edit</button>
                            {user.is_active ? (
                              <button className="btn btn-xs btn-ghost" disabled={user.id === userManager?.id || updatingUserId !== null} title={user.id === userManager?.id ? 'You cannot deactivate your own account.' : undefined} style={{ color: 'var(--red)' }} onClick={() => showConfirm('Deactivate User', `Are you sure you want to deactivate ${user.first_name || user.email}? They will no longer be able to log in.`, () => handleSetUserActive(user, false))}>Deactivate</button>
                            ) : (
                              <button className="btn btn-xs btn-ghost" disabled={updatingUserId !== null} style={{ color: 'var(--emerald)' }} onClick={() => showConfirm('Activate User', `Are you sure you want to activate ${user.first_name || user.email}? They will be able to log in again.`, () => handleSetUserActive(user, true))}>Activate</button>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="7" style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>{users.length === 0 ? 'No users loaded from the server.' : 'No users found matching your criteria.'}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="users-directory-footer">
                <span>{isUsersLoading ? 'Loading accounts…' : userFetchError ? 'Accounts unavailable' : filteredUsers.length ? `Showing ${(userPage - 1) * USER_PAGE_SIZE + 1}–${Math.min(userPage * USER_PAGE_SIZE, filteredUsers.length)} of ${filteredUsers.length} users` : 'No matching users'}</span>
                {totalUserPages > 1 && (
  <div className="admin-app-pagination">
    <button className="btn btn-xs btn-ghost" disabled={userPage <= 1} onClick={() => setUserPage(p => p - 1)}>Prev</button>
    <span style={{ margin: '0 8px' }}>Page {userPage} of {totalUserPages}</span>
    <button className="btn btn-xs btn-ghost" disabled={userPage >= totalUserPages} onClick={() => setUserPage(p => p + 1)}>Next</button>
  </div>
)}
              </div>
              </section>
            </div>
          </div>

          {/* Edit User Modal */}
          {isEditUserModalOpen && editingUser && (
            <div className="modal-overlay open edit-user-overlay" onClick={handleCancelUserEdit}>
              <form className="modal" aria-label={editingUser.id ? 'Edit user' : 'Add new user'} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); handleSaveUserEdit(); }}>
                <div className="modal-header">
                  <div className="modal-title">{editingUser.id ? `Edit User: ${editingUser.first_name} ${editingUser.last_name}` : 'Add New User'}</div>
                  <button type="button" className="modal-close" disabled={isSavingUser} onClick={handleCancelUserEdit} aria-label="Close">×</button>
                </div>
                <fieldset className="modal-body" disabled={isSavingUser} style={{ border: 0, margin: 0, minWidth: 0 }}>
                  {userSaveError && <div role="alert" style={{ color: 'var(--red)', marginBottom: 16 }}>{userSaveError}</div>}
                  {!editingUser.id && <div style={{ marginBottom: 16, color: 'var(--text-secondary)', fontSize: 12 }}>Create an account with an initial password. The user can change it in Settings and must verify their email before receiving email notifications.</div>}
                  {!editingUser.id && ['password', 'password_confirmation'].map(field => (
                    <label key={field} style={{ display: 'block', marginBottom: 16, fontSize: 12, fontWeight: 600 }}>
                      {field === 'password' ? 'Initial Password' : 'Confirm Password'}
                      <input type="password" required minLength={8} autoComplete="new-password" value={editingUser[field]}
                        onChange={e => setEditingUser(prev => ({ ...prev, [field]: e.target.value }))}
                        style={{ display: 'block', boxSizing: 'border-box', width: '100%', marginTop: 8, padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }} />
                    </label>
                  ))}
                  <div className="user-form-field" style={{ marginBottom: 16 }}>
                    <label htmlFor="managed-user-first_name" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>First Name</label>
                    <input
                      type="text"
                      id="managed-user-first_name" value={editingUser.first_name}
                      autoCapitalize="words" onBlur={e => { const value = toTitleCase(e.target.value); setEditingUser(prev => ({ ...prev, first_name: value })); }}
                      onChange={(e) => setEditingUser(prev => ({ ...prev, first_name: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    />
                  </div>
                  <div className="user-form-field" style={{ marginBottom: 16 }}>
                    <label htmlFor="managed-user-last_name" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Last Name</label>
                    <input
                      type="text"
                      id="managed-user-last_name" value={editingUser.last_name}
                      autoCapitalize="words" onBlur={e => { const value = toTitleCase(e.target.value); setEditingUser(prev => ({ ...prev, last_name: value })); }}
                      onChange={(e) => setEditingUser(prev => ({ ...prev, last_name: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    />
                  </div>
                  <div className="user-form-field" style={{ marginBottom: 16 }}>
                    <label htmlFor="managed-user-email" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Email</label>
                    <input
                      type="email"
                      required
                      maxLength={150}
                      id="managed-user-email" value={editingUser.email}
                      onChange={(e) => setEditingUser(prev => ({ ...prev, email: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    />
                  </div>
                  <div className="user-form-field" style={{ marginBottom: 16 }}>
                    <label htmlFor="managed-user-role" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Role</label>
                    <select
                      id="managed-user-role" value={editingUser.role}
                      disabled={!managerCan('assign_roles')}
                      onChange={(e) => setEditingUser(prev => ({ ...prev, role: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    >
                      <option value="mayor">CMO Super Administrator</option>
                      <option value="staff">Cemetery Staff</option>
                      <option value="planning">CPDO Administrator</option>
                      <option value="user">Citizen</option>
                    </select>
                  </div>
                  <div className="user-form-field" style={{ marginBottom: 16 }}>
                    <label htmlFor="managed-user-contact_number" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Contact Number</label>
                    <input
                      type="text"
                      maxLength={20}
                      id="managed-user-contact_number" value={editingUser.contact_number || ''}
                      onChange={(e) => setEditingUser(prev => ({ ...prev, contact_number: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    />
                  </div>
                  <div className="user-permissions" style={{ marginBottom: 20 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Permission Overrides</label>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
                      Leave all unchecked to use the selected role's default permissions. Selecting one or more replaces those defaults for this account.
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8, maxHeight: 220, overflowY: 'auto', padding: 10, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                      {RBAC_PERMISSION_OPTIONS.map(([permission, label]) => (
                        <label key={permission} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-primary)', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            disabled={!managerCan('manage_permissions')}
                            checked={(editingUser.permissions || []).includes(permission)}
                            onChange={(event) => setEditingUser((previous) => ({
                              ...previous,
                              permissions: event.target.checked
                                ? [...new Set([...(previous.permissions || []), permission])]
                                : (previous.permissions || []).filter((item) => item !== permission),
                            }))}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="user-active-setting" style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="checkbox"
                      disabled={editingUser.id === userManager?.id}
                      id="managed-user-active" checked={editingUser.is_active}
                      onChange={(e) => setEditingUser(prev => ({ ...prev, is_active: e.target.checked }))}
                      style={{ transform: 'scale(1.2)' }}
                    />
                    <label htmlFor="managed-user-active" style={{ fontSize: 14, color: 'var(--text-primary)' }}>Is Active</label>
                  </div>
                </fieldset>
                  <div className="modal-footer">
                    <button type="button" className="btn btn-ghost" onClick={handleCancelUserEdit} disabled={isSavingUser}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={isSavingUser}>{isSavingUser ? 'Saving...' : editingUser.id ? 'Save Changes' : 'Create User'}</button>
                  </div>
              </form>
            </div>
          )}

          {/* Rule-Based Assignment Confirmation Modal */}
          {isAssignConfirmOpen && assignConfirmData && (
            <div className="modal-overlay open" onClick={() => setIsAssignConfirmOpen(false)}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title">Rule-Based Automatic Assignment</div>
                  <button className="modal-close" onClick={() => setIsAssignConfirmOpen(false)}>×</button>
                </div>
                <div className="modal-body">
                  <div style={{ padding: 16, background: 'rgba(25, 135, 101, 0.08)', border: '1px solid rgba(25, 135, 101, 0.2)', borderRadius: 'var(--radius)', marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, color: 'var(--accent-light)', fontWeight: 'bold' }}>
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"></path><path d="M9 12l2 2 4-4"></path></svg>
                      System Rule Evaluation
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', whiteSpace: 'pre-line', lineHeight: 1.5 }}>
                      {assignConfirmData.ruleDesc}
                    </div>
                  </div>
                  <div className="assignment-target-card" aria-label="Rule-selected burial location">
                    <div className="assignment-target-kicker">Selected burial location</div>
                    <div className="assignment-target-title">
                      {assignConfirmData.type === 'columbarium'
                        ? `${assignConfirmData.slotToAssign.section} · Floor ${assignConfirmData.slotToAssign.floor}`
                        : `Grave Plot ${assignConfirmData.slotToAssign.grave_id || assignConfirmData.slotToAssign.id}`}
                    </div>
                    <div className="assignment-target-grid">
                      <div><span>Section</span><strong>{assignConfirmData.slotToAssign.section || '—'}</strong></div>
                      {assignConfirmData.type === 'columbarium' ? (
                        <>
                          <div><span>Floor</span><strong>{assignConfirmData.slotToAssign.floor}</strong></div>
                          <div><span>Column</span><strong>{assignConfirmData.slotToAssign.col}</strong></div>
                          <div><span>Slot</span><strong>{Number(assignConfirmData.slotToAssign.slot_index || 1) === 2 ? 'B' : 'A'}</strong></div>
                        </>
                      ) : (
                        <div><span>Location</span><strong>{assignConfirmData.slotToAssign.location || 'Available plot'}</strong></div>
                      )}
                    </div>
                    <div className="assignment-target-occupant">Assigning to <strong>{assignConfirmData.app.deceased_name}</strong></div>
                  </div>
                  <div className="assignment-target-note">
                    Confirming will mark this selected location as occupied on the cemetery map and records.
                  </div>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                    <button className="btn btn-ghost" onClick={() => setIsAssignConfirmOpen(false)}>Cancel</button>
                    <button className="btn btn-primary" onClick={executeAutoAssign}>Confirm & Assign</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Documents Modal */}
          {isDocumentsModalOpen && selectedAppForDocs && <DocumentCompletenessReview
            key={selectedAppForDocs.id} application={selectedAppForDocs}
            showCauseOfDeath={isMayorRole}
            onReview={handleDocumentReview} onFinalize={handleCompleteDocumentReview}
            onDocumentUpdated={document => setSelectedAppForDocs(current => current?.id === selectedAppForDocs.id
              ? { ...current, documents: current.documents.map(item => item.id === document.id && item.file_version === document.file_version
                ? { ...item, cause_of_death: document.cause_of_death } : item) } : current)}
            onClose={() => { setIsDocumentsModalOpen(false); setSelectedAppForDocs(null); }}
          />}

          {/* Notify Modal */}
          {isNotifyModalOpen && selectedAppForNotify && (
            <div className="modal-overlay open" onClick={() => setIsNotifyModalOpen(false)}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title">Notify Applicant</div>
                  <button className="modal-close" onClick={() => setIsNotifyModalOpen(false)}>×</button>
                </div>
                <div className="modal-body">
                  <div style={{ padding: 12, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
                    Application: <strong>{selectedAppForNotify.application_id}</strong>
                    <br/>Recipient: {notifyRecipient}
                    <br/><small>Message is delivered in-app. A generic SMS notice is recorded; external SMS delivery is not configured.</small>
                  </div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>
                    Message to Applicant
                  </label>
                  <textarea
                    value={notifyMessage}
                    maxLength={1000}
                    disabled={notifyBusy}
                    onChange={(e) => setNotifyMessage(e.target.value)}
                    placeholder="Enter your message here (e.g., 'Please provide death certificate' or 'Additional information needed')"
                    style={{
                      width: '100%',
                      minHeight: '120px',
                      padding: 12,
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius)',
                      background: 'rgba(0,0,0,.1)',
                      color: 'var(--text-primary)',
                      font: 'inherit',
                      resize: 'vertical'
                    }}
                  />
                  <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
                    <button className="btn btn-ghost" onClick={() => setIsNotifyModalOpen(false)}>Cancel</button>
                    <button className="btn btn-primary" onClick={handleSendNotification} disabled={notifyBusy || !notifyMessage.trim()}>{notifyBusy ? 'Saving…' : 'Send Notification'}</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Schedule Interview Modal */}
          {isInterviewModalOpen && selectedAppForInterview && <ScheduleInterviewModal
            key={selectedAppForInterview.id} application={selectedAppForInterview}
            onSave={submitInterviewSchedule}
            onClose={() => { setIsInterviewModalOpen(false); setSelectedAppForInterview(null); }}
          />}

          {/* Columbarium Slot Modal */}
          {isSlotModalOpen && selectedSlotDetails && (
            <div className="modal-overlay open" onClick={() => { if (!nicheRecordBusy) setIsSlotModalOpen(false); }}>
              <div className="modal niche-detail-modal" role="dialog" aria-modal="true" aria-labelledby="niche-detail-title" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div><h2 className="modal-title" id="niche-detail-title">Niche Details</h2><p className="niche-detail-reference">{selectedSlotDetails.id}</p></div>
                  <button className="modal-close" type="button" aria-label="Close niche details" disabled={nicheRecordBusy} onClick={() => setIsSlotModalOpen(false)}>×</button>
                </div>
                <div className="modal-body niche-detail-body">
                  <div className="niche-detail-summary">
                    <div><span className="niche-detail-eyebrow">{selectedSlotDetails.cemeteryMap === 'new' ? 'New' : 'Old'} Cemetery</span>
                      <h3>{selectedSlotDetails.section}</h3>
                      <p>Floor {selectedSlotDetails.floor}<span aria-hidden="true"> · </span>Column {selectedSlotDetails.col}<span aria-hidden="true"> / </span>Slot {selectedSlotDetails.slot_index === 2 ? 'B' : 'A'}</p>
                    </div>
                    <span className={'niche-detail-badge ' + selectedSlotDetails.status}>{selectedSlotDetails.status === 'maintenance' ? 'Under maintenance' : inventoryStatusLabel(selectedSlotDetails.status)}</span>
                  </div>
                  {selectedSlotDetails.status === 'maintenance' && <div className="maintenance-location"><strong>{selectedSlotDetails.name || 'No occupant recorded'}</strong><p>Occupant changes are unavailable while repairs are in progress.</p></div>}
                  {selectedSlotDetails.burial_verification && <div className="maintenance-location"><strong>{selectedSlotDetails.name}</strong><p>{selectedSlotDetails.burial_verification === 'confirmed' ? 'Burial confirmed. Use Burial Records to review the actual date and verification history.' : selectedSlotDetails.burial_verification === 'reserved' ? 'Assigned and held for this occupant. Cemetery staff must confirm the actual burial.' : 'Existing occupancy needs verification. This slot remains unavailable.'}</p><button className="btn btn-primary" onClick={() => { setIsSlotModalOpen(false); setSelectedPanel('panel-burial-records'); }}>{isStaffRole ? 'Open burial confirmation' : 'View burial record'}</button>{selectedSlotDetails.burial_verification === 'confirmed' && <button className="btn btn-ghost" onClick={beginNicheTransfer}>Transfer occupant</button>}</div>}
                  {selectedSlotDetails.status === 'occupied' && !selectedSlotDetails.burial_verification && (
                    <>
                      <div style={{ marginBottom: 16 }}>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 4 }}>Occupant(s)</div>
                        {!isEditingSlotName ? (
                          <div>
                            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {(selectedSlotDetails.name || '').split(',').map((n, i) => (
                                <div key={i} style={{ padding: '8px 0' }}><strong>{memorialLabel({ name: n }).name}</strong><div style={{ fontSize: 12, fontWeight: 400, marginTop: 4 }}>{memorialLabel({ name: n }).deathDate ? `Died ${memorialLabel({ name: n }).deathDate}` : 'Date of death not recorded'}</div></div>
                              ))}
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                              <button className="btn btn-xs btn-ghost" onClick={() => { setIsEditingSlotName(true); setEditSlotName(selectedSlotDetails.name); }} style={{ padding: '4px 8px', fontSize: 11 }}>Edit Names</button>
                              <button className="btn btn-xs btn-primary" onClick={() => { setIsManualAssignOpen(true); setManualAssignFirstName(''); setManualAssignLastName(''); setManualAssignMI(''); setManualAssignSuffix(''); setManualAssignDOB(''); setManualAssignDOD(''); }} style={{ padding: '4px 8px', fontSize: 11 }}>+ Add Another Occupant</button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                            <input
                              type="text"
                              style={{ flex: 1, padding: '6px 10px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              value={editSlotName}
                              maxLength={255}
                              onChange={(e) => setEditSlotName(e.target.value)}
                              placeholder="Separate names with commas"
                            />
                            <button className="btn btn-xs btn-primary" disabled={nicheRecordBusy} onClick={handleSaveSlotName}>Save</button>
                            <button className="btn btn-xs btn-ghost" disabled={nicheRecordBusy} onClick={() => setIsEditingSlotName(false)}>Cancel</button>
                          </div>
                        )}

                        {isManualAssignOpen && !isEditingSlotName && (
                          <div style={{ padding: 16, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', marginTop: 12 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Add Another Occupant</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 8 }}>
                              <input
                                type="text"
                                placeholder="First Name"
                                value={manualAssignFirstName}
                                onChange={(e) => setManualAssignFirstName(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                              <input
                                type="text"
                                placeholder="Last Name"
                                value={manualAssignLastName}
                                onChange={(e) => setManualAssignLastName(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
                              <input
                                type="text"
                                placeholder="M.I. (Optional)"
                                value={manualAssignMI}
                                onChange={(e) => setManualAssignMI(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                              <input
                                type="text"
                                placeholder="Suffix (Optional)"
                                value={manualAssignSuffix}
                                onChange={(e) => setManualAssignSuffix(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 12 }}>
                              <div>
                                <label style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Date of Birth (Optional)</label>
                              <CustomDatePicker value={manualAssignDOB} onChange={(e) => setManualAssignDOB(e.target.value)} placeholder="Date of Birth" maxDate="today" />
                              </div>
                              <div>
                                <label style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Date of Death</label>
                              <CustomDatePicker value={manualAssignDOD} onChange={(e) => setManualAssignDOD(e.target.value)} placeholder="Date of Death" maxDate="today" />
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                              <button className="btn btn-ghost btn-sm" onClick={() => setIsManualAssignOpen(false)}>Cancel</button>
                              <button className="btn btn-primary btn-sm" disabled={nicheRecordBusy} onClick={handleSaveManualOccupant}>Save Record</button>
                            </div>
                          </div>
                        )}
                      </div>
                      
                      {(isStaffRole || isPlanningRole || isMayorRole) && (
                        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Transfer to Another Apartment Niche</div>
                          <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-secondary)' }}>
                            Open the Apartment Niches layout, then click an available niche to move all occupants there.
                          </p>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isTransferringNiche}
                            onClick={beginNicheTransfer}
                          >Choose Destination in Apartment Niches</button>
                        </div>
                      )}

                      <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Archive / Remove Record</div>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12 }}>
                          This archives the entire niche record and clears the slot. All occupants will be removed from this niche. To remove just one person, use the "Edit Names" button above.
                        </p>
                        <textarea
                          value={transferNote}
                          maxLength={500}
                          onChange={(e) => setTransferNote(e.target.value)}
                          placeholder="Optional reason or reference for archiving this record"
                          style={{ width: '100%', minHeight: '80px', padding: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'rgba(0,0,0,.1)', color: 'var(--text-primary)', font: 'inherit', resize: 'vertical', marginBottom: 16 }}
                        />
                        <button
                          className="btn btn-primary"
                          style={{ width: '100%', background: 'var(--red)', borderColor: 'var(--red)' }}
                          disabled={nicheRecordBusy}
                          onClick={handleArchiveNiche}
                        >Archive All Occupants and Clear Slot</button>
                      </div>
                    </>
                  )}
                  {selectedSlotDetails.status === 'available' && !selectedSlotDetails.burial_verification && (
                    <>
                      {!isManualAssignOpen ? (
                        <div className="niche-detail-empty">
                          <div className="niche-detail-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 12h6m-3-3v6"/></svg></div><strong>No occupant assigned</strong><p>This niche is available for a burial record.</p>
                          <button className="btn btn-primary btn-sm" onClick={() => { setIsManualAssignOpen(true); setManualAssignFirstName(''); setManualAssignLastName(''); setManualAssignMI(''); setManualAssignSuffix(''); setManualAssignDOB(''); setManualAssignDOD(''); }}>Assign Record</button>
                        </div>
                      ) : (
                        <div style={{ padding: 16, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', marginTop: 12 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Manual Assignment</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 8 }}>
                              <input
                                type="text"
                                placeholder="First Name"
                                value={manualAssignFirstName}
                                onChange={(e) => setManualAssignFirstName(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                              <input
                                type="text"
                                placeholder="Last Name"
                                value={manualAssignLastName}
                                onChange={(e) => setManualAssignLastName(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
                              <input
                                type="text"
                                placeholder="M.I. (Optional)"
                                value={manualAssignMI}
                                onChange={(e) => setManualAssignMI(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                              <input
                                type="text"
                                placeholder="Suffix (Optional)"
                                value={manualAssignSuffix}
                                onChange={(e) => setManualAssignSuffix(e.target.value)}
                                style={{ width: '100%', padding: '8px 12px', background: 'rgba(0,0,0,.1)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                              />
                            </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 12 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Date of Birth (Optional)</label>
                              <CustomDatePicker value={manualAssignDOB} onChange={(e) => setManualAssignDOB(e.target.value)} placeholder="Date of Birth" maxDate="today" />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Date of Death</label>
                              <CustomDatePicker value={manualAssignDOD} onChange={(e) => setManualAssignDOD(e.target.value)} placeholder="Date of Death" maxDate="today" />
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => setIsManualAssignOpen(false)}>Cancel</button>
                            <button className="btn btn-primary btn-sm" disabled={nicheRecordBusy} onClick={handleSaveManualOccupant}>Save Record</button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
                {isStaffRole && <footer className="niche-detail-footer">
                  <button type="button" className="btn btn-ghost" onClick={() => {
                    setStaffMapSearchTarget({ ...selectedSlotDetails, kind: 'niche' });
                    setActiveAdminCemetery(selectedSlotDetails.cemeteryMap);
                    setStaffMapSectionFilter('all'); setStaffMapStatusFilter('all');
                    setIsSlotModalOpen(false);
                    setSelectedPanel('panel-admin-map');
                  }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>View on Map</button>
                  {isStaffRole && selectedPanel === 'panel-columbarium' && <div className="niche-detail-maintenance"><button type="button" className="btn btn-ghost" disabled={maintenance.loading || Boolean(maintenance.error)} onClick={() => {
                    const existing = maintenance.rows.find(item => item.niche_id === selectedSlotDetails.id && activeMaintenance(item));
                    setIsSlotModalOpen(false);
                    if (existing) { openMaintenance(existing); return; }
                    setMaintenanceTarget({ niche_id: selectedSlotDetails.id, cemetery_code: selectedSlotDetails.cemeteryMap, section_name: selectedSlotDetails.section, floor: selectedSlotDetails.floor, column: selectedSlotDetails.col, slot_index: selectedSlotDetails.slot_index });
                  }}>{maintenanceNicheIds.has(selectedSlotDetails.id) ? 'View Maintenance Request' : 'Report Maintenance'}</button></div>}
                </footer>}
              </div>
            </div>
          )}

          {isAuditLogsModalOpen && <OfficeAuditLogs key={appRole + ':' + accountId} office={appRole} onClose={() => setIsAuditLogsModalOpen(false)} />}

          {/* Report Modal */}
          {isReportModalOpen && (
            <div className="modal-overlay open" onClick={() => setIsReportModalOpen(false)}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title">Create New Report</div>
                  <button className="modal-close" onClick={() => setIsReportModalOpen(false)}>×</button>
                </div>
                <div className="modal-body">
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Report Title</label>
                    <input 
                      type="text" 
                      value={newReport.title}
                      onChange={e => setNewReport({...newReport, title: e.target.value})}
                  placeholder="e.g., Monthly Analytics Report - June 2026"
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    />
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 8 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>Analytics Data & Insights</label>
                  <button className="btn btn-xs btn-ghost" onClick={autoFillReport} style={{ fontSize: 10, padding: '2px 8px' }}>Run Analytics Engine</button>
                    </div>
                    <textarea
                      value={newReport.content}
                      onChange={e => setNewReport({...newReport, content: e.target.value})}
                  placeholder="Click 'Run Analytics Engine' to generate metrics..."
                      style={{ width: '100%', minHeight: '150px', padding: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'rgba(0,0,0,.1)', color: 'var(--text-primary)', font: 'inherit', resize: 'vertical' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                    <button className="btn btn-ghost" onClick={() => setIsReportModalOpen(false)}>Cancel</button>
                    <button className="btn btn-primary" onClick={() => {
                      if(!newReport.title.trim() || !newReport.content.trim()) {
                        showToast("Please fill in both title and content.", "error");
                        return;
                      }
                      const report = {
                        id: 'REP-' + Date.now().toString().slice(-6),
                        date: new Date().toLocaleDateString(),
                        author: currentRoleInfo?.name || 'Cemetery Admin',
                        title: newReport.title,
                        content: newReport.content,
                        status: 'pending'
                      };
                      setReports([report, ...reports]);
                      setNewReport({ title: '', content: '' });
                      setIsReportModalOpen(false);
                      showToast("Report successfully submitted to the Mayor's Office.");
                    }}>Submit to Mayor</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {isPlanningRole && plotManagerTarget && <CPDOPlotManager
            target={plotManagerTarget}
            onStackChanged={slots => {
              const stack = slots[0];
              setColumbariumSlots(current => [...current.filter(slot => !(slot.section === stack.section && slot.cemeteryMap === stack.cemetery_map && Number(slot.col) === Number(stack.col))), ...processSlots(slots)]);
            }}
            sectionsByCemetery={planningSectionsByCemetery}
            onClose={() => setPlotManagerTarget(null)}
            onInventoryLoaded={(plots, niches, sections) => { setGroundPlots(plots); setColumbariumSlots(processSlots(niches)); setCemeterySections(sections); }}
            onSaved={async (kind, record) => {
              if (kind === 'ground') setGroundPlots(current => current.map(plot => plot.id === record.id ? record : plot));
              else setColumbariumSlots(current => current.map(slot => slot.id === record.id ? processSlots([record])[0] : slot));
              try {
                const [sections, summary] = await Promise.all([fetchCemeterySections(), fetchBurialPlotSummary()]);
                setCemeterySections(Array.isArray(sections?.features) ? sections.features : []);
                setGroundPlotSummary(summary);
              } catch (err) { throw new Error(`Unit saved, but the section summary could not refresh: ${err.message}`); }
            }}
          />}

          <div className={`panel ${selectedPanel === 'panel-graves' ? 'active' : ''}`} id="panel-graves">
            {isPlanningRole ? <DeferredPanelContent active={selectedPanel === 'panel-graves'}><CPDOPlotRecords
              active={active && selectedPanel === 'panel-graves'}
              inventoryRows={cpdoInventoryRows} zones={zonesSidebarSections}
              ready={inventoryLoadReady.plots && inventoryLoadReady.niches}
              cemetery={activePlanningCemetery} onCemeteryChange={setActivePlanningCemetery}
              error={plotDataError || cemeterySectionsError}
              onManage={row => setPlotManagerTarget(row.kind === 'stack'
                ? { cemetery: row.cemeteryCode, kind: 'niche', section: row.sectionName, column: row.col }
                : { cemetery: row.cemeteryCode, kind: row.kind, id: row.id })}
              onRefresh={refreshActiveInventory}
              onViewMap={row => {
                setPlotSectionFilter(row.sectionName); setPlotStatusFilter('all'); setSelectedPanel('panel-planning');
                schedulePassiveTimeout(() => {
                  const feature = row.kind === 'ground' ? buildSavedSectionPlotFeatures(cemeterySections, groundPlots).features.find(item => String(item.properties.id) === String(row.id)) : null;
                  const center = feature?.properties?.rendered_center || (row.kind === 'ground' && row.latitude != null && row.longitude != null ? [row.latitude, row.longitude] : null);
                  if (center) safeFlyToMap(planningMapRef.current, center, 21);
                  else {
                    const zone = zonesSidebarSections.find(item => normalizeSectionName(item.properties?.name) === normalizeSectionName(row.sectionName));
                    if (zone?.geometry?.coordinates?.length) planningMapRef.current?.fitBounds(L.geoJSON(zone).getBounds(), { padding: [40, 40] });
                    else showToast('This section has no saved map boundary. Its inventory record is available under Manage.', 'error');
                  }
                  revealZoneInSidebar(row.sectionName);
                }, 300);
              }}
            /></DeferredPanelContent> : <>
            <div className="scroll-panel">
              <div className="page-hdr">
                <div>
                  <div className="page-title">Plot Records</div>
                <div className="page-sub">City Planning — Ground grave plot distribution and records</div>
                </div>
                <div className="page-actions">
                  <button className="btn btn-ghost" style={{ border: '1px solid var(--border)' }} onClick={handleExportMasterCSV}>📥 Export CSV</button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 16, gridAutoRows: 'min-content', marginBottom: 32 }}>
                <div style={{ padding: '16px', background: 'rgba(22,135,201,.08)', border: '1px solid rgba(22,135,201,.2)', borderRadius: 'var(--radius-lg)' }}> 
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>Total Grave Plots</div>
                <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>{isPlanningRole ? activeGroundPlotSummary.total : lucenaGraveData.length}</div>
                <div style={{ fontSize: 12, color: 'var(--accent)' }}>Database ground plot records</div>
                </div>
                <div style={{ padding: '16px', background: 'rgba(16,185,129,.08)', border: '1px solid rgba(16,185,129,.2)', borderRadius: 'var(--radius-lg)' }}> 
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>Available</div>
                <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--emerald)', marginBottom: 4 }}>{isPlanningRole ? activeGroundPlotSummary.available : availableGraveCount}</div>
                  <div style={{ fontSize: 12, color: 'var(--emerald)' }}>Ready for zoning</div>
                </div>
                <div style={{ padding: '16px', background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 'var(--radius-lg)' }}> 
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>Interred Graves</div>
                <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--red)', marginBottom: 4 }}>{isPlanningRole ? activeGroundPlotSummary.occupied : occupiedGraveCount}</div>
                  <div style={{ fontSize: 12, color: 'var(--red)' }}>Assigned plots</div>
                </div>
                <div style={{ padding: '16px', background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.2)', borderRadius: 'var(--radius-lg)' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>Occupancy Rate</div>
                <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--amber)', marginBottom: 4 }}>{isPlanningRole && activeGroundPlotSummary.total > 0 ? Math.round((activeGroundPlotSummary.occupied / activeGroundPlotSummary.total) * 100) : (!isPlanningRole && lucenaGraveData.length > 0 ? Math.round((occupiedGraveCount / lucenaGraveData.length) * 100) : 0)}%</div>
                  <div style={{ fontSize: 12, color: 'var(--amber)' }}>Capacity usage</div>
                </div>
              </div>

              <div style={{ marginBottom: 20, display: 'flex', gap: 12, alignItems: 'center' }}>
                <input 
                  type="text" 
                  placeholder="Search by Plot ID or Occupant Name…" 
                  style={{ flex: 1, padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }} 
                  value={recordSearch}
                  onChange={(e) => { setRecordSearch(e.target.value); setGravePage(1); }}
                />
                {isPlanningRole && <>
                  <select className="admin-select" value={activePlanningCemetery} onChange={(e) => { setActivePlanningCemetery(e.target.value); setPlotSectionFilter('all'); setGravePage(1); }}>
                    {cemeteries.map(cemetery => <option key={cemetery.id} value={cemetery.code}>{cemetery.name}</option>)}
                    {cemeteries.length === 0 && <><option value="old">Lucena Old Public Cemetery</option><option value="new">Lucena New Public Cemetery</option></>}
                  </select>
                  <select className="admin-select" value={plotSectionFilter} onChange={(e) => { setPlotSectionFilter(e.target.value); setGravePage(1); }}>
                    <option value="all">All Sections</option>
                    {groundPlotSectionOptions.map(section => <option key={section} value={section}>{section}</option>)}
                  </select>
                  <select className="admin-select" value={plotStatusFilter} onChange={(e) => { setPlotStatusFilter(e.target.value); setGravePage(1); }}>
                    <option value="all">All Statuses</option><option value="available">Available</option><option value="occupied">Occupied</option><option value="maintenance">Maintenance</option>
                  </select>
                </>}
              </div>
              {plotDataError && isPlanningRole && <div style={{ marginBottom: 16, color: 'var(--red)', fontSize: 12 }}>{plotDataError}</div>}
              
              <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-surface)', zIndex: 1 }}>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Plot ID</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{isPlanningRole ? 'Cemetery' : 'Occupant Name'}</th>
                    <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{isPlanningRole ? 'Section' : 'Location'}</th>
                    <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{isPlanningRole ? 'Description' : 'Dates'}</th>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Status</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody> 
                  {paginatedGraveRecords.length > 0 ? paginatedGraveRecords.map((grave) => (
                    <tr key={grave.id || grave.grave_id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{grave.plot_id || grave.grave_id}</td>
                      <td style={{ padding: '14px', color: 'var(--text-secondary)' }}>{isPlanningRole ? (grave.cemetery_name || '—') : (grave.name || '—')}</td>
                      <td style={{ padding: '14px', color: 'var(--text-secondary)' }}>{isPlanningRole ? (grave.section_name || grave.section || '—') : (grave.location || '—')}</td>
                      <td style={{ padding: '14px', color: 'var(--text-secondary)' }}>{isPlanningRole ? (grave.location_description || '—') : (grave.dates || '—')}</td>
                        <td style={{ padding: '14px' }}>
                          <span style={{
                            fontSize: 11,
                            padding: '4px 8px',
                          background: grave.status === 'occupied' ? 'rgba(239,68,68,.2)' : grave.status === 'maintenance' ? 'rgba(245,158,11,.2)' : 'rgba(16,185,129,.2)',
                          color: grave.status === 'occupied' ? 'var(--red)' : grave.status === 'maintenance' ? 'var(--amber)' : 'var(--emerald)',
                            borderRadius: '4px',
                            fontWeight: 600
                          }}>
                          <span aria-hidden="true" style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: 'currentColor', marginRight: 5, verticalAlign: 'middle' }} />
                          {inventoryStatusLabel(grave.status)}
                          </span>
                        </td>
                        <td style={{ padding: '14px', textAlign: 'right' }}>
                         <button className="btn btn-xs btn-ghost" onClick={() => {
                           const targetPanel = isPlanningRole ? 'panel-planning' : 'panel-admin-map';
                           setSelectedPanel(targetPanel);
                            schedulePassiveTimeout(() => {
                              if (isPlanningRole) {
                                const renderedPlot = buildSavedSectionPlotFeatures(cemeterySections, groundPlots).features
                                  .find(feature => String(feature.properties.id) === String(grave.id));
                                const target = renderedPlot?.properties?.rendered_center || (grave.latitude != null && grave.longitude != null ? [grave.latitude, grave.longitude] : null);
                                if (target) safeFlyToMap(planningMapRef.current, target, 21);
                              }
                              if (isStaffRole) safeFlyToMap(adminMapRef.current, grave.latlng, 21);
                            }, 0);
                          }}>View on Map</button>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan="6" style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>No records found.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {totalGravePages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
                  <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Showing page {gravePage} of {totalGravePages}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-sm btn-ghost" disabled={gravePage === 1} onClick={() => setGravePage(p => p - 1)}>Previous</button>
                    <button className="btn btn-sm btn-primary" disabled={gravePage === totalGravePages} onClick={() => setGravePage(p => p + 1)}>Next Page</button>
                  </div>
                </div>
              )}
            </div>
            </>}
          </div>

          {isPlanningRole && (
          <div className={`panel ${selectedPanel === 'panel-planning' ? 'active' : ''}`} id="panel-planning" data-mobile-panel={mobilePlanningPanel || 'none'} data-map-ready={planningOverlaysReady && planningMapRenderState === 'ready' ? 'true' : 'false'}>
            <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
              <div id="planning-map" ref={planningMapContainer} style={{ width: '100%', height: '100%' }} />
              <nav className="cpdo-mobile-map-tools" aria-label="Planning map panels">
                {[['capacity', 'Capacity'], ['zones', 'Zones'], ['tools', 'Draw']].map(([key, label]) => <button type="button" key={key} aria-expanded={mobilePlanningPanel === key} onClick={() => {
                  setCollapsedPlanningPanels(current => ({ ...current, [key]: false }));
                  setMobilePlanningPanel(current => current === key ? null : key);
                }}>{mobilePlanningPanel === key ? 'Close ' : ''}{label}</button>)}
              </nav>
              {cemeterySectionsError && (
                <div className="map-fab planning-error-fab" style={{ maxWidth: 320, background: 'rgba(245,158,11,.12)', border: '1px solid rgba(245,158,11,.35)', color: 'var(--amber)', fontSize: 12, lineHeight: 1.5, boxShadow: '0 4px 15px rgba(0,0,0,0.1)' }}>
                  <div>{cemeterySectionsError}</div>
                  <button type="button" className="btn btn-xs btn-ghost" style={{ marginTop: 8 }} onClick={() => setPlanningReloadToken(value => value + 1)}>Retry loading map</button>
                </div>
              )}
              {(!planningOverlaysReady || planningMapRenderState !== 'ready') && <MapLoadingOverlay cemetery={activePlanningCemetery} error={cemeterySectionsError || (planningMapRenderState === 'error' ? 'The map layers could not be drawn. Please retry.' : '')} onRetry={() => setPlanningReloadToken(value => value + 1)} />}
              
              <div className="map-fab planning-capacity-fab" style={{ minWidth: collapsedPlanningPanels.capacity ? 0 : 260, background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 4px 15px rgba(0,0,0,0.1)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)', marginBottom: collapsedPlanningPanels.capacity ? 0 : 4 }}>Zoning & Capacity</div>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => togglePlanningPanel('capacity')} aria-label={`${collapsedPlanningPanels.capacity ? 'Expand' : 'Minimize'} Zoning and Capacity`} aria-expanded={!collapsedPlanningPanels.capacity}>{collapsedPlanningPanels.capacity ? '+' : '\u2212'}</button>
                </div>
                {!collapsedPlanningPanels.capacity && <>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 16 }}>Lucena City Public Cemetery</div>
                <div className="planning-map-legend" aria-label="Grave status colors">
                  {[
                    [PLANNING_PLOT_COLORS.available, 'Available'],
                    [PLANNING_PLOT_COLORS.occupied, 'Occupied'],
                    [PLANNING_PLOT_COLORS.maintenance, 'Maintenance'],
                    [UNKNOWN_PLOT_COLOR, 'Unlinked'],
                  ].map(([color, label]) => (
                    <span key={label} title={label === 'Unlinked' ? 'Map position without a linked status record' : label}>
                      <i style={{ background: color }} aria-hidden="true" />{label}
                    </span>
                  ))}
                </div>
                <div style={{ display: 'grid', gap: 12 }}>
                   <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                         <span style={{ color: 'var(--text-secondary)' }}>Stack positions</span>
                         <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{planningStacks.length.toLocaleString()}</span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Vertical columns containing the niches below</div>
                   </div>
                   <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                         <span style={{ color: 'var(--text-secondary)' }}>Occupied / total niches</span>
                         <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{planningNicheCounts.occupied.toLocaleString()} / {planningNicheCounts.total.toLocaleString()}</span>
                      </div>
                      <div style={{ width: '100%', height: 6, background: 'rgba(255,255,255,.05)', borderRadius: 3, overflow: 'hidden' }}>
                         <div style={{ height: '100%', background: 'var(--amber)', width: `${planningNicheCounts.total > 0 ? (planningNicheCounts.occupied/planningNicheCounts.total)*100 : 0}%` }} />
                      </div>
                   </div>
                </div>
                </>}
              </div>
              <CPDOMapControls cemetery={activePlanningCemetery} basemapTargetRef={planningBasemapTarget}
                visible={active && selectedPanel === 'panel-planning' && planningOverlaysReady && planningMapRenderState === 'ready'}
                locked={isDrawingMode || isDrawingPathway || isSectionMethodOpen || isSavingSection || isSavingPathway || isNewSectionModalOpen || isCoordinateModalOpen || isPathwayModalOpen}
                onCemeteryChange={cemetery => {
                  if (isDrawingMode || isDrawingPathway || isSectionMethodOpen || isSavingSection || isSavingPathway || isNewSectionModalOpen || isCoordinateModalOpen || isPathwayModalOpen) return;
                  setActivePlanningCemetery(cemetery);
                }}
                onOverview={() => focusPlanningOverview(planningMapRef.current)}
              />
              <div className="map-fab planning-draw-fab" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 4px 15px rgba(0,0,0,.14)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: collapsedPlanningPanels.tools ? 0 : 8 }}>
                  <strong style={{ fontSize: 12 }}>Drawing Tools</strong>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => togglePlanningPanel('tools')} aria-label={`${collapsedPlanningPanels.tools ? 'Expand' : 'Minimize'} Drawing Tools`} aria-expanded={!collapsedPlanningPanels.tools}>{collapsedPlanningPanels.tools ? '+' : '\u2212'}</button>
                </div>
                {!collapsedPlanningPanels.tools && <>
                {isSectionMethodOpen ? (
                  <>
                    <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 700 }}>Choose how to draw the section</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <button className="btn btn-primary" onClick={() => selectSectionMethod('map')}>Draw on Map</button>
                      <button className="btn btn-ghost" onClick={() => selectSectionMethod('coordinates')}>Enter Coordinates</button>
                      <button className="btn btn-ghost" onClick={() => setIsSectionMethodOpen(false)}>Cancel</button>
                    </div>
                  </>
                ) : isDrawingMode ? (
                  <>
                    <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 700 }}>{drawPointCount} point{drawPointCount === 1 ? '' : 's'} added</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <button className="btn btn-ghost" onClick={undoSectionPoint} disabled={drawPointCount === 0}>Undo Point</button>
                      <button className="btn btn-primary" onClick={finishSectionDrawing} disabled={drawPointCount < 3}>Finish Section</button>
                      <button className="btn btn-ghost" onClick={cancelSectionDrawing}>Cancel</button>
                    </div>
                    <div style={{ maxWidth: 300, marginTop: 7, fontSize: 10, color: 'var(--text-muted)' }}>Click as many boundary points as needed, then press Finish Section.</div>
                  </>
                ) : isDrawingPathway ? (
                  <>
                    <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 700 }}>{pathwayPointCount} point{pathwayPointCount === 1 ? '' : 's'} added</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <button className="btn btn-ghost" onClick={undoPathwayPoint} disabled={pathwayPointCount === 0}>Undo Point</button>
                      <button className="btn btn-primary" onClick={finishPathwayDrawing} disabled={pathwayPointCount < 2}>Finish Pathway</button>
                      <button className="btn btn-ghost" onClick={cancelPathwayDrawing}>Cancel</button>
                    </div>
                    <div style={{ maxWidth: 300, marginTop: 7, fontSize: 10, color: 'var(--text-muted)' }}>Click along the route in order. At least two points are required.</div>
                  </>
                ) : (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" onClick={chooseSectionMethod}>+ Draw Section</button>
                    <button className="btn btn-ghost" onClick={activatePathwayDrawing}>+ Draw Pathway</button>
                  </div>
                )}
                {!isSectionMethodOpen && !isDrawingMode && !isDrawingPathway && <div style={{ maxWidth: 260, marginTop: 6, fontSize: 10, color: 'var(--text-muted)' }}>Targets the selected {activePlanningCemetery === 'new' ? 'New' : 'Old'} Cemetery.</div>}
                </>}
              </div>
              <PlanningZonesPanel ref={planningBrowserRef} cemetery={activePlanningCemetery}
                sections={zonesSidebarSections} pathways={pathwaysSidebarItems}
                capacities={planningSectionCounts} normalize={normalizeSectionName}
                collapsed={collapsedPlanningPanels.zones} onCollapse={() => togglePlanningPanel('zones')}
                drawing={isDrawingMode || isDrawingPathway} onNewSection={chooseSectionMethod} onNewPathway={activatePathwayDrawing}
                mapSection={plotSectionFilter} mapStatus={plotStatusFilter} onMapSection={setPlotSectionFilter} onMapStatus={setPlotStatusFilter}
                onClearMapFilters={() => { setPlotSectionFilter('all'); setPlotStatusFilter('all'); focusPlanningOverview(planningMapRef.current); }}
                onViewSection={zone => {
                  setPlotSectionFilter(zone.properties.name);
                  const map = planningMapRef.current;
                  if (map && zone.geometry?.coordinates?.length) {
                    map.stop();
                    map.fitBounds(L.geoJSON(zone).getBounds(), { padding: [30, 30] });
                  }
                }}
                onEditSection={zone => zone.isLegacySidebar ? openLegacyZoneModal(zone.properties.name, activePlanningCemetery) : openEditZoneModal(zone)}
                onManageNiches={zone => setPlotManagerTarget({ cemetery: activePlanningCemetery, section: zone.properties.name, kind: 'niche' })}
                onArchiveSection={archiveZone}
                onViewPathway={pathway => { if (pathway.geometry?.coordinates?.length) planningMapRef.current?.fitBounds(L.geoJSON(pathway).getBounds(), { padding: [40, 40] }); }}
                onEditPathway={openEditPathwayModal} onArchivePathway={archivePathway}
                onManageAll={() => setPlotManagerTarget({ cemetery: activePlanningCemetery, kind: 'niche' })}
              />
            </div>
          </div>
          )}
          <div className={`panel admin-settings-page ${isPlanningRole ? 'cpdo-settings-page' : ''} ${selectedPanel === 'panel-settings' ? 'active' : ''}`} id="panel-settings">
            <div className="scroll-panel">
              <div className="page-hdr"><div><div className="page-title">Settings</div><div className="page-sub">{role === 'staff' ? 'Account and personal preferences' : 'System preferences and controls'}</div></div></div>
              {role === 'staff' ? (selectedPanel === 'panel-settings' && <UserSettings accountId={accountId} onAccountUpdate={onAccountUpdate} appearance={appearance} onLogout={onLogout} onShowAuditLogs={() => setIsAuditLogsModalOpen(true)} screenId="screen-app" />) : <div className="admin-settings-content">
                {selectedPanel === 'panel-settings' && account && (
                  <section className="admin-settings-card office-recovery-email" aria-labelledby="office-recovery-email">
                    <div className="admin-settings-card-heading"><div><h2 id="office-recovery-email">Account recovery</h2><p>{account.email || 'Add an email address to your account to set up recovery.'}</p></div></div>
                    {account.email && <EmailVerificationPanel key={`${account.id}:${account.email}`} profile={account}
                      recoveryOnly onVerified={onAccountUpdate}
                      onStateChange={email_verification => onAccountUpdate({ id: account.id, email_verification })} />}
                  </section>
                )}
                <section className="admin-settings-card" aria-labelledby="office-settings-cemetery">
                  <div className="admin-settings-card-heading"><div><h2 id="office-settings-cemetery">Cemetery Information</h2><p>Manage the office name and cemetery location.</p></div></div>
                  <div className="admin-settings-fields">
                    <label className="admin-settings-field"><span>Cemetery Name</span><input type="text" defaultValue="City Cemetery Management Office" /></label>
                    <label className="admin-settings-field"><span>Location</span><input type="text" defaultValue="14.4793, 120.8978" /></label>
                  </div>
                </section>
                <section className="admin-settings-card" aria-labelledby="office-settings-notifications">
                  <div className="admin-settings-card-heading"><div><h2 id="office-settings-notifications">Notifications</h2><p>Choose which office updates to receive.</p></div></div>
                  <div className="admin-settings-rows">
                    <label className="admin-settings-row"><span><strong>Email notifications</strong><small>Receive office updates through email.</small></span><input type="checkbox" defaultChecked /></label>
                    <label className="admin-settings-row"><span><strong>Application alerts</strong><small>Stay informed about burial application activity.</small></span><input type="checkbox" defaultChecked /></label>
                    <label className="admin-settings-row"><span><strong>System alerts</strong><small>Receive important system notices.</small></span><input type="checkbox" defaultChecked /></label>
                  </div>
                </section>
                <section className="admin-settings-card" aria-labelledby="office-settings-accessibility">
                  <div className="admin-settings-card-heading"><div><h2 id="office-settings-accessibility">Accessibility</h2><p>Adjust text size for easier reading.</p></div></div>
                  <div className="admin-settings-rows">
                    <label className="admin-settings-row"><span><strong>Standard</strong><small>Bata / Default</small></span><input type="radio" name="admin-font-size" checked={uiScale === 'standard'} onChange={() => setUiScale('standard')} /></label>
                    <label className="admin-settings-row"><span><strong>Medium</strong><small>Adult</small></span><input type="radio" name="admin-font-size" checked={uiScale === 'medium'} onChange={() => setUiScale('medium')} /></label>
                    <label className="admin-settings-row"><span><strong>Large</strong><small>Matanda / Elderly</small></span><input type="radio" name="admin-font-size" checked={uiScale === 'large'} onChange={() => setUiScale('large')} /></label>
                  </div>
                </section>
                <section className="admin-settings-card" aria-labelledby="office-settings-appearance">
                  <div className="admin-settings-card-heading"><div><h2 id="office-settings-appearance">Appearance</h2><p>Set how GraveTrak looks and behaves on this device.</p></div></div>
                  <div className="admin-settings-rows">
                    <label className="admin-settings-row"><span><strong>High Contrast / Color Blind Mode</strong><small>Increase contrast for interface elements.</small></span><input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} /></label>
                    <label className="admin-settings-row"><span><strong>Dark mode</strong><small>Use the dark appearance.</small></span><input type="checkbox" defaultChecked /></label>
                    <label className="admin-settings-row"><span><strong>Show map tooltips</strong><small>Display additional information on the map.</small></span><input type="checkbox" defaultChecked /></label>
                    <label className="admin-settings-row"><span><strong>Offline cache</strong><small>Keep selected data available on this device.</small></span><input type="checkbox" /></label>
                  </div>
                </section>
                <section className="admin-settings-card" aria-labelledby="office-settings-access">
                  <div className="admin-settings-card-heading"><div><h2 id="office-settings-access">Access Control</h2><p>Manage administrative tools and local system data.</p></div></div>
                  <div className="admin-settings-actions-list">
                    {isMayorRole && <button className="btn btn-ghost" onClick={() => showToast('Manage user roles opening...', 'info')}>Manage user roles</button>}
                    <button className="btn btn-ghost" onClick={() => showToast('API keys management opening...', 'info')}>API keys</button>
                    <button className="btn btn-ghost" onClick={() => setIsAuditLogsModalOpen(true)}>Audit logs</button>
                    <button className="btn btn-ghost admin-settings-export" onClick={handleExportMasterCSV}>Export Master System Data (CSV)</button>
                    <button className="btn btn-ghost admin-settings-reset" onClick={() => {
                      showConfirm('Reset System Data', 'Are you sure you want to clear all locally saved Columbarium and Auto-Assign data? This will reset the map to its clean state.', () => {
                        localStorage.removeItem('gravetrak_columbarium');
                        localStorage.removeItem('gravetrak_assigned_apps');
                        localStorage.removeItem('gravetrak_cleared_records');
                        localStorage.removeItem('gravetrak_cancelled_notifs');
                        localStorage.removeItem('gravetrak_archived_reports');
                        localStorage.removeItem('gravetrak_archived_cancelled_apps');
                        window.location.reload();
                      });
                    }}>Reset Local System Data</button>
                  </div>
                </section>
                <div className="admin-settings-save-actions"><button className="btn btn-primary" onClick={() => showToast('Settings saved.')}>Save Changes</button><button className="btn btn-ghost" onClick={() => showToast('Changes cancelled.', 'info')}>Cancel</button></div>
                <section className="admin-settings-card admin-settings-account" aria-labelledby="office-settings-account">
                  <div className="admin-settings-card-heading"><div><h2 id="office-settings-account">Account</h2><p>{isPlanningRole ? 'Sign out of the CPDO workspace on this device.' : 'Sign out of the Mayor’s Office on this device.'}</p></div></div>
                  <button className="btn btn-ghost admin-settings-logout" onClick={() => { showConfirm('Logout', 'Are you sure you want to sign out?', onLogout); }}>Logout / Sign Out</button>
                </section>
              </div>}
            </div>
          </div>
          {isCoordinateModalOpen && (
            <div className="modal-overlay open" onClick={() => setIsCoordinateModalOpen(false)}>
              <div className="modal" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title">Section by Coordinates</div>
                  <button className="modal-close" onClick={() => setIsCoordinateModalOpen(false)}>×</button>
                </div>
                <div className="modal-body">
                  <p style={{ marginTop: 0, fontSize: 12, color: 'var(--text-muted)' }}>Enter four corners in order around the boundary (clockwise or counterclockwise). Paste each Google Earth coordinate below; decimal latitude/longitude will fill automatically. Cemetery: {activePlanningCemetery === 'new' ? 'New' : 'Old'} Map.</p>
                  {sectionFormError && <p role="alert" className="cpdo-section-overlap-warning">{sectionFormError}</p>}
                  {sectionCorners.map((corner, index) => (
                    <div key={index} style={{ marginBottom: 14 }}>
                      <strong style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>Corner {index + 1}</strong>
                      <input type="text" aria-label={`Corner ${index + 1} Google Earth coordinates`} placeholder={'Paste: 13°56\'17.94"N 121°37\'15.08"E'} value={corner.pasted || ''} onChange={e => {
                        const pasted = e.target.value;
                        const parsed = parseGoogleEarthCoordinatePair(pasted);
                        setSectionCorners(current => current.map((item, i) => i === index ? { ...item, pasted, lat: parsed?.lat || '', lng: parsed?.lng || '' } : item));
                      }} style={{ width: '100%', padding: '9px 11px', marginBottom: 7, background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }} />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <input type="number" step="any" aria-label={`Corner ${index + 1} latitude`} placeholder="Latitude" value={corner.lat} onChange={e => setSectionCorners(current => current.map((item, i) => i === index ? { ...item, pasted: '', lat: e.target.value } : item))} style={{ width: '100%', padding: '9px 11px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }} />
                        <input type="number" step="any" aria-label={`Corner ${index + 1} longitude`} placeholder="Longitude" value={corner.lng} onChange={e => setSectionCorners(current => current.map((item, i) => i === index ? { ...item, pasted: '', lng: e.target.value } : item))} style={{ width: '100%', padding: '9px 11px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }} />
                      </div>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                    <button className="btn btn-ghost" onClick={() => setIsCoordinateModalOpen(false)}>Cancel</button>
                    <button className="btn btn-primary" onClick={previewCoordinateSection}>Draw & Continue</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* New Section Modal */}
          {isNewSectionModalOpen && (
            <div className="modal-overlay open cpdo-section-overlay" onClick={() => !isSavingSection && (editingZone ? setIsNewSectionModalOpen(false) : cancelSectionDrawing())}>
              <div className="modal cpdo-section-modal" role="dialog" aria-modal="true" aria-labelledby="cpdo-section-title" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title" id="cpdo-section-title">{editingZone?.layoutOnly ? `Manage Plots / Niches - ${newSectionData.name}` : editingZone ? 'Edit Zone' : 'New Cemetery Zone'}</div>
                  <button className="modal-close" aria-label="Close section form" disabled={isSavingSection} onClick={() => editingZone ? setIsNewSectionModalOpen(false) : cancelSectionDrawing()}>{'\u00D7'}</button>
                </div>
                <div className="modal-body">
                <div style={{ marginBottom: 16, padding: '10px 12px', background: 'rgba(22,135,201,.08)', border: '1px solid rgba(22,135,201,.2)', borderRadius: 'var(--radius)', fontSize: 12 }}><strong>Cemetery:</strong> {cemeteries.find(cemetery => cemetery.code === activePlanningCemetery)?.name || (activePlanningCemetery === 'new' ? 'Lucena New Public Cemetery' : 'Lucena Old Public Cemetery')}<br/><span style={{ color: 'var(--text-muted)' }}>The drawn section is locked to the currently selected map.</span></div>
                  {sectionFormError && <div role="alert" style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 'var(--radius)', color: 'var(--red)', background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.3)', fontSize: 12 }}>{sectionFormError}</div>}
                  <div hidden={editingZone?.layoutOnly}>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Zone Name</label>
                    <input
                      type="text"
                      value={newSectionData.name}
                      onChange={(e) => setNewSectionData({ ...newSectionData, name: e.target.value })}
                      maxLength={50}
                      placeholder="e.g., Section X, Expansion Area 1"
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    />
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Zone Code</label>
                    <input type="text" value={newSectionData.zone_code} onChange={(e) => { setNewSectionData({ ...newSectionData, zone_code: e.target.value }); setSectionFormError(''); }} placeholder="e.g., OLD-A" style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }} />
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Description</label>
                    <textarea value={newSectionData.description} onChange={(e) => setNewSectionData({ ...newSectionData, description: e.target.value })} rows="3" placeholder="Administrative description (optional)" style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none', resize: 'vertical' }} />
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Status</label>
                    <select
                      value={newSectionData.status}
                      onChange={(e) => setNewSectionData({ ...newSectionData, status: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', fontSize: 14, outline: 'none' }}
                    >
                      <option value="planned">Planned</option>
                      <option value="active">Active</option>
                      <option value="maintenance">Maintenance</option>
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, fontSize: 12, color: 'var(--text-primary)' }}><input type="checkbox" checked={newSectionData.is_active} onChange={(e) => setNewSectionData({ ...newSectionData, is_active: e.target.checked })} /> Active zoning area</label>
                  </div>
                  <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 800 }}>Plot & Niche Layout</div>
                  {editingZone?.layoutOnly && <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>Adjust rows/sides, columns, and levels to change this section's slot capacity. Review the layout preview before saving.</p>}
                  {editingZone && <div style={{ marginBottom: 12, padding: '9px 11px', background: editingZone.hasProtectedPlots ? 'rgba(245,158,11,.1)' : 'rgba(14,165,233,.08)', border: `1px solid ${editingZone.hasProtectedPlots ? 'rgba(245,158,11,.3)' : 'rgba(14,165,233,.25)'}`, borderRadius: 'var(--radius)', fontSize: 11 }}>
                    {editingZone.hasProtectedPlots ? 'This section contains occupied or assigned graves. You may change floors, description, status, and active state; boundary, rows, columns, and orientation are locked for record safety.' : 'You may resize the boundary and change the rows, columns, levels, or orientation.'}
                    <div style={{ marginTop: 8 }}><button type="button" className="btn btn-xs btn-ghost" disabled={editingZone.hasProtectedPlots || isSavingSection} onClick={redrawSectionBoundary}>Redraw Boundary</button></div>
                  </div>}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 10 }}>
                    <div><label htmlFor="section-layout-rows" style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>Rows / sides</label><select id="section-layout-rows" className="admin-select" disabled={editingZone?.hasProtectedPlots} value={newSectionData.rows} onChange={e => setNewSectionData({ ...newSectionData, rows: Number(e.target.value) })} style={{ width: '100%' }}><option value="1">1 row — Front only</option><option value="2">2 rows — Front and back</option></select></div>
                    <div><label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>Columns</label><input type="number" min="1" max="132" disabled={editingZone?.hasProtectedPlots} value={newSectionData.columns} onChange={e => setNewSectionData({ ...newSectionData, columns: e.target.value })} style={{ width: '100%', padding: '9px 11px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }}/></div>
                    <div><label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>Levels per column</label><input type="number" min="1" max="10" value={newSectionData.estimated_stack_height} onChange={e => setNewSectionData({ ...newSectionData, estimated_stack_height: e.target.value })} style={{ width: '100%', padding: '9px 11px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }}/></div>
                    <div><label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>Orientation</label><select className="admin-select" disabled={editingZone?.hasProtectedPlots} value={newSectionData.orientation} onChange={e => setNewSectionData({ ...newSectionData, orientation: e.target.value })} style={{ width: '100%' }}><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option></select></div>
                  </div>
                  <SectionLayoutPreview rows={newSectionData.rows} columns={newSectionData.columns} floors={newSectionData.estimated_stack_height} />
                </div>
                  <div className="cpdo-section-footer">
                    <button className="btn btn-ghost" disabled={isSavingSection} onClick={() => editingZone ? setIsNewSectionModalOpen(false) : cancelSectionDrawing()}>Cancel</button>
                    <button className="btn btn-primary" disabled={isSavingSection} onClick={handleSaveNewSection}>{isSavingSection ? 'Saving\u2026' : editingZone ? 'Save Changes' : 'Save Section'}</button>
                  </div>
              </div>
            </div>
          )}

          {/* Confirmed grave layout generation — never runs automatically when a section is created. */}
          {isPathwayModalOpen && (
            <div className="modal-overlay open" onClick={cancelPathwayDrawing}>
              <div className="modal" style={{ maxWidth: 500 }} onClick={e => e.stopPropagation()}>
                <div className="modal-header"><div className="modal-title">{editingPathway ? 'Manage Cemetery Pathway' : 'New Cemetery Pathway'}</div><button className="modal-close" onClick={cancelPathwayDrawing}>{'\u00D7'}</button></div>
                <div className="modal-body">
                  <div style={{ marginBottom: 16, padding: '10px 12px', background: 'rgba(14,165,233,.08)', border: '1px solid rgba(14,165,233,.25)', borderRadius: 'var(--radius)', fontSize: 12 }}><strong>Cemetery:</strong> {cemeteries.find(cemetery => cemetery.code === activePlanningCemetery)?.name}<br/><span style={{ color: 'var(--text-muted)' }}>The route will be saved and shown on cemetery maps.</span></div>
                  <div style={{ marginBottom: 14 }}><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Pathway Name</label><input value={newPathwayData.name} onChange={e => setNewPathwayData({ ...newPathwayData, name: e.target.value })} placeholder="e.g., Main Entrance Walkway" style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }}/></div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <div><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Type</label><select className="admin-select" value={newPathwayData.pathway_type} onChange={e => setNewPathwayData({ ...newPathwayData, pathway_type: e.target.value })} style={{ width: '100%' }}><option value="walkway">Walkway</option><option value="road">Road</option><option value="access">Access Path</option></select></div>
                    <div><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Width (meters)</label><input type="number" min="0.5" max="30" step="0.5" value={newPathwayData.width_meters} onChange={e => setNewPathwayData({ ...newPathwayData, width_meters: e.target.value })} style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }}/></div>
                  </div>
                  <div style={{ marginBottom: 16 }}><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Description</label><textarea rows="3" value={newPathwayData.description} onChange={e => setNewPathwayData({ ...newPathwayData, description: e.target.value })} placeholder="Optional notes" style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)', resize: 'vertical' }}/></div>
                  {editingPathway && <div style={{ marginBottom: 16, padding: '9px 11px', background: 'rgba(14,165,233,.08)', border: '1px solid rgba(14,165,233,.25)', borderRadius: 'var(--radius)', fontSize: 11 }}>To change where the pathway passes, redraw its route point by point.<div style={{ marginTop: 8 }}><button type="button" className="btn btn-xs btn-ghost" disabled={isSavingPathway} onClick={redrawPathway}>Redraw Route</button></div></div>}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="btn btn-ghost" disabled={isSavingPathway} onClick={cancelPathwayDrawing}>Cancel</button><button className="btn btn-primary" disabled={isSavingPathway} onClick={savePathway}>{isSavingPathway ? 'Saving\u2026' : editingPathway ? 'Save Changes' : 'Save Pathway'}</button></div>
                </div>
              </div>
            </div>
          )}

          {isGraveLayoutModalOpen && layoutZone && (
            <div className="modal-overlay open" onClick={() => !isGeneratingGraveLayout && setIsGraveLayoutModalOpen(false)}>
              <div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title">Manage Graves — {layoutZone.properties?.name}</div>
                  <button className="modal-close" disabled={isGeneratingGraveLayout} onClick={() => setIsGraveLayoutModalOpen(false)}>×</button>
                </div>
                <div className="modal-body">
                  <div style={{ padding: 12, marginBottom: 18, borderRadius: 'var(--radius)', border: '1px solid rgba(22,135,201,.25)', background: 'rgba(22,135,201,.08)', color: 'var(--text-secondary)', fontSize: 12, lineHeight: 1.5 }}>
                    {Number(layoutZone.properties?.total_plots || 0) > 0 ? 'Update the existing unused grave layout. Occupied or assigned layouts are protected from regeneration.' : 'Configure a grid preview inside the saved section polygon. Only grave center points inside the polygon will be saved.'} No burial application will be assigned.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                    <div><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Rows</label><input type="number" min="1" max="50" value={graveLayoutData.rows} onChange={e => setGraveLayoutData({ ...graveLayoutData, rows: e.target.value })} style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }} /></div>
                    <div><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Columns</label><input type="number" min="1" max="50" value={graveLayoutData.columns} onChange={e => setGraveLayoutData({ ...graveLayoutData, columns: e.target.value })} style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }} /></div>
                    <div><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Floors / Grave</label><input type="number" min="1" max="10" value={graveLayoutData.floors} onChange={e => setGraveLayoutData({ ...graveLayoutData, floors: e.target.value })} style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-primary)' }} /></div>
                    <div><label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 7 }}>Layout Direction</label><select className="admin-select" value={graveLayoutData.orientation} onChange={e => setGraveLayoutData({ ...graveLayoutData, orientation: e.target.value })} style={{ width: '100%' }}><option value="horizontal">Horizontal division</option><option value="vertical">Vertical division</option></select></div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 18 }}>
                    <div style={{ padding: 14, borderRadius: 'var(--radius)', background: 'rgba(255,255,255,.035)', border: '1px solid var(--border)' }}><div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 5 }}>Graves inside polygon</div><strong style={{ fontSize: 24, color: 'var(--emerald)' }}>{graveLayoutPreviewCount}</strong></div>
                    <div style={{ padding: 14, borderRadius: 'var(--radius)', background: 'rgba(255,255,255,.035)', border: '1px solid var(--border)' }}><div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 5 }}>Total floor capacity</div><strong style={{ fontSize: 24, color: 'var(--accent)' }}>{graveLayoutPreviewCount * (Number(graveLayoutData.floors) || 0)}</strong></div>
                  </div>
                  <div style={{ marginTop: 12, fontSize: 11, color: 'var(--text-muted)' }}>Individual grave IDs, coordinates, orientation, and available status will be persisted in the database.</div>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                    <button className="btn btn-ghost" disabled={isGeneratingGraveLayout} onClick={() => setIsGraveLayoutModalOpen(false)}>Cancel</button>
                    <button className="btn btn-primary" disabled={isGeneratingGraveLayout || graveLayoutPreviewCount < 1} onClick={handleGenerateGraveLayout}>{isGeneratingGraveLayout ? 'Saving…' : `${Number(layoutZone.properties?.total_plots || 0) > 0 ? 'Update' : 'Confirm'} ${graveLayoutPreviewCount} Graves`}</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* View Support Message Modal */}
          {viewSupportMsg && (
            <div className="modal-overlay open" style={{ zIndex: 100000 }} onClick={() => setViewSupportMsg(null)}>
              <div className="modal" style={{ maxWidth: '500px', width: '95%' }} onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>✉️ Contact Support</div>
                  <button className="modal-close" onClick={() => setViewSupportMsg(null)}>×</button>
                </div>
                <div className="modal-body">
                  <div style={{ padding: 16, background: 'rgba(255,255,255,.02)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', marginBottom: 16, fontSize: 13, color: 'var(--text-secondary)' }}>
                    <div style={{ marginBottom: 4 }}><strong>From:</strong> {viewSupportMsg.user}</div>
                    <div style={{ marginBottom: 4 }}><strong>Date:</strong> {viewSupportMsg.date}</div>
                    {viewSupportMsg.appId && <div><strong>Regarding:</strong> {viewSupportMsg.appId} - {viewSupportMsg.deceased}</div>}
                    {viewSupportMsg.currentLocation && <div style={{ marginTop: 4 }}><strong>Current Location:</strong> <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{viewSupportMsg.currentLocation}</span></div>}
                  </div>
                  <div style={{ padding: 16, background: 'rgba(0,0,0,.15)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', fontSize: 14, color: 'var(--text-primary)', whiteSpace: 'pre-line', lineHeight: 1.6, minHeight: '80px' }}>
                    {viewSupportMsg.message}
                  </div>
                  <div style={{ marginTop: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Reply to {viewSupportMsg.user}</label>
                    <textarea
                      value={replyMessage}
                      onChange={(e) => setReplyMessage(e.target.value)}
                      placeholder="Type your response here..."
                      style={{ width: '100%', minHeight: '100px', padding: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'rgba(0,0,0,.2)', color: 'var(--text-primary)', font: 'inherit', resize: 'vertical', outline: 'none' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                    <button className="btn btn-ghost" onClick={() => setViewSupportMsg(null)}>Close</button>
                    {viewSupportMsg.kind === 'transfer' && <p style={{ fontSize: 12 }}>Send the review outcome or next steps. To move an occupant, use the verified source/destination transfer in Niche Records.</p>}
                    <button className="btn btn-primary" disabled={replyBusy} onClick={async () => {
                      if (replyPending.current) return;
                      if (!replyMessage.trim()) return showToast('Please type a reply first.', 'error');
                      replyPending.current = true; setReplyBusy(true);
                      try {
                        await replyCitizenRequest(viewSupportMsg.id, replyMessage.trim());
                        requestInbox.refresh(); setViewSupportMsg(null); setReplyMessage('');
                        showToast('Reply saved for the citizen.', 'success');
                      } catch (error) { showToast(error.message, 'error'); }
                      finally { replyPending.current = false; setReplyBusy(false); }
                    }}>{replyBusy ? 'Sending…' : 'Send Reply & Close Request'}</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default LegacyAdminWorkspace;
