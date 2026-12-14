import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import { buildMasterExcelFromTemplate } from '../utils/excelTemplateExporter';
import { createDbChangeGate } from '../utils/webSignGate';
import { formatCargoNumber } from '../utils/cargoPdfGenerator';
import OneDriveSyncModal from './OneDriveSyncModal';
import ConfirmModal from './ConfirmModal';
import { useFadeModal } from '../utils/useFadeModal';
import { useSlidingIndicator } from '../utils/useSlidingIndicator';
import { DonutChart, BarList, ColumnsChart, KpiCard, FilterChip, fmtNum } from './dashboard/Charts';

function AnimatedNumber({ value = 0, suffix = '' }) {
  const num = Number(value) || 0;
  const [display, setDisplay] = useState(num);
  const prevRef = useRef(num);
  useEffect(() => {
    const from = prevRef.current;
    const to = num;
    prevRef.current = to;
    if (from === to) {
      setDisplay(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = 420;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [num]);
  return <>{display}{suffix}</>;
}

import {
  subscribeLiveExcelStatus,
  getLiveExcelState,
  syncAllDataToLinkedExcel,
  clearSavedFileHandle
} from '../utils/liveExcelSync';
import {
  LayoutDashboard,
  TrendingUp,
  CheckCircle2,
  Clock,
  XCircle,
  Wrench,
  Flame,
  Award,
  Calendar,
  Download,
  RotateCw,
  Database,
  FileSpreadsheet,
  Upload,
  ChevronDown,
  Cloud,
  GraduationCap,
  Package,
  FileText,
  Building2,
  Search,
  Filter,
  Users,
  Check,
  AlertTriangle,
  ArrowUpRight,
  Sparkles,
  PieChart,
  BarChart3,
  RefreshCw,
  ExternalLink,
  Eraser
} from 'lucide-react';

function formatExcelTime(val) {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') {
    const frac = val < 1 ? val : val - Math.floor(val);
    const totalMinutes = Math.round(frac * 24 * 60);
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  return String(val);
}

function formatExcelDate(val) {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && val > 20000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  }
  const s = String(val).trim();
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return s;
}

function findHeaderRow(rows, musts) {
  for (let r = 0; r < Math.min(rows.length, 12); r++) {
    const cells = (rows[r] || []).map(c => 
      String(c ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    );
    if (musts.every(m => cells.some(c => c.includes(m)))) {
      return { rowIndex: r, cells };
    }
  }
  return null;
}

function colOf(cells, names) {
  for (const n of names) {
    const normN = n.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let i = cells.findIndex(c => c === normN);
    if (i < 0) i = cells.findIndex(c => c.startsWith(normN));
    if (i < 0) i = cells.findIndex(c => c.includes(normN));
    if (i >= 0) return i;
  }
  return -1;
}

function cleanCell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  return (s.includes('#N/D') || s.includes('#N/A') || s.includes('#VALOR') || s.includes('#REF!')) ? '' : s;
}

const WEEK_DAYS = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'];
const WEEK_SHORT = {
  LUNES: 'LUN',
  MARTES: 'MAR',
  MIERCOLES: 'MIÉ',
  JUEVES: 'JUE',
  VIERNES: 'VIE',
  SABADO: 'SÁB',
  DOMINGO: 'DOM'
};
const MONTH_ABBR = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SET', 'OCT', 'NOV', 'DIC'];

function normalizeDayKey(value) {
  return String(value || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function dayKeyFromDate(fecha) {
  const raw = String(fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '';
  const date = new Date(`${raw}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const jsDay = date.getDay();
  return WEEK_DAYS[jsDay === 0 ? 6 : jsDay - 1];
}

function monthKeyFromDate(fecha) {
  const raw = String(fecha || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : '';
}

function monthLabel(key) {
  const match = String(key || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return String(key || '');
  const abbr = MONTH_ABBR[Number(match[2]) - 1] || match[2];
  return `${abbr} ${match[1].slice(2)}`;
}

function hasManualSignature(sheet) {
  if (!sheet) return false;
  if (sheet.firma_docente || sheet.firmaDocente || sheet.firma || sheet.firma_digital) return true;
  const status = String(sheet.estado_hoja || sheet.estado || '').toUpperCase();
  return status === 'FIRMADO' || status === 'FIRMADA';
}

function timeToMinutes(value) {
  const match = String(value || '').match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return 0;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0;
  return hours * 60 + minutes;
}

function reservationMinutes(start, end) {
  const from = timeToMinutes(start);
  let to = timeToMinutes(end);
  if (!from || !to) return 0;
  if (to <= from) to += 24 * 60;
  return Math.min(to - from, 12 * 60);
}

function shortTicketType(raw) {
  const value = String(raw || '').toUpperCase();
  if (value.includes('PC / PERIF') || value.includes('PC/PERIF')) return 'PC / Periféricos';
  if (value.includes('SOFTWARE')) return 'Software';
  if (value.includes('PROYECCIÓN') || value.includes('PROYECCION')) return 'Proyección';
  if (value.includes('PRESTAMO DE AMBIENTE') || value.includes('PRÉSTAMO DE AMBIENTE')) return 'Préstamo ambiente';
  if (value.includes('INFRAESTRUCTURA')) return 'Infraestructura';
  if (value.includes('WIFI') || value.includes('WI-FI')) return 'WiFi';
  if (value.includes('OBJETOS')) return 'Objetos reportados';
  if (value.includes('INTERNET')) return 'Internet';
  if (value.includes('EQUIPOS')) return 'Equipos';
  if (value.includes('REQUERIMIENTOS')) return 'Requerimientos';
  if (value.includes('PLATAFORMAS')) return 'Plataformas';
  if (value.includes('AULA HIBRIDA') || value.includes('AULA HÍBRIDA')) return 'Aula híbrida';
  if (value.includes('PROYECTOR')) return 'Proyector';
  if (value.includes('SONIDO') || value.includes('AUDIO')) return 'Audio';
  const clean = String(raw || 'Otros').trim();
  return clean.length > 18 ? `${clean.slice(0, 17)}…` : clean;
}

function motiveLabel(raw) {
  const value = String(raw || '').toUpperCase();
  if (value.includes('SIN ACCESOS')) return 'Sin accesos';
  if (value.includes('AUTENTICADOR')) return 'Autenticador';
  if (value.includes('SISTEMA')) return 'Sistema';
  if (value.includes('REEMPLAZO')) return 'Reemplazo';
  if (value.includes('NO FIGURA')) return 'No figura portal';
  if (value.includes('EXTRAORDINARIA')) return 'Extraordinaria';
  if (value.includes('RECUPERACI')) return 'Recuperación';
  if (value.includes('REGULAR')) return 'Clase regular';
  if (value.includes('PROYECTOR')) return 'Proyector';
  if (value.includes('INTERNET') || value.includes('WIFI') || value.includes('WI-FI')) return 'Conectividad';
  const clean = String(raw || 'Otros').trim();
  return clean.length > 16 ? `${clean.slice(0, 15)}…` : clean;
}

const MOTIVO_PALETTE = ['#8b5cf6', '#eab308', '#0ea5e9', '#10b981', '#f43f5e', '#94a3b8'];

export default function DashboardView() {
  const daysOfWeek = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
  const todayDefault = daysOfWeek[new Date().getDay()];

  const [selectedDia, setSelectedDia] = useState(todayDefault);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [liveExcel, setLiveExcel] = useState(() => getLiveExcelState());
  const [showOneDriveModal, setShowOneDriveModal] = useState(false);

  // Pestañas y Colecciones de Métricas por Apartado
  const [activeSectionTab, setActiveSectionTab] = useState('resumen');
  const DASH_TABS = ['resumen', 'attendance', 'tickets', 'manual-sheets', 'reservations'];
  const [sectionTransition, setSectionTransition] = useState(() => ({ tab: activeSectionTab, dir: 'initial' }));
  if (sectionTransition.tab !== activeSectionTab) {
    const prevIdx = DASH_TABS.indexOf(sectionTransition.tab);
    const nextIdx = DASH_TABS.indexOf(activeSectionTab);
    setSectionTransition({
      tab: activeSectionTab,
      dir: prevIdx !== -1 && nextIdx !== -1 && nextIdx < prevIdx ? 'prev' : 'next'
    });
  }
  const sectionAnimClass =
    sectionTransition.dir === 'prev'
      ? 'animate-slide-prev'
      : sectionTransition.dir === 'next'
        ? 'animate-slide-next'
        : 'animate-fade-in';

  const [attendanceData, setAttendanceData] = useState([]);
  const [ticketsData, setTicketsData] = useState([]);
  const [manualSheetsData, setManualSheetsData] = useState([]);
  const [reservationsData, setReservationsData] = useState([]);

  // Filtros interactivos para Control Docente
  const [docenteDiaFilter, setDocenteDiaFilter] = useState('TODOS');
  const [docenteStatusFilter, setDocenteStatusFilter] = useState('TODOS');
  const [docentePabellonFilter, setDocentePabellonFilter] = useState('TODOS');
  const [docenteSearch, setDocenteSearch] = useState('');

  // Filtros interactivos para Préstamos de Material
  const [ticketStatusFilter, setTicketStatusFilter] = useState('TODOS');
  const [ticketTipoFilter, setTicketTipoFilter] = useState('TODOS');
  const [ticketDiaFilter, setTicketDiaFilter] = useState('TODOS');
  const [ticketSearch, setTicketSearch] = useState('');

  // Filtros interactivos para Hojas Manuales
  const [manualFirmaFilter, setManualFirmaFilter] = useState('TODOS');
  const [manualMesFilter, setManualMesFilter] = useState('TODOS');
  const [manualSearch, setManualSearch] = useState('');

  // Filtros interactivos para Reserva de Espacios
  const [reservaPabellonFilter, setReservaPabellonFilter] = useState('TODOS');
  const [reservaDiaFilter, setReservaDiaFilter] = useState('TODOS');
  const [reservaMesFilter, setReservaMesFilter] = useState('TODOS');
  const [reservaSearch, setReservaSearch] = useState('');

  // Sliding pill indicators
  const sectionTabSlide = useSlidingIndicator(activeSectionTab, [stats, loading]);
  const resumenDiaSlide = useSlidingIndicator(selectedDia, [activeSectionTab, stats, loading]);
  const docDiaSlide = useSlidingIndicator(docenteDiaFilter, [activeSectionTab, stats]);
  const docPabSlide = useSlidingIndicator(docentePabellonFilter, [activeSectionTab, stats]);
  const resPabSlide = useSlidingIndicator(reservaPabellonFilter, [activeSectionTab, stats]);

  const fileInputRef = useRef(null);
  const dropdownRef = useRef(null);
  const excelMenuFade = useFadeModal(isMenuOpen, () => setIsMenuOpen(false), 180);

  const [showClearConfirmModal, setShowClearConfirmModal] = useState(false);
  const [isClearingColumns, setIsClearingColumns] = useState(false);
  const clearConfirmFade = useFadeModal(showClearConfirmModal, () => setShowClearConfirmModal(false), 200);

  const [importConfirmData, setImportConfirmData] = useState(null);

  useEffect(() => {
    return subscribeLiveExcelStatus((nextState) => {
      setLiveExcel((prev) => ({ ...prev, ...nextState }));
    });
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        excelMenuFade.requestClose(() => setIsMenuOpen(false));
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [excelMenuFade]);

  // Mantiene visible la pestaña activa cuando la barra se desborda en móvil
  useEffect(() => {
    const scrollActiveTab = () => {
      const container = sectionTabSlide.containerRef.current;
      if (!container) return;
      const activeButton = container.querySelector(`[data-dash-tab="${activeSectionTab}"]`);
      if (!activeButton) return;
      const targetLeft = activeButton.offsetLeft - (container.clientWidth - activeButton.clientWidth) / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    };
    const raf = requestAnimationFrame(scrollActiveTab);
    window.addEventListener('resize', scrollActiveTab);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', scrollActiveTab);
    };
  }, [activeSectionTab, sectionTabSlide.containerRef]);

  const loadModuleCollections = async () => {
    try {
      const [asistRes, tickRes, manRes, resRes] = await Promise.all([
        fetch('/api/attendance').then(r => r.json()).catch(() => ({ data: [] })),
        fetch('/api/tickets').then(r => r.json()).catch(() => ({ data: [] })),
        fetch('/api/manual-sheets').then(r => r.json()).catch(() => ({ data: [] })),
        fetch('/api/reservations').then(r => r.json()).catch(() => ({ data: [] }))
      ]);

      if (asistRes?.data) setAttendanceData(asistRes.data);
      if (tickRes?.data) setTicketsData(tickRes.data);
      if (manRes?.data) setManualSheetsData(manRes.data);
      if (resRes?.data) setReservationsData(resRes.data);
    } catch (e) {
      console.warn('Error loading module collections:', e);
    }
  };

  const loadStats = async () => {
    setLoading(true);
    try {
      const [dashRes] = await Promise.all([
        fetch(`/api/dashboard?dia=${selectedDia}`).then(r => r.json()).catch(() => null),
        loadModuleCollections()
      ]);
      if (dashRes?.success && dashRes.data) {
        setStats(dashRes.data);
      } else {
        setStats(prev => prev || {
          dia: selectedDia,
          totalClasses: 0,
          puntual: 0,
          tarde: 0,
          falta: 0,
          reemplazo: 0,
          pendientes: 0,
          pctAsistencia: 0,
          ticketsPendientes: 0,
          ticketsEnProceso: 0,
          ticketsAtendidos: 0,
          categoryCounts: {}
        });
      }
    } catch (err) {
      console.error(err);
      setStats(prev => prev || {
        dia: selectedDia,
        totalClasses: 0,
        puntual: 0,
        tarde: 0,
        falta: 0,
        reemplazo: 0,
        pendientes: 0,
        pctAsistencia: 0,
        ticketsPendientes: 0,
        ticketsEnProceso: 0,
        ticketsAtendidos: 0,
        categoryCounts: {}
      });
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteClearColumns = async () => {
    setIsClearingColumns(true);
    try {
      const res = await fetch('/api/attendance/clear-columns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Error al limpiar columnas');
      }

      await loadStats();

      // Si OneDrive está vinculado, sincronizar para limpiar las columnas N a R también en el archivo Excel
      if (liveExcel.linked) {
        await syncAllDataToLinkedExcel();
      }

      setSyncMessage('✅ Se limpiaron correctamente las columnas de asistencia (Cols. N a R).');
      setTimeout(() => setSyncMessage(''), 5000);
      clearConfirmFade.requestClose(() => setShowClearConfirmModal(false));
    } catch (err) {
      console.error('Error al limpiar columnas:', err);
      alert('Error al limpiar columnas: ' + err.message);
    } finally {
      setIsClearingColumns(false);
    }
  };

  const dbChanged = useMemo(() => createDbChangeGate(), []);

  // Silent background refresh for multi-user real-time state
  const silentRefreshStats = async () => {
    try {
      if (!(await dbChanged())) return; // sin escrituras nuevas -> no gastar lecturas de D1
      const res = await fetch(`/api/dashboard?dia=${selectedDia}`);
      const json = await res.json();
      if (json.success) {
        setStats(json.data);
      }
      loadModuleCollections();
    } catch (err) {
      // silent
    }
  };

  useEffect(() => {
    loadStats();
    const interval = setInterval(silentRefreshStats, 60000);
    return () => clearInterval(interval);
  }, [selectedDia]);

  const handleManualSync = async () => {
    setSyncing(true);
    setSyncMessage('');
    try {
      const res = await fetch('/api/sync-excel', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        setSyncMessage(json.data?.message || json.message || 'Sincronización completada exitosamente.');
        silentRefreshStats();
        setTimeout(() => setSyncMessage(''), 5000);
      }
    } catch (err) {
      console.error(err);
      setSyncMessage('Error al sincronizar con el archivo Excel.');
    } finally {
      setSyncing(false);
    }
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = '';
    setImporting(true);
    setSyncMessage('Leyendo archivo Excel...');

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });

      const sheetNames = wb.SheetNames;
      const asistSheetName = sheetNames.find(n => 
        n.toUpperCase().includes('ASISTENCIA') || n.toUpperCase().includes('CLASES') || n.toUpperCase().includes('CONTROL')
      ) || sheetNames[0];

      const sheetAsist = wb.Sheets[asistSheetName];
      const rawRows = XLSX.utils.sheet_to_json(sheetAsist, { header: 1 });

      if (rawRows.length < 2) {
        alert('El archivo Excel seleccionado no contiene filas de datos válidas.');
        setImporting(false);
        setSyncMessage('');
        return;
      }

      let headerIdx = 0;
      let headers = rawRows[0].map(h => String(h || '').toUpperCase().trim());
      if (!headers.some(h => h.includes('DOCENTE') || h.includes('AULA') || h.includes('NRC'))) {
        if (rawRows[1] && rawRows[1].some(h => String(h || '').toUpperCase().includes('DOCENTE') || String(h || '').toUpperCase().includes('AULA'))) {
          headerIdx = 1;
          headers = rawRows[1].map(h => String(h || '').toUpperCase().trim());
        }
      }

      const findCol = (keywords) => headers.findIndex(h => keywords.some(k => h.includes(k)));

      const colPisoPab = findCol(['PABELLON/PISO', 'PABELLÓN/PISO', 'PISO', 'PABELLON', 'PABELLÓN']);
      const colSede = findCol(['SEDE', 'CAMPUS']);
      const colPeriodo = findCol(['PERIODO', 'CICLO']);
      const colDia = findCol(['DIA', 'DÍA']);
      const colInicioProg = findCol(['INICIO PROG', 'HORA INICIO', 'INICIO']);
      const colFinProg = findCol(['FINAL PROG', 'HORA FIN', 'FIN PROG', 'FINAL']);
      const colAula = findCol(['AULA', 'AMBIENTE']);
      const colNrc = findCol(['NRC', 'CODIGO CLASE', 'CÓDIGO CLASE']);
      const colCruzada = findCol(['CRUZADA', 'LISTA CRUZADA']);
      const colCodDocente = findCol(['CODIGO DOCENTE', 'CÓDIGO DOCENTE', 'COD DOCENTE', 'DNI']);
      const colDocente = findCol(['DOCENTE', 'PROFESOR']);
      const colCurso = findCol(['CURSO', 'ASIGNATURA']);
      const colCarrera = findCol(['CARRERA', 'PROGRAMA']);
      const colInicioReal = findCol(['HORA INICIO REAL']);
      const colFinalReal = findCol(['HORA FINAL REAL']);
      const colAsistencia = findCol(['ASISTENCIA']);
      const colPuntualidad = findCol(['PUNTUALIDAD']);
      const colObs = findCol(['OBSERVACION', 'OBSERVACIONES']);

      const cleanCell = (v) => {
        const s = String(v ?? '').trim();
        return (s.includes('#N/D') || s.includes('#N/A') || s.includes('#VALOR') || s.includes('#REF!')) ? '' : s;
      };

      const parsedClasses = [];
      for (let r = headerIdx + 1; r < rawRows.length; r++) {
        const row = rawRows[r];
        if (!row || row.length === 0) continue;

        const aula = cleanCell(colAula >= 0 && row[colAula] ? String(row[colAula]).trim().toUpperCase() : (row[6] ? String(row[6]).trim().toUpperCase() : ''));
        const docente = cleanCell(colDocente >= 0 && row[colDocente] ? String(row[colDocente]).trim().toUpperCase() : (row[10] ? String(row[10]).trim().toUpperCase() : ''));
        const nrc = cleanCell(colNrc >= 0 && row[colNrc] ? String(row[colNrc]).trim() : (row[7] ? String(row[7]).trim() : ''));

        if (!aula && !docente && !nrc) continue;

        const diaVal = colDia >= 0 && row[colDia] ? String(row[colDia]).trim().toUpperCase() : (row[3] ? String(row[3]).trim().toUpperCase() : '');
        const horaIniVal = colInicioProg >= 0 ? formatExcelTime(row[colInicioProg]) : formatExcelTime(row[4]);
        const horaFinVal = colFinProg >= 0 ? formatExcelTime(row[colFinProg]) : formatExcelTime(row[5]);
        const horaIniRealVal = colInicioReal >= 0 ? formatExcelTime(row[colInicioReal]) : (row[13] ? formatExcelTime(row[13]) : '');
        const horaFinRealVal = colFinalReal >= 0 ? formatExcelTime(row[colFinalReal]) : (row[14] ? formatExcelTime(row[14]) : '');

        parsedClasses.push({
          id: `asist_imp_${r}`,
          pisoPabellon: cleanCell(colPisoPab >= 0 && row[colPisoPab] ? String(row[colPisoPab]).trim() : (row[0] ? String(row[0]).trim() : '')),
          sede: colSede >= 0 && row[colSede] ? String(row[colSede]).trim() : 'Comas',
          periodo: cleanCell(colPeriodo >= 0 && row[colPeriodo] ? String(row[colPeriodo]).trim() : (row[1] ? String(row[1]).trim() : '226434')),
          dia: diaVal,
          horaInicioProg: horaIniVal,
          horaFinalProg: horaFinVal,
          aula,
          nrc,
          listaCruzada: cleanCell(colCruzada >= 0 && row[colCruzada] ? String(row[colCruzada]).trim() : ''),
          codigoDocente: cleanCell(colCodDocente >= 0 && row[colCodDocente] ? String(row[colCodDocente]).trim() : ''),
          docente,
          curso: cleanCell(colCurso >= 0 && row[colCurso] ? String(row[colCurso]).trim().toUpperCase() : (row[11] ? String(row[11]).trim().toUpperCase() : '')),
          carrera: cleanCell(colCarrera >= 0 && row[colCarrera] ? String(row[colCarrera]).trim() : ''),
          horaInicioReal: horaIniRealVal,
          horaFinalReal: horaFinRealVal,
          asistencia: colAsistencia >= 0 && row[colAsistencia] ? String(row[colAsistencia]).trim().toUpperCase() : 'PENDIENTE',
          puntualidad: colPuntualidad >= 0 && row[colPuntualidad] ? String(row[colPuntualidad]).trim().toUpperCase() : '-',
          observacion: cleanCell(colObs >= 0 && row[colObs] ? String(row[colObs]).trim() : ''),
          real: null,
          ciclo: ''
        });
      }

      // Sheet de Atenciones (ATENCIONES 2026-2 y ATENCIONES 2026-1)
      const parsedTickets = [];
      const atenSheets = sheetNames.filter(n => n.toUpperCase().includes('ATENCION'));
      for (const atenName of atenSheets) {
        const is20261 = atenName.includes('2026-1');
        const defaultPeriodo = is20261 ? '2026-1' : '2026-2';
        const atenRows = XLSX.utils.sheet_to_json(wb.Sheets[atenName], { header: 1 });
        if (!atenRows || atenRows.length === 0) continue;

        const headerInfo = findHeaderRow(atenRows, ['FECHA', 'AMBIENTE']) || {
          rowIndex: 1,
          cells: (atenRows[1] || []).map(c => String(c ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
        };
        const c = headerInfo.cells;
        const iFecha = colOf(c, ['FECHA']);
        const iDia = colOf(c, ['DIA']);
        const iHora = colOf(c, ['HORA DE REPORTE', 'HORA']);
        const iRango = colOf(c, ['RANGO']);
        const iAmbiente = colOf(c, ['AMBIENTE', 'AULA']);
        const iPiso = colOf(c, ['PISO']);
        const iPabellon = colOf(c, ['PABELLON']);
        const iTipo = colOf(c, ['TIPO DE SOLICITUD', 'TIPO']);
        const iEstado = colOf(c, ['ESTADO']);
        const iUsuario = colOf(c, ['USUARIO']);
        const iDesc = colOf(c, ['DESCRIPCION / SOLUCION', 'DESCRIPCION', 'SOLUCION']);
        const iResp = colOf(c, ['RESPONSABLE']);

        for (let r = headerInfo.rowIndex + 1; r < atenRows.length; r++) {
          const row = atenRows[r];
          if (!row) continue;
          const ambVal = iAmbiente >= 0 && row[iAmbiente] ? String(row[iAmbiente]).trim().toUpperCase() : '';
          const tipVal = iTipo >= 0 && row[iTipo] ? String(row[iTipo]).trim().toUpperCase() : '';
          const fecVal = iFecha >= 0 ? formatExcelDate(row[iFecha]) : '';
          if (!ambVal && !tipVal && !fecVal) continue;

          const descVal = iDesc >= 0 && row[iDesc] !== undefined ? String(row[iDesc] || '').trim() : '';
          let usuVal = iUsuario >= 0 && row[iUsuario] ? String(row[iUsuario]).trim().toUpperCase() : '';
          if (!usuVal) {
            usuVal = descVal.toUpperCase().includes('ALUMNO') ? 'ALUMNO' : 'DOCENTE';
          }

          parsedTickets.push({
            id: `ticket_${is20261 ? '1' : '2'}_${r}`,
            periodo: defaultPeriodo,
            fecha: fecVal,
            dia: iDia >= 0 && row[iDia] ? String(row[iDia]).trim().toUpperCase() : '',
            horaReporte: iHora >= 0 ? formatExcelTime(row[iHora]) : '',
            rango: iRango >= 0 && row[iRango] ? String(row[iRango]).trim() : '',
            ambiente: ambVal,
            piso: iPiso >= 0 && row[iPiso] !== undefined ? String(row[iPiso]).trim() : '',
            pabellon: iPabellon >= 0 && row[iPabellon] ? String(row[iPabellon]).trim().toUpperCase() : '',
            tipoSolicitud: tipVal || 'ASISTENCIA TÉCNICA',
            estado: iEstado >= 0 && row[iEstado] ? String(row[iEstado]).trim().toUpperCase() : 'ATENDIDO',
            usuario: usuVal,
            descripcionSolucion: descVal,
            responsable: iResp >= 0 && row[iResp] !== undefined ? String(row[iResp] || '').trim() : ''
          });
        }
      }

      // Sheet de Hojas Manuales (HOJA DE ASISTENCIA 2026-2)
      const parsedManualSheets = [];
      const manualSheetName = sheetNames.find(n => n.toUpperCase().includes('HOJA DE ASISTENCIA 2026-2')) ||
                              sheetNames.find(n => n.toUpperCase().includes('HOJA DE ASISTENCIA'));
      if (manualSheetName && wb.Sheets[manualSheetName]) {
        const manRows = XLSX.utils.sheet_to_json(wb.Sheets[manualSheetName], { header: 1 });
        const headerInfo = findHeaderRow(manRows, ['CODIGO', 'NRC']) || {
          rowIndex: 1,
          cells: (manRows[1] || []).map(c => String(c ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
        };
        const c = headerInfo.cells;
        const iCod = colOf(c, ['CODIGO']);
        const iFec = colOf(c, ['FECHA']);
        const iAula = colOf(c, ['AULA']);
        const iNrc = colOf(c, ['NRC']);
        const iCodDoc = colOf(c, ['CODIGO DE DOCENTE', 'CODIGO']);
        const iDoc = colOf(c, ['DOCENTE']);
        const iCur = colOf(c, ['CURSO']);
        const iCar = colOf(c, ['CARRERA']);
        const iMot = colOf(c, ['MOTIVO']);
        const iAsis = colOf(c, ['ASISTENTE']);
        const iReemp = colOf(c, ['DOCENTE REEMPLAZANTE', 'REEMPLAZANTE']);

        for (let r = headerInfo.rowIndex + 1; r < manRows.length; r++) {
          const row = manRows[r];
          if (!row) continue;
          const nHoja = iCod >= 0 && row[iCod] ? String(row[iCod]).trim().toUpperCase() : '';
          if (!nHoja || nHoja.includes('HOJA') || String(row[iDoc] || '').toUpperCase().includes('NOMBRE')) continue;
          const docente = iDoc >= 0 && row[iDoc] ? String(row[iDoc]).trim().toUpperCase() : '';
          const nrc = iNrc >= 0 && row[iNrc] ? String(row[iNrc]).trim() : '';
          const curso = iCur >= 0 && row[iCur] ? String(row[iCur]).trim().toUpperCase() : '';
          const docReemp = iReemp >= 0 && row[iReemp] ? String(row[iReemp]).trim().toUpperCase() : '';
          if (!docente && !nrc && !curso && !docReemp) continue;
          parsedManualSheets.push({
            id: `manual_2_${r}`,
            n_hoja: nHoja.replace(/^LNI-/i, 'LN1-'),
            fecha: iFec >= 0 ? formatExcelDate(row[iFec]) : '',
            aula: iAula >= 0 && row[iAula] ? String(row[iAula]).trim().toUpperCase() : '',
            nrc,
            codigo_docente: iCodDoc >= 0 && row[iCodDoc] ? String(row[iCodDoc]).trim() : '',
            docente,
            curso,
            carrera: iCar >= 0 && row[iCar] ? String(row[iCar]).trim() : '',
            observacion: iAsis >= 0 && row[iAsis] ? String(row[iAsis]).trim() : '',
            docente_reemplazo: docReemp,
            motivo: iMot >= 0 && row[iMot] ? String(row[iMot]).trim() : (docReemp ? 'REEMPLAZO DOCENTE' : 'CLASE REGULAR'),
            estado_hoja: 'REGISTRADO'
          });
        }
      }

      // Sheet de Reservas (RESERVAS)
      const parsedReservas = [];
      const resSheetName = sheetNames.find(n => n.toUpperCase().includes('RESERVA'));
      if (resSheetName && wb.Sheets[resSheetName]) {
        const resRows = XLSX.utils.sheet_to_json(wb.Sheets[resSheetName], { header: 1 });
        const headerInfo = findHeaderRow(resRows, ['FECHA', 'AULA']) || {
          rowIndex: 3,
          cells: (resRows[3] || []).map(c => String(c ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
        };
        const c = headerInfo.cells;
        const iFecha = colOf(c, ['FECHA']);
        const iMes = colOf(c, ['MES']);
        const iDia = colOf(c, ['DIA']);
        const iIni = colOf(c, ['INICIO']);
        const iFin = colOf(c, ['FINAL']);
        const iAula = colOf(c, ['AULA']);
        const iUbic = colOf(c, ['UBICACION']);
        const iDoc = colOf(c, ['DOCENTE']);
        const iDet = colOf(c, ['DETALLE']);
        const iUsu = colOf(c, ['USUARIO']);
        const iPrio = colOf(c, ['PRIORIDAD']);

        for (let r = headerInfo.rowIndex + 1; r < resRows.length; r++) {
          const row = resRows[r];
          if (!row) continue;
          const fecVal = iFecha >= 0 ? formatExcelDate(row[iFecha]) : '';
          const aulaVal = iAula >= 0 && row[iAula] ? String(row[iAula]).trim().toUpperCase() : '';
          if (!fecVal && !aulaVal) continue;
          parsedReservas.push({
            id: `res_imp_${r}`,
            fecha: fecVal,
            mes: iMes >= 0 && row[iMes] ? String(row[iMes]).trim().toUpperCase() : '',
            dia: iDia >= 0 && row[iDia] ? String(row[iDia]).trim().toUpperCase() : '',
            inicio: iIni >= 0 ? formatExcelTime(row[iIni]) : '',
            final: iFin >= 0 ? formatExcelTime(row[iFin]) : '',
            aula: aulaVal,
            ubicacion: iUbic >= 0 && row[iUbic] ? String(row[iUbic]).trim() : '',
            docente: iDoc >= 0 && row[iDoc] ? String(row[iDoc]).trim().toUpperCase() : '',
            detalle: iDet >= 0 && row[iDet] ? String(row[iDet]).trim() : '',
            usuario: iUsu >= 0 && row[iUsu] ? String(row[iUsu]).trim().toUpperCase() : 'OPERACIONES',
            prioridad: iPrio >= 0 && row[iPrio] ? String(row[iPrio]).trim().toUpperCase() : 'NORMAL'
          });
        }
      }

      // Sheet de Ambientes si está presente
      const ambSheetName = sheetNames.find(n => 
        n.toUpperCase().includes('UBICACION') || n.toUpperCase().includes('AMBIENTES') || n.toUpperCase().includes('AULAS')
      );
      const parsedAmbientes = [];
      if (ambSheetName && wb.Sheets[ambSheetName]) {
        const ambRows = XLSX.utils.sheet_to_json(wb.Sheets[ambSheetName], { header: 1 });
        for (let r = 2; r < ambRows.length; r++) {
          const row = ambRows[r];
          if (!row || !row[2]) continue;
          parsedAmbientes.push({
            abrv: String(row[2]).trim().toUpperCase(),
            nombre: row[1] ? String(row[1]).trim() : '',
            tipo: row[7] ? String(row[7]).trim().toUpperCase() : 'AULA',
            aforo: row[3] ? Number(row[3]) : 30,
            pabellon: row[4] ? String(row[4]).trim().toUpperCase() : '',
            piso: row[5] ? String(row[5]).trim().toUpperCase() : '',
            ubicacion: row[6] ? String(row[6]).trim() : ''
          });
        }
      }

      if (parsedClasses.length === 0) {
        setSyncMessage('⚠️ No se pudieron extraer clases válidas del archivo Excel. Asegúrate de que las columnas tengan nombres estándar (NRC, DOCENTE, AULA, DIA, INICIO).');
        setImporting(false);
        setTimeout(() => setSyncMessage(''), 6000);
        return;
      }

      setImportConfirmData({
        file,
        parsedClasses,
        parsedTickets,
        parsedManualSheets,
        parsedReservas,
        parsedAmbientes
      });
      setImporting(false);
      setSyncMessage('');
    } catch (err) {
      console.error('Error importando Excel:', err);
      setSyncMessage('❌ Error al leer el archivo Excel: ' + err.message);
      setTimeout(() => setSyncMessage(''), 6000);
      setImporting(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!importConfirmData) return;
    const { file, parsedClasses, parsedTickets, parsedManualSheets, parsedReservas, parsedAmbientes } = importConfirmData;
    setImportConfirmData(null);
    setImporting(true);
    setSyncMessage(`Sincronizando toda la data de "${file.name}"...`);

    try {
      const res = await fetch('/api/import-excel-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asistencia: parsedClasses,
          tickets: parsedTickets,
          manualSheets: parsedManualSheets,
          reservas: parsedReservas,
          ambientes: parsedAmbientes,
          clearExisting: true
        })
      });

      const json = await res.json();
      if (json.success) {
        setSyncMessage(`✅ ¡Data jalada con éxito! (${parsedClasses.length} clases, ${parsedTickets.length} atenciones, ${parsedManualSheets.length} hojas manuales)`);
        silentRefreshStats();
        setTimeout(() => setSyncMessage(''), 6000);
      } else {
        setSyncMessage('❌ Error al importar datos: ' + (json.error || json.message || 'error desconocido'));
        setTimeout(() => setSyncMessage(''), 6000);
      }
    } catch (err) {
      console.error('Error importando Excel:', err);
      setSyncMessage('❌ Error al procesar datos');
      setTimeout(() => setSyncMessage(''), 6000);
    } finally {
      setImporting(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      setSyncMessage('Generando CONTROL DOCENTE.xlsx con formato, colores y fórmulas originales...');
      const [tplRes, asistRes, ticketRes, manualRes, resRes] = await Promise.all([
        fetch('/CONTROL_DOCENTE.xlsx'),
        fetch('/api/attendance'),
        fetch('/api/tickets'),
        fetch('/api/manual-sheets'),
        fetch('/api/reservations')
      ]);

      if (!tplRes.ok) {
        throw new Error('No se pudo cargar la plantilla maestra CONTROL_DOCENTE.xlsx');
      }

      const [tplBuffer, asistJson, ticketJson, manualJson, resJson] = await Promise.all([
        tplRes.arrayBuffer(),
        asistRes.json(),
        ticketRes.json(),
        manualRes.json(),
        resRes.json()
      ]);

      const outputUint8 = buildMasterExcelFromTemplate(new Uint8Array(tplBuffer), {
        asistencia: asistJson.data || [],
        tickets: ticketJson.data || [],
        manualSheets: manualJson.data || [],
        reservas: resJson.data || []
      });

      const blob = new Blob([outputUint8], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'CONTROL DOCENTE.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setSyncMessage('✅ CONTROL DOCENTE.xlsx exportado con colores, estilos y fórmulas originales.');
      setTimeout(() => setSyncMessage(''), 4500);
    } catch (err) {
      console.error('Error exportando Excel con plantilla:', err);
      window.open('/api/export-excel', '_blank');
      setSyncMessage('');
    }
  };

  // 1. Control Docente Analytics
  const filteredAttendance = useMemo(() => {
    return attendanceData.filter(item => {
      if (docenteDiaFilter !== 'TODOS' && item.dia !== docenteDiaFilter) return false;
      if (docentePabellonFilter === 'A') {
        const text = `${item.pisoPabellon || ''} ${item.aula || ''}`.toUpperCase();
        if (!text.includes('PABELLON A') && !text.includes('PABELLÓN A') && !item.aula?.startsWith('A')) return false;
      }
      if (docentePabellonFilter === 'B') {
        const text = `${item.pisoPabellon || ''} ${item.aula || ''}`.toUpperCase();
        if (!text.includes('PABELLON B') && !text.includes('PABELLÓN B') && !item.aula?.startsWith('B')) return false;
      }
      const obsUpper = String(item.observacion || '').trim().toUpperCase();
      const isSpecialFalta = ['CLASE REMOTA', 'CLASE ADELANTADA', 'NO CORRESPONDE A LA SEMANA', 'NO LE CORRESPONDE EN LA SEMANA'].includes(obsUpper);
      if (docenteStatusFilter === 'PUNTUAL' && (item.puntualidad || '').toUpperCase() !== 'PUNTUAL') return false;
      if (docenteStatusFilter === 'TARDE' && (item.puntualidad || '').toUpperCase() !== 'TARDE') return false;
      if (docenteStatusFilter === 'FALTA' && (item.asistencia || '').toUpperCase() !== 'NO' && !isSpecialFalta) return false;
      if (docenteStatusFilter === 'SUPLENTE' && !(item.asistencia || '').toUpperCase().includes('REEMPLAZO')) return false;
      if (docenteStatusFilter === 'PENDIENTE') {
        const p = (item.puntualidad || '').toUpperCase();
        const a = (item.asistencia || '').toUpperCase();
        if (p === 'PUNTUAL' || p === 'TARDE' || a === 'NO' || isSpecialFalta || a.includes('REEMPLAZO')) return false;
      }
      if (docenteSearch.trim()) {
        const q = docenteSearch.toLowerCase();
        const doc = (item.docente || '').toLowerCase();
        const aul = (item.aula || '').toLowerCase();
        const cur = (item.curso || '').toLowerCase();
        const nrc = (item.nrc || '').toLowerCase();
        const car = (item.carrera || '').toLowerCase();
        if (!doc.includes(q) && !aul.includes(q) && !cur.includes(q) && !nrc.includes(q) && !car.includes(q)) return false;
      }
      return true;
    });
  }, [attendanceData, docenteDiaFilter, docentePabellonFilter, docenteStatusFilter, docenteSearch]);

  const attendanceStats = useMemo(() => {
    const base = docenteDiaFilter === 'TODOS'
      ? attendanceData
      : attendanceData.filter(item => item.dia === docenteDiaFilter);

    const total = base.length;
    let puntual = 0, tarde = 0, falta = 0, suplente = 0, pendientes = 0;
    const carreraMap = {};

    for (const item of base) {
      const p = (item.puntualidad || '').toUpperCase();
      const a = (item.asistencia || '').toUpperCase();
      const obsU = String(item.observacion || '').trim().toUpperCase();
      const isSpFalta = ['CLASE REMOTA', 'CLASE ADELANTADA', 'NO CORRESPONDE A LA SEMANA', 'NO LE CORRESPONDE EN LA SEMANA'].includes(obsU);
      if (a.includes('REEMPLAZO')) suplente++;
      else if (p === 'PUNTUAL') puntual++;
      else if (p === 'TARDE') tarde++;
      else if (a === 'NO' || isSpFalta) falta++;
      else pendientes++;

      const rawCar = cleanCell(item.carrera);
      if (rawCar) {
        if (!carreraMap[rawCar]) carreraMap[rawCar] = { total: 0, puntual: 0 };
        carreraMap[rawCar].total++;
        if (p === 'PUNTUAL') carreraMap[rawCar].puntual++;
      }
    }

    const totalAsist = puntual + tarde + suplente;
    const pctAsist = total > 0 ? Math.round((totalAsist / total) * 100) : 0;
    const pctPuntual = total > 0 ? Math.round((puntual / total) * 100) : 0;

    const topCarreras = Object.entries(carreraMap)
      .map(([name, data]) => ({
        name,
        total: data.total,
        puntual: data.puntual,
        pct: Math.round((data.puntual / data.total) * 100)
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    return { total, puntual, tarde, falta, suplente, pendientes, pctAsist, pctPuntual, topCarreras };
  }, [attendanceData, docenteDiaFilter]);

  // Snapshot del día seleccionado en Resumen (misma regla que la pestaña Docentes,
  // así los segmentos del donut siempre suman el total y nunca superan el 100%).
  const selectedDayStats = useMemo(() => {
    const target = normalizeDayKey(selectedDia);
    const base = attendanceData.filter((item) => normalizeDayKey(item.dia) === target);
    let puntual = 0, tarde = 0, falta = 0, suplente = 0, pendientes = 0;

    for (const item of base) {
      const p = String(item.puntualidad || '').toUpperCase();
      const a = String(item.asistencia || '').toUpperCase();
      const obs = String(item.observacion || '').trim().toUpperCase();
      const isSpecialFalta = ['CLASE REMOTA', 'CLASE ADELANTADA', 'NO CORRESPONDE A LA SEMANA', 'NO LE CORRESPONDE EN LA SEMANA'].includes(obs);
      if (a.includes('REEMPLAZO')) suplente++;
      else if (p === 'PUNTUAL') puntual++;
      else if (p === 'TARDE') tarde++;
      else if (a === 'NO' || isSpecialFalta) falta++;
      else pendientes++;
    }

    const total = base.length;
    const attended = puntual + tarde + suplente;
    return {
      total,
      puntual,
      tarde,
      falta,
      suplente,
      pendientes,
      attended,
      pct: total > 0 ? Math.round((attended / total) * 100) : 0,
      pctPuntual: total > 0 ? Math.round((puntual / total) * 100) : 0
    };
  }, [attendanceData, selectedDia]);

  // 2. Préstamos Analytics
  const filteredTickets = useMemo(() => {
    return ticketsData.filter(t => {
      const estado = String(t.estado || '').toUpperCase();
      const isDevuelto = estado === 'ATENDIDO' || estado === 'DEVUELTO' || estado === 'ENTREGADO';
      if (ticketStatusFilter === 'ACTIVOS' && isDevuelto) return false;
      if (ticketStatusFilter === 'DEVUELTOS' && !isDevuelto) return false;

      if (ticketTipoFilter !== 'TODOS' && String(t.tipoSolicitud || '').trim().toUpperCase() !== ticketTipoFilter) {
        return false;
      }

      if (ticketDiaFilter !== 'TODOS' && (normalizeDayKey(t.dia) || dayKeyFromDate(t.fecha)) !== ticketDiaFilter) {
        return false;
      }

      if (ticketSearch.trim()) {
        const q = ticketSearch.toLowerCase();
        const haystack = [
          t.descripcionSolucion,
          t.tipoSolicitud,
          t.ambiente,
          t.pabellon,
          t.recibidoPor,
          t.responsable,
          t.fecha
        ];
        if (!haystack.some((value) => String(value || '').toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [ticketsData, ticketStatusFilter, ticketTipoFilter, ticketDiaFilter, ticketSearch]);

  const ticketsStats = useMemo(() => {
    const total = ticketsData.length;
    let activos = 0, devueltos = 0;
    const typeMap = {};
    const assistantMap = {};
    const dayMap = Object.fromEntries(WEEK_DAYS.map((day) => [day, 0]));

    for (const t of ticketsData) {
      const estado = String(t.estado || '').toUpperCase();
      if (estado === 'ATENDIDO' || estado === 'DEVUELTO' || estado === 'ENTREGADO') devueltos++;
      else activos++;

      const rawType = String(t.tipoSolicitud || t.descripcionSolucion || 'Sin tipo').trim().toUpperCase();
      if (!typeMap[rawType]) {
        typeMap[rawType] = { key: rawType, label: shortTicketType(rawType), val: 0 };
      }
      typeMap[rawType].val++;

      const assistant = String(t.responsable || 'OPERACIONES DE SEDE').trim().toUpperCase();
      assistantMap[assistant] = (assistantMap[assistant] || 0) + 1;

      const dayKey = normalizeDayKey(t.dia) || dayKeyFromDate(t.fecha);
      if (Object.prototype.hasOwnProperty.call(dayMap, dayKey)) dayMap[dayKey]++;
    }

    const sortedTypes = Object.values(typeMap).sort((a, b) => b.val - a.val);
    const sortedAssistants = Object.entries(assistantMap)
      .map(([name, val]) => ({ key: name, label: name, val }))
      .sort((a, b) => b.val - a.val);
    const byDay = WEEK_DAYS.map((day) => ({ key: day, label: WEEK_SHORT[day], val: dayMap[day] }));

    return { total, activos, devueltos, sortedTypes, sortedAssistants, byDay, typeCount: sortedTypes.length };
  }, [ticketsData]);

  // 3. Hojas Manuales Analytics
  const filteredManualSheets = useMemo(() => {
    return manualSheetsData.filter(m => {
      const signed = hasManualSignature(m);
      if (manualFirmaFilter === 'FIRMADO' && !signed) return false;
      if (manualFirmaFilter === 'PENDIENTE' && signed) return false;
      if (manualMesFilter !== 'TODOS' && monthKeyFromDate(m.fecha) !== manualMesFilter) return false;

      if (manualSearch.trim()) {
        const q = manualSearch.toLowerCase();
        const haystack = [m.docente, m.aula, m.motivo, m.tipoClase, m.curso, m.nrc, m.carrera, m.asistente, m.codigo, m.docente_reemplazo];
        if (!haystack.some((value) => String(value || '').toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [manualSheetsData, manualFirmaFilter, manualMesFilter, manualSearch]);

  const manualSheetsStats = useMemo(() => {
    const total = manualSheetsData.length;
    let firmadas = 0, pendientes = 0;
    const motivoMap = {};
    const carreraMap = {};
    const asistenteMap = {};
    const monthMap = {};

    for (const m of manualSheetsData) {
      if (hasManualSignature(m)) firmadas++;
      else pendientes++;

      const motive = String(m.motivo || m.tipoClase || 'Sin motivo').trim().toUpperCase();
      motivoMap[motive] = (motivoMap[motive] || 0) + 1;

      const carrera = cleanCell(m.carrera);
      if (carrera) carreraMap[carrera] = (carreraMap[carrera] || 0) + 1;

      const asistente = cleanCell(m.asistente) || 'Sin asistente';
      asistenteMap[asistente] = (asistenteMap[asistente] || 0) + 1;

      const month = monthKeyFromDate(m.fecha);
      if (month) monthMap[month] = (monthMap[month] || 0) + 1;
    }

    const sortedMotivos = Object.entries(motivoMap).sort((a, b) => b[1] - a[1]);
    const motiveSegments = sortedMotivos.slice(0, 4).map(([key, value], index) => ({
      key,
      label: motiveLabel(key),
      val: value,
      color: MOTIVO_PALETTE[index % MOTIVO_PALETTE.length]
    }));
    const restMotives = sortedMotivos.slice(4).reduce((acc, [, value]) => acc + value, 0);
    if (restMotives > 0) {
      motiveSegments.push({ key: 'OTROS', label: 'Otros motivos', val: restMotives, color: '#94a3b8' });
    }

    const byCarrera = Object.entries(carreraMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, value]) => ({ key: name, label: name, val: value }));
    const byAsistente = Object.entries(asistenteMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, value]) => ({ key: name, label: name, val: value }));
    const byMonth = Object.keys(monthMap)
      .sort()
      .map((key) => ({ key, label: monthLabel(key), val: monthMap[key] }));

    return {
      total,
      firmadas,
      pendientes,
      motiveSegments,
      byCarrera,
      byAsistente,
      byMonth,
      carreraCount: Object.keys(carreraMap).length
    };
  }, [manualSheetsData]);

  // 4. Reservas Analytics
  const filteredReservations = useMemo(() => {
    return reservationsData.filter(r => {
      const room = String(r.aula || r.ambiente || '').trim().toUpperCase();
      if (reservaPabellonFilter !== 'TODOS') {
        if (reservaPabellonFilter === 'OTROS') {
          if (room.startsWith('A') || room.startsWith('B')) return false;
        } else if (reservaPabellonFilter === 'A' && !room.startsWith('A')) {
          return false;
        } else if (reservaPabellonFilter === 'B' && !room.startsWith('B')) {
          return false;
        }
      }

      if (reservaDiaFilter !== 'TODOS') {
        const dayKey = normalizeDayKey(r.dia) || dayKeyFromDate(r.fecha);
        if (dayKey !== reservaDiaFilter) return false;
      }

      if (reservaMesFilter !== 'TODOS' && monthKeyFromDate(r.fecha) !== reservaMesFilter) {
        return false;
      }

      if (reservaSearch.trim()) {
        const q = reservaSearch.toLowerCase();
        const haystack = [r.docente, r.solicitante, r.aula, r.ambiente, r.detalle, r.motivo, r.ubicacion, r.usuario, r.prioridad, r.fecha];
        if (!haystack.some((value) => String(value || '').toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [reservationsData, reservaPabellonFilter, reservaDiaFilter, reservaMesFilter, reservaSearch]);

  const reservationsStats = useMemo(() => {
    const total = reservationsData.length;
    let pabA = 0, pabB = 0, other = 0, minutes = 0;
    const roomMap = {};
    const dayMap = Object.fromEntries(WEEK_DAYS.map((day) => [day, 0]));
    const monthMap = {};
    const rooms = new Set();
    const days = new Set();

    for (const r of reservationsData) {
      const room = String(r.aula || r.ambiente || 'SEDE').trim().toUpperCase();
      roomMap[room] = (roomMap[room] || 0) + 1;
      rooms.add(room);
      if (room.startsWith('A')) pabA++;
      else if (room.startsWith('B')) pabB++;
      else other++;

      const dayKey = normalizeDayKey(r.dia) || dayKeyFromDate(r.fecha);
      if (Object.prototype.hasOwnProperty.call(dayMap, dayKey)) dayMap[dayKey]++;

      const month = monthKeyFromDate(r.fecha);
      if (month) monthMap[month] = (monthMap[month] || 0) + 1;

      const date = String(r.fecha || '').trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(date)) days.add(date.slice(0, 10));

      minutes += reservationMinutes(r.inicio || r.horaInicio, r.final || r.horaFin);
    }

    const sortedRooms = Object.entries(roomMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([room, value]) => ({ key: room, label: room, val: value }));
    const byDay = WEEK_DAYS.map((day) => ({ key: day, label: WEEK_SHORT[day], val: dayMap[day] }));
    const byMonth = Object.keys(monthMap)
      .sort()
      .map((key) => ({ key, label: monthLabel(key), val: monthMap[key] }));

    return {
      total,
      pabA,
      pabB,
      other,
      sortedRooms,
      byDay,
      byMonth,
      aulasUnicas: rooms.size,
      diasProgramados: days.size,
      horasReservadas: Math.round(minutes / 60)
    };
  }, [reservationsData]);

  const weeklySummary = useMemo(() => {
    const days = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'];
    const map = Object.fromEntries(days.map((d) => [d, { dia: d, total: 0, attended: 0 }]));
    attendanceData.forEach((c) => {
      const d = (c.dia || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      if (!map[d]) return;
      map[d].total++;
      const asis = (c.asistencia || '').toUpperCase();
      if (asis === 'SI' || asis.includes('REEMPLAZO')) map[d].attended++;
    });
    return days.map((d) => ({
      ...map[d],
      short: d === 'MIERCOLES' ? 'MIÉ' : d === 'SABADO' ? 'SÁB' : d === 'DOMINGO' ? 'DOM' : d.slice(0, 3)
    }));
  }, [attendanceData]);

  if (loading && !stats) {
    return (
      <div className="text-center py-20 bg-white dark:bg-[#0c0c0f] rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs animate-fade-in">
        <div className="w-8 h-8 border-3 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2.5"></div>
        <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Calculando indicadores clave desde SQLite...</p>
      </div>
    );
  }

  const categoryItems = ticketsStats.sortedTypes.slice(0, 6);
  const weeklyColumns = weeklySummary.map((w) => ({
    key: w.dia,
    label: w.short,
    val: w.total,
    second: w.attended,
    hint: `${w.attended} asistieron`
  }));
  const attendanceCarreraItems = attendanceStats.topCarreras
    .slice()
    .sort((a, b) => b.pct - a.pct)
    .map((c) => ({
      key: c.name,
      label: c.name,
      val: c.pct,
      total: c.total,
      pct: c.pct,
      color: '#10b981'
    }));

  return (
    <div className="space-y-2.5 sm:space-y-3 pb-2">
      {/* Selector de Pestañas Interactivas */}
      <div className="flex justify-center md:justify-start">
        <div
          ref={sectionTabSlide.containerRef}
          className="relative flex items-center gap-1 overflow-x-auto bg-slate-100/90 dark:bg-zinc-900/90 p-1 rounded-xl border border-slate-200/80 dark:border-zinc-800 w-full md:w-auto no-scrollbar"
        >
          <span
            aria-hidden="true"
            style={sectionTabSlide.pillStyle}
            className="pointer-events-none absolute top-0 left-0 z-0 rounded-lg bg-[#FDBA30] shadow-[0_2px_10px_rgba(253,186,48,0.35)]"
          />
          {[
            { id: 'resumen', label: 'Resumen', icon: LayoutDashboard, count: null },
            { id: 'attendance', label: 'Docentes', icon: GraduationCap, count: attendanceData.length },
            { id: 'tickets', label: 'Préstamos', icon: Package, count: ticketsData.length },
            { id: 'manual-sheets', label: 'Hojas', icon: FileText, count: manualSheetsData.length },
            { id: 'reservations', label: 'Espacios', icon: Building2, count: reservationsData.length },
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeSectionTab === tab.id;
            const isFallbackBg = isActive && sectionTabSlide.pillStyle.opacity === 0;
            return (
              <button
                key={tab.id}
                type="button"
                data-dash-tab={tab.id}
                data-slide-active={isActive ? 'true' : undefined}
                onClick={() => setActiveSectionTab(tab.id)}
                className={`relative z-10 h-8 px-2.5 sm:px-3 rounded-lg flex items-center gap-1.5 text-[11px] font-black transition-colors duration-200 active:scale-95 shrink-0 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? isFallbackBg
                      ? 'bg-[#FDBA30] text-slate-950 shadow-[0_2px_10px_rgba(253,186,48,0.35)]'
                      : 'text-slate-950'
                    : 'text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 stroke-[2.4] ${isActive ? 'text-slate-950' : 'text-slate-500 dark:text-zinc-400'}`} />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className={`text-[9.5px] font-black px-1.5 py-0.5 rounded-full leading-none ${
                    isActive
                      ? 'bg-black/15 text-slate-950'
                      : 'bg-white/80 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ======================================================== */}
      {/* PESTAÑA 1: RESUMEN GLOBAL                                */}
      {/* ======================================================== */}
      {activeSectionTab === 'resumen' && (
        <div key="resumen" className={`space-y-2.5 ${sectionAnimClass}`}>
          {/* Selector de día compacto en 1 fila con pill deslizante */}
          <div
            ref={resumenDiaSlide.containerRef}
            className="relative grid grid-cols-7 gap-1 bg-slate-100/90 dark:bg-zinc-900 p-1 rounded-xl border border-slate-200/80 dark:border-zinc-800"
          >
            <span
              aria-hidden="true"
              style={resumenDiaSlide.pillStyle}
              className="pointer-events-none absolute top-0 left-0 z-0 rounded-lg bg-[#FDBA30] shadow-[0_2px_8px_rgba(253,186,48,0.35)]"
            />
            {WEEK_DAYS.map((d) => {
              const isSelected = selectedDia === d;
              const isFallbackBg = isSelected && resumenDiaSlide.pillStyle.opacity === 0;
              return (
                <button
                  key={d}
                  type="button"
                  data-slide-active={isSelected ? 'true' : undefined}
                  onClick={() => setSelectedDia(d)}
                  className={`relative z-10 py-1.5 text-[11px] font-bold rounded-lg transition-colors duration-200 text-center flex items-center justify-center active:scale-95 cursor-pointer ${
                    isSelected
                      ? isFallbackBg
                        ? 'bg-[#FDBA30] text-slate-950 shadow-xs font-black'
                        : 'text-slate-950 font-black'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {WEEK_SHORT[d]}
                </button>
              );
            })}
          </div>

          {/* Resumen compacto de todos los módulos */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
            <KpiCard
              tone="amber"
              label="Asistencia"
              value={<AnimatedNumber value={selectedDayStats.pct} suffix="%" />}
              sub={`${selectedDayStats.attended}/${selectedDayStats.total}`}
              pct={selectedDayStats.pct}
              onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('TODOS'); setActiveSectionTab('attendance'); }}
            />
            <KpiCard
              tone="emerald"
              label="Puntuales"
              value={<AnimatedNumber value={selectedDayStats.puntual} />}
              sub={`${selectedDayStats.pctPuntual}% del total`}
              pct={selectedDayStats.pctPuntual}
              onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('PUNTUAL'); setActiveSectionTab('attendance'); }}
            />
            <KpiCard
              tone="amber"
              label="Tarde / Falta"
              valueNode={
                <span className="inline-flex items-baseline gap-1">
                  <button
                    type="button"
                    onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('TARDE'); setActiveSectionTab('attendance'); }}
                    className="text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                    title="Ver docentes con tardanza"
                  >
                    {selectedDayStats.tarde}
                  </button>
                  <span className="text-slate-300 dark:text-zinc-600 text-sm font-normal">/</span>
                  <button
                    type="button"
                    onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('FALTA'); setActiveSectionTab('attendance'); }}
                    className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    title="Ver faltas"
                  >
                    {selectedDayStats.falta}
                  </button>
                </span>
              }
              sub={`${selectedDayStats.suplente} suplentes`}
              pct={selectedDayStats.total > 0 ? ((selectedDayStats.tarde + selectedDayStats.falta) / selectedDayStats.total) * 100 : 0}
            />
            <KpiCard
              tone="sky"
              label="Préstamos"
              value={<AnimatedNumber value={ticketsStats.activos} />}
              sub={`${fmtNum(ticketsStats.devueltos)} devueltos`}
              pct={ticketsStats.total > 0 ? (ticketsStats.activos / ticketsStats.total) * 100 : 0}
              onClick={() => setActiveSectionTab('tickets')}
            />
            <KpiCard
              tone="purple"
              label="Hojas"
              value={<AnimatedNumber value={manualSheetsStats.pendientes} />}
              sub={`${fmtNum(manualSheetsStats.firmadas)} firmadas`}
              pct={manualSheetsStats.total > 0 ? (manualSheetsStats.firmadas / manualSheetsStats.total) * 100 : 0}
              onClick={() => setActiveSectionTab('manual-sheets')}
            />
            <KpiCard
              tone="slate"
              label="Espacios"
              value={<AnimatedNumber value={reservationsStats.total} />}
              sub={`${fmtNum(reservationsStats.aulasUnicas)} aulas`}
              onClick={() => setActiveSectionTab('reservations')}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
            <DonutChart
              title={`Estados · ${WEEK_SHORT[selectedDia] || selectedDia}`}
              total={selectedDayStats.total}
              totalLabel="clases"
              centerValue={`${selectedDayStats.pct}%`}
              centerLabel="Asistencia"
              segments={[
                { key: 'PUNTUAL', label: 'Puntual', val: selectedDayStats.puntual, color: '#10b981' },
                { key: 'TARDE', label: 'Tarde', val: selectedDayStats.tarde, color: '#f59e0b' },
                { key: 'FALTA', label: 'Falta', val: selectedDayStats.falta, color: '#f43f5e' },
                { key: 'SUPLENTE', label: 'Suplente', val: selectedDayStats.suplente, color: '#a855f7' },
                { key: 'PENDIENTE', label: 'Pendientes', val: selectedDayStats.pendientes, color: '#94a3b8' }
              ]}
              onSelect={(key) => {
                setDocenteDiaFilter(selectedDia);
                setDocenteStatusFilter(key);
                setActiveSectionTab('attendance');
              }}
            />
            <ColumnsChart
              title="Actividad semanal"
              items={weeklyColumns}
              mode="overlay"
              color="#FDBA30"
              secondaryColor="#10b981"
              activeKey={selectedDia}
              onSelect={(key) => setSelectedDia(key)}
              meta={`${fmtNum(attendanceData.length)} sesiones`}
            />
            <BarList
              title="Top requerimientos"
              items={categoryItems}
              color="#f59e0b"
              meta={`${categoryItems.length} categorías`}
              onSelect={(key) => {
                setTicketTipoFilter(key);
                setTicketSearch('');
                setActiveSectionTab('tickets');
              }}
            />
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PESTAÑA 2: CONTROL DOCENTE (ASISTENCIA)                   */}
      {/* ======================================================== */}
      {activeSectionTab === 'attendance' && (
        <div key="attendance" className={`space-y-2.5 ${sectionAnimClass}`}>
          {/* Filtros compactos en una sola tarjeta */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-2.5 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center gap-2">
              <div className="flex items-center gap-1.5 shrink-0">
                <Filter className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                  Día
                </span>
              </div>
              <div
                ref={docDiaSlide.containerRef}
                className="relative flex items-center gap-1 overflow-x-auto bg-slate-100/80 dark:bg-zinc-900/80 p-1 rounded-lg border border-slate-200/70 dark:border-zinc-800 scrollbar-none flex-1 min-w-0"
              >
                <span
                  aria-hidden="true"
                  style={docDiaSlide.pillStyle}
                  className="pointer-events-none absolute top-0 left-0 z-0 rounded-md bg-[#FDBA30] shadow-xs"
                />
                {['TODOS', ...WEEK_DAYS].map(d => {
                  const isSel = docenteDiaFilter === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-slide-active={isSel ? 'true' : undefined}
                      onClick={() => setDocenteDiaFilter(d)}
                      className={`relative z-10 h-7 px-2.5 text-[10.5px] font-bold rounded-md transition-colors duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${
                        isSel
                          ? (docDiaSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                          : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {d === 'TODOS' ? 'Todos' : WEEK_SHORT[d]}
                    </button>
                  );
                })}
              </div>

              <div
                ref={docPabSlide.containerRef}
                className="relative flex items-center gap-1 bg-slate-100/90 dark:bg-zinc-900/90 p-1 rounded-lg border border-slate-200/80 dark:border-zinc-800 shrink-0"
              >
                <span
                  aria-hidden="true"
                  style={docPabSlide.pillStyle}
                  className="pointer-events-none absolute top-0 left-0 z-0 rounded-md bg-[#FDBA30] shadow-xs"
                />
                {['TODOS', 'A', 'B'].map(pab => {
                  const isPab = docentePabellonFilter === pab;
                  return (
                    <button
                      key={pab}
                      type="button"
                      data-slide-active={isPab ? 'true' : undefined}
                      onClick={() => setDocentePabellonFilter(pab)}
                      className={`relative z-10 h-7 px-2.5 text-[10.5px] font-bold rounded-md transition-colors duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${
                        isPab
                          ? (docPabSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {pab === 'TODOS' ? 'A + B' : `Pab ${pab}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative mt-2">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={docenteSearch}
                onChange={e => setDocenteSearch(e.target.value)}
                placeholder="Buscar por docente, aula, curso, NRC o carrera..."
                className="w-full h-8 pl-8 pr-3 text-[11px] font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
              />
            </div>

            {(docenteDiaFilter !== 'TODOS' || docentePabellonFilter !== 'TODOS' || docenteStatusFilter !== 'TODOS' || docenteSearch.trim()) && (
              <div className="flex flex-wrap items-center gap-1 mt-2">
                {docenteDiaFilter !== 'TODOS' && (
                  <FilterChip label={`Día: ${WEEK_SHORT[docenteDiaFilter]}`} onClear={() => setDocenteDiaFilter('TODOS')} />
                )}
                {docentePabellonFilter !== 'TODOS' && (
                  <FilterChip label={`Pabellón ${docentePabellonFilter}`} onClear={() => setDocentePabellonFilter('TODOS')} />
                )}
                {docenteStatusFilter !== 'TODOS' && (
                  <FilterChip label={`Estado: ${docenteStatusFilter}`} onClear={() => setDocenteStatusFilter('TODOS')} />
                )}
                {docenteSearch.trim() && (
                  <FilterChip label={`"${docenteSearch.trim()}"`} onClear={() => setDocenteSearch('')} tone="sky" />
                )}
              </div>
            )}
          </div>

          {/* KPIs compactos y clicables */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
            <KpiCard
              tone="slate"
              label="Sesiones"
              value={<AnimatedNumber value={attendanceStats.total} />}
              sub={`${attendanceStats.pctAsist}% asistencia`}
              pct={attendanceStats.pctAsist}
              active={docenteStatusFilter === 'TODOS'}
              onClick={() => setDocenteStatusFilter('TODOS')}
            />
            <KpiCard
              tone="emerald"
              label="Puntual"
              value={<AnimatedNumber value={attendanceStats.puntual} />}
              sub={`${attendanceStats.pctPuntual}% del total`}
              pct={attendanceStats.pctPuntual}
              active={docenteStatusFilter === 'PUNTUAL'}
              onClick={() => setDocenteStatusFilter(docenteStatusFilter === 'PUNTUAL' ? 'TODOS' : 'PUNTUAL')}
            />
            <KpiCard
              tone="amber"
              label="Tardanzas"
              value={<AnimatedNumber value={attendanceStats.tarde} />}
              sub="Llegada con retraso"
              pct={attendanceStats.total > 0 ? (attendanceStats.tarde / attendanceStats.total) * 100 : 0}
              active={docenteStatusFilter === 'TARDE'}
              onClick={() => setDocenteStatusFilter(docenteStatusFilter === 'TARDE' ? 'TODOS' : 'TARDE')}
            />
            <KpiCard
              tone="rose"
              label="Faltas"
              value={<AnimatedNumber value={attendanceStats.falta} />}
              sub="Clase no impartida"
              pct={attendanceStats.total > 0 ? (attendanceStats.falta / attendanceStats.total) * 100 : 0}
              active={docenteStatusFilter === 'FALTA'}
              onClick={() => setDocenteStatusFilter(docenteStatusFilter === 'FALTA' ? 'TODOS' : 'FALTA')}
            />
            <KpiCard
              tone="purple"
              label="Suplentes"
              value={<AnimatedNumber value={attendanceStats.suplente} />}
              sub="Docente de reemplazo"
              pct={attendanceStats.total > 0 ? (attendanceStats.suplente / attendanceStats.total) * 100 : 0}
              active={docenteStatusFilter === 'SUPLENTE'}
              onClick={() => setDocenteStatusFilter(docenteStatusFilter === 'SUPLENTE' ? 'TODOS' : 'SUPLENTE')}
            />
            <KpiCard
              tone="slate"
              label="Pendientes"
              value={<AnimatedNumber value={attendanceStats.pendientes} />}
              sub="Sin registro aún"
              pct={attendanceStats.total > 0 ? (attendanceStats.pendientes / attendanceStats.total) * 100 : 0}
              active={docenteStatusFilter === 'PENDIENTE'}
              onClick={() => setDocenteStatusFilter(docenteStatusFilter === 'PENDIENTE' ? 'TODOS' : 'PENDIENTE')}
            />
          </div>

          {/* Tablero de gráficas compacto */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
            <DonutChart
              title="Distribución de asistencia"
              total={attendanceStats.total}
              totalLabel="sesiones"
              centerValue={`${attendanceStats.pctAsist}%`}
              centerLabel="Asistencia"
              activeKey={docenteStatusFilter === 'TODOS' ? null : docenteStatusFilter}
              onSelect={(key) => setDocenteStatusFilter((prev) => (prev === key ? 'TODOS' : key))}
              segments={[
                { key: 'PUNTUAL', label: 'Puntual', val: attendanceStats.puntual, color: '#10b981' },
                { key: 'TARDE', label: 'Tarde', val: attendanceStats.tarde, color: '#f59e0b' },
                { key: 'FALTA', label: 'Falta', val: attendanceStats.falta, color: '#f43f5e' },
                { key: 'SUPLENTE', label: 'Suplente', val: attendanceStats.suplente, color: '#a855f7' },
                {
                  key: 'PENDIENTE',
                  label: 'Pendientes',
                  val: Math.max(0, attendanceStats.total - attendanceStats.puntual - attendanceStats.tarde - attendanceStats.falta - attendanceStats.suplente),
                  color: '#94a3b8'
                }
              ]}
            />

            <ColumnsChart
              title="Asistencia por día"
              items={weeklyColumns}
              mode="overlay"
              color="#FDBA30"
              secondaryColor="#10b981"
              activeKey={docenteDiaFilter === 'TODOS' ? null : docenteDiaFilter}
              onSelect={(key) => setDocenteDiaFilter(docenteDiaFilter === key ? 'TODOS' : key)}
              meta={`${fmtNum(attendanceStats.total)} sesiones`}
            />

            <BarList
              title="Top carreras"
              items={attendanceCarreraItems}
              activeKey={docenteSearch.trim() ? docenteSearch : null}
              onSelect={(name) => setDocenteSearch((prev) => (prev === name ? '' : name))}
              valueFormat={(item) => `${item.pct}%`}
              color="#10b981"
              meta={`${attendanceCarreraItems.length} carreras · % puntual`}
            />
          </div>

          {/* Lista compacta de sesiones filtradas */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[10.5px] font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                Sesiones filtradas ({fmtNum(filteredAttendance.length)})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDocenteStatusFilter('TODOS');
                  setDocenteDiaFilter('TODOS');
                  setDocentePabellonFilter('TODOS');
                  setDocenteSearch('');
                }}
                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Limpiar filtros
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[320px] overflow-y-auto">
              {filteredAttendance.slice(0, 40).map(item => {
                const p = (item.puntualidad || '').toUpperCase();
                const a = (item.asistencia || '').toUpperCase();
                const obsClean = cleanCell(item.observacion);
                const isSpFalta = ['CLASE REMOTA', 'CLASE ADELANTADA', 'NO CORRESPONDE A LA SEMANA', 'NO LE CORRESPONDE EN LA SEMANA'].includes(obsClean.toUpperCase());
                const isPuntual = p === 'PUNTUAL';
                const isTarde = p === 'TARDE';
                const isFalta = a === 'NO' || isSpFalta;
                const isSuplente = a.includes('REEMPLAZO');

                return (
                  <div key={item.id} className="py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 text-xs">
                    <div className="flex items-start sm:items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 font-mono font-black text-[10.5px] text-slate-900 dark:text-white shrink-0">
                        {item.aula}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-[11.5px] text-slate-900 dark:text-white truncate">
                          {cleanCell(item.docente)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                          {[cleanCell(item.curso), cleanCell(item.carrera)].filter(Boolean).join(' · ')}
                        </div>
                        {obsClean && (
                          <div className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                            isFalta
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200/80 dark:border-rose-800/60'
                              : isTarde
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200/80 dark:border-amber-800/60'
                              : 'bg-slate-100 dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                          }`}>
                            <span>Obs: {obsClean}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-9 sm:pl-0">
                      <span className="font-mono text-[10px] text-slate-600 dark:text-zinc-400">
                        {item.horaInicioProg} {item.horaInicioReal ? `(Real: ${item.horaInicioReal})` : ''}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded-full font-black text-[9px] ${
                        isPuntual
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : isTarde
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          : isFalta
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                          : isSuplente
                          ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                          : 'bg-slate-100 dark:bg-zinc-800 text-slate-500'
                      }`}>
                        {isPuntual ? 'PUNTUAL' : isTarde ? 'TARDE' : isFalta ? 'FALTA' : isSuplente ? 'SUPLENTE' : 'PENDIENTE'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PESTAÑA 3: PRÉSTAMOS DE MATERIAL                          */}
      {/* ======================================================== */}
      {activeSectionTab === 'tickets' && (
        <div key="tickets" className={`space-y-2.5 ${sectionAnimClass}`}>
          {/* KPIs compactos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiCard
              tone="slate"
              label="Total préstamos"
              value={<AnimatedNumber value={ticketsStats.total} />}
              sub="Histórico"
              pct={100}
              active={ticketStatusFilter === 'TODOS'}
              onClick={() => setTicketStatusFilter('TODOS')}
            />
            <KpiCard
              tone="amber"
              label="En aula"
              value={<AnimatedNumber value={ticketsStats.activos} />}
              sub="Por devolver"
              pct={ticketsStats.total > 0 ? (ticketsStats.activos / ticketsStats.total) * 100 : 0}
              active={ticketStatusFilter === 'ACTIVOS'}
              onClick={() => setTicketStatusFilter(ticketStatusFilter === 'ACTIVOS' ? 'TODOS' : 'ACTIVOS')}
            />
            <KpiCard
              tone="emerald"
              label="Devueltos"
              value={<AnimatedNumber value={ticketsStats.devueltos} />}
              sub="Conformes"
              pct={ticketsStats.total > 0 ? (ticketsStats.devueltos / ticketsStats.total) * 100 : 0}
              active={ticketStatusFilter === 'DEVUELTOS'}
              onClick={() => setTicketStatusFilter(ticketStatusFilter === 'DEVUELTOS' ? 'TODOS' : 'DEVUELTOS')}
            />
            <KpiCard
              tone="sky"
              label="Tipos"
              value={<AnimatedNumber value={ticketsStats.typeCount} />}
              sub="Categorías"
              pct={100}
            />
          </div>

          {/* Filtros: tipo de solicitud + búsqueda */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-2.5 shadow-xs space-y-2">
            <div className="flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setTicketTipoFilter('TODOS')}
                  className={`h-6 px-2 rounded-md text-[10px] font-bold transition ${
                    ticketTipoFilter === 'TODOS'
                      ? 'bg-[#FDBA30] text-slate-950'
                      : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Todos
                </button>
                {ticketsStats.sortedTypes.slice(0, 6).map((type) => {
                  const isSel = ticketTipoFilter === type.key;
                  return (
                    <button
                      key={type.key}
                      type="button"
                      onClick={() => setTicketTipoFilter(isSel ? 'TODOS' : type.key)}
                      title={type.key}
                      className={`h-6 px-2 rounded-md text-[10px] font-bold transition max-w-[150px] truncate ${
                        isSel
                          ? 'bg-[#FDBA30] text-slate-950'
                          : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      {type.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={ticketSearch}
                  onChange={e => setTicketSearch(e.target.value)}
                  placeholder="Buscar por solicitante, aula, asistente o descripción..."
                  className="w-full h-8 pl-8 pr-3 text-[11px] font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
                />
              </div>
              <span className="hidden sm:inline text-[9.5px] font-mono font-bold text-slate-400 dark:text-zinc-500 shrink-0">
                {fmtNum(filteredTickets.length)} resultados
              </span>
            </div>

            {(ticketTipoFilter !== 'TODOS' || ticketDiaFilter !== 'TODOS' || ticketStatusFilter !== 'TODOS' || ticketSearch.trim()) && (
              <div className="flex flex-wrap items-center gap-1">
                {ticketStatusFilter !== 'TODOS' && (
                  <FilterChip label={`Estado: ${ticketStatusFilter}`} onClear={() => setTicketStatusFilter('TODOS')} />
                )}
                {ticketTipoFilter !== 'TODOS' && (
                  <FilterChip
                    label={`Tipo: ${ticketsStats.sortedTypes.find((type) => type.key === ticketTipoFilter)?.label || 'Seleccionado'}`}
                    onClear={() => setTicketTipoFilter('TODOS')}
                  />
                )}
                {ticketDiaFilter !== 'TODOS' && (
                  <FilterChip label={`Día: ${WEEK_SHORT[ticketDiaFilter] || ticketDiaFilter}`} onClear={() => setTicketDiaFilter('TODOS')} />
                )}
                {ticketSearch.trim() && (
                  <FilterChip label={`"${ticketSearch.trim()}"`} onClear={() => setTicketSearch('')} tone="sky" />
                )}
              </div>
            )}
          </div>

          {/* Tablero de gráficas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
            <DonutChart
              title="Estado de préstamos"
              total={ticketsStats.total}
              totalLabel="préstamos"
              centerValue={ticketsStats.activos}
              centerLabel="En aula"
              activeKey={ticketStatusFilter === 'TODOS' ? null : ticketStatusFilter}
              onSelect={(key) => setTicketStatusFilter((prev) => (prev === key ? 'TODOS' : key))}
              segments={[
                { key: 'ACTIVOS', label: 'En aula', val: ticketsStats.activos, color: '#f59e0b' },
                { key: 'DEVUELTOS', label: 'Devueltos', val: ticketsStats.devueltos, color: '#10b981' }
              ]}
            />

            <BarList
              title="Tipo de solicitud"
              items={ticketsStats.sortedTypes.slice(0, 6)}
              activeKey={ticketTipoFilter === 'TODOS' ? null : ticketTipoFilter}
              onSelect={(key) => setTicketTipoFilter(ticketTipoFilter === key ? 'TODOS' : key)}
              color="#f59e0b"
              meta={`${fmtNum(ticketsStats.typeCount)} tipos`}
            />

            <ColumnsChart
              title="Préstamos por día"
              items={ticketsStats.byDay}
              activeKey={ticketDiaFilter === 'TODOS' ? null : ticketDiaFilter}
              onSelect={(key) => setTicketDiaFilter(ticketDiaFilter === key ? 'TODOS' : key)}
              color="#0ea5e9"
              meta={`${fmtNum(ticketsStats.total)} registros`}
            />

            <BarList
              title="Top asistentes"
              items={ticketsStats.sortedAssistants.slice(0, 6)}
              activeKey={ticketSearch.trim() ? ticketSearch : null}
              onSelect={(name) => setTicketSearch((prev) => (prev === name ? '' : name))}
              color="#0ea5e9"
              meta={`${ticketsStats.sortedAssistants.length} asistentes`}
            />
          </div>

          {/* Lista compacta */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[10.5px] font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                Préstamos filtrados ({fmtNum(filteredTickets.length)})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setTicketStatusFilter('TODOS');
                  setTicketTipoFilter('TODOS');
                  setTicketDiaFilter('TODOS');
                  setTicketSearch('');
                }}
                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Limpiar filtros
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[320px] overflow-y-auto">
              {filteredTickets.slice(0, 40).map(t => {
                const estado = String(t.estado || '').toUpperCase();
                const isDevuelto = estado === 'ATENDIDO' || estado === 'DEVUELTO' || estado === 'ENTREGADO';
                const cargoNum = formatCargoNumber(t);
                return (
                  <div key={t.id} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 font-mono font-black text-[10px] shrink-0">
                        {cargoNum}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-[11.5px] text-slate-900 dark:text-white truncate">
                          [{t.ambiente || 'DOCENCIA'}] {shortTicketType(t.tipoSolicitud || 'MATERIAL')}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                          {[t.recibidoPor || t.descripcionSolucion, t.fecha].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[10px] text-slate-500">
                        {t.horaReporte || '--:--'}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded-full font-black text-[9px] ${
                        isDevuelto
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      }`}>
                        {isDevuelto ? 'DEVUELTO' : 'EN AULA'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PESTAÑA 4: HOJAS MANUALES                                */}
      {/* ======================================================== */}
      {activeSectionTab === 'manual-sheets' && (
        <div key="manual-sheets" className={`space-y-2.5 ${sectionAnimClass}`}>
          {/* KPIs compactos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiCard
              tone="slate"
              label="Hojas emitidas"
              value={<AnimatedNumber value={manualSheetsStats.total} />}
              sub="Clases extraordinarias"
              pct={100}
              active={manualFirmaFilter === 'TODOS' && manualMesFilter === 'TODOS'}
              onClick={() => { setManualFirmaFilter('TODOS'); setManualMesFilter('TODOS'); }}
            />
            <KpiCard
              tone="emerald"
              label="Firmadas"
              value={<AnimatedNumber value={manualSheetsStats.firmadas} />}
              sub={`${manualSheetsStats.total > 0 ? Math.round((manualSheetsStats.firmadas / manualSheetsStats.total) * 100) : 0}% del total`}
              pct={manualSheetsStats.total > 0 ? (manualSheetsStats.firmadas / manualSheetsStats.total) * 100 : 0}
              active={manualFirmaFilter === 'FIRMADO'}
              onClick={() => setManualFirmaFilter(manualFirmaFilter === 'FIRMADO' ? 'TODOS' : 'FIRMADO')}
            />
            <KpiCard
              tone="amber"
              label="Pendientes"
              value={<AnimatedNumber value={manualSheetsStats.pendientes} />}
              sub="Por regularizar"
              pct={manualSheetsStats.total > 0 ? (manualSheetsStats.pendientes / manualSheetsStats.total) * 100 : 0}
              active={manualFirmaFilter === 'PENDIENTE'}
              onClick={() => setManualFirmaFilter(manualFirmaFilter === 'PENDIENTE' ? 'TODOS' : 'PENDIENTE')}
            />
            <KpiCard
              tone="purple"
              label="Carreras"
              value={<AnimatedNumber value={manualSheetsStats.carreraCount} />}
              sub="Con hojas registradas"
              pct={100}
            />
          </div>

          {/* Filtros compactos */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-2.5 shadow-xs space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={manualSearch}
                  onChange={e => setManualSearch(e.target.value)}
                  placeholder="Buscar hoja por docente, curso, NRC, motivo o carrera..."
                  className="w-full h-8 pl-8 pr-3 text-[11px] font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
                />
              </div>
              <span className="hidden sm:inline text-[9.5px] font-mono font-bold text-slate-400 dark:text-zinc-500 shrink-0">
                {fmtNum(filteredManualSheets.length)} resultados
              </span>
            </div>

            {(manualFirmaFilter !== 'TODOS' || manualMesFilter !== 'TODOS' || manualSearch.trim()) && (
              <div className="flex flex-wrap items-center gap-1">
                {manualFirmaFilter !== 'TODOS' && (
                  <FilterChip label={`Firma: ${manualFirmaFilter}`} onClear={() => setManualFirmaFilter('TODOS')} tone="purple" />
                )}
                {manualMesFilter !== 'TODOS' && (
                  <FilterChip label={`Mes: ${monthLabel(manualMesFilter)}`} onClear={() => setManualMesFilter('TODOS')} tone="purple" />
                )}
                {manualSearch.trim() && (
                  <FilterChip label={`"${manualSearch.trim()}"`} onClear={() => setManualSearch('')} tone="sky" />
                )}
              </div>
            )}
          </div>

          {/* Tablero de gráficas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
            <DonutChart
              title="Motivos de emisión"
              total={manualSheetsStats.total}
              totalLabel="hojas"
              centerValue={manualSheetsStats.total}
              centerLabel="Hojas"
              activeKey={manualSearch.trim() && manualSheetsStats.motiveSegments.some((segment) => segment.key === manualSearch.trim().toUpperCase()) ? manualSearch.trim().toUpperCase() : null}
              onSelect={(key) => {
                if (key === 'OTROS') {
                  setManualSearch('');
                  return;
                }
                setManualSearch((prev) => (prev === key ? '' : key));
              }}
              segments={manualSheetsStats.motiveSegments}
            />

            <BarList
              title="Top carreras"
              items={manualSheetsStats.byCarrera}
              activeKey={manualSearch.trim() ? manualSearch : null}
              onSelect={(name) => setManualSearch((prev) => (prev === name ? '' : name))}
              color="#8b5cf6"
              meta={`${manualSheetsStats.carreraCount} carreras`}
            />

            <ColumnsChart
              title="Hojas por mes"
              items={manualSheetsStats.byMonth}
              activeKey={manualMesFilter === 'TODOS' ? null : manualMesFilter}
              onSelect={(key) => setManualMesFilter(manualMesFilter === key ? 'TODOS' : key)}
              color="#8b5cf6"
              meta={`${fmtNum(manualSheetsStats.total)} hojas`}
            />

            <BarList
              title="Top asistentes"
              items={manualSheetsStats.byAsistente}
              activeKey={manualSearch.trim() ? manualSearch : null}
              onSelect={(name) => setManualSearch((prev) => (prev === name ? '' : name))}
              color="#0ea5e9"
              meta="Atenciones registradas"
            />
          </div>

          {/* Lista compacta */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[10.5px] font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                Hojas filtradas ({fmtNum(filteredManualSheets.length)})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setManualFirmaFilter('TODOS');
                  setManualMesFilter('TODOS');
                  setManualSearch('');
                }}
                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Limpiar filtros
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[320px] overflow-y-auto">
              {filteredManualSheets.slice(0, 40).map(m => {
                const signed = hasManualSignature(m);
                return (
                  <div key={m.id} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-950 dark:text-purple-300 font-mono font-black text-[10px] shrink-0">
                        {m.codigo || m.n_hoja || 'LN1'}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-[11.5px] text-slate-900 dark:text-white truncate">
                          {cleanCell(m.docente) || 'Sin docente'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                          {[m.curso, m.carrera, m.fecha, m.motivo].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-full font-black text-[9px] shrink-0 ${
                      signed
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                    }`}>
                      {signed ? 'FIRMADO' : 'PENDIENTE'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PESTAÑA 5: RESERVA DE ESPACIOS                           */}
      {/* ======================================================== */}
      {activeSectionTab === 'reservations' && (
        <div key="reservations" className={`space-y-2.5 ${sectionAnimClass}`}>
          {/* KPIs compactos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiCard
              tone="sky"
              label="Total reservas"
              value={<AnimatedNumber value={reservationsStats.total} />}
              sub={`${fmtNum(reservationsStats.pabA)} A · ${fmtNum(reservationsStats.pabB)} B`}
              onClick={() => { setReservaPabellonFilter('TODOS'); setReservaDiaFilter('TODOS'); setReservaMesFilter('TODOS'); }}
            />
            <KpiCard
              tone="slate"
              label="Aulas atendidas"
              value={<AnimatedNumber value={reservationsStats.aulasUnicas} />}
              sub="Ambientes distintos"
            />
            <KpiCard
              tone="amber"
              label="Horas reservadas"
              value={<AnimatedNumber value={reservationsStats.horasReservadas} />}
              sub="Horas programadas"
            />
            <KpiCard
              tone="emerald"
              label="Días programados"
              value={<AnimatedNumber value={reservationsStats.diasProgramados} />}
              sub="Con reservas"
            />
          </div>

          {/* Filtros compactos */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-2.5 shadow-xs space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative w-full sm:flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={reservaSearch}
                  onChange={e => setReservaSearch(e.target.value)}
                  placeholder="Buscar por docente, aula, detalle o ubicación..."
                  className="w-full h-8 pl-8 pr-3 text-[11px] font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
                />
              </div>
              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <div
                  ref={resPabSlide.containerRef}
                  className="relative flex items-center gap-1 bg-slate-100/90 dark:bg-zinc-900/90 p-1 rounded-lg border border-slate-200/80 dark:border-zinc-800 shrink-0"
                >
                  <span
                    aria-hidden="true"
                    style={resPabSlide.pillStyle}
                    className="pointer-events-none absolute top-0 left-0 z-0 rounded-md bg-[#FDBA30] shadow-xs"
                  />
                  {['TODOS', 'A', 'B'].map(pab => (
                    <button
                      key={pab}
                      type="button"
                      data-slide-active={reservaPabellonFilter === pab ? 'true' : undefined}
                      onClick={() => setReservaPabellonFilter(pab)}
                      className={`relative z-10 h-7 px-2.5 text-[10.5px] font-bold rounded-md transition-colors duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${
                        reservaPabellonFilter === pab
                          ? (resPabSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {pab === 'TODOS' ? 'Todos' : `Pab ${pab}`}
                    </button>
                  ))}
                </div>
                <span className="text-[9.5px] font-mono font-bold text-slate-400 dark:text-zinc-500 shrink-0">
                  {fmtNum(filteredReservations.length)} resultados
                </span>
              </div>
            </div>

            {(reservaPabellonFilter !== 'TODOS' || reservaDiaFilter !== 'TODOS' || reservaMesFilter !== 'TODOS' || reservaSearch.trim()) && (
              <div className="flex flex-wrap items-center gap-1">
                {reservaPabellonFilter !== 'TODOS' && (
                  <FilterChip label={`Pabellón ${reservaPabellonFilter}`} onClear={() => setReservaPabellonFilter('TODOS')} tone="sky" />
                )}
                {reservaDiaFilter !== 'TODOS' && (
                  <FilterChip label={`Día: ${WEEK_SHORT[reservaDiaFilter] || reservaDiaFilter}`} onClear={() => setReservaDiaFilter('TODOS')} tone="sky" />
                )}
                {reservaMesFilter !== 'TODOS' && (
                  <FilterChip label={`Mes: ${monthLabel(reservaMesFilter)}`} onClear={() => setReservaMesFilter('TODOS')} tone="sky" />
                )}
                {reservaSearch.trim() && (
                  <FilterChip label={`"${reservaSearch.trim()}"`} onClear={() => setReservaSearch('')} tone="amber" />
                )}
              </div>
            )}
          </div>

          {/* Tablero de gráficas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
            <DonutChart
              title="Ocupación por pabellón"
              total={reservationsStats.total}
              totalLabel="reservas"
              centerValue={reservationsStats.total}
              centerLabel="Reservas"
              activeKey={reservaPabellonFilter === 'TODOS' ? null : reservaPabellonFilter}
              onSelect={(key) => setReservaPabellonFilter(reservaPabellonFilter === key ? 'TODOS' : key)}
              segments={[
                { key: 'A', label: 'Pabellón A', val: reservationsStats.pabA, color: '#f59e0b' },
                { key: 'B', label: 'Pabellón B', val: reservationsStats.pabB, color: '#0ea5e9' },
                { key: 'OTROS', label: 'Otros', val: reservationsStats.other, color: '#94a3b8' }
              ].filter((segment) => segment.key !== 'OTROS' || segment.val > 0)}
            />

            <BarList
              title="Top aulas solicitadas"
              items={reservationsStats.sortedRooms}
              activeKey={reservaSearch.trim() ? reservaSearch : null}
              onSelect={(room) => setReservaSearch((prev) => (prev === room ? '' : room))}
              color="#0ea5e9"
              meta={`${fmtNum(reservationsStats.aulasUnicas)} aulas`}
            />

            <ColumnsChart
              title="Reservas por día"
              items={reservationsStats.byDay}
              activeKey={reservaDiaFilter === 'TODOS' ? null : reservaDiaFilter}
              onSelect={(key) => setReservaDiaFilter(reservaDiaFilter === key ? 'TODOS' : key)}
              color="#0ea5e9"
              meta={`${fmtNum(reservationsStats.total)} reservas`}
            />

            <BarList
              title="Reservas por mes"
              items={reservationsStats.byMonth}
              activeKey={reservaMesFilter === 'TODOS' ? null : reservaMesFilter}
              onSelect={(key) => setReservaMesFilter(reservaMesFilter === key ? 'TODOS' : key)}
              color="#FDBA30"
              meta={`${reservationsStats.byMonth.length} meses`}
            />
          </div>

          {/* Lista compacta */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[10.5px] font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                Reservas filtradas ({fmtNum(filteredReservations.length)})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setReservaPabellonFilter('TODOS');
                  setReservaDiaFilter('TODOS');
                  setReservaMesFilter('TODOS');
                  setReservaSearch('');
                }}
                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Limpiar filtros
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[320px] overflow-y-auto">
              {filteredReservations.slice(0, 40).map(r => {
                const room = r.aula || r.ambiente || 'SEDE';
                const priority = String(r.prioridad || 'NORMAL').toUpperCase();
                return (
                  <div key={r.id} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/60 text-sky-950 dark:text-sky-300 font-mono font-black text-[10px] shrink-0">
                        {room}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-[11.5px] text-slate-900 dark:text-white truncate">
                          {cleanCell(r.docente) || 'Reserva de espacio'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                          {[r.detalle || r.motivo || 'Uso académico', r.fecha, [r.inicio, r.final].filter(Boolean).join(' - ')].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[9.5px] text-slate-500 dark:text-zinc-400">
                        {r.usuario || 'OPERACIONES'}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded-full font-black text-[9px] ${
                        priority === 'IMPORTANTE'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
                      }`}>
                        {priority}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Sincronización & Respaldo de Datos (Desplazado al final del Dashboard) */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Base de Datos SQLite & Excel Maestro
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
              Sincronización y Exportación
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Sincroniza cambios desde CONTROL DOCENTE.xlsx preservando asistencias o descarga una copia actualizada.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <div className="relative ml-auto sm:ml-0" ref={dropdownRef}>
              {/* Boton Pequeño Solo con el Logo/Icono */}
              <button
                type="button"
                onClick={() => isMenuOpen ? excelMenuFade.requestClose(() => setIsMenuOpen(false)) : setIsMenuOpen(true)}
                title="Gestion de Excel & OneDrive"
                className="w-10 h-10 rounded-xl bg-[#FDBA30] hover:bg-[#ffc642] text-slate-950 shadow-xs transition-all active:scale-95 inline-flex items-center justify-center shrink-0"
              >
                <Database className="w-5 h-5 stroke-[2.4]" />
              </button>

              {/* Menu Flotante Desplegable Hacia Arriba - Con Fade In y Fade Out Suave */}
              {excelMenuFade.shouldRender && (
                <div className={`absolute right-0 bottom-full mb-2 w-72 sm:w-80 bg-white dark:bg-[#121216] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-zinc-800 p-2 z-50 ${excelMenuFade.dropdownClass} space-y-1`}>
                  {/* 1. Vincular / Abrir Excel de OneDrive en Tiempo Real */}
                  <button
                    type="button"
                    disabled={syncing || importing}
                    onClick={() => {
                      excelMenuFade.requestClose(() => {
                        setIsMenuOpen(false);
                        setShowOneDriveModal(true);
                      });
                    }}
                    className="w-full p-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-sky-950/40 text-left transition flex items-start gap-3 group active:scale-98 disabled:opacity-50"
                  >
                    <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Cloud className="w-4 h-4 stroke-[2.2]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-sky-900 dark:text-sky-300 flex items-center justify-between gap-1">
                        <span className="truncate">
                          {liveExcel.linked
                            ? `OneDrive Activo (${liveExcel.fileName})`
                            : 'OneDrive: CONTROL DOCENTE - TEST.xlsx'}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500 text-white font-black shrink-0 whitespace-nowrap">
                          CONECTADO
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        Abrir o sincronizar en tiempo real con tu archivo en OneDrive UPN.
                      </p>
                    </div>
                  </button>

                  {/* 2. Descargar Copia de Respaldo (.xlsx) */}
                  <button
                    type="button"
                    disabled={syncing || importing}
                    onClick={() => {
                      excelMenuFade.requestClose(() => {
                        setIsMenuOpen(false);
                        handleExportExcel();
                      });
                    }}
                    className="w-full p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800/80 text-left transition flex items-start gap-3 group active:scale-98 disabled:opacity-50"
                  >
                    <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Download className="w-4 h-4 stroke-[2.2]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Descargar Copia de Respaldo (.xlsx)
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        Descargar archivo Excel con la información actualizada de asistencias y atenciones.
                      </p>
                    </div>
                  </button>

                  {/* 3. Limpiar Registros de Asistencia (Cols. N a R: Inicio Real, Fin Real, Asistencia, Puntualidad y Observación) */}
                  <button
                    type="button"
                    disabled={syncing || importing || isClearingColumns}
                    onClick={() => {
                      excelMenuFade.requestClose(() => {
                        setIsMenuOpen(false);
                        setShowClearConfirmModal(true);
                      });
                    }}
                    className="w-full p-2.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-left transition flex items-start gap-3 group active:scale-98 disabled:opacity-50 border-t border-slate-100 dark:border-zinc-800/80 pt-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Eraser className="w-4 h-4 stroke-[2.2]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-rose-950 dark:text-rose-200">
                        Limpiar Registros de Asistencia
                      </div>
                      <p className="text-[10px] text-rose-600/80 dark:text-rose-300/80 mt-0.5 leading-snug">
                        Limpiar columnas N a R (Inicio Real, Fin Real, Asistencia, Puntualidad y Observación).
                      </p>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {syncMessage && (
          <div className="mt-3 text-xs bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 px-3.5 py-2 rounded-xl font-medium animate-in fade-in">
            {syncMessage}
          </div>
        )}
      </div>

      {/* Firma Sobria de Autor tipo Marca de Agua - Fuera de la tarjeta, hasta abajo en la parte negra */}
      <div className="pt-24 sm:pt-32 pb-4 flex flex-col items-center justify-center select-none pointer-events-none">
        <div className="flex items-center gap-3 w-full max-w-xs mb-3.5 opacity-40 dark:opacity-20">
          <div className="flex-1 h-px bg-gradient-to-r from-transparent to-slate-400 dark:to-zinc-700" />
          <div className="w-1.5 h-1.5 rounded-full bg-[#FDBA30] shadow-[0_0_8px_rgba(253,186,48,0.5)]" />
          <div className="flex-1 h-px bg-gradient-to-l from-transparent to-slate-400 dark:to-zinc-700" />
        </div>

        <div className="flex items-center gap-2 text-slate-400/80 dark:text-zinc-500 text-[11px] sm:text-xs font-mono tracking-widest uppercase">
          <span className="opacity-75">Desarrollado por</span>
          <span className="font-bold text-slate-600 dark:text-zinc-300 tracking-[0.18em]">
            Tayron Salinas
          </span>
        </div>

        <span className="text-[9px] font-mono tracking-[0.25em] text-slate-400/50 dark:text-zinc-600 uppercase mt-1">
          UPN Control Docente &bull; Sede Comas
        </span>
      </div>

      {/* Modal de Confirmación para Limpiar Columnas de Asistencia (N a R) */}
      {clearConfirmFade.shouldRender && typeof document !== 'undefined' && createPortal(
        <div
          className={`fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 ${clearConfirmFade.backdropClass}`}
          onClick={() => !isClearingColumns && clearConfirmFade.requestClose(() => setShowClearConfirmModal(false))}
        >
          <div
            className={`apple-liquid-modal rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-200/80 dark:border-rose-900/60 bg-white dark:bg-[#121216] ${clearConfirmFade.modalClass} overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3.5 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Eraser className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                  Limpiar Registros de Asistencia
                </h3>
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                  Restablecer columnas N, O, P, Q y R
                </p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-zinc-900/80 rounded-2xl p-4 border border-slate-200/80 dark:border-zinc-800 text-xs text-slate-600 dark:text-zinc-300 space-y-2 mb-5">
              <p className="font-semibold text-slate-900 dark:text-white">
                ¿Estás seguro de que deseas limpiar los datos de asistencia?
              </p>
              <p className="leading-relaxed">
                Esta acción reiniciará a su estado vacío o inicial las 5 columnas de Control Docente:
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1 font-mono text-[11px]">
                <div className="bg-white dark:bg-zinc-800/80 p-2 rounded-lg border border-slate-200 dark:border-zinc-700">
                  <span className="font-bold text-amber-600 dark:text-amber-400">Col N:</span> Hora Inicio Real
                </div>
                <div className="bg-white dark:bg-zinc-800/80 p-2 rounded-lg border border-slate-200 dark:border-zinc-700">
                  <span className="font-bold text-amber-600 dark:text-amber-400">Col O:</span> Hora Final Real
                </div>
                <div className="bg-white dark:bg-zinc-800/80 p-2 rounded-lg border border-slate-200 dark:border-zinc-700">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">Col P:</span> Asistencia
                </div>
                <div className="bg-white dark:bg-zinc-800/80 p-2 rounded-lg border border-slate-200 dark:border-zinc-700">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">Col Q:</span> Puntualidad
                </div>
                <div className="col-span-2 bg-white dark:bg-zinc-800/80 p-2 rounded-lg border border-slate-200 dark:border-zinc-700">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">Col R:</span> Observación
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 pt-1">
                {liveExcel.linked ? '⚡ Se sincronizará inmediatamente con tu archivo Excel de OneDrive.' : '💡 La estructura de clases y horarios se mantendrán intactos.'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isClearingColumns}
                onClick={() => clearConfirmFade.requestClose(() => setShowClearConfirmModal(false))}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition active:scale-95 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isClearingColumns}
                onClick={handleExecuteClearColumns}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center gap-2 active:scale-95 disabled:opacity-60 shadow-md shadow-rose-600/20"
              >
                {isClearingColumns ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Limpiando...</span>
                  </>
                ) : (
                  <>
                    <Eraser className="w-4 h-4 stroke-[2.2]" />
                    <span>Sí, Limpiar Columnas</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <OneDriveSyncModal
        isOpen={showOneDriveModal}
        onClose={() => setShowOneDriveModal(false)}
        liveExcel={liveExcel}
        onStatusMessage={(msg) => {
          setSyncMessage(msg);
          setTimeout(() => setSyncMessage(''), 6000);
        }}
      />

      {/* Modal de Confirmación Moderno para Importar Excel */}
      <ConfirmModal
        isOpen={Boolean(importConfirmData)}
        onClose={() => setImportConfirmData(null)}
        onConfirm={handleExecuteImport}
        title="¿Jalar y Sincronizar Data de Excel?"
        subtitle={importConfirmData?.file?.name ? `Archivo: ${importConfirmData.file.name}` : undefined}
        message="¿Deseas importar y actualizar toda esta data de tu archivo Excel hacia la aplicación?"
        details={importConfirmData ? [
          { label: 'Clases programadas', value: `${importConfirmData.parsedClasses?.length || 0} clases` },
          { label: 'Atenciones / Préstamos', value: `${importConfirmData.parsedTickets?.length || 0} registros` },
          { label: 'Hojas de Asistencia', value: `${importConfirmData.parsedManualSheets?.length || 0} hojas` },
          { label: 'Reservas', value: `${importConfirmData.parsedReservas?.length || 0} reservas` }
        ] : []}
        confirmText="Sí, Jalar Data"
        cancelText="Cancelar"
        variant="primary"
        icon={Upload}
      />
    </div>
  );
}
