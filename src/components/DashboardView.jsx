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

function AnimatedDonutChart({ title, total = 0, totalLabel = 'total', centerValue, centerLabel, segments = [], activeKey = null, onSelect }) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  let acc = 0;
  const activeSeg = segments.find((s) => s.key === (hoveredKey || activeKey));

  return (
    <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 sm:p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
        <span className="text-[10.5px] font-mono font-bold text-slate-400 dark:text-zinc-500">
          {total} {totalLabel}
        </span>
      </div>

      {total > 0 ? (
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 shrink-0">
            <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                className="text-slate-100 dark:text-zinc-800/80"
              />
              {segments.map((seg) => {
                if (!seg.val || seg.val <= 0) return null;
                const len = (seg.val / total) * circ;
                const offset = -acc;
                acc += len;
                const isEmphasized = hoveredKey === seg.key || activeKey === seg.key;
                return (
                  <circle
                    key={seg.key}
                    cx="56"
                    cy="56"
                    r={radius}
                    fill="none"
                    stroke={seg.stroke}
                    strokeWidth={isEmphasized ? 13 : 10}
                    strokeDasharray={`${Math.max(0, len - 1.5)} ${circ}`}
                    strokeDashoffset={offset}
                    strokeLinecap="round"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => onSelect && onSelect(seg.key)}
                    style={{
                      transition: 'stroke-dasharray 550ms cubic-bezier(0.22,1,0.36,1), stroke-dashoffset 550ms cubic-bezier(0.22,1,0.36,1), stroke-width 180ms ease'
                    }}
                    className={onSelect ? 'cursor-pointer' : ''}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
              <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-none">
                {activeSeg ? activeSeg.val : centerValue}
              </span>
              <span className="text-[8.5px] font-bold uppercase text-slate-400 dark:text-zinc-500 mt-0.5 truncate max-w-[64px]">
                {activeSeg ? activeSeg.label : centerLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
            {segments.map((chip) => {
              const isSelected = activeKey === chip.key;
              const isHover = hoveredKey === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onMouseEnter={() => setHoveredKey(chip.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => onSelect && onSelect(chip.key)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border active:scale-95 transition-all duration-200 ${onSelect ? 'cursor-pointer' : 'cursor-default'} ${
                    isSelected || isHover
                      ? 'bg-amber-500/15 border-amber-400 text-slate-950 dark:text-white scale-[1.03]'
                      : 'bg-slate-50 dark:bg-zinc-900 border-slate-200/70 dark:border-zinc-800 hover:border-amber-400 text-slate-700 dark:text-zinc-300'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${chip.dot}`} />
                  <span>{chip.label} ({chip.val})</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-400 dark:text-zinc-500">Sin datos disponibles.</p>
      )}
    </div>
  );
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
  const [ticketMaterialFilter, setTicketMaterialFilter] = useState('TODOS');
  const [ticketSearch, setTicketSearch] = useState('');

  // Filtros interactivos para Hojas Manuales
  const [manualFirmaFilter, setManualFirmaFilter] = useState('TODOS');
  const [manualSearch, setManualSearch] = useState('');

  // Filtros interactivos para Reserva de Espacios
  const [reservaPabellonFilter, setReservaPabellonFilter] = useState('TODOS');
  const [reservaSearch, setReservaSearch] = useState('');

  // Sliding pill indicators
  const sectionTabSlide = useSlidingIndicator(activeSectionTab, [stats, loading]);
  const resumenDiaSlide = useSlidingIndicator(selectedDia, [activeSectionTab, stats, loading]);
  const docDiaSlide = useSlidingIndicator(docenteDiaFilter, [activeSectionTab, stats]);
  const docPabSlide = useSlidingIndicator(docentePabellonFilter, [activeSectionTab, stats]);
  const ticketMatSlide = useSlidingIndicator(ticketMaterialFilter, [activeSectionTab, stats]);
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

  const cleanMaterialName = (mat) => {
    const raw = String(mat || '').toUpperCase().trim();
    if (raw.includes('PROYECTOR')) return 'PROYECTOR';
    if (raw.includes('HDMI')) return 'CABLE HDMI';
    if (raw.includes('PUNTERO')) return 'PUNTERO';
    if (raw.includes('MOUSE')) return 'MOUSE';
    if (raw.includes('CAMARA WEB') || raw.includes('CÁMARA WEB') || raw.includes('WEBCAM')) return 'CAMARA WEB';
    if (raw.includes('ADAPTADOR')) return 'ADAPTADOR';
    if (raw.includes('AUDIFONOS') || raw.includes('AUDÍFONOS')) return 'AUDIFONOS';
    if (raw.includes('CUTTING')) return 'CUTTING';
    if (raw.includes('RED') || raw.includes('ETHERNET')) return 'CABLE DE RED';
    return raw || 'OTROS';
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
      if (p === 'PUNTUAL') puntual++;
      else if (p === 'TARDE') tarde++;
      else if (a === 'NO' || isSpFalta) falta++;
      else if (a.includes('REEMPLAZO')) suplente++;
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

  // 2. Préstamos Analytics
  const filteredTickets = useMemo(() => {
    return ticketsData.filter(t => {
      const isDevuelto = t.estado === 'ATENDIDO' || t.estado === 'DEVUELTO';
      if (ticketStatusFilter === 'ACTIVOS' && isDevuelto) return false;
      if (ticketStatusFilter === 'DEVUELTOS' && !isDevuelto) return false;

      if (ticketMaterialFilter !== 'TODOS') {
        const mat = cleanMaterialName(t.tipoSolicitud || t.descripcionSolucion);
        if (mat !== ticketMaterialFilter) return false;
      }

      if (ticketSearch.trim()) {
        const q = ticketSearch.toLowerCase();
        const desc = (t.descripcionSolucion || '').toLowerCase();
        const tipo = (t.tipoSolicitud || '').toLowerCase();
        const amb = (t.ambiente || '').toLowerCase();
        const rec = (t.recibidoPor || '').toLowerCase();
        const resp = (t.responsable || '').toLowerCase();
        if (!desc.includes(q) && !tipo.includes(q) && !amb.includes(q) && !rec.includes(q) && !resp.includes(q)) return false;
      }
      return true;
    });
  }, [ticketsData, ticketStatusFilter, ticketMaterialFilter, ticketSearch]);

  const ticketsStats = useMemo(() => {
    const total = ticketsData.length;
    let activos = 0, devueltos = 0;
    const materialMap = {};
    const assistantMap = {};

    for (const t of ticketsData) {
      const isDevuelto = t.estado === 'ATENDIDO' || t.estado === 'DEVUELTO';
      if (isDevuelto) devueltos++;
      else activos++;

      const mat = cleanMaterialName(t.tipoSolicitud || t.descripcionSolucion);
      materialMap[mat] = (materialMap[mat] || 0) + 1;

      const asis = (t.responsable || 'OPERACIONES SEDE').trim().toUpperCase();
      assistantMap[asis] = (assistantMap[asis] || 0) + 1;
    }

    const sortedMaterials = Object.entries(materialMap).sort((a, b) => b[1] - a[1]);
    const sortedAssistants = Object.entries(assistantMap).sort((a, b) => b[1] - a[1]);

    return { total, activos, devueltos, sortedMaterials, sortedAssistants };
  }, [ticketsData]);

  // 3. Hojas Manuales Analytics
  const filteredManualSheets = useMemo(() => {
    return manualSheetsData.filter(m => {
      const hasSign = Boolean(m.firma_docente || m.firmaDocente);
      if (manualFirmaFilter === 'FIRMADO' && !hasSign) return false;
      if (manualFirmaFilter === 'PENDIENTE' && hasSign) return false;

      if (manualSearch.trim()) {
        const q = manualSearch.toLowerCase();
        const doc = (m.docente || '').toLowerCase();
        const aula = (m.aula || '').toLowerCase();
        const mot = (m.motivo || m.tipoClase || '').toLowerCase();
        const cur = (m.curso || '').toLowerCase();
        const nrc = (m.nrc || '').toLowerCase();
        if (!doc.includes(q) && !aula.includes(q) && !mot.includes(q) && !cur.includes(q) && !nrc.includes(q)) return false;
      }
      return true;
    });
  }, [manualSheetsData, manualFirmaFilter, manualSearch]);

  const manualSheetsStats = useMemo(() => {
    const total = manualSheetsData.length;
    let firmadas = 0, pendientes = 0;
    const motivoMap = {};

    for (const m of manualSheetsData) {
      if (m.firma_docente || m.firmaDocente) firmadas++;
      else pendientes++;

      const mot = (m.motivo || m.tipoClase || 'Recuperación de Clase').trim();
      motivoMap[mot] = (motivoMap[mot] || 0) + 1;
    }

    const sortedMotivos = Object.entries(motivoMap).sort((a, b) => b[1] - a[1]);
    return { total, firmadas, pendientes, sortedMotivos };
  }, [manualSheetsData]);

  // 4. Reservas Analytics
  const filteredReservations = useMemo(() => {
    return reservationsData.filter(r => {
      if (reservaPabellonFilter === 'A' && !r.ambiente?.toUpperCase().startsWith('A')) return false;
      if (reservaPabellonFilter === 'B' && !r.ambiente?.toUpperCase().startsWith('B')) return false;

      if (reservaSearch.trim()) {
        const q = reservaSearch.toLowerCase();
        const sol = (r.docente || r.solicitante || '').toLowerCase();
        const amb = (r.ambiente || r.aula || '').toLowerCase();
        const mot = (r.motivo || '').toLowerCase();
        const eq = (r.equipamiento || '').toLowerCase();
        if (!sol.includes(q) && !amb.includes(q) && !mot.includes(q) && !eq.includes(q)) return false;
      }
      return true;
    });
  }, [reservationsData, reservaPabellonFilter, reservaSearch]);

  const reservationsStats = useMemo(() => {
    const total = reservationsData.length;
    let activas = 0, finalizadas = 0;
    const roomMap = {};
    let pabA = 0, pabB = 0;

    for (const r of reservationsData) {
      const est = (r.estado || 'CONFIRMADA').toUpperCase();
      if (est === 'FINALIZADA' || est === 'ATENDIDO') finalizadas++;
      else activas++;

      const room = (r.ambiente || r.aula || 'Sede').trim().toUpperCase();
      roomMap[room] = (roomMap[room] || 0) + 1;

      if (room.startsWith('A')) pabA++;
      else if (room.startsWith('B')) pabB++;
    }

    const sortedRooms = Object.entries(roomMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return { total, activas, finalizadas, sortedRooms, pabA, pabB };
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

  const currentStats = stats || {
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
  };

  const {
    totalClasses = 0,
    puntual = 0,
    tarde = 0,
    falta = 0,
    reemplazo = 0,
    pendientes = 0,
    pctAsistencia = 0,
    ticketsPendientes = 0,
    ticketsEnProceso = 0,
    ticketsAtendidos = 0,
    categoryCounts = {}
  } = currentStats;

  const totalAsistieron = puntual + tarde + reemplazo;

  const sortedCategories = Object.entries(categoryCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7);

  return (
    <div className="space-y-2.5 sm:space-y-3 pb-2">
      {/* Selector de Pestañas Interactivas */}
      <div className="flex justify-center md:justify-start">
        <div
          ref={sectionTabSlide.containerRef}
          className="relative flex items-center gap-1 overflow-x-auto bg-slate-100/90 dark:bg-zinc-900/90 p-1 rounded-xl border border-slate-200/80 dark:border-zinc-800 scrollbar-none no-scrollbar w-full md:w-auto"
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
        <div key="resumen" className={`space-y-2.5 sm:space-y-3 ${sectionAnimClass}`}>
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
            {['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'].map((d) => {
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
                  {d === 'MIERCOLES' ? 'MIÉ' : d === 'SABADO' ? 'SÁB' : d === 'DOMINGO' ? 'DOM' : d.slice(0, 3)}
                </button>
              );
            })}
          </div>

          {/* KPI Cards Grid (Compacto, Animado e Interactivo) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            {/* % Asistencia */}
            <button
              type="button"
              onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('TODOS'); setActiveSectionTab('attendance'); }}
              className="text-left bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-2.5 sm:p-3.5 shadow-xs cursor-pointer hover:border-amber-400 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group"
            >
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-tight">
                  Asistencia
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-200" />
              </div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                  <AnimatedNumber value={pctAsistencia} suffix="%" />
                </span>
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-semibold">{totalAsistieron}/{totalClasses}</span>
              </div>
            </button>

            {/* Puntuales */}
            <button
              type="button"
              onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('PUNTUAL'); setActiveSectionTab('attendance'); }}
              className="text-left bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 rounded-xl p-2.5 sm:p-3.5 shadow-xs cursor-pointer hover:border-emerald-500 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group"
            >
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-tight">
                  Puntuales
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-200" />
              </div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-xl sm:text-2xl font-black text-emerald-900 dark:text-emerald-300">
                  <AnimatedNumber value={puntual} />
                </span>
                <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 font-semibold">A tiempo</span>
              </div>
            </button>

            {/* Tarde / Falta */}
            <div className="bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 rounded-xl p-2.5 sm:p-3.5 shadow-xs hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[10px] font-bold text-amber-800 dark:text-amber-400 uppercase tracking-tight">
                  Tarde / Falta
                </span>
                <span className="text-[10px] text-amber-700/80 dark:text-amber-400/80 font-semibold">{reemplazo} supl.</span>
              </div>
              <div className="flex items-baseline gap-1.5 text-xl sm:text-2xl font-black">
                <button
                  type="button"
                  onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('TARDE'); setActiveSectionTab('attendance'); }}
                  className="text-amber-700 dark:text-amber-400 hover:underline active:scale-95 transition-transform cursor-pointer"
                  title="Ver docentes tarde"
                >
                  <AnimatedNumber value={tarde} />
                </button>
                <span className="text-slate-300 dark:text-zinc-600 font-normal text-base">/</span>
                <button
                  type="button"
                  onClick={() => { setDocenteDiaFilter(selectedDia); setDocenteStatusFilter('FALTA'); setActiveSectionTab('attendance'); }}
                  className="text-rose-600 dark:text-rose-400 hover:underline active:scale-95 transition-transform cursor-pointer"
                  title="Ver faltas"
                >
                  <AnimatedNumber value={falta} />
                </button>
              </div>
            </div>

            {/* Préstamos */}
            <button
              type="button"
              onClick={() => setActiveSectionTab('tickets')}
              className="text-left bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 rounded-xl p-2.5 sm:p-3.5 shadow-xs cursor-pointer hover:border-amber-500 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group"
            >
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[10px] font-bold text-amber-900 dark:text-amber-400 uppercase tracking-tight">
                  Préstamos
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-200" />
              </div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-xl sm:text-2xl font-black text-amber-950 dark:text-amber-300">
                  <AnimatedNumber value={ticketsPendientes + ticketsEnProceso} />
                </span>
                <span className="text-[10px] text-amber-800/80 dark:text-amber-400/80 font-semibold">
                  {ticketsAtendidos} arch.
                </span>
              </div>
            </button>
          </div>

          {/* Gráficas Interactivas y Animadas: Donut de Estados + Barras Semanales */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-3">
            <AnimatedDonutChart
              title={`Estados · ${selectedDia}`}
              total={totalClasses}
              totalLabel="clases"
              centerValue={`${pctAsistencia}%`}
              centerLabel="Asistencia"
              segments={[
                { key: 'PUNTUAL', label: 'Puntual', val: puntual, stroke: '#10b981', dot: 'bg-emerald-500' },
                { key: 'TARDE', label: 'Tarde', val: tarde, stroke: '#f59e0b', dot: 'bg-amber-500' },
                { key: 'FALTA', label: 'Falta', val: falta, stroke: '#f43f5e', dot: 'bg-rose-500' },
                { key: 'SUPLENTE', label: 'Suplente', val: reemplazo, stroke: '#a855f7', dot: 'bg-purple-500' },
                { key: 'PENDIENTE', label: 'Pendientes', val: pendientes, stroke: '#64748b', dot: 'bg-slate-400 dark:bg-zinc-600' }
              ]}
              onSelect={(key) => {
                setDocenteDiaFilter(selectedDia);
                setDocenteStatusFilter(key);
                setActiveSectionTab('attendance');
              }}
            />

            {/* Gráfica 2: Barras Semanales Animadas (LUN–DOM) */}
            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 sm:p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Actividad Semanal
                </h3>
                <span className="text-[10.5px] font-mono font-bold text-slate-400 dark:text-zinc-500">
                  {attendanceData.length} sesiones
                </span>
              </div>
              {(() => {
                const maxDay = Math.max(1, ...weeklySummary.map((w) => w.total));
                return (
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2 items-end h-24 sm:h-28 pt-3">
                    {weeklySummary.map((w) => {
                      const isSelected = w.dia === selectedDia;
                      const totalH = Math.max(8, Math.round((w.total / maxDay) * 100));
                      const attH = w.total > 0 ? Math.round((w.attended / w.total) * 100) : 0;
                      return (
                        <button
                          key={w.dia}
                          type="button"
                          onClick={() => setSelectedDia(w.dia)}
                          className="h-full flex flex-col items-center justify-end gap-1 group cursor-pointer active:scale-95 transition-transform"
                          title={`${w.dia}: ${w.attended}/${w.total} sesiones`}
                        >
                          <span className={`text-[9.5px] font-mono font-black leading-none transition-colors ${
                            isSelected ? 'text-[#b37700] dark:text-[#FDBA30]' : 'text-slate-400 dark:text-zinc-500 group-hover:text-slate-700 dark:group-hover:text-zinc-200'
                          }`}>
                            {w.total}
                          </span>
                          <div className="w-full max-w-[26px] flex-1 flex items-end justify-center">
                            <div
                              style={{ height: `${totalH}%` }}
                              className={`w-full rounded-t-lg relative overflow-hidden transition-[height,transform,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                isSelected
                                  ? 'bg-[#FDBA30]/35 ring-1 ring-[#FDBA30] shadow-[0_0_12px_rgba(253,186,48,0.28)]'
                                  : 'bg-slate-100 dark:bg-zinc-800/90 group-hover:bg-slate-200 dark:group-hover:bg-zinc-700'
                              }`}
                            >
                              <div
                                style={{ height: `${attH}%` }}
                                className={`absolute bottom-0 inset-x-0 rounded-t-md transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  isSelected ? 'bg-[#FDBA30]' : 'bg-emerald-500/80'
                                }`}
                              />
                            </div>
                          </div>
                          <span className={`text-[9.5px] font-black leading-none ${
                            isSelected ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-zinc-500'
                          }`}>
                            {w.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Top Requerimientos y Materiales (Interactivo y Animado) */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 sm:p-4 shadow-xs">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mb-2">
              Top Requerimientos
            </h3>

            <div className="space-y-1.5">
              {sortedCategories.map(([catName, count], idx) => {
                const maxVal = sortedCategories[0][1] || 1;
                const pct = Math.round((count / maxVal) * 100);
                return (
                  <button
                    key={catName}
                    type="button"
                    onClick={() => {
                      setTicketSearch(catName);
                      setActiveSectionTab('tickets');
                    }}
                    className="w-full text-left rounded-lg p-1.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-zinc-900/70 active:scale-[0.99] transition-all duration-200 cursor-pointer group"
                  >
                    <div className="flex justify-between items-center text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      <span className="pr-2 font-semibold text-slate-800 dark:text-zinc-200 truncate group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">{catName}</span>
                      <span className="text-slate-500 dark:text-zinc-400 font-mono text-[10.5px] shrink-0 font-semibold inline-flex items-center gap-1">
                        <span>{count}</span>
                        <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-amber-500 transition-opacity" />
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden border border-slate-200 dark:border-zinc-800">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          idx === 0 ? 'bg-[#FDBA30]' :
                          idx === 1 ? 'bg-blue-500' :
                          idx === 2 ? 'bg-emerald-500' :
                          'bg-slate-400 dark:bg-zinc-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PESTAÑA 2: CONTROL DOCENTE (ASISTENCIA)                   */}
      {/* ======================================================== */}
      {activeSectionTab === 'attendance' && (
        <div key="attendance" className={`space-y-4 ${sectionAnimClass}`}>
          {/* Barra de Filtros Interactivos: Día & Pabellón */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                  Filtro por Día de la Semana
                </span>
              </div>

              {/* Botones de Días con TODOS */}
              <div
                ref={docDiaSlide.containerRef}
                className="relative flex items-center gap-1 overflow-x-auto bg-slate-100/80 dark:bg-zinc-900/80 p-1 rounded-xl border border-slate-200/70 dark:border-zinc-800 scrollbar-none"
              >
                <span
                  aria-hidden="true"
                  style={docDiaSlide.pillStyle}
                  className="pointer-events-none absolute top-0 left-0 z-0 rounded-lg bg-[#FDBA30] shadow-xs"
                />
                {['TODOS', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'].map(d => {
                  const isSel = docenteDiaFilter === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-slide-active={isSel ? 'true' : undefined}
                      onClick={() => setDocenteDiaFilter(d)}
                      className={`relative z-10 px-2.5 py-1 text-xs font-bold rounded-lg transition-colors duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${
                        isSel
                          ? (docDiaSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                          : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {d === 'TODOS' ? 'Todos los días' : d === 'MIERCOLES' ? 'MIÉ' : d.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Buscador & Pabellón */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={docenteSearch}
                  onChange={e => setDocenteSearch(e.target.value)}
                  placeholder="Buscar por docente, aula (ej. A201), curso, NRC o carrera..."
                  className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
                />
              </div>

              <div
                ref={docPabSlide.containerRef}
                className="relative flex items-center gap-1 bg-slate-100/90 dark:bg-zinc-900/90 p-1 rounded-xl border border-slate-200/80 dark:border-zinc-800"
              >
                <span
                  aria-hidden="true"
                  style={docPabSlide.pillStyle}
                  className="pointer-events-none absolute top-0 left-0 z-0 rounded-lg bg-[#FDBA30] shadow-xs"
                />
                {['TODOS', 'A', 'B'].map(pab => {
                  const isPab = docentePabellonFilter === pab;
                  return (
                    <button
                      key={pab}
                      type="button"
                      data-slide-active={isPab ? 'true' : undefined}
                      onClick={() => setDocentePabellonFilter(pab)}
                      className={`relative z-10 h-8 px-3.5 text-xs font-bold rounded-lg transition-colors duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${
                        isPab
                          ? (docPabSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {pab === 'TODOS' ? 'Todos Pabellones' : `Pabellón ${pab}`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* KPI Cards Interactivos de Asistencia (Click to filter) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { id: 'TODOS', label: 'TOTAL SESIONES', count: attendanceStats.total, color: 'slate', sub: `${attendanceStats.pctAsist}% asistencia` },
              { id: 'PUNTUAL', label: 'PUNTUAL', count: attendanceStats.puntual, color: 'emerald', sub: `${attendanceStats.pctPuntual}% del total` },
              { id: 'TARDE', label: 'TARDANZAS', count: attendanceStats.tarde, color: 'amber', sub: 'Llegada con retraso' },
              { id: 'FALTA', label: 'FALTAS', count: attendanceStats.falta, color: 'rose', sub: 'Clase no impartida' },
              { id: 'SUPLENTE', label: 'SUPLENTES', count: attendanceStats.suplente, color: 'purple', sub: 'Docente de reemplazo' },
            ].map(card => {
              const isActive = docenteStatusFilter === card.id;
              return (
                <div
                  key={card.id}
                  onClick={() => setDocenteStatusFilter(docenteStatusFilter === card.id ? 'TODOS' : card.id)}
                  className={`p-3.5 rounded-2xl border transition-all duration-200 cursor-pointer shadow-xs hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] ${
                    isActive
                      ? 'ring-2 ring-amber-500 bg-amber-50/80 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700'
                      : card.color === 'emerald'
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60'
                      : card.color === 'amber'
                      ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60'
                      : card.color === 'rose'
                      ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-800/60'
                      : card.color === 'purple'
                      ? 'bg-purple-50/40 dark:bg-purple-950/20 border-purple-200/80 dark:border-purple-800/60'
                      : 'bg-white dark:bg-[#0c0c0f] border-slate-200/90 dark:border-zinc-800'
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-tight text-slate-500 dark:text-zinc-400 mb-0.5">
                    {card.label}
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                    <AnimatedNumber value={card.count} />
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400 block mt-0.5 font-medium truncate">
                    {card.sub}
                  </span>
                </div>
              );
            })}
          </div>

          <AnimatedDonutChart
            title="Distribución de Asistencia"
            total={attendanceStats.total}
            totalLabel="sesiones"
            centerValue={`${attendanceStats.pctAsist}%`}
            centerLabel="Asistencia"
            activeKey={docenteStatusFilter === 'TODOS' ? null : docenteStatusFilter}
            onSelect={(key) => setDocenteStatusFilter((prev) => (prev === key ? 'TODOS' : key))}
            segments={[
              { key: 'PUNTUAL', label: 'Puntual', val: attendanceStats.puntual, stroke: '#10b981', dot: 'bg-emerald-500' },
              { key: 'TARDE', label: 'Tarde', val: attendanceStats.tarde, stroke: '#f59e0b', dot: 'bg-amber-500' },
              { key: 'FALTA', label: 'Falta', val: attendanceStats.falta, stroke: '#f43f5e', dot: 'bg-rose-500' },
              { key: 'SUPLENTE', label: 'Suplente', val: attendanceStats.suplente, stroke: '#a855f7', dot: 'bg-purple-500' },
              { key: 'PENDIENTE', label: 'Pendientes', val: Math.max(0, attendanceStats.total - attendanceStats.puntual - attendanceStats.tarde - attendanceStats.falta - attendanceStats.suplente), stroke: '#64748b', dot: 'bg-slate-400 dark:bg-zinc-600' }
            ]}
          />

          {/* Ranking Top Carreras */}
          {attendanceStats.topCarreras.length > 0 && (
            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200 mb-2.5">
                Top Carreras con Mayor Puntualidad
              </h3>
              <div className="space-y-2">
                {attendanceStats.topCarreras.map((c, i) => (
                  <div key={c.name} className="flex items-center gap-3 text-xs">
                    <span className="w-5 text-center font-bold text-slate-400">#{i + 1}</span>
                    <span className="flex-1 font-semibold text-slate-800 dark:text-zinc-200 truncate">{c.name}</span>
                    <div className="w-32 bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${c.pct}%` }} />
                    </div>
                    <span className="w-12 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">{c.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lista Interactiva de Clases Filtradas */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                Sesiones Filtradas ({filteredAttendance.length})
              </h3>
              {docenteStatusFilter !== 'TODOS' && (
                <button
                  type="button"
                  onClick={() => setDocenteStatusFilter('TODOS')}
                  className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  Limpiar filtro de estado ({docenteStatusFilter})
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[460px] overflow-y-auto">
              {filteredAttendance.slice(0, 30).map(item => {
                const p = (item.puntualidad || '').toUpperCase();
                const a = (item.asistencia || '').toUpperCase();
                const obsClean = cleanCell(item.observacion);
                const isSpFalta = ['CLASE REMOTA', 'CLASE ADELANTADA', 'NO CORRESPONDE A LA SEMANA', 'NO LE CORRESPONDE EN LA SEMANA'].includes(obsClean.toUpperCase());
                const isPuntual = p === 'PUNTUAL';
                const isTarde = p === 'TARDE';
                const isFalta = a === 'NO' || isSpFalta;
                const isSuplente = a.includes('REEMPLAZO');

                return (
                  <div key={item.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-xs">
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 font-mono font-black text-slate-900 dark:text-white shrink-0">
                        {item.aula}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {cleanCell(item.docente)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                          {[cleanCell(item.curso), cleanCell(item.carrera)].filter(Boolean).join(' · ')}
                        </div>
                        {obsClean && (
                          <div className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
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

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-11 sm:pl-0">
                      <span className="font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                        {item.horaInicioProg} {item.horaInicioReal ? `(Real: ${item.horaInicioReal})` : ''}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-black text-[10px] ${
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
        <div key="tickets" className={`space-y-4 ${sectionAnimClass}`}>
          {/* KPI Cards Interactivos de Préstamos */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { id: 'TODOS', label: 'TOTAL PRÉSTAMOS', count: ticketsStats.total, color: 'slate', sub: 'Histórico acumulado' },
              { id: 'ACTIVOS', label: 'ACTIVOS EN AULA', count: ticketsStats.activos, color: 'amber', sub: 'Pendientes de devolución' },
              { id: 'DEVUELTOS', label: 'DEVUELTOS CONFORMES', count: ticketsStats.devueltos, color: 'emerald', sub: 'Con firma de recepción' },
            ].map(c => {
              const isSel = ticketStatusFilter === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => setTicketStatusFilter(ticketStatusFilter === c.id ? 'TODOS' : c.id)}
                  className={`p-3 sm:p-4 rounded-2xl border transition-all duration-200 cursor-pointer shadow-xs hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] ${
                    isSel
                      ? 'ring-2 ring-amber-500 bg-amber-50/80 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700'
                      : c.color === 'emerald'
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60'
                      : c.color === 'amber'
                      ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60'
                      : 'bg-white dark:bg-[#0c0c0f] border-slate-200/90 dark:border-zinc-800'
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-tight text-slate-500 dark:text-zinc-400 mb-0.5">
                    {c.label}
                  </span>
                  <div className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white">
                    <AnimatedNumber value={c.count} />
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block mt-0.5 font-medium">
                    {c.sub}
                  </span>
                </div>
              );
            })}
          </div>

          <AnimatedDonutChart
            title="Estado de Préstamos"
            total={ticketsStats.total}
            totalLabel="préstamos"
            centerValue={ticketsStats.activos}
            centerLabel="Activos"
            activeKey={ticketStatusFilter === 'TODOS' ? null : ticketStatusFilter}
            onSelect={(key) => setTicketStatusFilter((prev) => (prev === key ? 'TODOS' : key))}
            segments={[
              { key: 'ACTIVOS', label: 'Activos', val: ticketsStats.activos, stroke: '#f59e0b', dot: 'bg-amber-500' },
              { key: 'DEVUELTOS', label: 'Devueltos', val: ticketsStats.devueltos, stroke: '#10b981', dot: 'bg-emerald-500' }
            ]}
          />

          {/* Filtro por Chips de Materiales */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                Filtrar por Material Específico
              </span>
            </div>

            <div
              ref={ticketMatSlide.containerRef}
              className="relative flex flex-wrap items-center gap-1.5 bg-slate-100/80 dark:bg-zinc-900/80 p-1 rounded-2xl border border-slate-200/70 dark:border-zinc-800"
            >
              <span
                aria-hidden="true"
                style={ticketMatSlide.pillStyle}
                className="pointer-events-none absolute top-0 left-0 z-0 rounded-xl bg-[#FDBA30] shadow-xs"
              />
              {['TODOS', 'PROYECTOR', 'CABLE HDMI', 'PUNTERO', 'MOUSE', 'CAMARA WEB', 'ADAPTADOR', 'AUDIFONOS', 'CUTTING'].map(mat => {
                const isSel = ticketMaterialFilter === mat;
                return (
                  <button
                    key={mat}
                    type="button"
                    data-slide-active={isSel ? 'true' : undefined}
                    onClick={() => setTicketMaterialFilter(mat)}
                    className={`relative z-10 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors duration-200 active:scale-95 cursor-pointer ${
                      isSel
                        ? (ticketMatSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                        : 'text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {mat}
                  </button>
                );
              })}
            </div>

            {/* Buscador de Préstamos */}
            <div className="relative pt-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 text-slate-400" />
              <input
                type="text"
                value={ticketSearch}
                onChange={e => setTicketSearch(e.target.value)}
                placeholder="Buscar por solicitante, aula, asistente o descripción..."
                className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
              />
            </div>
          </div>

          {/* Top Materiales Demandados & Asistentes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200 mb-2.5">
                Demanda por Tipo de Equipo
              </h3>
              <div className="space-y-2">
                {ticketsStats.sortedMaterials.slice(0, 5).map(([name, count]) => {
                  const max = ticketsStats.sortedMaterials[0]?.[1] || 1;
                  const pct = Math.round((count / max) * 100);
                  return (
                    <div key={name} className="flex items-center gap-3 text-xs">
                      <span className="w-28 font-bold text-slate-800 dark:text-zinc-200 truncate">{name}</span>
                      <div className="flex-1 bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                        <div className="bg-[#FDBA30] h-full rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-16 text-right font-mono font-bold text-slate-900 dark:text-white">{count} prést.</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200 mb-2.5">
                Atenciones por Asistente de Operaciones
              </h3>
              <div className="space-y-2">
                {ticketsStats.sortedAssistants.slice(0, 5).map(([name, count]) => (
                  <div key={name} className="flex items-center justify-between text-xs py-1 border-b border-slate-50 dark:border-zinc-800/60 last:border-0">
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 truncate">{name}</span>
                    <span className="font-mono font-black text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-md">
                      {count} préstamos
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Lista Interactiva de Préstamos Filtrados */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200 mb-3">
              Préstamos Filtrados ({filteredTickets.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[460px] overflow-y-auto">
              {filteredTickets.slice(0, 30).map(t => {
                const isDevuelto = t.estado === 'ATENDIDO' || t.estado === 'DEVUELTO';
                const cargoNum = formatCargoNumber(t);
                return (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 font-mono font-black text-[11px] shrink-0">
                        {cargoNum}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          [{t.ambiente || 'DOCENCIA'}] {t.tipoSolicitud || 'MATERIAL'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                          {t.recibidoPor ? `Solicitante: ${t.recibidoPor}` : t.descripcionSolucion}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] text-slate-500">
                        {t.horaReporte || '--:--'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-black text-[10px] ${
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
        <div key="manual-sheets" className={`space-y-4 ${sectionAnimClass}`}>
          {/* KPI Cards Interactivos de Hojas Manuales */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { id: 'TODOS', label: 'TOTAL HOJAS EMITIDAS', count: manualSheetsStats.total, color: 'slate', sub: 'Clases extraordinarias' },
              { id: 'FIRMADO', label: 'CON FIRMA DIGITAL', count: manualSheetsStats.firmadas, color: 'emerald', sub: 'Comprobante conforme' },
              { id: 'PENDIENTE', label: 'PENDIENTES DE FIRMA', count: manualSheetsStats.pendientes, color: 'amber', sub: 'Por regularizar' },
            ].map(c => {
              const isSel = manualFirmaFilter === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => setManualFirmaFilter(manualFirmaFilter === c.id ? 'TODOS' : c.id)}
                  className={`p-3 sm:p-4 rounded-2xl border transition-all duration-200 cursor-pointer shadow-xs hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] ${
                    isSel
                      ? 'ring-2 ring-amber-500 bg-amber-50/80 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700'
                      : c.color === 'emerald'
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60'
                      : c.color === 'amber'
                      ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60'
                      : 'bg-white dark:bg-[#0c0c0f] border-slate-200/90 dark:border-zinc-800'
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-tight text-slate-500 dark:text-zinc-400 mb-0.5">
                    {c.label}
                  </span>
                  <div className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white">
                    <AnimatedNumber value={c.count} />
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block mt-0.5 font-medium">
                    {c.sub}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Gráficas de Hojas Manuales: Donut de Firmas + Motivos Interactivos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <AnimatedDonutChart
              title="Estado de Firmas"
              total={manualSheetsStats.total}
              totalLabel="hojas"
              centerValue={manualSheetsStats.firmadas}
              centerLabel="Firmadas"
              activeKey={manualFirmaFilter === 'TODOS' ? null : manualFirmaFilter}
              onSelect={(key) => setManualFirmaFilter((prev) => (prev === key ? 'TODOS' : key))}
              segments={[
                { key: 'FIRMADO', label: 'Firmadas', val: manualSheetsStats.firmadas, stroke: '#10b981', dot: 'bg-emerald-500' },
                { key: 'PENDIENTE', label: 'Pendientes', val: manualSheetsStats.pendientes, stroke: '#f59e0b', dot: 'bg-amber-500' }
              ]}
            />

            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 sm:p-4 shadow-xs">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mb-2.5">
                Distribución por Motivo
              </h3>
              <div className="space-y-1.5">
                {manualSheetsStats.sortedMotivos.map(([mot, count]) => {
                  const max = manualSheetsStats.sortedMotivos[0]?.[1] || 1;
                  const pct = Math.round((count / max) * 100);
                  const isActiveMot = manualSearch === mot;
                  return (
                    <button
                      key={mot}
                      type="button"
                      onClick={() => setManualSearch(isActiveMot ? '' : mot)}
                      className={`w-full flex items-center gap-2.5 text-xs rounded-lg p-1.5 -mx-1.5 transition-all duration-200 cursor-pointer ${
                        isActiveMot ? 'bg-purple-500/15 ring-1 ring-purple-400/50' : 'hover:bg-slate-50 dark:hover:bg-zinc-900/70'
                      }`}
                    >
                      <span className="w-36 sm:w-44 text-left font-bold text-slate-800 dark:text-zinc-200 truncate">{mot}</span>
                      <div className="flex-1 bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-purple-500 h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono font-bold text-purple-600 dark:text-purple-400">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Buscador y Lista de Hojas Manuales */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={manualSearch}
                onChange={e => setManualSearch(e.target.value)}
                placeholder="Buscar hoja por docente, aula, NRC o motivo..."
                className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
              />
            </div>

            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[460px] overflow-y-auto">
              {filteredManualSheets.slice(0, 30).map(m => {
                const hasSign = Boolean(m.firma_docente || m.firmaDocente);
                return (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        [{m.aula}] {m.docente}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                        {m.motivo || 'Clase Extraordinaria'} · {m.fecha} ({m.turno || 'DIURNO'})
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full font-black text-[10px] shrink-0 ${
                      hasSign
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                    }`}>
                      {hasSign ? 'FIRMADO' : 'PENDIENTE'}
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
        <div key="reservations" className={`space-y-4 ${sectionAnimClass}`}>
          {/* KPI Cards Interactivos de Reservas */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { id: 'TOTAL', label: 'TOTAL RESERVAS', count: reservationsStats.total, color: 'slate', sub: 'Espacios programados' },
              { id: 'ACTIVAS', label: 'ACTIVAS / CONFIRMADAS', count: reservationsStats.activas, color: 'emerald', sub: 'Vigentes en cronograma' },
              { id: 'FINALIZADAS', label: 'FINALIZADAS', count: reservationsStats.finalizadas, color: 'amber', sub: 'Historial concluido' },
            ].map(c => (
              <div
                key={c.id}
                className={`p-3 sm:p-4 rounded-2xl border transition-all duration-200 shadow-xs hover:-translate-y-0.5 hover:shadow-md ${
                  c.color === 'emerald'
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60'
                    : c.color === 'amber'
                    ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60'
                    : 'bg-white dark:bg-[#0c0c0f] border-slate-200/90 dark:border-zinc-800'
                }`}
              >
                <span className="block text-[10px] font-bold uppercase tracking-tight text-slate-500 dark:text-zinc-400 mb-0.5">
                  {c.label}
                </span>
                <div className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white">
                  <AnimatedNumber value={c.count} />
                </div>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block mt-0.5 font-medium">
                  {c.sub}
                </span>
              </div>
            ))}
          </div>

          {/* Gráficas Interactivas de Espacios: Donut + Top Aulas + Pabellones */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <AnimatedDonutChart
              title="Estado de Reservas"
              total={reservationsStats.total}
              totalLabel="reservas"
              centerValue={reservationsStats.activas}
              centerLabel="Activas"
              segments={[
                { key: 'ACTIVAS', label: 'Activas', val: reservationsStats.activas, stroke: '#10b981', dot: 'bg-emerald-500' },
                { key: 'FINALIZADAS', label: 'Finalizadas', val: reservationsStats.finalizadas, stroke: '#f59e0b', dot: 'bg-amber-500' }
              ]}
            />

            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 sm:p-4 shadow-xs">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mb-2.5">
                Top Aulas Solicitadas
              </h3>
              <div className="space-y-1.5">
                {reservationsStats.sortedRooms.map(([room, count]) => {
                  const max = reservationsStats.sortedRooms[0]?.[1] || 1;
                  const pct = Math.round((count / max) * 100);
                  const isActiveRoom = reservaSearch === room;
                  return (
                    <button
                      key={room}
                      type="button"
                      onClick={() => setReservaSearch(isActiveRoom ? '' : room)}
                      className={`w-full flex items-center gap-2.5 text-xs rounded-lg p-1 -mx-1 transition-all duration-200 cursor-pointer ${
                        isActiveRoom ? 'bg-sky-500/15 ring-1 ring-sky-400/50' : 'hover:bg-slate-50 dark:hover:bg-zinc-900/70'
                      }`}
                    >
                      <span className="w-16 text-left font-bold text-slate-800 dark:text-zinc-200 truncate">{room}</span>
                      <div className="flex-1 bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-sky-500 h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-mono font-bold text-sky-600 dark:text-sky-400">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl p-3 sm:p-4 shadow-xs">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mb-2.5">
                Ocupación por Pabellón
              </h3>
              <div className="space-y-2 pt-1">
                {[
                  { key: 'A', val: reservationsStats.pabA, bar: 'bg-amber-500', ring: 'bg-amber-500/15 ring-1 ring-amber-400/50' },
                  { key: 'B', val: reservationsStats.pabB, bar: 'bg-blue-500', ring: 'bg-blue-500/15 ring-1 ring-blue-400/50' }
                ].map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setReservaPabellonFilter(reservaPabellonFilter === p.key ? 'TODOS' : p.key)}
                    className={`w-full text-left rounded-lg p-1.5 -mx-1.5 transition-all duration-200 cursor-pointer ${
                      reservaPabellonFilter === p.key ? p.ring : 'hover:bg-slate-50 dark:hover:bg-zinc-900/70'
                    }`}
                  >
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Pabellón {p.key}</span>
                      <span className="font-mono">{p.val} reservas</span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={`${p.bar} h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]`}
                        style={{ width: `${reservationsStats.total > 0 ? (p.val / reservationsStats.total) * 100 : 0}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Buscador y Lista de Reservas */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row items-center gap-2">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={reservaSearch}
                  onChange={e => setReservaSearch(e.target.value)}
                  placeholder="Buscar reserva por solicitante, aula, motivo o equipo..."
                  className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#FDBA30]"
                />
              </div>

              <div
                ref={resPabSlide.containerRef}
                className="relative flex items-center gap-1 bg-slate-100/90 dark:bg-zinc-900/90 p-1 rounded-xl border border-slate-200/80 dark:border-zinc-800 shrink-0"
              >
                <span
                  aria-hidden="true"
                  style={resPabSlide.pillStyle}
                  className="pointer-events-none absolute top-0 left-0 z-0 rounded-lg bg-[#FDBA30] shadow-xs"
                />
                {['TODOS', 'A', 'B'].map(pab => (
                  <button
                    key={pab}
                    type="button"
                    data-slide-active={reservaPabellonFilter === pab ? 'true' : undefined}
                    onClick={() => setReservaPabellonFilter(pab)}
                    className={`relative z-10 h-8 px-3.5 text-xs font-bold rounded-lg transition-colors duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${
                      reservaPabellonFilter === pab
                        ? (resPabSlide.pillStyle.opacity === 0 ? 'bg-[#FDBA30] text-slate-950 font-black' : 'text-slate-950 font-black')
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {pab === 'TODOS' ? 'Todos' : `Pab ${pab}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-[460px] overflow-y-auto">
              {filteredReservations.slice(0, 30).map(r => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      [{r.ambiente}] {r.docente || r.solicitante || 'Reserva'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {r.motivo || 'Uso académico'} · {r.fecha} ({r.horaInicio || r.rango || '--:--'})
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full font-black text-[10px] bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 shrink-0">
                    {r.estado || 'CONFIRMADA'}
                  </span>
                </div>
              ))}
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
