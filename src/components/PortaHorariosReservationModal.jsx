import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  X,
  Check,
  AlertTriangle,
  Printer,
  CheckSquare,
  Copy,
  Trash2,
  Clock
} from 'lucide-react';
import CustomDatePicker from './CustomDatePicker';
import CustomSelect from './CustomSelect';
import ConfirmModal from './ConfirmModal';
import { useFadeModal } from '../utils/useFadeModal';
import { getLoggedAssistantName, isAdmin } from '../utils/auth';
import { isCapacitorNative } from '../utils/statusBarHelper';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const PORTA_STD_SLOTS = [
  { idx: 0, start: '07:30', end: '09:00', label: '07:30 - 09:00' },
  { idx: 1, start: '09:10', end: '10:40', label: '09:10 - 10:40' },
  { idx: 2, start: '10:50', end: '12:20', label: '10:50 - 12:20' },
  { idx: 3, start: '12:30', end: '14:00', label: '12:30 - 14:00' },
  { idx: 4, start: '14:30', end: '16:00', label: '14:30 - 16:00' },
  { idx: 5, start: '16:10', end: '17:40', label: '16:10 - 17:40' },
  { idx: 6, start: '17:50', end: '19:20', label: '17:50 - 19:20' },
  { idx: 7, start: '19:30', end: '21:00', label: '19:30 - 21:00' },
  { idx: 8, start: '21:10', end: '22:40', label: '21:10 - 22:40' }
];

const TIME_OPTIONS = [
  '07:00', '07:30', '08:00', '08:20', '09:00', '09:10', '10:00', '10:40', '10:50',
  '11:00', '11:40', '12:00', '12:20', '12:30', '13:00', '13:20', '14:00', '14:30',
  '15:00', '15:20', '16:00', '16:10', '17:00', '17:40', '17:50', '18:00', '18:40',
  '19:00', '19:20', '19:30', '20:00', '20:20', '21:00', '21:10', '22:00', '22:40', '22:50'
];

const DAYS_OF_WEEK = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
const DAYS_HEADER = [
  { norm: 'LUNES', header: 'LUNES', short: 'Lun' },
  { norm: 'MARTES', header: 'MARTES', short: 'Mar' },
  { norm: 'MIERCOLES', header: 'MIÉRCOLES', short: 'Mié' },
  { norm: 'JUEVES', header: 'JUEVES', short: 'Jue' },
  { norm: 'VIERNES', header: 'VIERNES', short: 'Vie' },
  { norm: 'SABADO', header: 'SÁBADO', short: 'Sáb' },
  { norm: 'DOMINGO', header: 'DOMINGO', short: 'Dom' }
];
const MONTHS_UPPER = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

const FLOOR_DEFS = [
  { key: 'P1', label: 'P1' },
  { key: 'P2', label: 'P2' },
  { key: 'P3', label: 'P3' },
  { key: 'P4', label: 'P4' },
  { key: 'P5', label: 'P5' },
  { key: 'SOTANO', label: 'SÓTANO' }
];

const getRoomFloorKey = (room) => {
  const p = String(room?.piso || '').toUpperCase();
  if (p.includes('SOT') || p.includes('SÓT') || String(room?.abrv || '').toUpperCase().startsWith('AS')) return 'SOTANO';
  if (p.includes('1ER') || p.includes('PISO 1') || /^[AB]1/i.test(room?.abrv || '')) return 'P1';
  if (p.includes('2DO') || p.includes('PISO 2') || /^[AB]2/i.test(room?.abrv || '')) return 'P2';
  if (p.includes('3ER') || p.includes('PISO 3') || /^[AB]3/i.test(room?.abrv || '')) return 'P3';
  if (p.includes('4TO') || p.includes('PISO 4') || /^[AB]4/i.test(room?.abrv || '')) return 'P4';
  if (p.includes('5TO') || p.includes('PISO 5') || /^[AB]5/i.test(room?.abrv || '')) return 'P5';
  return 'OTHER';
};

const ROOM_TYPE_LABELS = {
  AULA: 'Aulas',
  'TALLER ESPECIALIZADO': 'Talleres especializados',
  'TALLER DE ARQUITECTURA Y DIBUJO': 'Talleres de arquitectura y dibujo',
  'LABORATORIO ESPECIALIZADO': 'Laboratorios especializados',
  'LABORATORIO DE CÓMPUTO': 'Laboratorios de cómputo'
};

const getRoomType = (room) =>
  String(room?.tipoAmbiente || room?.tipo || room?.categoria || '').toUpperCase().trim();

const formatRoomType = (type) => ROOM_TYPE_LABELS[type] || type || 'Sin tipo';

const normalizeDay = (d) =>
  String(d || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const normalizeSearch = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const normalizeAula = (a) => String(a || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const getTodayLimaIso = () => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    if (map.year && map.month && map.day) return `${map.year}-${map.month}-${map.day}`;
  } catch (_) {}
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const parseStrictTimeMins = (val) => {
  if (!val) return null;
  const s = String(val).trim().toLowerCase();
  const m = s.match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  let h = Number(m[1]);
  const mins = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(mins) || h > 24 || mins > 59) return null;
  const isPM = /\b(p\.?\s*m\.?)\b/.test(s) || (s.includes('pm') && !s.includes('am'));
  const isAM = /\b(a\.?\s*m\.?)\b/.test(s) || s.includes('am');
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return h * 60 + mins;
};

