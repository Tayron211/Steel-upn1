import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  GraduationCap,
  Calendar,
  Clock,
  DoorOpen,
  Search,
  BookOpen,
  Check,
  CheckCheck,
  Copy,
  Layers,
  ChevronRight,
  Filter,
  Sparkles,
  RefreshCw,
  Sun,
  Sunset,
  Moon,
  ChevronDown,
  ChevronsUpDown,
  Hash,
  FileSpreadsheet,
  X,
  Eye
} from 'lucide-react';
import ToastBanner from './ToastBanner';
import { useFadeModal } from '../utils/useFadeModal';

// Helper de copia enriquecida a portapapeles: Formato tabla HTML para Excel (con colores) + Texto TSV
const copyRichTableToClipboard = async (plainText, htmlText) => {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined' && window.ClipboardItem) {
    try {
      const blobHtml = new Blob([htmlText], { type: 'text/html' });
      const blobText = new Blob([plainText], { type: 'text/plain' });
      const item = new window.ClipboardItem({
        'text/html': blobHtml,
        'text/plain': blobText
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch (e) {
      console.warn('ClipboardItem copy failed, trying fallback:', e);
    }
  }

  if (typeof document !== 'undefined') {
    try {
      let copyOk = false;
      const listener = (e) => {
        e.preventDefault();
        e.clipboardData.setData('text/html', htmlText);
        e.clipboardData.setData('text/plain', plainText);
        copyOk = true;
      };
      document.addEventListener('copy', listener);
      const successful = document.execCommand('copy');
      document.removeEventListener('copy', listener);
      if (copyOk || successful) return true;
    } catch (err) {
      console.warn('Fallback copy listener falló:', err);
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(plainText);
        return true;
      } catch (e) {
        console.warn('navigator.clipboard.writeText falló:', e);
      }
    }
  }

  return false;
};

// Generador de tablas con estilos oficiales UPN para exportar o pegar en Excel
const generateTeacherScheduleTable = (teachers) => {
  const teacherList = Array.isArray(teachers) ? teachers : [teachers];
  const headers = ['N°', 'DOCENTE', 'DÍA', 'HORA INICIO', 'HORA FIN', 'AULA', 'NRC', 'CURSO', 'CARRERA / SECCIÓN'];

  const tsvRows = [headers.join('\t')];
  let globalIndex = 1;
  const tableRowsHtml = [];

  teacherList.forEach(t => {
    t.classes.forEach(c => {
      const docName = (t.name || c.docente || '').trim();
      const dia = c.dia || '';
      const inicio = c.horaInicioProg || '';
      const fin = c.horaFinalProg || '';
      const aula = c.aula || '';
      const nrc = c.nrc || '-';
      const curso = c.curso || 'CURSO PROGRAMADO';
      const carreraSec = [c.carrera, c.seccion ? `Sec: ${c.seccion}` : ''].filter(Boolean).join(' • ') || 'UPN';

      tsvRows.push([globalIndex, docName, dia, inicio, fin, aula, nrc, curso, carreraSec].join('\t'));

      tableRowsHtml.push(`
        <tr style="background-color:#FFFFFF;color:#000000;">
          <td style="border:1px solid #000000;padding:5px 8px;text-align:center;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;background-color:#F2F2F2;">${globalIndex}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:left;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;white-space:nowrap;">${docName}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:center;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;white-space:nowrap;${getDayExcelStyle(dia)}">${dia}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:center;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;white-space:nowrap;">${inicio}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:center;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;white-space:nowrap;">${fin}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:center;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;background-color:#FFF2CC;color:#B25900;white-space:nowrap;">${aula}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:center;font-family:Calibri,Arial,sans-serif;font-size:10pt;font-weight:bold;background-color:#E0E7FF;color:#312E81;white-space:nowrap;">${nrc}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:left;font-family:Calibri,Arial,sans-serif;font-size:10pt;">${curso}</td>
          <td style="border:1px solid #000000;padding:5px 8px;text-align:left;font-family:Calibri,Arial,sans-serif;font-size:9.5pt;color:#4B5563;">${carreraSec}</td>
        </tr>
      `);
      globalIndex++;
    });
  });

  const html = `
<meta http-equiv="content-type" content="text/html; charset=utf-8">
<!--StartFragment-->
<table border="1" cellpadding="5" cellspacing="0" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:10pt;border:1px solid #000000;text-align:center;">
  <thead>
    <tr style="background-color:#FFC000;color:#000000;">
      ${headers.map(h => `<th style="border:1px solid #000000;padding:6px 10px;background-color:#FFC000;color:#000000;font-weight:bold;font-family:Calibri,Arial,sans-serif;font-size:11pt;text-align:center;white-space:nowrap;">${h}</th>`).join('')}
    </tr>
  </thead>
  <tbody>
    ${tableRowsHtml.join('')}
  </tbody>
</table>
<!--EndFragment-->
  `.trim();

  return { html, plain: tsvRows.join('\n'), totalRows: globalIndex - 1 };
};

const DAYS_ORDER = [
  { id: 'LUNES', short: 'LUN', label: 'Lunes' },
  { id: 'MARTES', short: 'MAR', label: 'Martes' },
  { id: 'MIERCOLES', short: 'MIÉ', label: 'Miércoles' },
  { id: 'JUEVES', short: 'JUE', label: 'Jueves' },
  { id: 'VIERNES', short: 'VIE', label: 'Viernes' },
  { id: 'SABADO', short: 'SÁB', label: 'Sábado' },
  { id: 'DOMINGO', short: 'DOM', label: 'Domingo' }
];

const normalizeDay = (d) => {
  if (!d) return '';
  return String(d)
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
};

const getDayBadgeStyle = (dayName) => {
  const norm = normalizeDay(dayName);
  switch (norm) {
    case 'LUNES':
      return 'bg-sky-100 text-sky-800 border-sky-200/90 dark:bg-sky-950/80 dark:text-sky-300 dark:border-sky-800/60';
    case 'MARTES':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200/90 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800/60';
    case 'MIERCOLES':
      return 'bg-amber-100 text-amber-900 border-amber-200/90 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/60';
    case 'JUEVES':
      return 'bg-purple-100 text-purple-800 border-purple-200/90 dark:bg-purple-950/80 dark:text-purple-300 dark:border-purple-800/60';
    case 'VIERNES':
      return 'bg-rose-100 text-rose-800 border-rose-200/90 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-800/60';
    case 'SABADO':
      return 'bg-blue-100 text-blue-800 border-blue-200/90 dark:bg-blue-950/80 dark:text-blue-300 dark:border-blue-800/60';
    case 'DOMINGO':
      return 'bg-teal-100 text-teal-800 border-teal-200/90 dark:bg-teal-950/80 dark:text-teal-300 dark:border-teal-800/60';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700';
  }
};

const getDayExcelStyle = (dayName) => {
  const norm = normalizeDay(dayName);
  switch (norm) {
    case 'LUNES': return 'background-color:#E0F2FE;color:#0369A1;';
    case 'MARTES': return 'background-color:#D1FAE5;color:#065F46;';
    case 'MIERCOLES': return 'background-color:#FEF3C7;color:#92400E;';
    case 'JUEVES': return 'background-color:#F3E8FF;color:#6B21A8;';
    case 'VIERNES': return 'background-color:#FFE4E6;color:#9F1239;';
    case 'SABADO': return 'background-color:#DBEAFE;color:#1E40AF;';
    case 'DOMINGO': return 'background-color:#CCFBF1;color:#115E59;';
    default: return 'background-color:#F3F4F6;color:#374151;';
  }
};

const timeToMinutes = (t) => {
  if (!t) return 0;
  const [h, m] = String(t).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export default function TeacherSchedulesView() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedJornada, setSelectedJornada] = useState('ALL'); // 'ALL' | 'MANANA' | 'TARDE' | 'NOCHE'
  const [toastMessage, setToastMessage] = useState('');
  const [statTooltip, setStatTooltip] = useState(null);

  const showStatTooltip = (item, el) => {
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    setStatTooltip({
      ...item,
      left: Math.min(Math.max(rect.left + rect.width / 2, 105), window.innerWidth - 105),
      bottom: window.innerHeight - rect.top + 14
    });
  };

  // Día actual predeterminado (incluyendo Domingo = 0)
  const currentDayIndex = new Date().getDay(); // 0=Dom, 1=Lun, ..., 6=Sab
  const defaultDay = currentDayIndex === 0
    ? 'DOMINGO'
    : (currentDayIndex >= 1 && currentDayIndex <= 6
      ? DAYS_ORDER[currentDayIndex - 1].id
      : 'LUNES');

  // Selección múltiple de días (Set de IDs en mayúsculas sin tildes)
  const [selectedDays, setSelectedDays] = useState(() => [defaultDay]);

  useEffect(() => {
    let isCancelled = false;
    setLoading(true);
    fetch('/api/attendance')
      .then(res => res.json())
      .then(json => {
        if (!isCancelled && json.success && Array.isArray(json.data)) {
          setClasses(json.data);
        }
      })
      .catch(err => console.error('Error cargando horarios de docentes:', err))
      .finally(() => {
        if (!isCancelled) setLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  const toggleDay = (dayId) => {
    setSelectedDays(prev => {
      if (prev.includes(dayId)) {
        if (prev.length === 1) return prev; // Mantener al menos 1 seleccionado
        return prev.filter(d => d !== dayId);
      } else {
        return [...prev, dayId];
      }
    });
  };

  const allDaysSelected = selectedDays.length === DAYS_ORDER.length;

  const toggleSelectAllDays = () => {
    if (allDaysSelected) {
      setSelectedDays([defaultDay]);
    } else {
      setSelectedDays(DAYS_ORDER.map(d => d.id));
    }
  };

  // Filtrado y agrupación de clases por docente
  const teachersGrouped = useMemo(() => {
    if (!Array.isArray(classes) || classes.length === 0) return [];

    const normSelectedDays = new Set(selectedDays.map(normalizeDay));
    const query = searchTerm.trim().toLowerCase();

    // 1. Filtrar clases que coincidan con los días seleccionados
    const dayFilteredClasses = classes.filter(c => {
      const cDay = normalizeDay(c.dia);
      if (!normSelectedDays.has(cDay)) return false;

      // Filtro de jornada
      if (selectedJornada !== 'ALL') {
        const startMin = timeToMinutes(c.horaInicioProg);
        if (selectedJornada === 'MANANA' && (startMin < 7 * 60 || startMin >= 13 * 60)) return false;
        if (selectedJornada === 'TARDE' && (startMin < 13 * 60 || startMin >= 18 * 60)) return false;
        if (selectedJornada === 'NOCHE' && startMin < 18 * 60) return false;
      }

      // Filtro de búsqueda por texto (docente, curso, aula, carrera)
      if (query) {
        const doc = (c.docente || '').toLowerCase();
        const curso = (c.curso || '').toLowerCase();
        const aula = (c.aula || '').toLowerCase();
        const carrera = (c.carrera || '').toLowerCase();
        if (!doc.includes(query) && !curso.includes(query) && !aula.includes(query) && !carrera.includes(query)) {
          return false;
        }
      }

      return true;
    });

    // 2. Agrupar por nombre de docente
    const map = new Map();
    dayFilteredClasses.forEach(c => {
      const rawName = (c.docente || '').trim();
      if (!rawName || rawName.includes('#N/D') || rawName.length < 3) return;

      const normName = rawName.toUpperCase();
      if (!map.has(normName)) {
        map.set(normName, {
          name: normName,
          classes: []
        });
      }
      map.get(normName).classes.push(c);
    });

    // 3. Ordenar las clases de cada docente cronológicamente por día y hora
    const result = Array.from(map.values()).map(doc => {
      const sortedClasses = [...doc.classes].sort((a, b) => {
        const dayA = normalizeDay(a.dia);
        const dayB = normalizeDay(b.dia);
        const dayOrderA = DAYS_ORDER.findIndex(d => d.id === dayA);
        const dayOrderB = DAYS_ORDER.findIndex(d => d.id === dayB);
        if (dayOrderA !== dayOrderB) return dayOrderA - dayOrderB;

        return timeToMinutes(a.horaInicioProg) - timeToMinutes(b.horaInicioProg);
      });

      // Calcular horas totales
      let totalMinutes = 0;
      const uniqueDays = new Set();
      const uniqueRooms = new Set();

      sortedClasses.forEach(cl => {
        const s = timeToMinutes(cl.horaInicioProg);
        const e = timeToMinutes(cl.horaFinalProg);
        if (e > s) totalMinutes += (e - s);
        if (cl.dia) uniqueDays.add(normalizeDay(cl.dia));
        if (cl.aula) uniqueRooms.add(cl.aula.trim().toUpperCase());
      });

      return {
        name: doc.name,
        classes: sortedClasses,
        totalClasses: sortedClasses.length,
        totalHours: (totalMinutes / 60).toFixed(1).replace('.0', ''),
        uniqueDaysCount: uniqueDays.size,
        uniqueRoomsCount: uniqueRooms.size
      };
    });

    // Ordenar docentes alfabéticamente
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [classes, selectedDays, searchTerm, selectedJornada]);

  // Resumen estadístico
  const stats = useMemo(() => {
    let totalClassesCount = 0;
    const roomSet = new Set();

    teachersGrouped.forEach(t => {
      totalClassesCount += t.totalClasses;
      t.classes.forEach(c => {
        if (c.aula) roomSet.add(c.aula.trim().toUpperCase());
      });
    });

    return {
      teachersCount: teachersGrouped.length,
      classesCount: totalClassesCount,
      roomsCount: roomSet.size
    };
  }, [teachersGrouped]);

  // Estado para la ventana flotante (Modal) con el horario detallado del docente
  const [selectedTeacherForModal, setSelectedTeacherForModal] = useState(null);
  const teacherModalFade = useFadeModal(
    selectedTeacherForModal,
    () => setSelectedTeacherForModal(null),
    200,
    { isModal: true }
  );

  // Copia grupal de todas las clases de un docente en formato Tabla Excel con colores oficiales
  const copyTeacherSchedule = async (teacher) => {
    try {
      const { html, plain, totalRows } = generateTeacherScheduleTable(teacher);
      const ok = await copyRichTableToClipboard(plain, html);
      if (ok) {
        setToastMessage(`📋 Tabla Excel copiada: ${teacher.name} (${totalRows} clase${totalRows === 1 ? '' : 's'})`);
      } else {
        setToastMessage('❌ No se pudo copiar la tabla al portapapeles');
      }
      setTimeout(() => setToastMessage(''), 3000);
    } catch (err) {
      console.error('Error al copiar horario de docente:', err);
      setToastMessage('❌ Error al copiar tabla de horario');
      setTimeout(() => setToastMessage(''), 3000);
    }
  };

  // Copia individual de una clase específica en formato Tabla Excel con colores oficiales
  const copySingleClass = async (c, teacherName) => {
    try {
      const { html, plain } = generateTeacherScheduleTable({
        name: teacherName || c.docente || '',
        classes: [c]
      });
      const ok = await copyRichTableToClipboard(plain, html);
      if (ok) {
        setToastMessage(`📋 Clase copiada para Excel: Aula ${c.aula} (${c.horaInicioProg} - ${c.horaFinalProg})`);
      } else {
        setToastMessage('❌ No se pudo copiar la clase al portapapeles');
      }
      setTimeout(() => setToastMessage(''), 3000);
    } catch (err) {
      console.error('Error al copiar clase individual:', err);
      setToastMessage('❌ Error al copiar clase individual');
      setTimeout(() => setToastMessage(''), 3000);
    }
  };

  return (
    <div className="space-y-4 pb-36 md:pb-12 animate-fade-in">
      {/* Globo estilo pensamiento hacia arriba renderizado en portal para flotar sobre el navbar */}
      {statTooltip && typeof document !== 'undefined' && createPortal(
        <div
          style={{ left: `${statTooltip.left}px`, bottom: `${statTooltip.bottom}px` }}
          className="pointer-events-none fixed -translate-x-1/2 z-[9999]"
        >
          <div
            role="tooltip"
            className={`relative w-max max-w-[230px] px-3 py-2 rounded-2xl bg-white/85 dark:bg-[#14161c]/82 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.25)] animate-thought-pop origin-bottom ${statTooltip.balloonClass}`}
          >
            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full shrink-0 ${statTooltip.dotClass}`} />
              <span className="font-black text-[11px] leading-tight text-slate-900 dark:text-white">{statTooltip.title}</span>
            </div>
            <div className="text-[10px] leading-tight mt-1 pl-3.5 text-slate-600 dark:text-zinc-300">
              <span className={`font-mono font-bold ${statTooltip.accentClass}`}>{statTooltip.highlight}</span>
              <span className="mx-1 opacity-50">•</span>
              <span>{statTooltip.desc}</span>
            </div>
            {/* Burbujas de pensamiento conectoras hacia el ícono */}
            <span
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 -bottom-2 w-2.5 h-2.5 rounded-full bg-white/85 dark:bg-[#14161c]/82 border border-slate-200/80 dark:border-white/15 backdrop-blur-xl"
            />
            <span
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 -bottom-3.5 w-1.5 h-1.5 rounded-full bg-white/85 dark:bg-[#14161c]/82 border border-slate-200/80 dark:border-white/15 backdrop-blur-xl"
            />
          </div>
        </div>,
        document.body
      )}

      {/* Toast Notificación */}
      {toastMessage && (
        <ToastBanner
          message={toastMessage}
          type="success"
          onClose={() => setToastMessage('')}
        />
      )}

      {/* Header Panel Compacto con Selector Múltiple de Días */}
      <div className="bg-white dark:bg-[#0c0c10] rounded-2xl p-2.5 sm:p-3.5 border border-slate-200/90 dark:border-zinc-800 shadow-sm space-y-2">
        {/* Fila 1: Título + Métricas inline + Marcar todos */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-[#FDBA30]/20 text-[#b37700] dark:text-[#FDBA30] flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4 stroke-[2.3]" />
            </div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
              Horarios Docentes
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              {
                key: 'docentes',
                icon: GraduationCap,
                value: stats.teachersCount,
                iconClass: 'text-[#b37700] dark:text-[#FDBA30]',
                pillHover: 'hover:border-amber-400/50 focus:border-amber-400/50',
                balloonClass: 'ring-1 ring-amber-400/15',
                dotClass: 'bg-[#FDBA30] shadow-[0_0_8px_rgba(253,186,48,0.9)]',
                accentClass: 'text-[#b37700] dark:text-[#FDBA30]',
                title: 'Docentes activos',
                highlight: `${stats.teachersCount} docentes`,
                desc: 'en días elegidos'
              },
              {
                key: 'clases',
                icon: BookOpen,
                value: stats.classesCount,
                iconClass: 'text-indigo-500',
                pillHover: 'hover:border-indigo-400/50 focus:border-indigo-400/50',
                balloonClass: 'ring-1 ring-indigo-400/15',
                dotClass: 'bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.9)]',
                accentClass: 'text-indigo-600 dark:text-indigo-400',
                title: 'Clases programadas',
                highlight: `${stats.classesCount} sesiones`,
                desc: 'activas hoy'
              },
              {
                key: 'aulas',
                icon: DoorOpen,
                value: stats.roomsCount,
                iconClass: 'text-emerald-500',
                pillHover: 'hover:border-emerald-400/50 focus:border-emerald-400/50',
                balloonClass: 'ring-1 ring-emerald-400/15',
                dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
                accentClass: 'text-emerald-600 dark:text-emerald-400',
                title: 'Aulas ocupadas',
                highlight: `${stats.roomsCount} aulas`,
                desc: 'espacios en uso'
              }
            ].map((item) => {
              const IconComp = item.icon;
              return (
                <div
                  key={item.key}
                  tabIndex={0}
                  onMouseEnter={(e) => showStatTooltip(item, e.currentTarget)}
                  onMouseLeave={() => setStatTooltip(null)}
                  onFocus={(e) => showStatTooltip(item, e.currentTarget)}
                  onBlur={() => setStatTooltip(null)}
                  onClick={(e) => showStatTooltip(item, e.currentTarget)}
                  className={`relative inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800 text-[10px] sm:text-[11px] font-bold text-slate-600 dark:text-zinc-300 cursor-default outline-none transition-colors duration-200 ${item.pillHover}`}
                >
                  <IconComp className={`w-3 h-3 ${item.iconClass}`} />
                  <span className="font-mono font-black text-slate-900 dark:text-white">{item.value}</span>
                </div>
              );
            })}
            <button
              type="button"
              onClick={toggleSelectAllDays}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-black transition active:scale-95 cursor-pointer flex items-center gap-1 border shadow-2xs ${
                allDaysSelected
                  ? 'bg-[#FDBA30] text-slate-950 border-[#FDBA30] shadow-xs hover:bg-[#ffc642]'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-[#FDBA30] hover:text-slate-950 dark:hover:bg-[#FDBA30] dark:hover:text-slate-950 border-slate-200 dark:border-zinc-700'
              }`}
              title={allDaysSelected ? 'Restablecer al día de hoy' : 'Marcar todos los días de la semana'}
            >
              <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{allDaysSelected ? 'Hoy' : 'Todos'}</span>
            </button>
          </div>
        </div>

        {/* Fila 2: Barra de Selección Múltiple de Días (7 Días compactos) */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {DAYS_ORDER.map(d => {
            const isSelected = selectedDays.includes(d.id);
            const isToday = d.id === defaultDay;

            return (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleDay(d.id)}
                className={`h-8 sm:h-9 rounded-xl text-[11px] font-black transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 active:scale-95 border cursor-pointer px-0.5 sm:px-2 overflow-hidden ${
                  isSelected
                    ? 'bg-[#FDBA30] hover:bg-[#ffc642] text-slate-950 border-[#FDBA30] shadow-[0_2px_10px_rgba(253,186,48,0.3)]'
                    : 'bg-slate-50 dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800/80 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800'
                }`}
              >
                {/* Vista Móvil (< sm) */}
                <div className="sm:hidden flex flex-col items-center justify-center leading-none">
                  {isToday && (
                    <span className={`text-[6px] font-black uppercase px-1 rounded leading-none mb-0.5 ${
                      isSelected ? 'bg-slate-950 text-[#FDBA30]' : 'bg-emerald-600 text-white'
                    }`}>
                      HOY
                    </span>
                  )}
                  <span className="text-[10px] font-black tracking-tight">
                    {d.short}
                  </span>
                </div>

                {/* Vista Desktop (>= sm) */}
                <div className="hidden sm:flex items-center gap-1 min-w-0">
                  <span className="text-[11px] truncate font-black">{d.label}</span>
                  {isToday && (
                    <span className={`text-[8px] font-black uppercase px-1 py-0.5 rounded leading-none shrink-0 ${
                      isSelected ? 'bg-slate-950 text-[#FDBA30]' : 'bg-emerald-600 text-white'
                    }`}>
                      HOY
                    </span>
                  )}
                </div>
                <div className={`hidden sm:flex w-3.5 h-3.5 rounded-full items-center justify-center shrink-0 ${
                  isSelected ? 'bg-slate-950 text-[#FDBA30]' : 'border border-slate-300 dark:border-zinc-700'
                }`}>
                  {isSelected && <Check className="w-2.5 h-2.5 stroke-[3.5]" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Fila 3: Buscador y Filtro de Jornada */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          {/* Input de Búsqueda */}
          <div className="md:col-span-8 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar docente, curso o aula (ej. B101, AS01)..."
              className="w-full h-9 pl-8 pr-8 bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700/80 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#FDBA30]/30 focus:border-[#FDBA30] font-medium"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Filtro de Turno / Jornada */}
          <div className="md:col-span-4 flex items-center h-9 bg-slate-100 dark:bg-zinc-900 p-0.5 rounded-xl border border-slate-200 dark:border-zinc-800 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setSelectedJornada('ALL')}
              className={`flex-1 h-full rounded-lg text-center transition ${selectedJornada === 'ALL'
                  ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs font-black'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-950'
                }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setSelectedJornada('MANANA')}
              className={`flex-1 h-full rounded-lg text-center transition ${selectedJornada === 'MANANA'
                  ? 'bg-[#FDBA30] text-slate-950 shadow-xs font-black'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-950'
                }`}
            >
              Mañana
            </button>
            <button
              type="button"
              onClick={() => setSelectedJornada('TARDE')}
              className={`flex-1 h-full rounded-lg text-center transition ${selectedJornada === 'TARDE'
                  ? 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-900 dark:text-indigo-300 shadow-xs font-black'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-950'
                }`}
            >
              Tarde
            </button>
            <button
              type="button"
              onClick={() => setSelectedJornada('NOCHE')}
              className={`flex-1 h-full rounded-lg text-center transition ${selectedJornada === 'NOCHE'
                  ? 'bg-purple-100 dark:bg-purple-950/70 text-purple-900 dark:text-purple-300 shadow-xs font-black'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-950'
                }`}
            >
              Noche
            </button>
          </div>
        </div>
      </div>

      {/* Cuadrícula Uniforme y 100% Simétrica de Tarjetas de Docentes */}
      {loading ? (
        <div className="p-12 text-center bg-white dark:bg-[#0c0c10] rounded-3xl border border-slate-200 dark:border-zinc-800">
          <RefreshCw className="w-8 h-8 text-[#FDBA30] animate-spin mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-600 dark:text-zinc-300">Cargando horarios de docentes...</p>
        </div>
      ) : teachersGrouped.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-[#0c0c10] rounded-3xl border border-slate-200 dark:border-zinc-800">
          <Search className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700 dark:text-zinc-200">No se encontraron docentes con clases programadas</p>
          <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">Prueba seleccionando más días (incluyendo Domingo) o cambiando los filtros de búsqueda</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3 items-start">
          {teachersGrouped.map((teacher) => {
            const uniqueRooms = Array.from(new Set(teacher.classes.map(c => c.aula).filter(Boolean)));
            const roomSummary = uniqueRooms.slice(0, 3).join(', ') + (uniqueRooms.length > 3 ? '...' : '');

            return (
              <div
                key={teacher.name}
                onClick={() => setSelectedTeacherForModal(teacher)}
                className="h-[72px] bg-white dark:bg-[#0c0c10] rounded-2xl p-3 border border-slate-200/90 dark:border-zinc-800 shadow-2xs hover:border-[#FDBA30] dark:hover:border-[#FDBA30]/70 hover:shadow-md transition-all duration-150 flex flex-col justify-center cursor-pointer group select-none active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-[#FDBA30]/15 dark:bg-[#FDBA30]/25 text-[#9e6700] dark:text-[#FDBA30] group-hover:bg-[#FDBA30] group-hover:text-slate-950 flex items-center justify-center shrink-0 transition">
                      <GraduationCap className="w-4 h-4 stroke-[2.3]" />
                    </div>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <h3
                        className="font-extrabold text-xs text-slate-950 dark:text-white tracking-tight truncate leading-tight group-hover:text-[#b37700] dark:group-hover:text-[#FDBA30] transition-colors"
                        title={teacher.name}
                      >
                        {teacher.name}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-1 flex-nowrap overflow-hidden">
                        <span className="shrink-0 text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded-md bg-[#FDBA30]/20 text-slate-950 dark:text-amber-200">
                          {teacher.totalClasses} {teacher.totalClasses === 1 ? 'Clase' : 'Clases'}
                        </span>
                        <span className="shrink-0 text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300">
                          {teacher.totalHours} hrs
                        </span>
                        {roomSummary && (
                          <span
                            className="text-[9.5px] font-mono text-slate-500 dark:text-zinc-400 truncate shrink min-w-0"
                            title={`Aulas: ${uniqueRooms.join(', ')}`}
                          >
                            · {roomSummary}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center shrink-0">
                    <div
                      className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-zinc-800 group-hover:bg-[#FDBA30] group-hover:text-slate-950 text-slate-400 dark:text-zinc-500 flex items-center justify-center transition"
                      title="Ver horario completo en ventana flotante"
                    >
                      <Eye className="w-4 h-4 stroke-[2.3]" />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Ventana Flotante (Modal) con la Información y Clases del Docente */}
      {teacherModalFade.shouldRender && typeof document !== 'undefined' && createPortal(
        (() => {
          const doc = teacherModalFade.cachedData || selectedTeacherForModal;
          if (!doc) return null;
          const uniqueRoomsList = Array.from(new Set(doc.classes.map(c => c.aula).filter(Boolean)));

          return (
            <div
              className={`fixed inset-0 z-[999999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 dark:bg-black/80 backdrop-blur-md select-none ${teacherModalFade.backdropClass}`}
              onClick={() => teacherModalFade.requestClose()}
            >
              <div
                className={`w-full max-w-lg bg-white dark:bg-[#0c0c10] border border-slate-200/90 dark:border-zinc-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] ${teacherModalFade.modalClass}`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Cabecera de la Ventana Flotante */}
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-zinc-800 flex items-start justify-between gap-3 bg-slate-50/70 dark:bg-zinc-900/40 shrink-0">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FDBA30] text-slate-950 flex items-center justify-center shadow-xs shrink-0 mt-0.5">
                      <GraduationCap className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.4]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-900 dark:text-zinc-200 bg-[#FDBA30]/20 px-2 py-0.5 rounded-md border border-[#FDBA30]/40">
                          Horario Docente UPN
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 truncate max-w-[180px]">
                          {selectedDays.join(' · ')}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-lg md:text-xl font-black text-slate-950 dark:text-white leading-tight tracking-tight break-words">
                        {doc.name}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                        <span className="text-[10px] sm:text-[11px] font-black uppercase px-2 py-0.5 rounded-lg bg-[#FDBA30]/20 text-slate-900 dark:text-amber-200">
                          {doc.totalClasses} {doc.totalClasses === 1 ? 'Clase' : 'Clases'}
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-black uppercase px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300">
                          {doc.totalHours} hrs totales
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-black uppercase px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                          {doc.uniqueRoomsCount} {doc.uniqueRoomsCount === 1 ? 'Aula' : 'Aulas'} ({uniqueRoomsList.join(', ')})
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => teacherModalFade.requestClose()}
                    className="w-9 h-9 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-500 dark:text-zinc-400 flex items-center justify-center transition shrink-0 cursor-pointer active:scale-90"
                    title="Cerrar ventana"
                  >
                    <X className="w-5 h-5 stroke-[2.5]" />
                  </button>
                </div>

                {/* Subcabecera de listado (limpia y sin botón redundante) */}
                <div className="px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-zinc-900/40 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-zinc-400">
                    Listado cronológico de clases programadas
                  </span>
                </div>

                {/* Cuerpo del Modal: Lista de Clases con NRC, Horas y Copia Individual */}
                <div className="p-3.5 sm:p-6 overflow-y-auto max-h-[58vh] sm:max-h-[60vh] space-y-2.5 custom-scrollbar">
                  {doc.classes.map((c, idx) => (
                    <div
                      key={`${c.aula}-${c.horaInicioProg}-${c.dia}-${idx}`}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-zinc-800 flex flex-col gap-1.5 hover:border-[#FDBA30]/60 transition group"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-lg bg-[#FDBA30] text-slate-950 font-mono font-black text-xs shadow-2xs">
                            Aula {c.aula}
                          </span>
                          {c.nrc && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-black text-[11px] border border-indigo-200/60 dark:border-indigo-800/60">
                              NRC: {c.nrc}
                            </span>
                          )}
                          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-lg border shadow-2xs ${getDayBadgeStyle(c.dia)}`}>
                            {c.dia}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono font-black text-slate-800 dark:text-zinc-200 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#FDBA30] stroke-[2.4]" />
                            {c.horaInicioProg} - {c.horaFinalProg}
                          </span>
                          <button
                            type="button"
                            onClick={() => copySingleClass(c, doc.name)}
                            title="Copiar esta clase individual en tabla Excel con colores"
                            className="w-8 h-8 rounded-xl bg-white dark:bg-zinc-800 hover:bg-[#FDBA30] hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-[#FDBA30] dark:hover:text-slate-950 border border-slate-200 dark:border-zinc-700 flex items-center justify-center transition active:scale-90 cursor-pointer shadow-2xs"
                          >
                            <Copy className="w-3.5 h-3.5 stroke-[2.2]" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm font-extrabold text-slate-950 dark:text-white leading-snug">
                        {c.curso || 'CURSO PROGRAMADO'}
                      </p>

                      <div className="text-[10.5px] text-slate-500 dark:text-zinc-400 font-medium truncate">
                        {c.carrera || c.seccion ? `${c.carrera || ''} ${c.seccion ? `• Sec: ${c.seccion}` : ''}` : 'Horario Académico UPN'}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pie del Modal Flotante */}
                <div className="p-3.5 sm:p-4 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/40 flex items-center justify-between gap-2.5 shrink-0">
                  <div className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                    Total: <span className="font-black text-slate-900 dark:text-white font-mono">{doc.totalClasses}</span> clases asignadas
                  </div>
                  <button
                    type="button"
                    onClick={() => copyTeacherSchedule(doc)}
                    className="h-9 px-4 rounded-xl bg-[#FDBA30] hover:bg-[#ffc642] active:scale-95 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs shrink-0"
                    title="Copiar horario en formato tabla de Excel con colores oficiales"
                  >
                    <Copy className="w-3.5 h-3.5 stroke-[2.4]" />
                    <span>Copiar todo en bloque</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })(),
        document.body
      )}
    </div>
  );
}