const extractTimeRange = (startRaw, endRaw) => {
  let sStr = String(startRaw || '').trim();
  let eStr = String(endRaw || '').trim();
  if (sStr && !eStr && /[-–—]/.test(sStr)) {
    const parts = sStr.split(/[-–—]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      sStr = parts[0];
      eStr = parts[1];
    }
  }
  const formatHHMM = (mins, fallback) => {
    if (mins === null) return fallback;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  const sM = parseStrictTimeMins(sStr);
  const eM = parseStrictTimeMins(eStr);
  return {
    startStr: formatHHMM(sM, sStr),
    endStr: formatHHMM(eM, eStr),
    startMins: sM,
    endMins: eM
  };
};

const normalizeDateStr = (d) => {
  if (!d) return '';
  const str = String(d).trim();
  if (/^\d{5}(?:\.\d+)?$/.test(str)) {
    const num = Math.floor(Number(str));
    const dt = new Date(Math.round((num - 25569) * 86400000));
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  const ymd = str.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  const dmy = str.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return str.slice(0, 10);
};

const isClassRemote = (cls) => {
  if (!cls) return false;
  const mod = String(cls.modalidad || cls.tipo || '').toUpperCase();
  if (mod.includes('REMOT') || mod.includes('VIRTUAL')) return true;
  const aula = String(cls.aula || '').toUpperCase();
  return aula.includes('REMOT') || aula.includes('VIRTUAL');
};

const getReservationRooms = (r) => {
  if (Array.isArray(r.aulas) && r.aulas.length > 0) {
    return r.aulas.map((a) => String(a || '').toUpperCase().trim()).filter(Boolean);
  }
  return String(r.aula || '')
    .split(',')
    .map((a) => a.toUpperCase().trim())
    .filter(Boolean);
};

const getWeekMondayIso = (isoDate) => {
  const dt = new Date((isoDate || getTodayLimaIso()) + 'T12:00:00');
  const day = dt.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMon);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const addDaysIso = (isoDate, offset) => {
  const dt = new Date(isoDate + 'T12:00:00');
  dt.setDate(dt.getDate() + offset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatHumanDate = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '--/--/----';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const UPN_START_BLOCKS = ['07:30', '09:10', '10:50', '12:30', '14:30', '16:10', '17:50', '19:30', '21:10'];
const UPN_END_BLOCKS = ['09:00', '10:40', '12:20', '14:00', '16:00', '17:40', '19:20', '21:00', '22:40'];

function PortaTimeSelect({ label, value, onChange, blocks }) {
  const [open, setOpen] = useState(false);
  const fade = useFadeModal(open, () => setOpen(false), 160);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [exactH, setExactH] = useState(() => (value || '07:30').split(':')[0] || '07');
  const [exactM, setExactM] = useState(() => (value || '07:30').split(':')[1] || '30');

  useEffect(() => {
    if (!open) return;
    const [h, m] = String(value || '07:30').split(':');
    setExactH(h || '07');
    setExactM(m || '30');
    if (triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      const left = Math.min(window.innerWidth - 264, Math.max(8, r.left));
      const top = Math.min(window.innerHeight - 250, r.bottom + 6);
      setCoords({ top, left });
    }
    const onOutside = (e) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target) &&
        menuRef.current && !menuRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open, value]);

  const applyExact = () => {
    const hh = String(Math.min(23, Math.max(0, Number(exactH) || 0))).padStart(2, '0');
    const mm = String(Math.min(59, Math.max(0, Number(exactM) || 0))).padStart(2, '0');
    onChange(`${hh}:${mm}`);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2 transition cursor-pointer ${
          open
            ? 'border-[#FDBA30] ring-2 ring-[#FDBA30]/20'
            : 'border-slate-200 dark:border-zinc-700 hover:border-amber-400'
        }`}
      >
        <span className="inline-flex items-center gap-2 tabular-nums">
          <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400 shrink-0" />
          <span>{value}</span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {fade.shouldRender && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          style={{ top: coords.top, left: coords.left }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className={`fixed z-[10005] w-[252px] bg-white dark:bg-[#1a1d24] border border-slate-200 dark:border-zinc-700 rounded-2xl shadow-2xl p-3 space-y-2.5 ${fade.dropdownClass}`}
        >
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-zinc-400">
            {label}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {blocks.map((blk) => {
              const active = blk === value;
              return (
                <button
                  key={blk}
                  type="button"
                  onClick={() => {
                    onChange(blk);
                    setOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-extrabold tabular-nums border transition cursor-pointer ${
                    active
                      ? 'bg-[#FDBA30] border-[#FDBA30] text-slate-950 font-black shadow-2xs'
                      : 'bg-slate-100 dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 hover:border-amber-400'
                  }`}
                >
                  {blk}
                </button>
              );
            })}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">Exacta:</span>
            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={exactH}
                onChange={(e) => setExactH(e.target.value.replace(/\D/g, '').slice(0, 2))}
                className="w-10 h-8 text-center rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums outline-none focus:border-amber-400"
              />
              <span className="font-black text-slate-400">:</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={exactM}
                onChange={(e) => setExactM(e.target.value.replace(/\D/g, '').slice(0, 2))}
                className="w-10 h-8 text-center rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={applyExact}
                className="h-8 px-2.5 rounded-lg bg-[#FDBA30] hover:bg-[#ffc642] text-slate-950 text-xs font-black cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function PortaInlineSelect({ value, onChange, options, placeholder = 'Seleccionar...' }) {
  const [open, setOpen] = useState(false);
  const fade = useFadeModal(open, () => setOpen(false), 160);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [coords, setCoords] = useState({ bottom: 0, left: 0, width: 180 });

  useEffect(() => {
    if (!open) return;
    if (triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      setCoords({
        bottom: window.innerHeight - r.top + 6,
        left: Math.min(window.innerWidth - r.width - 8, Math.max(8, r.left)),
        width: r.width
      });
    }
    const onOutside = (e) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target) &&
        menuRef.current && !menuRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const normalized = options.map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt));
  const selected = normalized.find((o) => o.value === value);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2 transition cursor-pointer ${
          open
            ? 'border-[#FDBA30] ring-2 ring-[#FDBA30]/20'
            : 'border-slate-200 dark:border-zinc-700 hover:border-amber-400'
        }`}
      >
        <span className="truncate inline-flex items-center gap-1.5">
          {selected?.dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${selected.dotColor}`} />}
          <span>{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {fade.shouldRender && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          style={{ bottom: coords.bottom, left: coords.left, width: coords.width }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className={`fixed z-[10005] bg-white dark:bg-[#1a1d24] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl p-1 max-h-48 overflow-y-auto ${fade.dropdownClass}`}
        >
          {normalized.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                  active
                    ? 'bg-[#FDBA30] text-slate-950 font-black'
                    : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  {opt.dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotColor}`} />}
                  <span className="truncate">{opt.label}</span>
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
}

function AtencionServicioCard({ large = false, onClick }) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={onClick ? 'Ampliar cartel de Atención y Servicio UPN' : undefined}
      className={`group block w-full border-0 bg-transparent p-0 font-[inherit] text-left ${
        onClick ? 'cursor-zoom-in transition-transform duration-200 active:scale-[0.98]' : ''
      }`}
    >
      <span
        className={`block mx-auto overflow-hidden bg-[#FDB913] text-[#0B0D12] border-[#0B0D12] shadow-sm transition-shadow duration-200 ${
          onClick ? 'group-hover:shadow-md' : ''
        } ${
          large
            ? 'max-w-[340px] rounded-2xl border-[3px] p-4'
            : 'max-w-[134px] rounded-[5px] border-2 p-1.5'
        }`}
      >
        <span className={`block text-center font-black leading-[1.05] tracking-tight ${large ? 'text-[22px]' : 'text-[8.5px]'}`}>
          ATENCIÓN Y SERVICIO
        </span>
        <span className={`block text-center font-extrabold leading-tight ${large ? 'text-[19px] mt-2' : 'text-[9px] mt-1'}`}>
          ¿Necesitas ayuda?
        </span>
        <span className={`relative block mx-auto bg-white ${large ? 'mt-3 p-3 rounded-xl' : 'mt-1.5 p-1 rounded-[3px]'}`}>
          <img
            src="/portahorarios-qr.png"
            alt="Código QR de Atención y Servicio UPN"
            className="block w-full aspect-square object-contain"
            draggable={false}
          />
          <span
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-[4px] bg-[#FDB913] border-2 border-white shadow-sm ${
              large ? 'w-[22%] p-1' : 'w-[22%] p-[1px]'
            }`}
          >
            <img src="/icon.svg" alt="" className="block w-full h-auto object-contain" draggable={false} />
            <span className={`font-black leading-none text-[#0B0D12] ${large ? 'text-[9px] mt-0.5' : 'text-[4px] mt-[1px]'}`}>
              UPN
            </span>
          </span>
        </span>
        <span className={`block text-center font-extrabold leading-tight ${large ? 'text-[14px] mt-3' : 'text-[7.5px] mt-1'}`}>
          Escanea para contactarnos
        </span>
        {large && (
          <span className="block text-center text-[10px] font-semibold mt-1 opacity-75">
            Linktree oficial de Atención y Servicio
          </span>
        )}
      </span>
    </Wrapper>
  );
}

function PortaSlideToast({ message }) {
  const [display, setDisplay] = useState(message || '');
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let timer;
    if (message) {
      setDisplay(message);
      setClosing(false);
    } else if (display) {
      setClosing(true);
      timer = setTimeout(() => {
        setDisplay('');
        setClosing(false);
      }, 340);
    }
    return () => clearTimeout(timer);
  }, [message]);

  if (!display) return null;

  const friendlyDisplay = display
    .replace(/Guardado en Excel:\s*Hoja\s*"[^"]*"\s*/i, 'Guardado correctamente ')
    .replace(/\bExcel\b\s*/gi, '')
    .replace(/\bOneDrive\b\s*/gi, '')
    .replace(/\bbackend\b\s*/gi, '')
    .replace(/\bHoja\b\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const lowerDisplay = friendlyDisplay.toLowerCase();
  const tone = (lowerDisplay.includes('no se pudo') || lowerDisplay.includes('error') || lowerDisplay.includes('❌'))
    ? 'error'
    : (lowerDisplay.includes('selecciona') || lowerDisplay.includes('⚠️'))
      ? 'warning'
      : 'success';

  const toneStyles = {
    success: {
      border: 'border-emerald-300/25',
      bg: 'linear-gradient(135deg, rgba(6, 24, 18, 0.97), rgba(10, 14, 12, 0.95))',
      iconBg: 'bg-emerald-500/20 border-emerald-400/30',
      icon: 'text-emerald-300'
    },
    error: {
      border: 'border-rose-300/30',
      bg: 'linear-gradient(135deg, rgba(30, 8, 14, 0.97), rgba(14, 9, 12, 0.95))',
      iconBg: 'bg-rose-500/20 border-rose-400/30',
      icon: 'text-rose-300'
    },
    warning: {
      border: 'border-amber-300/30',
      bg: 'linear-gradient(135deg, rgba(30, 21, 6, 0.97), rgba(14, 12, 9, 0.95))',
      iconBg: 'bg-amber-500/20 border-amber-400/30',
      icon: 'text-amber-300'
    }
  }[tone];

  const ToneIcon = tone === 'success' ? Check : AlertTriangle;

  const content = (
    <div className="overflow-hidden px-2 py-1">
      <div
        key={friendlyDisplay}
        className={`mx-auto max-w-[360px] rounded-[16px] overflow-hidden border ${toneStyles.border} ${closing ? 'animate-porta-toast-out' : 'animate-porta-toast-in'}`}
      >
        <div
          className="h-9 px-3 text-white flex items-center justify-center"
          style={{ background: toneStyles.bg }}
        >
          <div className="flex items-center justify-center gap-2 text-center text-[11px] font-bold min-w-0">
            <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${toneStyles.iconBg}`}>
              <ToneIcon className={`w-2.5 h-2.5 stroke-[3] ${toneStyles.icon}`} />
            </span>
            <span className="truncate leading-tight">{friendlyDisplay}</span>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return content;
  const noticeAnchor = document.getElementById('upn-notice-anchor');
  return noticeAnchor ? createPortal(content, noticeAnchor) : content;
}

export default function PortaHorariosReservationModal({
  isOpen = true,
  onClose = () => {},
  embedded = false,
  allRooms = [],
  allScheduleClasses = [],
  reservas = [],
  allKnownDocentes = [],
  asistentes = [],
  initialRoom = null,
  initialDate = null,
  onReservationCreated = null,
  onReservationDeleted = null,
  onReservationsSynced = null
}) {
  const todayIso = useMemo(() => getTodayLimaIso(), []);
  const [selectedDate, setSelectedDate] = useState(() => initialDate || todayIso);
  const [selectedRoomCode, setSelectedRoomCode] = useState(() => {
    if (initialRoom) {
      return typeof initialRoom === 'string' ? initialRoom.toUpperCase().trim() : (initialRoom.abrv || '').toUpperCase().trim();
    }
    return allRooms[0]?.abrv?.toUpperCase().trim() || 'A201';
  });

  // Reservas: los pisos son libres y NO dependen de la asignación del asistente.
  // La asignación de pisos solo se aplica en Control Docente.
  const [activeFilter, setActiveFilter] = useState('todos');
  const [activeFloors, setActiveFloors] = useState(() => new Set());
  const [activeType, setActiveType] = useState('TODOS');
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const typeDropdownRef = useRef(null);
  const roomFilterTouchedRef = useRef(false);
  const roomSwipeStartRef = useRef(null);
  const roomSwipeDidSwipeRef = useRef(false);
  const [roomSwipeAnim, setRoomSwipeAnim] = useState({ direction: null, seq: 0 });
  const [desktopCoverAnim, setDesktopCoverAnim] = useState({ phase: null, direction: null });
  const desktopCoverBusyRef = useRef(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Al abrir el portahorarios se respeta el aula inicial; en cuanto el usuario
  // toca un piso, el aula visible debe seguir al filtro (aunque initialRoom exista).
  useEffect(() => {
    if (isOpen) roomFilterTouchedRef.current = false;
  }, [isOpen, initialRoom]);

  // Selection Mode ("Seleccionar" button to copy table of reservations)
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedReservasMap, setSelectedReservasMap] = useState(new Map());
  const [portaToast, setPortaToast] = useState('');

  // Context Menu on clicking a reservation card (Copiar / Eliminar)
  const [ctxMenu, setCtxMenu] = useState(null); // { res, roomCode, dayCol, x, y }
  const [deletingId, setDeletingId] = useState(null);
  const [deleteReservaTarget, setDeleteReservaTarget] = useState(null);

  // Calendar popover for date picker button
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [calMonth, setCalMonth] = useState(() => {
    const dt = new Date((initialDate || todayIso) + 'T12:00:00');
    return { year: dt.getFullYear(), month: dt.getMonth() };
  });
  const datePopoverRef = useRef(null);
  const calPortalRef = useRef(null);
  const [calCoords, setCalCoords] = useState({ top: 80, left: 12 });

  useEffect(() => {
    if (!datePopoverOpen) return;
    const dt = new Date((selectedDate || todayIso) + 'T12:00:00');
    setCalMonth({ year: dt.getFullYear(), month: dt.getMonth() });
    if (datePopoverRef.current && typeof window !== 'undefined') {
      const r = datePopoverRef.current.getBoundingClientRect();
      const popW = Math.min(256, window.innerWidth - 24);
      const centerLeft = r.left + r.width / 2 - popW / 2;
      setCalCoords({
        top: Math.min(r.bottom + 6, window.innerHeight - 310),
        left: Math.min(Math.max(12, centerLeft), Math.max(12, window.innerWidth - popW - 12))
      });
    }
  }, [datePopoverOpen, selectedDate, todayIso]);

  const showLocalToast = (msg) => {
    setPortaToast(msg);
    setTimeout(() => setPortaToast(''), 3200);
  };

  // Fallback local schedule classes + auto-pull reservations from shared OneDrive Excel (CONTROL DOCENTE - TEST.xlsx)
  const [fetchedClasses, setFetchedClasses] = useState([]);
  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/reservations/pull', { method: 'POST' })
      .then((r) => r.json())
      .then((json) => {
        if (json && json.success && onReservationsSynced) {
          onReservationsSynced();
        }
      })
      .catch(() => {});

    if (allScheduleClasses && allScheduleClasses.length > 0) return;
    fetch('/api/attendance')
      .then((r) => r.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data)) {
          setFetchedClasses(json.data);
        }
      })
      .catch(() => {});
  }, [isOpen, allScheduleClasses]);

  const schedulePool = allScheduleClasses && allScheduleClasses.length > 0 ? allScheduleClasses : fetchedClasses;

  useEffect(() => {
    if (!isOpen) return;
    setSelectedDate(initialDate || todayIso);
    setSelectionMode(false);
    setSelectedReservasMap(new Map());
    setCtxMenu(null);
    if (initialRoom) {
      const code = typeof initialRoom === 'string' ? initialRoom.toUpperCase().trim() : (initialRoom.abrv || '').toUpperCase().trim();
      if (code) setSelectedRoomCode(code);
    } else if (allRooms.length > 0 && !allRooms.some((r) => (r.abrv || '').toUpperCase().trim() === selectedRoomCode)) {
      setSelectedRoomCode((allRooms[0].abrv || 'A201').toUpperCase().trim());
    }
  }, [isOpen, initialRoom, initialDate]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (
        datePopoverRef.current &&
        !datePopoverRef.current.contains(e.target) &&
        !(calPortalRef.current && calPortalRef.current.contains(e.target))
      ) {
        setDatePopoverOpen(false);
      }
      if (ctxMenu) setCtxMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [ctxMenu]);

  // Build week days (Lun..Dom) around selectedDate
  const weekDays = useMemo(() => {
    const mondayIso = getWeekMondayIso(selectedDate);
    return DAYS_HEADER.map((dInfo, idx) => {
      const iso = addDaysIso(mondayIso, idx);
      const [, m, d] = iso.split('-');
      return {
        ...dInfo,
        date: iso,
        short_date: `${d}/${m}`,
        is_today: iso === todayIso,
        is_target: iso === selectedDate,
        is_past: iso < todayIso
      };
    });
  }, [selectedDate, todayIso]);

  const weekRangeHuman = useMemo(() => {
    if (weekDays.length < 7) return '';
    return `${formatHumanDate(weekDays[0].date)} AL ${formatHumanDate(weekDays[6].date)}`;
  }, [weekDays]);

  // Precompute per-room activity & conflicts for toolbar filter counts and dropdown badges
  const enrichedRooms = useMemo(() => {
    const weekDatesSet = new Set(weekDays.map((d) => d.date));
    const targetDayObj = weekDays.find((d) => d.is_target) || weekDays[0];
    const targetDayNorm = targetDayObj?.norm || '';
    const targetDateIso = targetDayObj?.date || selectedDate;

    const classByRoom = new Map();
    schedulePool.forEach((c) => {
      const k = normalizeAula(c.aula);
      if (!k) return;
      const { startStr, endStr, startMins, endMins } = extractTimeRange(
        c.horaInicioProg || c.inicio || c.hora_inicio,
        c.horaFinalProg || c.final || c.hora_fin
      );
      if (startMins === null || endMins === null) return;
      if (!classByRoom.has(k)) classByRoom.set(k, []);
      classByRoom.get(k).push({
        ...c,
        dia_norm: normalizeDay(c.dia),
        hora_inicio: startStr,
        hora_fin: endStr,
        startMins,
        endMins,
        isRemota: isClassRemote(c)
      });
    });

    const resByRoom = new Map();
    reservas.forEach((r) => {
      const rDate = normalizeDateStr(r.fecha);
      if (!weekDatesSet.has(rDate)) return;
      getReservationRooms(r).forEach((rawRm) => {
        const k = normalizeAula(rawRm);
        if (!k) return;
        let rStartRaw = r.inicio || r.hora_inicio;
        let rEndRaw = r.final || r.hora_fin;
        if (r.schedules && r.schedules[rawRm]) {
          rStartRaw = r.schedules[rawRm].inicio || rStartRaw;
          rEndRaw = r.schedules[rawRm].final || rEndRaw;
        }
        const { startStr, endStr, startMins, endMins } = extractTimeRange(rStartRaw, rEndRaw);
        if (startMins === null || endMins === null) return;
        if (!resByRoom.has(k)) resByRoom.set(k, []);
        resByRoom.get(k).push({
          ...r,
          fecha_norm: rDate,
          hora_inicio: startStr,
          hora_fin: endStr,
          startMins,
          endMins,
          titulo: r.detalle || r.motivo || 'RESERVA DE AMBIENTE',
          solicitante: r.usuario || ''
        });
      });
    });

    return allRooms
      .filter((rm) => getRoomType(rm) !== 'OFICINA' && !String(rm.nombre || '').toUpperCase().includes('OFICINA'))
      .map((rm) => {
      const code = (rm.abrv || '').toUpperCase().trim();
      const norm = normalizeAula(code);
      const clsList = classByRoom.get(norm) || [];
      const resList = resByRoom.get(norm) || [];

      let conflictosSemana = 0;
      const classConflictDates = clsList.map(() => ({}));
      const annotatedRes = resList.map((res, idx) => {
        const dt = new Date(res.fecha_norm + 'T12:00:00');
        const resDiaNorm = normalizeDay(DAYS_OF_WEEK[dt.getDay()]);
        const overlappingClasses = clsList.filter(
          (c) => c.dia_norm === resDiaNorm && c.startMins < res.endMins && c.endMins > res.startMins
        );
        const overlappingPresencial = overlappingClasses.filter((c) => !c.isRemota);
        const overlappingRemota = overlappingClasses.filter((c) => c.isRemota);
        const overlappingOtherRes = resList.filter(
          (other, oIdx) => oIdx !== idx && other.fecha_norm === res.fecha_norm && other.startMins < res.endMins && other.endMins > res.startMins
        );

        let overlap_status = '';
        let overlap_note = '';
        if (overlappingOtherRes.length > 0) {
          overlap_status = 'doble_reserva';
          overlap_note = `Doble reserva con ${overlappingOtherRes[0].titulo} (${overlappingOtherRes[0].hora_inicio}-${overlappingOtherRes[0].hora_fin})`;
          conflictosSemana++;
        } else if (overlappingPresencial.length > 0) {
          overlap_status = 'conflicto';
          overlap_note = `Cruce con clase ${overlappingPresencial[0].curso || ''} (${overlappingPresencial[0].hora_inicio}-${overlappingPresencial[0].hora_fin})`;
          conflictosSemana++;
          clsList.forEach((c, cIdx) => {
            if (c.dia_norm === resDiaNorm && !c.isRemota && c.startMins < res.endMins && c.endMins > res.startMins) {
              classConflictDates[cIdx][res.fecha_norm] = true;
            }
          });
        } else if (overlappingRemota.length > 0) {
          overlap_status = 'remota_ok';
          overlap_note = `Coincide con clase remota (${overlappingRemota[0].curso || 'REMOTA'})`;
        }
        return { ...res, overlap_status, overlap_note };
      });

      const annotatedClasses = clsList.map((c, cIdx) => ({
        ...c,
        conflict_dates: classConflictDates[cIdx]
      }));

      const clasesTarget = annotatedClasses.filter((c) => c.dia_norm === targetDayNorm).length;
      const reservasTarget = annotatedRes.filter((r) => r.fecha_norm === targetDateIso).length;

      return {
        ...rm,
        abrv: code,
        tipo: getRoomType(rm) || rm.tipo || 'AULA',
        floorKey: getRoomFloorKey(rm),
        classes: annotatedClasses,
        reservations: annotatedRes,
        clasesTarget,
        reservasTarget,
        conflictosSemana
      };
    });
  }, [allRooms, schedulePool, reservas, weekDays, selectedDate]);

  // Marcas mensuales en el calendario (naranja = reservas sin cruce, rojo = cruces)
  // Usa exactamente las mismas aulas (allRooms) y reglas de cruce que enrichedRooms
  const calendarDateMarks = useMemo(() => {
    const marks = new Map();
    if (!datePopoverOpen) return marks;
    const monthPrefix = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-`;
    const allowedRoomKeys = allRooms.length > 0
      ? new Set(allRooms.map((rm) => normalizeAula(rm.abrv)).filter(Boolean))
      : null;

    const classByRoomDay = new Map();
    schedulePool.forEach((c) => {
      const k = normalizeAula(c.aula || c.room);
      const d = normalizeDay(c.dia);
      if (!k || !d) return;
      if (allowedRoomKeys && !allowedRoomKeys.has(k)) return;
      const { startMins, endMins } = extractTimeRange(
        c.horaInicioProg || c.hora_inicio || c.inicio,
        c.horaFinalProg || c.hora_fin || c.final
      );
      if (startMins === null || endMins === null) return;
      const mapKey = `${k}|${d}`;
      if (!classByRoomDay.has(mapKey)) classByRoomDay.set(mapKey, []);
      classByRoomDay.get(mapKey).push({ startMins, endMins, isRemota: isClassRemote(c) });
    });

    const resByRoomDate = new Map();
    reservas.forEach((r) => {
      const rDate = normalizeDateStr(r.fecha);
      if (!rDate || !rDate.startsWith(monthPrefix)) return;
      getReservationRooms(r).forEach((rawRm) => {
        const k = normalizeAula(rawRm);
        if (!k) return;
        if (allowedRoomKeys && !allowedRoomKeys.has(k)) return;
        let rStartRaw = r.inicio || r.hora_inicio;
        let rEndRaw = r.final || r.hora_fin;
        if (r.schedules && r.schedules[rawRm]) {
          rStartRaw = r.schedules[rawRm].inicio || rStartRaw;
          rEndRaw = r.schedules[rawRm].final || rEndRaw;
        }
        const { startMins, endMins } = extractTimeRange(rStartRaw, rEndRaw);
        if (startMins === null || endMins === null) return;
        const rdKey = `${k}|${rDate}`;
        if (!resByRoomDate.has(rdKey)) resByRoomDate.set(rdKey, []);
        resByRoomDate.get(rdKey).push({ startMins, endMins, rDate, roomKey: k });
      });
    });

    resByRoomDate.forEach((list) => {
      list.forEach((res, idx) => {
        const prev = marks.get(res.rDate) || { hasReserva: false, hasConflict: false };
        const dt = new Date(`${res.rDate}T12:00:00`);
        const diaNorm = normalizeDay(DAYS_OF_WEEK[dt.getDay()]);
        const clsList = classByRoomDay.get(`${res.roomKey}|${diaNorm}`) || [];
        const hasClassConflict = clsList.some(
          (c) => !c.isRemota && c.startMins < res.endMins && c.endMins > res.startMins
        );
        const hasDoubleRes = list.some(
          (other, oIdx) => oIdx !== idx && other.startMins < res.endMins && other.endMins > res.startMins
        );
        if (hasClassConflict || hasDoubleRes) {
          prev.hasConflict = true;
        } else {
          prev.hasReserva = true;
        }
        marks.set(res.rDate, prev);
      });
    });

    return marks;
  }, [datePopoverOpen, calMonth, reservas, schedulePool, allRooms]);

  const floorCounts = useMemo(() => {
    const counts = {};
    enrichedRooms.forEach((r) => {
      counts[r.floorKey] = (counts[r.floorKey] || 0) + 1;
    });
    return counts;
  }, [enrichedRooms]);

  const typeOptions = useMemo(() => {
    const counts = {};
    enrichedRooms.forEach((r) => {
      const type = getRoomType(r);
      if (!type || type === 'OFICINA') return;
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, label: formatRoomType(value), count }));
  }, [enrichedRooms]);

  const activeTypeObj = typeOptions.find((t) => t.value === activeType);
  const typeSummaryLabel = activeType === 'TODOS' ? 'Todos' : (activeTypeObj?.label || activeType);

  const filterStats = useMemo(() => {
    let base = activeFloors.size > 0 ? enrichedRooms.filter((r) => activeFloors.has(r.floorKey)) : enrichedRooms;
    if (activeType !== 'TODOS') base = base.filter((r) => getRoomType(r) === activeType);
    return {
      activos: base.filter((r) => r.clasesTarget + r.reservasTarget > 0).length,
      reservas: base.filter((r) => r.reservasTarget > 0).length,
      conflictos: base.filter((r) => r.conflictosSemana > 0).length,
      todos: base.length
    };
  }, [enrichedRooms, activeFloors, activeType]);

  const filteredRooms = useMemo(() => {
    let list = activeFloors.size > 0
      ? enrichedRooms.filter((r) => activeFloors.has(r.floorKey))
      : enrichedRooms.slice();

    if (activeType !== 'TODOS') {
      list = list.filter((r) => getRoomType(r) === activeType);
    }

    if (activeFilter === 'activos_fecha') {
      list = list.filter((r) => r.clasesTarget + r.reservasTarget > 0);
    } else if (activeFilter === 'reservas_fecha') {
      list = list.filter((r) => r.reservasTarget > 0);
    } else if (activeFilter === 'conflictos') {
      list = list.filter((r) => r.conflictosSemana > 0);
    }

    const q = normalizeSearch(searchTerm);
    if (q) {
      list = list.filter((r) => {
        const hay = normalizeSearch([
          r.abrv,
          r.nombre,
          r.tipo,
          r.tipoAmbiente,
          r.piso,
          r.pabellon,
          ...r.classes.map((c) => `${c.curso || ''} ${c.nrc || ''} ${c.docente || ''}`),
          ...r.reservations.map((rv) => `${rv.titulo || ''} ${rv.docente || ''} ${rv.solicitante || ''}`)
        ].join(' '));
        return hay.includes(q);
      });
    }
    return list;
  }, [enrichedRooms, activeFloors, activeType, activeFilter, searchTerm]);

  // Si el aula seleccionada no pertenece a los pisos filtrados (y no se forzó initialRoom), priorizar la primera aula del filtro
  useEffect(() => {
    if (!isOpen || filteredRooms.length === 0) return;
    if (initialRoom && !roomFilterTouchedRef.current) return;
    if (!filteredRooms.some((r) => r.abrv === selectedRoomCode)) {
      setSelectedRoomCode(filteredRooms[0].abrv);
    }
  }, [isOpen, initialRoom, filteredRooms, selectedRoomCode]);

  const currentRoomIdx = useMemo(() => {
    const idx = filteredRooms.findIndex((r) => r.abrv === selectedRoomCode);
    return idx >= 0 ? idx : 0;
  }, [filteredRooms, selectedRoomCode]);

  const currentRoom = useMemo(() => {
    if (filteredRooms.length > 0) return filteredRooms[currentRoomIdx] || filteredRooms[0];
    const fallback = enrichedRooms.find((r) => r.abrv === selectedRoomCode);
    return fallback || {
      abrv: selectedRoomCode || 'A201',
      nombre: `Ambiente ${selectedRoomCode || 'A201'}`,
      tipo: 'Aula',
      piso: '',
      pabellon: '',
      aforo: 40,
      classes: [],
      reservations: []
    };
  }, [filteredRooms, currentRoomIdx, enrichedRooms, selectedRoomCode]);

  // Navegar al ambiente anterior/siguiente (flechas en escritorio y swipe en móvil).
  const handleRoomStep = (direction, animate = false) => {
    if (filteredRooms.length < 2) return;
    const idx = filteredRooms.findIndex((r) => r.abrv === selectedRoomCode);
    const base = idx >= 0 ? idx : 0;
    const next = Math.min(Math.max(base + (direction > 0 ? 1 : -1), 0), filteredRooms.length - 1);
    if (next === base) return;
    roomFilterTouchedRef.current = true;
    setSelectedRoomCode(filteredRooms[next].abrv);
    if (animate) {
      setRoomSwipeAnim((prev) => ({ direction: direction > 0 ? 'next' : 'prev', seq: prev.seq + 1 }));
    }
  };

  const handleDesktopRoomStep = (direction) => {
    if (desktopCoverBusyRef.current || filteredRooms.length < 2) return;
    const idx = filteredRooms.findIndex((r) => r.abrv === selectedRoomCode);
    const base = idx >= 0 ? idx : 0;
    const target = base + direction;
    if (target < 0 || target >= filteredRooms.length) return;
    const dir = direction > 0 ? 'next' : 'prev';
    desktopCoverBusyRef.current = true;
    setDesktopCoverAnim({ phase: 'exit', direction: dir });
    window.setTimeout(() => {
      handleRoomStep(direction, false);
      setDesktopCoverAnim({ phase: 'enter', direction: dir });
      window.setTimeout(() => {
        setDesktopCoverAnim({ phase: null, direction: null });
        desktopCoverBusyRef.current = false;
      }, 280);
    }, 160);
  };

  const handleScheduleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    roomSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleScheduleTouchEnd = (e) => {
    const start = roomSwipeStartRef.current;
    roomSwipeStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches?.[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    roomSwipeDidSwipeRef.current = true;
    window.setTimeout(() => { roomSwipeDidSwipeRef.current = false; }, 350);
    handleRoomStep(dx < 0 ? 1 : -1, true);
  };

  const mobileRoomAnimClass =
    roomSwipeAnim.direction === 'next'
      ? 'porta-room-swipe-next'
      : roomSwipeAnim.direction === 'prev'
        ? 'porta-room-swipe-prev'
        : '';

  const desktopCoverClass =
    desktopCoverAnim.phase === 'exit'
      ? `porta-fade-exit-${desktopCoverAnim.direction}`
      : desktopCoverAnim.phase === 'enter'
        ? `porta-fade-enter-${desktopCoverAnim.direction}`
        : '';

  // Room picker dropdown state
  const [roomDropdownOpen, setRoomDropdownOpen] = useState(false);
  const roomDropdownRef = useRef(null);
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const filterDropdownRef = useRef(null);
  const [floorDropdownOpen, setFloorDropdownOpen] = useState(false);
  const floorDropdownRef = useRef(null);

  useEffect(() => {
    if (!roomDropdownOpen && !filterDropdownOpen && !floorDropdownOpen && !typeDropdownOpen) return;
    const handleOutside = (e) => {
      if (roomDropdownRef.current && !roomDropdownRef.current.contains(e.target)) {
        setRoomDropdownOpen(false);
      }
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(e.target)) {
        setFilterDropdownOpen(false);
      }
      if (floorDropdownRef.current && !floorDropdownRef.current.contains(e.target)) {
        setFloorDropdownOpen(false);
      }
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target)) {
        setTypeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [roomDropdownOpen, filterDropdownOpen, floorDropdownOpen, typeDropdownOpen]);

  // Mobile day selector
  const [mobileDayIdx, setMobileDayIdx] = useState(0);
  useEffect(() => {
    const idx = weekDays.findIndex((d) => d.is_target);
    setMobileDayIdx(idx >= 0 ? idx : 0);
  }, [weekDays]);

  // Build slots (9 standard UPN slots + any custom slot)
  const slots = useMemo(() => {
    const base = PORTA_STD_SLOTS.map((s) => ({
      ...s,
      startMins: parseStrictTimeMins(s.start),
      endMins: parseStrictTimeMins(s.end),
      custom: false
    }));
    const extraMap = new Map();
    [...(currentRoom.classes || []), ...(currentRoom.reservations || [])].forEach((it) => {
      const overlapsAny = base.some((s) => it.startMins < s.endMins && it.endMins > s.startMins);
      if (!overlapsAny) {
        const key = `${it.hora_inicio}-${it.hora_fin}`;
        if (!extraMap.has(key)) {
          extraMap.set(key, {
            idx: -1,
            start: it.hora_inicio,
            end: it.hora_fin,
            label: `${it.hora_inicio} - ${it.hora_fin}`,
            startMins: it.startMins,
            endMins: it.endMins,
            custom: true
          });
        }
      }
    });
    const merged = [...base, ...extraMap.values()];
    merged.sort((a, b) => a.startMins - b.startMins || a.endMins - b.endMins);
    return merged;
  }, [currentRoom]);

  const getCellItems = (dayCol, slot) => {
    const classes = (currentRoom.classes || []).filter(
      (c) => c.dia_norm === dayCol.norm && c.startMins < slot.endMins && c.endMins > slot.startMins
    );
    const reservations = (currentRoom.reservations || []).filter(
      (r) => r.fecha_norm === dayCol.date && r.startMins < slot.endMins && r.endMins > slot.startMins
    );
    const combined = [
      ...classes.map((c) => ({ kind: 'CLASE', data: c })),
      ...reservations.map((r) => ({ kind: 'RESERVA', data: r }))
    ];
    combined.sort((a, b) => {
      if (a.data.startMins !== b.data.startMins) return a.data.startMins - b.data.startMins;
      if (a.kind !== b.kind) return a.kind === 'CLASE' ? -1 : 1;
      return a.data.endMins - b.data.endMins;
    });
    return combined;
  };

  const useSundayAtencionBox = useMemo(() => {
    const sunCol = weekDays.find((d) => d.norm === 'DOMINGO');
    if (!sunCol) return false;
    const afternoonSlots = slots.filter((s) => !s.custom && s.idx >= 4 && s.idx <= 8);
    if (afternoonSlots.length !== 5) return false;
    const tail = slots.slice(-5);
    if (!tail.every((s, idx) => !s.custom && s.idx === idx + 4)) return false;
    return !tail.some((s) => getCellItems(sunCol, s).length > 0);
  }, [weekDays, slots, currentRoom]);

  // --- Copy Table (Single or Multi-select) ---
  const getReservaKey = (res, roomCode) =>
    `${res.id || ''}|${roomCode}|${res.fecha_norm}|${res.hora_inicio}-${res.hora_fin}|${res.docente || ''}`;

  const copyEntriesAsTable = async (entries) => {
    if (!entries || entries.length === 0) {
      showLocalToast('Selecciona al menos una reserva para copiar la tabla.');
      return;
    }
    const headers = ['FECHA', 'DIA', 'INICIO', 'FINAL', 'AULA', 'UBICACIÓN', 'DOCENTE', 'DETALLE'];
    const rowsData = entries.map((e) => {
      const dt = e.res.fecha_norm ? new Date(`${e.res.fecha_norm}T12:00:00`) : null;
      const diaLabel = dt && !Number.isNaN(dt.getTime())
        ? (DAYS_OF_WEEK[dt.getDay()] || e.dayLabel || '').toUpperCase()
        : String(e.dayLabel || '').split(' ')[0].toUpperCase();
      const rm = enrichedRooms.find((r) => (r.abrv || '').toUpperCase() === String(e.roomCode || '').toUpperCase());
      const ubicacion = e.res.ubicacion
        || (rm ? `${rm.piso || ''}${rm.piso && rm.pabellon ? ' - ' : ''}${rm.pabellon || ''}`.trim() : '');
      return [
        formatHumanDate(e.res.fecha_norm),
        diaLabel,
        e.res.hora_inicio || '',
        e.res.hora_fin || '',
        String(e.roomCode || '').toUpperCase(),
        String(ubicacion || '').toUpperCase(),
        String(e.res.docente || '').toUpperCase(),
        String(e.res.titulo || '').toUpperCase()
      ];
    });
    const rowsHtml = rowsData
      .map(
        (vals) => `<tr style="background-color:#ffffff;color:#000000;">
          ${vals
            .map((val, idx) => {
              const isBold = idx === 4;
              return `<td style="padding:6px 10px;border:1px solid #000000;background-color:#FFFFFF;color:#000000;font-family:Calibri,Arial,sans-serif;font-size:10pt;text-align:center;vertical-align:middle;${isBold ? 'font-weight:bold;' : ''}white-space:nowrap;">${escapeHtml(val)}</td>`;
            })
            .join('')}
        </tr>`
      )
      .join('');
    const html = `<meta http-equiv="content-type" content="text/html; charset=utf-8"><!--StartFragment--><table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:10pt;border:1px solid #000000;text-align:center;">
      <thead>
        <tr>
          ${headers
            .map(
              (h) => `<th style="padding:6px 10px;border:1px solid #000000;background-color:#FFC000;color:#000000;font-family:Calibri,Arial,sans-serif;font-size:11pt;font-weight:bold;text-align:center;vertical-align:middle;white-space:nowrap;">${h}</th>`
            )
            .join('')}
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table><!--EndFragment-->`;
    const plain = [
      headers.join('\t'),
      ...rowsData.map((vals) => vals.join('\t'))
    ].join('\n');

    try {
      if (navigator.clipboard && typeof window.ClipboardItem === 'function') {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([plain], { type: 'text/plain' })
          })
        ]);
      } else {
        await navigator.clipboard.writeText(plain);
      }
      showLocalToast(`Tabla copiada (${entries.length} fila${entries.length === 1 ? '' : 's'}) — pégala en tu correo (Ctrl+V)`);
    } catch (_) {
      try {
        const ta = document.createElement('textarea');
        ta.value = plain;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showLocalToast(`Tabla copiada (${entries.length} fila${entries.length === 1 ? '' : 's'})`);
      } catch (__) {
        showLocalToast('No se pudo copiar al portapapeles.');
      }
    }
  };

  const handleDeleteReserva = (res) => {
    if (!res?.id || deletingId) return;
    setCtxMenu(null);
    setDeleteReservaTarget(res);
  };

  const handleConfirmDeleteReserva = async () => {
    const res = deleteReservaTarget;
    if (!res?.id || deletingId) return;
    setDeletingId(res.id);
    try {
      const resp = await fetch(`/api/reservations/${encodeURIComponent(res.id)}`, { method: 'DELETE' });
      const json = await resp.json();
      if (!json.success) throw new Error(json.error || 'No se pudo eliminar');
      if (onReservationDeleted) onReservationDeleted(res.id);
      setCtxMenu(null);
      setDeleteReservaTarget(null);
      showLocalToast('Reserva eliminada.');
    } catch (err) {
      showLocalToast(err.message || 'Error al eliminar reserva.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleReservaClick = (e, res, dayCol) => {
    e.stopPropagation();
    const key = getReservaKey(res, currentRoom.abrv);
    if (selectionMode) {
      setSelectedReservasMap((prev) => {
        const next = new Map(prev);
        if (next.has(key)) next.delete(key);
        else next.set(key, { res, roomCode: currentRoom.abrv, dayLabel: dayCol.header });
        return next;
      });
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setCtxMenu({
      res,
      roomCode: currentRoom.abrv,
      dayCol,
      x: Math.min(window.innerWidth - 220, Math.max(12, rect.left)),
      y: Math.min(window.innerHeight - 120, rect.bottom + 6)
    });
  };

  // Print / Export PDF A4 Landscape (con soporte nativo para APK Android vía Capacitor)
  const sheetRef = useRef(null);
  const stickyHeaderRef = useRef(null);
  const [stickyHeaderHeight, setStickyHeaderHeight] = useState(0);
  const [navbarHeight, setNavbarHeight] = useState(65);

  useEffect(() => {
    const el = stickyHeaderRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setStickyHeaderHeight(el.getBoundingClientRect().height);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen, embedded, currentRoom?.abrv]);

  useEffect(() => {
    const nav = document.querySelector('header');
    if (!nav) return;
    const update = () => setNavbarHeight(nav.getBoundingClientRect().height || 65);
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(nav);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [isOpen]);

  const stickyHeaderTop = navbarHeight;
  const stickyTableHeaderTop = navbarHeight + stickyHeaderHeight;

  const handlePrintPdf = async () => {
    if (!sheetRef.current) return;
    if (isCapacitorNative()) {
      let tempWrap = null;
      try {
        showLocalToast('Generando PDF...');
        tempWrap = document.createElement('div');
        tempWrap.style.cssText = 'position:fixed;left:-9999px;top:0;width:1120px;background:#fff;z-index:-1;';
        const clone = sheetRef.current.cloneNode(true);
        clone.querySelectorAll('.porta-print-hidden').forEach((el) => el.remove());
        tempWrap.appendChild(clone);
        document.body.appendChild(tempWrap);

        const canvas = await html2canvas(clone, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const margin = 6;
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2;
        const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
        const w = canvas.width * ratio;
        const h = canvas.height * ratio;
        pdf.addImage(imgData, 'PNG', (pageW - w) / 2, (pageH - h) / 2, w, h);

        const base64 = pdf.output('datauristring').split(',')[1];
        const fileName = `PORTAHORARIOS_${(currentRoom.abrv || 'AULA').replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
        const saved = await Filesystem.writeFile({
          path: fileName,
          data: base64,
          directory: Directory.Cache
        });
        await Share.share({
          title: `Portahorarios ${currentRoom.abrv}`,
          url: saved.uri,
          dialogTitle: 'Guardar o compartir PDF'
        });
        return;
      } catch (err) {
        console.warn('Capacitor PDF share error:', err);
        showLocalToast('No se pudo generar el PDF en el dispositivo.');
      } finally {
        if (tempWrap && tempWrap.parentNode) tempWrap.parentNode.removeChild(tempWrap);
      }
      return;
    }

    const win = window.open('', '_blank', 'width=1200,height=850');
    if (!win) {
      alert('Habilita las ventanas emergentes para imprimir o guardar en PDF.');
      return;
    }
    const htmlContent = sheetRef.current.outerHTML;
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <base href="${window.location.origin}/">
  <title>PORTAHORARIOS ${currentRoom.abrv} (${weekRangeHuman})</title>
  <style>
    @page { size: A4 landscape; margin: 7mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #fff; }
    .porta-print-hidden { display: none !important; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 1px solid #1E293B; }
  </style>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body>
  ${htmlContent}
  <script>setTimeout(() => { window.print(); }, 450);</script>
</body>
</html>`);
    win.document.close();
  };

  // --- Sub-modal de Nueva Reserva al hacer clic en una celda libre ---
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [showAtencion, setShowAtencion] = useState(false);
  const [subForm, setSubForm] = useState({
    fecha: todayIso,
    isDateRange: false,
    fechaFin: todayIso,
    inicio: '07:30',
    final: '09:00',
    docente: '',
    detalle: '',
    usuario: '',
    prioridad: 'NORMAL'
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [docenteDropdownOpen, setDocenteDropdownOpen] = useState(false);

  const openReserveForCell = (dayCol, slot) => {
    if (dayCol.is_past) return;
    setFormError('');
    setSubForm({
      fecha: dayCol.date,
      isDateRange: false,
      fechaFin: dayCol.date,
      inicio: slot.start,
      final: slot.end,
      docente: '',
      detalle: '',
      usuario: getLoggedAssistantName(),
      prioridad: 'NORMAL'
    });
    setSubModalOpen(true);
  };

  const filteredDocentes = useMemo(() => {
    const q = (subForm.docente || '').toUpperCase().trim();
    if (!q) return allKnownDocentes.slice(0, 8);
    return allKnownDocentes.filter((d) => d.toUpperCase().includes(q)).slice(0, 10);
  }, [allKnownDocentes, subForm.docente]);

  const subDatesList = useMemo(() => {
    if (!subForm.isDateRange) return [subForm.fecha];
    const start = subForm.fecha;
    const end = subForm.fechaFin >= start ? subForm.fechaFin : start;
    const list = [];
    const cur = new Date(start + 'T12:00:00');
    const last = new Date(end + 'T12:00:00');
    let guard = 0;
    while (cur <= last && guard < 60) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, '0');
      const d = String(cur.getDate()).padStart(2, '0');
      list.push(`${y}-${m}-${d}`);
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return list;
  }, [subForm.fecha, subForm.fechaFin, subForm.isDateRange]);

  const subConflicts = useMemo(() => {
    if (!subModalOpen) return [];
    const sM = parseStrictTimeMins(subForm.inicio);
    const eM = parseStrictTimeMins(subForm.final);
    if (sM === null || eM === null || sM >= eM) return [];
    const targetNorm = normalizeAula(currentRoom.abrv);
    const conflicts = [];

    subDatesList.forEach((dIso) => {
      const dt = new Date(dIso + 'T12:00:00');
      const diaNorm = normalizeDay(DAYS_OF_WEEK[dt.getDay()]);

      (currentRoom.classes || []).forEach((c) => {
        if (c.dia_norm === diaNorm && !c.isRemota && c.startMins < eM && c.endMins > sM) {
          conflicts.push(`Clase programada (${c.hora_inicio}-${c.hora_fin}): ${c.curso || 'CLASE'} · ${c.docente || ''}`);
        }
      });

      reservas.forEach((r) => {
        if (normalizeDateStr(r.fecha) !== dIso) return;
        const rRooms = getReservationRooms(r).map(normalizeAula);
        if (!rRooms.includes(targetNorm)) return;
        const { startStr, endStr, startMins, endMins } = extractTimeRange(r.inicio || r.hora_inicio, r.final || r.hora_fin);
        if (startMins !== null && endMins !== null && startMins < eM && endMins > sM) {
          conflicts.push(`Reserva existente ${dIso} (${startStr}-${endStr}): ${r.detalle || r.motivo || 'RESERVA'} · ${r.docente || ''}`);
        }
      });
    });

    return conflicts;
  }, [subModalOpen, subForm.inicio, subForm.final, subDatesList, currentRoom, reservas]);

  const handleSaveSubReservation = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    if (subForm.inicio >= subForm.final) {
      setFormError('La hora de inicio debe ser anterior a la hora final.');
      return;
    }
    if (subConflicts.length > 0) {
      setFormError(`Cruce detectado: ${subConflicts[0]}`);
      return;
    }
    const finalDocente = (subForm.docente || '').toUpperCase().trim();
    if (!finalDocente) {
      setFormError('Ingresa o selecciona el Docente Solicitante.');
      return;
    }
    const finalDetalle = (subForm.detalle || '').toUpperCase().trim();
    if (!finalDetalle) {
      setFormError('Especifica la Actividad o Motivo de la reserva.');
      return;
    }

    setSubmitting(true);
    try {
      const code = currentRoom.abrv.toUpperCase().trim();
      const dt = new Date(subForm.fecha + 'T12:00:00');
      const computedDia = DAYS_OF_WEEK[dt.getDay()] || 'LUNES';
      const computedMes = MONTHS_UPPER[dt.getMonth()] || 'ENERO';
      const finalUsuario = (isAdmin() ? (subForm.usuario || getLoggedAssistantName()) : getLoggedAssistantName()).toUpperCase().trim();
      const finalUbicacion = `${currentRoom.piso || ''} - ${currentRoom.pabellon || ''}`.replace(/^ - | - $/g, '').trim() || 'SEDE';

      const groupId = 'grp_' + Date.now();
      const obsPayload = JSON.stringify({
        group_id: groupId,
        is_range: subForm.isDateRange,
        range_dates_count: subDatesList.length,
        schedules: {
          [code]: { fecha: subForm.fecha, inicio: subForm.inicio, final: subForm.final }
        },
        note: ''
      });

      const payload = {
        dates: subDatesList,
        fecha: subForm.fecha,
        mes: computedMes,
        dia: computedDia,
        inicio: subForm.inicio,
        final: subForm.final,
        hora_inicio: subForm.inicio,
        hora_fin: subForm.final,
        aulas: [code],
        aula: code,
        ubicacion: finalUbicacion.toUpperCase(),
        docente: finalDocente,
        detalle: finalDetalle,
        motivo: finalDetalle,
        usuario: finalUsuario,
        prioridad: (subForm.prioridad || 'NORMAL').toUpperCase(),
        obs: obsPayload,
        hoja: 'RESERVAS'
      };

      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || json.message || 'Error al guardar la reserva');
      }

      if (onReservationCreated) {
        onReservationCreated(json, payload);
      }
      setSubModalOpen(false);
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar la reserva.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalFade = useFadeModal(!embedded && isOpen, onClose, 220, { isModal: !embedded });
  const subModalFade = useFadeModal(subModalOpen, () => setSubModalOpen(false), 220, { isModal: true });
  const datePopoverFade = useFadeModal(datePopoverOpen, () => setDatePopoverOpen(false), 160);
  const roomDropdownFade = useFadeModal(roomDropdownOpen, () => setRoomDropdownOpen(false), 160);
  const filterDropdownFade = useFadeModal(filterDropdownOpen, () => setFilterDropdownOpen(false), 160);
  const floorDropdownFade = useFadeModal(floorDropdownOpen, () => setFloorDropdownOpen(false), 160);
  const typeDropdownFade = useFadeModal(typeDropdownOpen, () => setTypeDropdownOpen(false), 160);
  const ctxMenuFade = useFadeModal(ctxMenu, () => setCtxMenu(null), 160);

  useEffect(() => {
    if (!isOpen) {
      setShowAtencion(false);
      return;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (showAtencion) setShowAtencion(false);
        else if (subModalOpen) subModalFade.requestClose();
        else if (ctxMenu) setCtxMenu(null);
        else if (!embedded) modalFade.requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, showAtencion, subModalOpen, ctxMenu, embedded]);

  if (!embedded && (!modalFade.shouldRender || typeof document === 'undefined')) return null;

  const subDt = new Date((subForm.fecha || todayIso) + 'T12:00:00');
  const subDiaLabel = DAYS_OF_WEEK[subDt.getDay()] || '—';
  const subMesLabel = MONTHS_UPPER[subDt.getMonth()] || '—';
  const subUbicacionLabel = `${currentRoom.piso || ''} ${currentRoom.pabellon ? `Pab. ${currentRoom.pabellon}` : ''}`.trim() || 'SEDE COMAS';

  const formatReservaBadge = (res) => {
    const st = String(res.overlap_status || '');
    const timePart = `${res.hora_inicio}-${res.hora_fin}`;
    if (st === 'conflicto') return `⚠ CRUCE ${timePart}`;
    if (st === 'doble_reserva') return `⚠ DOBLE RESERVA ${timePart}`;
    if (st === 'remota_ok') return `RESERVA (REMOTA) ${timePart}`;
    return `RESERVA ${timePart}`;
  };

  const getReservaBoxStyle = (res) => {
    const st = String(res.overlap_status || '');
    if (st === 'conflicto' || st === 'doble_reserva') {
      return {
        box: 'bg-[#FEF2F2] border-red-500/60 border-l-[#B91C1C]',
        badge: 'bg-[#DC2626]'
      };
    }
    if (st === 'remota_ok') {
      return {
        box: 'bg-[#ECFDF5] border-emerald-600/50 border-l-[#047857]',
        badge: 'bg-[#047857]'
      };
    }
    return {
      box: 'bg-[#FFF7DB] border-amber-500/60 border-l-[#D97706]',
      badge: 'bg-[#B45309]'
    };
  };

  const filterOptions = [
    { id: 'activos_fecha', label: 'Con actividad', count: filterStats.activos },
    { id: 'reservas_fecha', label: 'Con reservas', count: filterStats.reservas },
    ...(filterStats.conflictos > 0 ? [{ id: 'conflictos', label: 'Con cruces', count: filterStats.conflictos, alert: true }] : []),
    { id: 'todos', label: 'Todas', count: filterStats.todos }
  ];
  const activeFilterObj = filterOptions.find((f) => f.id === activeFilter) || filterOptions[0];
  const availableFloors = FLOOR_DEFS.filter((fd) => (floorCounts[fd.key] || 0) > 0);
  const activeFloorsList = FLOOR_DEFS.filter((fd) => activeFloors.has(fd.key));
  const floorSummaryLabel = activeFloors.size === 0
    ? 'Todos'
    : activeFloorsList.length <= 2
    ? activeFloorsList.map((fd) => fd.label).join(', ')
    : `${activeFloorsList.length} pisos`;

  const shellContent = (
      <div
        className={
          embedded
            ? 'bg-white dark:bg-[#0c0c10] rounded-2xl w-full shadow-xs border border-slate-200/90 dark:border-zinc-800 flex flex-col'
            : `bg-white dark:bg-[#0c0c10] rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200/90 dark:border-zinc-800 max-h-[94vh] flex flex-col overflow-hidden ${modalFade.modalClass}`
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header estilo Porta Horarios 2.0 */}
        <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-zinc-800 bg-slate-50/90 dark:bg-[#111318] space-y-2 shrink-0">
          {/* Fila 1: Título + Fecha (en desktop) + Seleccionar + PDF + Cerrar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-black text-slate-900 dark:text-white tracking-tight truncate">
                Porta Horarios <span className="text-[#FDBA30]">2.0</span>
              </span>
              <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold uppercase shrink-0">
                2026-2 MOD2
              </span>
            </div>

            {/* Navegador de Fecha con Popover de Calendario (desktop inline, móvil fila 1 derecha) */}
            <div className="relative order-2 ml-auto sm:ml-0 inline-flex items-center bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg p-0.5" ref={datePopoverRef}>
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysIso(selectedDate, -7))}
                  className="w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-center text-slate-600 dark:text-zinc-300 cursor-pointer"
                  title="Semana anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDatePopoverOpen((v) => !v)}
                  className="px-2 h-6 text-[11px] font-bold text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded cursor-pointer inline-flex items-center gap-1"
                  title="Elegir fecha"
                >
                  <Calendar className="w-3 h-3 text-amber-500" />
                  <span>{formatHumanDate(selectedDate)}</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysIso(selectedDate, 7))}
                  className="w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-center text-slate-600 dark:text-zinc-300 cursor-pointer"
                  title="Semana siguiente"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                {datePopoverFade.shouldRender && typeof document !== 'undefined' && (() => {
                  const firstDay = new Date(calMonth.year, calMonth.month, 1);
                  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
                  const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
                  const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
                  const cells = [];
                  for (let i = 0; i < startOffset; i++) cells.push(null);
                  for (let d = 1; d <= daysInMonth; d++) {
                    const iso = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                    cells.push({ day: d, iso });
                  }
                  return createPortal(
                    <div
                      ref={calPortalRef}
                      style={{ top: `${calCoords.top}px`, left: `${calCoords.left}px` }}
                      className={`fixed z-[9999] bg-white dark:bg-[#14161c] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl p-2.5 w-64 max-w-[calc(100vw-24px)] space-y-2 ${datePopoverFade.dropdownClass}`}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setCalMonth((m) => m.month === 0 ? { year: m.year - 1, month: 11 } : { year: m.year, month: m.month - 1 })}
                          className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-center text-slate-600 dark:text-zinc-300 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-black text-slate-900 dark:text-white">
                          {monthNames[calMonth.month]} {calMonth.year}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCalMonth((m) => m.month === 11 ? { year: m.year + 1, month: 0 } : { year: m.year, month: m.month + 1 })}
                          className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-center text-slate-600 dark:text-zinc-300 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-7 gap-0.5 text-center text-[9.5px] font-black text-slate-400">
                        <span>LU</span><span>MA</span><span>MI</span><span>JU</span><span>VI</span><span>SA</span><span>DO</span>
                      </div>
                      <div className="grid grid-cols-7 gap-0.5">
                        {cells.map((c, idx) => {
                          if (!c) return <span key={`empty-${idx}`} />;
                          const mark = calendarDateMarks.get(c.iso);
                          const isSelected = c.iso === selectedDate;
                          const isToday = c.iso === todayIso;
                          return (
                            <button
                              key={c.iso}
                              type="button"
                              onClick={() => {
                                setSelectedDate(c.iso);
                                setDatePopoverOpen(false);
                              }}
                              title={
                                mark?.hasConflict
                                  ? 'Tiene reservas y cruces'
                                  : mark?.hasReserva
                                  ? 'Tiene reservas'
                                  : undefined
                              }
                              className={`h-8 rounded-lg text-[11px] font-bold transition cursor-pointer flex flex-col items-center justify-center leading-none ${
                                isSelected
                                  ? 'bg-[#FDBA30] text-slate-950 font-black'
                                  : isToday
                                  ? 'border border-amber-400 text-amber-700 dark:text-amber-300 font-black hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                  : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                              }`}
                            >
                              <span>{c.day}</span>
                              {(mark?.hasReserva || mark?.hasConflict) && (
                                <span className="flex items-center justify-center gap-0.5 mt-[2px]">
                                  {mark.hasReserva && (
                                    <span
                                      className={`w-1 h-1 rounded-full ${
                                        isSelected ? 'bg-slate-950' : 'bg-amber-500'
                                      }`}
                                    />
                                  )}
                                  {mark.hasConflict && (
                                    <span className="w-1 h-1 rounded-full bg-rose-500" />
                                  )}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-zinc-800 text-[10px]">
                        <div className="flex items-center gap-2.5 text-slate-500 dark:text-zinc-400 font-semibold">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            <span>Reserva</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            <span>Cruce</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDate(todayIso);
                            setDatePopoverOpen(false);
                          }}
                          className="font-black text-amber-600 dark:text-amber-400 hover:underline cursor-pointer text-[10.5px]"
                        >
                          Ir a hoy
                        </button>
                      </div>
                    </div>,
                    document.body
                  );
                })()}
              </div>

            <div className="flex items-center gap-1.5 order-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((v) => {
                    if (v) setSelectedReservasMap(new Map());
                    return !v;
                  });
                }}
                className={`hidden sm:inline-flex h-7 px-2.5 rounded-lg border text-[11px] font-bold items-center gap-1 transition cursor-pointer ${
                  selectionMode
                    ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-200'
                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-amber-400'
                }`}
                title="Seleccionar varias reservas para copiar una tabla"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{selectionMode ? 'Cancelar' : 'Seleccionar'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                className="hidden sm:inline-flex h-7 px-2.5 rounded-lg bg-[#FDBA30] hover:bg-[#ffc642] text-slate-950 text-[11px] font-black items-center gap-1 shadow-2xs transition cursor-pointer"
                title="Imprimir o guardar en PDF horizontal A4"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>

              {!embedded && (
                <button
                  type="button"
                  onClick={() => modalFade.requestClose()}
                  className="w-7 h-7 rounded-full bg-slate-200/80 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 flex items-center justify-center transition cursor-pointer"
                  title="Cerrar"
                >
                  <X className="w-4 h-4 stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>

          {/* Fila 2: Dropdown de Ambiente (con badges cruce / res. hoy / clases) + Stepper + Buscador */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative flex-1 min-w-0 sm:flex-none" ref={roomDropdownRef}>
              <button
                type="button"
                onClick={() => setRoomDropdownOpen((v) => !v)}
                className="w-full sm:w-[214px] h-8 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-amber-400/70 dark:border-amber-500/50 text-[11px] font-extrabold text-slate-900 dark:text-white inline-flex items-center justify-between gap-1.5 transition-all duration-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-[#FDBA30] text-slate-950 font-mono text-[11px] font-black shrink-0">
                    {currentRoom.abrv}
                  </span>
                  <span className="text-slate-700 dark:text-zinc-200 font-bold truncate max-w-[140px]">
                    {(currentRoom.tipo || 'AULA').toUpperCase()}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {roomDropdownFade.shouldRender && (
                <div className={`absolute left-0 top-full mt-1.5 w-[340px] max-w-[90vw] bg-white dark:bg-[#14161c] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl z-50 overflow-hidden max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800/70 p-1 space-y-0.5 ${roomDropdownFade.dropdownClass}`}>
                  {filteredRooms.map((rm) => {
                    const active = rm.abrv === currentRoom.abrv;
                    return (
                      <button
                        key={rm.abrv}
                        type="button"
                        onClick={() => {
                          setSelectedRoomCode(rm.abrv);
                          setRoomDropdownOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border border-amber-500/60 text-slate-950 dark:text-white font-bold'
                            : 'hover:bg-slate-50 dark:hover:bg-zinc-800/70 text-slate-700 dark:text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-black shrink-0 ${active ? 'bg-[#FDBA30] text-slate-950' : 'bg-slate-200 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200'}`}>
                            {rm.abrv}
                          </span>
                          <span className="text-[11px] font-bold truncate uppercase">
                            {rm.tipo || 'AULA'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {rm.conflictosSemana > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-[9.5px] font-extrabold">
                              {rm.conflictosSemana}cruce
                            </span>
                          )}
                          {rm.reservasTarget > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-[9.5px] font-extrabold">
                              {rm.reservasTarget}res. hoy
                            </span>
                          )}
                          {rm.clasesTarget > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[9.5px] font-bold">
                              {rm.clasesTarget}clases
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  {filteredRooms.length === 0 && (
                    <div className="p-3 text-center text-xs text-slate-400">Sin ambientes coincidentes</div>
                  )}
                </div>
              )}
            </div>

            {/* Filtro por tipo de ambiente (reemplaza el stepper 1/N) */}
            <div className="relative shrink-0 w-[172px] sm:w-[218px]" ref={typeDropdownRef}>
              <button
                type="button"
                onClick={() => setTypeDropdownOpen((v) => !v)}
                className={`w-full h-8 px-2.5 rounded-lg border text-[11px] flex items-center justify-between gap-1.5 transition-all duration-200 cursor-pointer ${
                  activeType !== 'TODOS'
                    ? 'bg-[#FDBA30] border-amber-400 text-slate-950 font-black shadow-2xs'
                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 font-bold hover:border-amber-400'
                }`}
                title="Filtrar por tipo de ambiente"
              >
                <span className="truncate min-w-0">
                  Tipo: <strong className="font-black">{typeSummaryLabel}</strong>
                </span>
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${activeType !== 'TODOS' ? 'text-slate-900' : 'text-slate-400'}`} />
              </button>

              {typeDropdownFade.shouldRender && (
                <div className={`absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 w-[260px] max-w-[calc(100vw-24px)] bg-white dark:bg-[#14161c] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl z-50 p-1 space-y-0.5 ${typeDropdownFade.dropdownClass}`}>
                  <button
                    type="button"
                    onClick={() => {
                      roomFilterTouchedRef.current = true;
                      setActiveType('TODOS');
                      setTypeDropdownOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                      activeType === 'TODOS'
                        ? 'bg-[#FDBA30] text-slate-950 font-black'
                        : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span>Todos los tipos</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-black bg-black/10 dark:bg-white/10">
                      {enrichedRooms.length}
                    </span>
                  </button>
                  {typeOptions.map((type) => {
                    const active = activeType === type.value;
                    return (
                      <button
                        key={type.value}
                        type="button"
                        onClick={() => {
                          roomFilterTouchedRef.current = true;
                          setActiveType(type.value);
                          setTypeDropdownOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                          active
                            ? 'bg-[#FDBA30] text-slate-950 font-black'
                            : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="truncate">{type.label}</span>
                        <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-black bg-black/10 dark:bg-white/10 shrink-0">
                          {type.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Buscador aula / docente / reserva */}
            <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[180px] flex items-center bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg px-2.5 h-8">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1.5" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar aula, docente o reserva..."
                className="w-full text-[11px] bg-transparent text-slate-900 dark:text-white outline-none placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Fila 3: En móvil 2 menús desplegables limpios; en escritorio pills completos */}
          <div className="sm:hidden grid grid-cols-2 gap-2 text-[11px]">
            {/* Dropdown Ver aulas */}
            <div className="relative" ref={filterDropdownRef}>
              <button
                type="button"
                onClick={() => setFilterDropdownOpen((v) => !v)}
                className={`w-full h-8 px-2.5 rounded-lg border font-bold flex items-center justify-between gap-1.5 transition cursor-pointer ${
                  activeFilterObj?.alert
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200'
                }`}
              >
                <span className="inline-flex items-center gap-1 min-w-0 truncate">
                  {activeFilterObj?.alert && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />}
                  <span className="truncate">{activeFilterObj?.label}</span>
                  <span className="px-1 rounded bg-slate-200/80 dark:bg-zinc-800 text-[9.5px] font-black shrink-0">
                    {activeFilterObj?.count}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </button>

              {filterDropdownFade.shouldRender && (
                <div className={`absolute left-0 top-full mt-1.5 w-full min-w-[180px] bg-white dark:bg-[#14161c] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl z-50 p-1 space-y-0.5 ${filterDropdownFade.dropdownClass}`}>
                  {filterOptions.map((f) => {
                    const active = activeFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setActiveFilter(f.id);
                          setFilterDropdownOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                          active
                            ? f.alert
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#FDBA30] text-slate-950 font-black'
                            : f.alert
                            ? 'text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                            : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {f.alert && <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : 'bg-rose-500'}`} />}
                          <span>{f.label}</span>
                        </span>
                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black ${active ? 'bg-black/15' : 'bg-slate-200/80 dark:bg-zinc-800'}`}>
                          {f.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dropdown Piso */}
            <div className="relative" ref={floorDropdownRef}>
              <button
                type="button"
                onClick={() => setFloorDropdownOpen((v) => !v)}
                className={`w-full h-8 px-2.5 rounded-lg border font-bold flex items-center justify-between gap-1.5 transition cursor-pointer ${
                  activeFloors.size > 0
                    ? 'bg-amber-500/15 border-amber-400/70 text-amber-900 dark:text-amber-200'
                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200'
                }`}
              >
                <span className="truncate">Piso: <strong className="font-black">{floorSummaryLabel}</strong></span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </button>

              {floorDropdownFade.shouldRender && (
                <div className={`absolute right-0 top-full mt-1.5 w-full min-w-[165px] bg-white dark:bg-[#14161c] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl z-50 p-1 space-y-0.5 ${floorDropdownFade.dropdownClass}`}>
                  <button
                    type="button"
                    onClick={() => {
                      roomFilterTouchedRef.current = true;
                      setActiveFloors(new Set());
                      setFloorDropdownOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between transition cursor-pointer ${
                      activeFloors.size === 0
                        ? 'bg-[#FDBA30] text-slate-950 font-black'
                        : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span>Todos los pisos</span>
                    {activeFloors.size === 0 && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>
                  {availableFloors.map((fd) => {
                    const active = activeFloors.has(fd.key);
                    return (
                      <button
                        key={fd.key}
                        type="button"
                        onClick={() => {
                          roomFilterTouchedRef.current = true;
                          setActiveFloors((prev) => {
                            const next = new Set(prev);
                            if (next.has(fd.key)) next.delete(fd.key);
                            else next.add(fd.key);
                            return next;
                          });
                          setFloorDropdownOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/20 text-amber-900 dark:text-amber-200 font-black'
                            : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span>{fd.label}</span>
                        {active && <Check className="w-3.5 h-3.5 text-amber-500 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="hidden sm:flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-bold text-slate-500 dark:text-zinc-400 mr-0.5 shrink-0">Ver aulas:</span>
              {filterOptions.map((f) => {
                const active = activeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveFilter(f.id)}
                    className={`px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 border transition whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? f.alert
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-[#FDBA30] text-slate-950 border-amber-500 font-black'
                        : f.alert
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                        : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:border-amber-400'
                    }`}
                  >
                    {f.alert && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                    <span>{f.label}</span>
                    <span className={`px-1 rounded-full text-[9.5px] font-black ${active ? 'bg-black/15' : 'bg-slate-200/80 dark:bg-zinc-800'}`}>
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="font-bold text-slate-500 dark:text-zinc-400 mr-0.5 shrink-0">Piso:</span>
              <button
                type="button"
                onClick={() => {
                  roomFilterTouchedRef.current = true;
                  setActiveFloors(new Set());
                }}
                className={`px-2 py-0.5 rounded-full font-bold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFloors.size === 0
                    ? 'bg-[#FDBA30] text-slate-950 border-amber-500 font-black'
                    : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                }`}
              >
                Todos
              </button>
              {availableFloors.map((fd) => {
                const active = activeFloors.has(fd.key);
                return (
                  <button
                    key={fd.key}
                    type="button"
                    onClick={() => {
                      roomFilterTouchedRef.current = true;
                      setActiveFloors((prev) => {
                        const next = new Set(prev);
                        if (next.has(fd.key)) next.delete(fd.key);
                        else next.add(fd.key);
                        return next;
                      });
                    }}
                    className={`px-2 py-0.5 rounded-full font-bold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#FDBA30] text-slate-950 border-amber-500 font-black'
                        : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:border-amber-400'
                    }`}
                  >
                    {fd.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Toast local con entrada/salida tipo slide */}
        <PortaSlideToast message={portaToast} />

        {/* Cuerpo: Modelo Exacto del PDF Porta Horarios */}
        <div className={`${embedded ? 'p-2 sm:p-3 rounded-b-2xl' : 'flex-1 overflow-auto p-2.5 sm:p-4'} bg-slate-100/80 dark:bg-[#090a0d]`}>
          <div className="hidden md:block">
            <div className={`relative w-full ${embedded ? 'max-w-[1240px]' : 'max-w-[1040px]'} mx-auto px-10`}>
            <div
              ref={sheetRef}
              className="w-full bg-white text-[#090D16] border-[1.5px] border-[#0F172A] rounded-[6px] shadow-md"
            >
              {/* 1. Franja Amarilla Institucional UPN */}
              <div className="grid grid-cols-[150px_1fr_230px] items-center gap-2 bg-[#FDBA30] text-[#090D16] px-4 py-2 border-b-[1.5px] border-[#0F172A]">
                <div className="flex items-center gap-2">
                  <svg viewBox="0 0 24 24" className="w-8 h-8 text-[#090D16] shrink-0" fill="currentColor">
                    <path d="M11.4 2.5H9.4L4 7.9V11.1L8.55 7.9V22H11.4V2.5Z" />
                    <path d="M12.6 2.5H14.6L20 7.9V11.1L15.45 7.9V22H12.6V2.5Z" />
                  </svg>
                  <div className="leading-none">
                    <div className="text-[16px] font-black tracking-tight">UPN</div>
                    <div className="text-[8px] font-bold uppercase tracking-wider opacity-85">Sede Comas</div>
                  </div>
                </div>
                <h4 className="text-center font-black text-[22px] tracking-wide m-0 leading-none">
                  OPERACIONES ACADÉMICAS
                </h4>
                <div className="text-right text-[9.5px] font-bold leading-tight uppercase">
                  <div>ADMINISTRACIÓN DE CAMPUS</div>
                  <div>COORDINACIÓN OPERACIONES DE SEDE</div>
                  <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#0B0D12] text-[#FDBA30] text-[9.5px] font-extrabold tracking-wide">
                    SEMANA {weekRangeHuman}
                  </span>
                </div>
              </div>

              {/* 2. Barra Negra de Título del Ambiente */}
              <div
                ref={stickyHeaderRef}
                className="sticky z-30 bg-[#0B0D12] shadow-[0_1px_0_0_#0B0D12] flex items-center justify-center text-white px-4 py-1.5 border-b-[1.5px] border-[#0B0D12]"
                style={{ top: `${stickyHeaderTop}px` }}
              >
                <div className="text-[15px] font-black tracking-wider uppercase text-center">
                  {(currentRoom.tipo || 'AMBIENTE').toUpperCase()} {currentRoom.abrv}
                </div>
                <div className="absolute right-4 text-[10.5px] font-bold text-[#FDBA30] tracking-wide">
                  {[currentRoom.piso, currentRoom.pabellon ? `${currentRoom.pabellon}` : '', currentRoom.aforo ? `AFORO ${currentRoom.aforo}` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>

              {/* 3. Grilla Horaria Lunes a Domingo */}
              <div className={desktopCoverClass}>
              <table
                className="w-full border-collapse table-fixed bg-white text-[#090D16] m-0"
              >
                <thead className="bg-[#D4D4D8]">
                  <tr>
                    <th className="w-[94px] sticky z-20 border border-[#1E293B] bg-[#D4D4D8] text-[#090D16] text-[11px] font-black py-1.5 px-1 text-center" style={{ top: `${stickyTableHeaderTop}px` }}>
                      HORA
                    </th>
                    {weekDays.map((d) => (
                      <th
                        key={d.date}
                        className={`sticky z-20 border border-[#1E293B] text-[#090D16] text-[11px] font-black py-1.5 px-1 text-center leading-tight ${
                          d.is_today
                            ? 'bg-[#FDE68A] shadow-[inset_0_-3px_0_#D97706]'
                            : 'bg-[#D4D4D8]'
                        }`}
                        style={{ top: `${stickyTableHeaderTop}px` }}
                      >
                        <span>{d.header}</span>
                        {d.is_today && (
                          <span className="inline-flex items-center justify-center ml-1 px-1.5 py-[1px] rounded bg-[#0B0D12] text-[#FDBA30] text-[8.5px] font-black align-middle">
                            HOY
                          </span>
                        )}
                        <span className="block text-[10px] font-bold text-[#334155] mt-0.5">
                          {d.short_date}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {slots.map((slot) => (
                    <tr key={`${slot.start}-${slot.end}`}>
                      <td
                        className={`border border-[#1E293B] text-center text-[10.5px] font-extrabold text-[#0F172A] whitespace-nowrap px-1.5 py-1.5 tabular-nums ${
                          slot.custom ? 'bg-[#FEF3C7]' : 'bg-[#FAFAFA]'
                        }`}
                      >
                        {slot.label}
                      </td>
                      {weekDays.map((dayCol) => {
                        if (useSundayAtencionBox && dayCol.norm === 'DOMINGO' && !slot.custom && slot.idx >= 4) {
                          if (slot.idx === 4) {
                            return (
                              <td
                                key={`${dayCol.date}-${slot.start}`}
                                rowSpan={5}
                                className="border border-[#1E293B] bg-[#0B0D12] text-white text-center align-middle p-2"
                              >
                                <AtencionServicioCard onClick={() => setShowAtencion(true)} />
                              </td>
                            );
                          }
                          return null;
                        }

                        const items = getCellItems(dayCol, slot);
                        const isFree = items.length === 0;
                        const canReserve = isFree && !dayCol.is_past && !selectionMode;

                        return (
                          <td
                            key={`${dayCol.date}-${slot.start}`}
                            onClick={canReserve ? () => openReserveForCell(dayCol, slot) : undefined}
                            title={
                              canReserve
                                ? `Reservar ${currentRoom.abrv} · ${dayCol.header} ${dayCol.short_date} (${slot.label})`
                                : dayCol.is_past && isFree
                                ? 'Fecha pasada'
                                : undefined
                            }
                            className={`border border-[#1E293B] h-[66px] px-1.5 py-1 text-center align-middle transition-colors group ${
                              dayCol.is_past
                                ? 'bg-[repeating-linear-gradient(-45deg,rgba(100,116,139,0.04)_0_5px,transparent_5px_10px)]'
                                : dayCol.is_target
                                ? 'bg-[#FFFDF7]'
                                : 'bg-white'
                            } ${
                              canReserve
                                ? 'cursor-pointer hover:bg-amber-100/70 hover:shadow-[inset_0_0_0_1.5px_rgba(217,119,6,0.75)]'
                                : ''
                            }`}
                          >
                            {items.length > 0 ? (
                              <div className="flex flex-col gap-1 justify-center text-left">
                                {items.map((entry, idx) => {
                                  if (entry.kind === 'CLASE') {
                                    const cls = entry.data;
                                    const hasConflict = Boolean(cls.conflict_dates && cls.conflict_dates[dayCol.date]);
                                    return (
                                      <div
                                        key={`cls-${idx}`}
                                        title={hasConflict ? '⚠ Cruce con reserva en este bloque' : undefined}
                                        className={`text-[10.5px] leading-[1.3] text-[#0F172A] text-center break-words ${
                                          hasConflict
                                            ? 'bg-[#FEF2F2] border border-[#DC2626] rounded px-1.5 py-1'
                                            : cls.isRemota
                                            ? 'bg-[#F1F5F9] border border-dashed border-[#64748B] rounded px-1.5 py-1'
                                            : ''
                                        }`}
                                      >
                                        <span>{cls.curso || 'CLASE'} | </span>
                                        <strong className="font-extrabold text-black">
                                          CLASE: {cls.nrc || 'S/N'}
                                        </strong>
                                        {cls.docente && <span> | {cls.docente}</span>}
                                        {cls.isRemota && (
                                          <span className="inline-block ml-1 px-1 py-[0.5px] rounded bg-[#334155] text-white text-[8.5px] font-bold">
                                            REMOTA
                                          </span>
                                        )}
                                      </div>
                                    );
                                  }
                                  const res = entry.data;
                                  const st = getReservaBoxStyle(res);
                                  const rKey = getReservaKey(res, currentRoom.abrv);
                                  const isSelected = selectedReservasMap.has(rKey);
                                  return (
                                    <div
                                      key={`res-${res.id || idx}`}
                                      onClick={(ev) => handleReservaClick(ev, res, dayCol)}
                                      title={res.overlap_note || (selectionMode ? 'Clic para seleccionar' : 'Clic para copiar o eliminar')}
                                      className={`rounded-md px-1.5 py-1 border border-l-[1.5px] text-[10px] leading-[1.26] text-[#111827] text-left cursor-pointer transition ${st.box} ${
                                        isSelected ? 'ring-2 ring-amber-500 shadow-sm' : ''
                                      }`}
                                    >
                                      <span className={`inline-block px-1.5 py-[1px] rounded text-white text-[8.5px] font-extrabold mb-0.5 ${st.badge}`}>
                                        {isSelected ? '✓ ' : ''}{formatReservaBadge(res)}
                                      </span>
                                      <span className="block font-bold text-[#0F172A] break-words">
                                        {res.titulo}
                                      </span>
                                      <span className="block text-[9px] text-[#475569] break-words">
                                        {[
                                          res.docente,
                                          res.solicitante ? `Solic.: ${res.solicitante}` : '',
                                          res.prioridad === 'IMPORTANTE' ? '★ IMPORTANTE' : ''
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : dayCol.is_past ? (
                              <span className="porta-print-hidden inline-block px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-500 text-[9.5px] font-bold">
                                Pasado
                              </span>
                            ) : (
                              <span className="porta-print-hidden opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-amber-200/80 border border-dashed border-amber-700/60 text-amber-950 text-[10px] font-extrabold">
                                + Reservar
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>

            {filteredRooms.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => handleDesktopRoomStep(-1)}
                  disabled={currentRoomIdx <= 0}
                  aria-label="Ambiente anterior"
                  title="Ambiente anterior"
                  className="porta-print-hidden absolute left-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#FDBA30] border border-amber-400 text-slate-950 shadow-lg flex items-center justify-center hover:bg-[#ffc642] transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5 stroke-[2.6]" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDesktopRoomStep(1)}
                  disabled={currentRoomIdx >= filteredRooms.length - 1}
                  aria-label="Ambiente siguiente"
                  title="Ambiente siguiente"
                  className="porta-print-hidden absolute right-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#FDBA30] border border-amber-400 text-slate-950 shadow-lg flex items-center justify-center hover:bg-[#ffc642] transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5 stroke-[2.6]" />
                </button>
              </>
            )}
            </div>
          </div>

          {/* Vista Móvil (< md): Agenda Compacta por Día */}
          <div className="md:hidden space-y-2.5">
            <div
              key={`porta-mobile-header-${roomSwipeAnim.seq}`}
              className={`bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 border-t-[3px] border-t-[#FDBA30] p-3 ${mobileRoomAnimClass}`}
            >
              <div className="text-sm font-black text-slate-900 dark:text-white uppercase">
                {(currentRoom.tipo || 'AMBIENTE').toUpperCase()} {currentRoom.abrv}
              </div>
              <div className="inline-flex items-center mt-1 px-2 py-0.5 rounded-full bg-[#FDBA30] text-[#2B1B00] text-[10px] font-extrabold">
                {[currentRoom.piso, currentRoom.pabellon ? `${currentRoom.pabellon}` : '', weekRangeHuman]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {weekDays.map((d, idx) => (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setMobileDayIdx(idx)}
                  className={`py-1.5 rounded-lg text-center border transition cursor-pointer relative ${
                    mobileDayIdx === idx
                      ? 'bg-[#FDBA30] border-amber-500 text-slate-950 font-black'
                      : d.is_today
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-extrabold'
                      : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 font-bold'
                  }`}
                >
                  <div className="text-[10px] leading-none">{d.short}</div>
                  <div className="text-[9px] opacity-80 mt-0.5">{d.short_date.split('/')[0]}</div>
                  {d.is_today && (
                    <span className="block text-[7px] font-black uppercase tracking-tight text-amber-800 dark:text-amber-400 leading-none mt-0.5">
                      HOY
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div
              key={`porta-mobile-schedule-${roomSwipeAnim.seq}`}
              className={`space-y-1.5 ${mobileRoomAnimClass}`}
              style={{ touchAction: 'pan-y' }}
              onTouchStart={handleScheduleTouchStart}
              onTouchEnd={handleScheduleTouchEnd}
              onTouchCancel={() => { roomSwipeStartRef.current = null; }}
              onClickCapture={(e) => {
                if (roomSwipeDidSwipeRef.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
            >
              {weekDays[mobileDayIdx] &&
                slots.map((slot) => {
                  const dayCol = weekDays[mobileDayIdx];
                  const items = getCellItems(dayCol, slot);
                  return (
                    <div
                      key={`${slot.start}-${slot.end}`}
                      className="flex items-stretch gap-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-2"
                    >
                      <div className="w-14 shrink-0 flex flex-col justify-center text-center border-r border-slate-100 dark:border-zinc-800 pr-2 tabular-nums">
                        <span className="text-[11px] font-black text-slate-900 dark:text-white">{slot.start}</span>
                        <span className="text-[10px] text-slate-400">{slot.end}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        {items.length === 0 ? (
                          dayCol.is_past ? (
                            <div className="h-full flex items-center justify-between px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800/60 text-slate-400 text-xs">
                              <span>Fecha pasada</span>
                              <span className="text-[10px]">Solo lectura</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={selectionMode}
                              onClick={() => openReserveForCell(dayCol, slot)}
                              className="w-full h-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-dashed border-amber-400 text-amber-900 dark:text-amber-300 text-xs font-bold disabled:opacity-45 cursor-pointer"
                            >
                              <span>Disponible</span>
                              <span className="font-black">+ Reservar</span>
                            </button>
                          )
                        ) : (
                          <div className="space-y-1">
                            {items.map((entry, idx) => {
                              if (entry.kind === 'CLASE') {
                                const cls = entry.data;
                                const hasConflict = Boolean(cls.conflict_dates && cls.conflict_dates[dayCol.date]);
                                return (
                                  <div
                                    key={idx}
                                    className={`p-1.5 rounded-lg text-xs border ${
                                      hasConflict
                                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 text-rose-950 dark:text-rose-100'
                                        : cls.isRemota
                                        ? 'bg-slate-50 dark:bg-zinc-800/60 border-dashed border-slate-400 dark:border-zinc-600 text-slate-800 dark:text-zinc-200'
                                        : 'border-transparent text-slate-800 dark:text-zinc-200'
                                    }`}
                                  >
                                    <div className="font-bold flex items-center justify-between gap-1">
                                      <span className="truncate">{cls.curso || 'CLASE'}</span>
                                      {cls.isRemota && (
                                        <span className="px-1.5 py-0.5 rounded bg-slate-700 text-white text-[8.5px] font-black shrink-0">
                                          REMOTA
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] opacity-80">
                                      NRC {cls.nrc || 'S/N'} · {cls.docente}
                                    </div>
                                  </div>
                                );
                              }
                              const res = entry.data;
                              const st = getReservaBoxStyle(res);
                              const rKey = getReservaKey(res, currentRoom.abrv);
                              const isSelected = selectedReservasMap.has(rKey);
                              return (
                                <div
                                  key={idx}
                                  onClick={(ev) => handleReservaClick(ev, res, dayCol)}
                                  className={`p-1.5 rounded-lg border border-l-[1.5px] text-xs text-[#111827] cursor-pointer transition ${st.box} ${
                                    isSelected ? 'ring-2 ring-amber-500 shadow-sm' : ''
                                  }`}
                                >
                                  <span className={`inline-block px-1.5 py-0.5 rounded text-white text-[9px] font-extrabold mb-0.5 ${st.badge}`}>
                                    {isSelected ? '✓ ' : ''}{formatReservaBadge(res)}
                                  </span>
                                  <div className="font-bold text-[#0F172A]">{res.titulo}</div>
                                  <div className="text-[10px] text-[#475569]">
                                    {[res.docente, res.solicitante ? `Solic.: ${res.solicitante}` : '', res.prioridad === 'IMPORTANTE' ? '★ IMPORTANTE' : '']
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                  {res.overlap_note && (
                                    <div className="text-[9.5px] font-bold text-rose-700 mt-0.5">
                                      {res.overlap_note}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Barra de Selección Múltiple o Footer tip */}
        {selectionMode ? (
          <div className="px-4 py-2.5 border-t border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
              {selectedReservasMap.size === 0
                ? 'Haz clic en las reservas de la tabla para seleccionarlas'
                : `${selectedReservasMap.size} reserva${selectedReservasMap.size === 1 ? '' : 's'} seleccionada${selectedReservasMap.size === 1 ? '' : 's'}`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={selectedReservasMap.size === 0}
                onClick={() => copyEntriesAsTable(Array.from(selectedReservasMap.values()))}
                className="h-8 px-3 rounded-lg bg-[#FDBA30] hover:bg-[#ffc642] disabled:opacity-45 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar tabla{selectedReservasMap.size > 0 ? ` (${selectedReservasMap.size})` : ''}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReservasMap(new Map())}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectionMode(false);
                  setSelectedReservasMap(new Map());
                }}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Salir
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex sm:hidden items-center justify-between gap-2 px-3 py-2.5 border-t border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-b-2xl shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((v) => {
                    if (v) setSelectedReservasMap(new Map());
                    return !v;
                  });
                }}
                className="h-8 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Seleccionar</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                className="h-8 px-3.5 rounded-xl bg-[#FDBA30] hover:bg-[#ffc642] text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-2xs active:scale-95 transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </div>
            <div className="hidden sm:flex px-4 py-2 border-t border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-950 items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 rounded-b-2xl shrink-0">
              <span>Clic en celda libre (<strong className="text-amber-700 dark:text-amber-400">+ Reservar</strong>) para crear · Clic en reserva para copiar/eliminar.</span>
              <span className="font-semibold">Modelo Oficial Portahorarios UPN</span>
            </div>
          </>
        )}
      </div>
  );

  const overlays = (
    <>
      {ctxMenuFade.shouldRender && (() => {
        const activeCtx = ctxMenuFade.cachedData || ctxMenu;
        if (!activeCtx) return null;
        return (
        <div
          style={{ left: activeCtx.x, top: activeCtx.y }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className={`fixed z-[10001] w-56 bg-white dark:bg-[#14161c] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-hidden text-xs ${ctxMenuFade.dropdownClass}`}
        >
          <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between bg-slate-50 dark:bg-zinc-900">
            <span className="font-black text-slate-800 dark:text-white">
              {activeCtx.roomCode} · {activeCtx.res.hora_inicio}–{activeCtx.res.hora_fin}
            </span>
            {activeCtx.res.id && (
              <button
                type="button"
                disabled={deletingId === activeCtx.res.id}
                onClick={() => handleDeleteReserva(activeCtx.res)}
                className="p-1 rounded text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                title="Eliminar reserva"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              copyEntriesAsTable([{ res: activeCtx.res, roomCode: activeCtx.roomCode, dayLabel: activeCtx.dayCol.header }]);
              setCtxMenu(null);
            }}
            className="w-full px-3 py-2.5 text-left font-bold text-slate-700 dark:text-zinc-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-amber-600" />
            <span>Copiar para enviar por Correo</span>
          </button>
        </div>
        );
      })()}

      {/* Modal: Cartel de Atención y Servicio ampliado */}
      {showAtencion && (
        <div
          className="fixed inset-0 z-[10000] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Atención y Servicio UPN"
          onClick={(e) => {
            e.stopPropagation();
            setShowAtencion(false);
          }}
        >
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowAtencion(false)}
              className="absolute -top-3 -right-3 z-10 w-9 h-9 rounded-full bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 shadow-xl flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
              aria-label="Cerrar cartel"
            >
              <X className="w-4 h-4" />
            </button>
            <AtencionServicioCard large />
          </div>
        </div>
      )}

      {/* Sub-Modal: Confirmar / Llenar Datos de la Reserva desde la Celda del Portahorarios */}
      {subModalFade.shouldRender && (
        <div
          className={`fixed inset-0 bg-slate-900/50 backdrop-blur-md flex items-center justify-center z-[10000] p-4 ${subModalFade.backdropClass}`}
          onClick={() => !submitting && subModalFade.requestClose()}
        >
          <form
            onSubmit={handleSaveSubReservation}
            onClick={(e) => e.stopPropagation()}
            className={`bg-white dark:bg-[#14161c] rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 dark:border-zinc-700 overflow-hidden flex flex-col max-h-[90vh] ${subModalFade.modalClass}`}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-950 dark:text-white">Nueva Reserva</h3>
                <span className="px-2 py-0.5 rounded-md bg-[#FDBA30] text-slate-950 font-mono font-black text-xs">
                  {currentRoom.abrv}
                </span>
              </div>
              <button
                type="button"
                onClick={() => !submitting && subModalFade.requestClose()}
                className="w-7 h-7 rounded-lg border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-4 gap-1.5 p-2 rounded-xl bg-slate-100/80 dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 text-center">
                <div>
                  <span className="block text-[9px] font-bold text-slate-400 uppercase">FECHA</span>
                  <strong className="text-[11px] font-extrabold text-slate-900 dark:text-white">{formatHumanDate(subForm.fecha)}</strong>
                </div>
                <div>
                  <span className="block text-[9px] font-bold text-slate-400 uppercase">MES</span>
                  <strong className="text-[11px] font-extrabold text-slate-900 dark:text-white">{subMesLabel}</strong>
                </div>
                <div>
                  <span className="block text-[9px] font-bold text-slate-400 uppercase">DÍA</span>
                  <strong className="text-[11px] font-extrabold text-slate-900 dark:text-white">{subDiaLabel}</strong>
                </div>
                <div>
                  <span className="block text-[9px] font-bold text-slate-400 uppercase">UBICACIÓN</span>
                  <strong className="text-[10px] font-extrabold text-slate-900 dark:text-white truncate block">{subUbicacionLabel}</strong>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={subForm.isDateRange}
                    onChange={(e) => setSubForm((p) => ({ ...p, isDateRange: e.target.checked, fechaFin: p.fecha }))}
                    className="rounded accent-amber-500"
                  />
                  <span>Repetir por rango de fechas</span>
                </label>
                {subForm.isDateRange && (
                  <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                    {subDatesList.length} día(s)
                  </span>
                )}
              </div>

              {subForm.isDateRange && (
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Fecha Fin</label>
                  <CustomDatePicker
                    value={subForm.fechaFin}
                    minDate={subForm.fecha}
                    onChange={(val) => val && setSubForm((p) => ({ ...p, fechaFin: val }))}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase mb-1">INICIO</label>
                  <PortaTimeSelect
                    label="BLOQUES DE INICIO UPN"
                    value={subForm.inicio}
                    onChange={(val) => setSubForm((p) => ({ ...p, inicio: val }))}
                    blocks={UPN_START_BLOCKS}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase mb-1">FINAL</label>
                  <PortaTimeSelect
                    label="BLOQUES DE FIN UPN"
                    value={subForm.final}
                    onChange={(val) => setSubForm((p) => ({ ...p, final: val }))}
                    blocks={UPN_END_BLOCKS}
                  />
                </div>
              </div>

              {subConflicts.length > 0 && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <div className="space-y-0.5">
                    <div className="font-black">Cruce detectado</div>
                    {subConflicts.slice(0, 2).map((c, i) => (
                      <div key={i} className="text-[11px]">{c}</div>
                    ))}
                  </div>
                </div>
              )}

              <div className="relative">
                <label className="flex items-center justify-between text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  <span>DOCENTE SOLICITANTE *</span>
                  {allKnownDocentes.length > 0 && (
                    <span className="font-medium lowercase text-[10px]">{allKnownDocentes.length} disponibles</span>
                  )}
                </label>
                <input
                  type="text"
                  required
                  value={subForm.docente}
                  onFocus={() => setDocenteDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setDocenteDropdownOpen(false), 160)}
                  onChange={(e) => {
                    setSubForm((p) => ({ ...p, docente: e.target.value }));
                    setDocenteDropdownOpen(true);
                  }}
                  placeholder="APELLIDOS Y NOMBRES DEL DOCENTE"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-900 dark:text-white uppercase outline-none focus:border-amber-400"
                />
                {docenteDropdownOpen && filteredDocentes.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-xl z-50 max-h-40 overflow-y-auto">
                    {filteredDocentes.map((doc) => (
                      <button
                        key={doc}
                        type="button"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          setSubForm((p) => ({ ...p, docente: doc }));
                          setDocenteDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                      >
                        {doc}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  ACTIVIDAD / MOTIVO DE RESERVA *
                </label>
                <input
                  type="text"
                  required
                  value={subForm.detalle}
                  onChange={(e) => setSubForm((p) => ({ ...p, detalle: e.target.value }))}
                  placeholder="EJ: USO DE LABORATORIO, TALLER, REPOSICIÓN..."
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-900 dark:text-white uppercase outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase mb-1">USUARIO</label>
                  {isAdmin() && asistentes.length > 0 ? (
                    <PortaInlineSelect
                      value={subForm.usuario}
                      onChange={(val) => setSubForm((p) => ({ ...p, usuario: val }))}
                      placeholder="Seleccionar..."
                      options={Array.from(new Set([
                        ...(subForm.usuario ? [subForm.usuario.toUpperCase()] : []),
                        ...asistentes.map((a) => a.toUpperCase())
                      ]))}
                    />
                  ) : (
                    <div className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center text-xs font-bold text-slate-700 dark:text-zinc-300">
                      {subForm.usuario || getLoggedAssistantName()}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase mb-1">PRIORIDAD</label>
                  <PortaInlineSelect
                    value={subForm.prioridad}
                    onChange={(val) => setSubForm((p) => ({ ...p, prioridad: val }))}
                    placeholder="Prioridad"
                    options={[
                      { value: 'NORMAL', label: 'NORMAL', dotColor: 'bg-amber-400' },
                      { value: 'IMPORTANTE', label: 'IMPORTANTE', dotColor: 'bg-rose-500' }
                    ]}
                  />
                </div>
              </div>

              {formError && (
                <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-zinc-900/50">
                <button
                type="button"
                disabled={submitting}
                onClick={() => subModalFade.requestClose()}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || subConflicts.length > 0}
                className="h-9 px-4 rounded-xl bg-[#FDBA30] hover:bg-[#ffc642] disabled:opacity-50 text-slate-950 text-xs font-black shadow-xs transition cursor-pointer"
              >
                {submitting ? 'Guardando...' : 'Guardar reserva'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteReservaTarget)}
        onClose={() => !deletingId && setDeleteReservaTarget(null)}
        onConfirm={handleConfirmDeleteReserva}
        title="¿Eliminar esta reserva?"
        subtitle="Se quitará de la aplicación y del Excel en OneDrive"
        message={deleteReservaTarget
          ? `Reserva de ${currentRoom.abrv} (${deleteReservaTarget.hora_inicio}-${deleteReservaTarget.hora_fin})`
          : ''}
        confirmText="Eliminar"
        cancelText="Cancelar"
        variant="danger"
        isLoading={Boolean(deletingId)}
      />
    </>
  );

  if (embedded) {
    return (
      <>
        {shellContent}
        {typeof document !== 'undefined' && createPortal(overlays, document.body)}
      </>
    );
  }

  return createPortal(
    <div
      className={`fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-[9999] p-2 sm:p-4 ${modalFade.backdropClass}`}
      onClick={() => modalFade.requestClose()}
    >
      {shellContent}
      {overlays}
    </div>,
    document.body
  );
}
