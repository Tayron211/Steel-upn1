import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Calendar, GraduationCap, Layers, DoorOpen } from 'lucide-react';
import ManualSheetsView from './ManualSheetsView';
import ReservationsView from './ReservationsView';
import TeacherSchedulesView from './TeacherSchedulesView';
import { useSlidingIndicator } from '../utils/useSlidingIndicator';

const SUB_TABS = ['reservations', 'manual', 'teachers'];

export default function OperationsHub({
  initialClassData,
  onClearInitialClass,
  defaultSubTab = 'manual',
  onSubTabChange = null,
  openManualModalTrigger = null,
  openReservationModalTrigger = null,
  onConsumeManualModalTrigger = null,
  onConsumeReservationModalTrigger = null
}) {
  const [subTab, setSubTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#reservas' || hash === '#operaciones/reservas' || hash === '#ambientes' || hash === '#operaciones/ambientes') return 'reservations';
      if (hash === '#docentes' || hash === '#horarios-docentes' || hash === '#operaciones/docentes') return 'teachers';
      if (hash === '#operaciones' || hash === '#fichas') return 'manual';
      try {
        const saved = localStorage.getItem('steel:operations-subtab');
        if (saved && (saved === 'manual' || saved === 'reservations' || saved === 'teachers')) return saved;
      } catch (_) { }
    }
    return defaultSubTab === 'reservations' ? 'reservations' : (defaultSubTab === 'teachers' ? 'teachers' : 'manual');
  });
  const [subTransition, setSubTransition] = useState(() => ({ tab: subTab, dir: 'initial' }));
  if (subTransition.tab !== subTab) {
    const prevIdx = SUB_TABS.indexOf(subTransition.tab);
    const nextIdx = SUB_TABS.indexOf(subTab);
    const nextDir = prevIdx !== -1 && nextIdx !== -1 && nextIdx < prevIdx ? 'prev' : 'next';
    setSubTransition({ tab: subTab, dir: nextDir });
  }
  const subAnimClass = subTransition.dir === 'prev' ? 'animate-slide-prev' : subTransition.dir === 'next' ? 'animate-slide-next' : 'animate-fade-in';
  const subTabSlide = useSlidingIndicator(subTab);
  const [resViewMode, setResViewMode] = useState('PORTA');
  const [resCounts, setResCounts] = useState({ lista: 0, libres: 0 });
  const resViewModeSlide = useSlidingIndicator(resViewMode, [subTab, resCounts.lista, resCounts.libres]);
  const handleCountsChange = useCallback((counts) => {
    setResCounts(counts);
  }, []);

  useEffect(() => {
    const handleHashSync = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#reservas' || hash === '#operaciones/reservas') {
        setSubTab('reservations');
        try { localStorage.setItem('steel:operations-subtab', 'reservations'); } catch (_) { }
        if (onSubTabChange) onSubTabChange('reservations');
      } else if (hash === '#docentes' || hash === '#horarios-docentes' || hash === '#operaciones/docentes') {
        setSubTab('teachers');
        try { localStorage.setItem('steel:operations-subtab', 'teachers'); } catch (_) { }
        if (onSubTabChange) onSubTabChange('teachers');
      } else if (hash === '#ambientes' || hash === '#operaciones/ambientes') {
        setSubTab('rooms');
        try { localStorage.setItem('steel:operations-subtab', 'rooms'); } catch (_) { }
        if (onSubTabChange) onSubTabChange('rooms');
      } else if (hash === '#operaciones' || hash === '#fichas') {
        setSubTab('manual');
        try { localStorage.setItem('steel:operations-subtab', 'manual'); } catch (_) { }
        if (onSubTabChange) onSubTabChange('manual');
      }
    };
    window.addEventListener('popstate', handleHashSync);
    window.addEventListener('hashchange', handleHashSync);
    return () => {
      window.removeEventListener('popstate', handleHashSync);
      window.removeEventListener('hashchange', handleHashSync);
    };
  }, [onSubTabChange]);

  useEffect(() => {
    if (initialClassData) {
      switchSubTab('manual');
    }
  }, [initialClassData]);

  useEffect(() => {
    if (defaultSubTab && defaultSubTab !== subTab) {
      setSubTab(defaultSubTab);
      try { localStorage.setItem('steel:operations-subtab', defaultSubTab); } catch (_) { }
    }
  }, [defaultSubTab]);

  useEffect(() => {
    if (openManualModalTrigger) {
      switchSubTab('manual');
    }
  }, [openManualModalTrigger]);

  useEffect(() => {
    if (openReservationModalTrigger) {
      switchSubTab('reservations');
    }
  }, [openReservationModalTrigger]);

  const switchSubTab = (target) => {
    if (onConsumeManualModalTrigger) onConsumeManualModalTrigger();
    if (onConsumeReservationModalTrigger) onConsumeReservationModalTrigger();
    setSubTab(target);
    try { localStorage.setItem('steel:operations-subtab', target); } catch (_) { }
    if (onSubTabChange) onSubTabChange(target);
    const subHash = target === 'reservations' ? '#reservas' : (target === 'teachers' ? '#docentes' : '#operaciones');
    if (window.location.hash.toLowerCase() !== subHash) {
      window.history.pushState({ tab: 'operations', subTab: target }, '', subHash);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  };

  return (
    <div className="space-y-2.5 pt-0">
      {/* Unified Operations & Reservations Top Navigation Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 -mt-1 mb-2 md:-mt-2.5 md:mb-2.5">
        <div
          ref={subTabSlide.containerRef}
          className="relative apple-liquid-pill rounded-[18px] p-1 flex items-center gap-1 shadow-sm w-full md:w-auto md:min-w-[400px]"
        >
          <span
            aria-hidden="true"
            style={subTabSlide.pillStyle}
            className="pointer-events-none absolute top-0 left-0 z-0 rounded-[13px] bg-[#FDBA30] shadow-[0_2px_12px_rgba(253,186,48,0.4)]"
          />

          <button
            onClick={() => switchSubTab('reservations')}
            data-slide-active={subTab === 'reservations' ? 'true' : undefined}
            className={`relative z-10 flex-1 py-1.5 px-2 sm:px-3.5 rounded-[13px] text-[11px] sm:text-xs font-bold transition-colors duration-200 flex items-center justify-center gap-1.5 active:scale-95 min-w-0 whitespace-nowrap ${subTab === 'reservations'
                ? 'text-slate-950 font-black'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
          >
            <Calendar className="w-3.5 h-3.5 stroke-[2.2] shrink-0" />
            <span className="truncate">Reservas</span>
          </button>

          <button
            onClick={() => switchSubTab('manual')}
            data-slide-active={subTab === 'manual' ? 'true' : undefined}
            className={`relative z-10 flex-1 py-1.5 px-2 sm:px-3.5 rounded-[13px] text-[11px] sm:text-xs font-bold transition-colors duration-200 flex items-center justify-center gap-1.5 active:scale-95 min-w-0 whitespace-nowrap ${subTab === 'manual'
                ? 'text-slate-950 font-black'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
          >
            <FileText className="w-3.5 h-3.5 stroke-[2.2] shrink-0" />
            <span className="truncate">Hojas Manuales</span>
          </button>

          <button
            onClick={() => switchSubTab('teachers')}
            data-slide-active={subTab === 'teachers' ? 'true' : undefined}
            className={`relative z-10 flex-1 py-1.5 px-2 sm:px-3.5 rounded-[13px] text-[11px] sm:text-xs font-bold transition-colors duration-200 flex items-center justify-center gap-1.5 active:scale-95 min-w-0 whitespace-nowrap ${subTab === 'teachers'
                ? 'text-slate-950 font-black'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
          >
            <GraduationCap className="w-3.5 h-3.5 stroke-[2.2] shrink-0" />
            <span className="truncate">Horarios Docentes</span>
          </button>
        </div>

        {subTab === 'reservations' && (
          <div className="w-full md:w-auto flex flex-col gap-1">
            {/* Zona reservada para avisos, justo encima de las pestañas */}
            <div id="upn-notice-anchor" className="relative z-40 overflow-hidden empty:hidden" />
            <div
              ref={resViewModeSlide.containerRef}
              className="relative apple-liquid-pill rounded-[10px] p-1 flex items-center gap-1 shadow-xs w-fit max-w-full mx-auto md:mx-0 shrink-0"
            >
            <span
              aria-hidden="true"
              style={resViewModeSlide.pillStyle}
              className="pointer-events-none absolute top-0 left-0 z-0 rounded-[7px] bg-[#FDBA30] shadow-[0_2px_8px_rgba(253,186,48,0.3)]"
            />
            <button
              onClick={() => setResViewMode('PORTA')}
              data-slide-active={resViewMode === 'PORTA' ? 'true' : undefined}
              className={`relative z-10 px-3 py-1.5 rounded-[7px] text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${resViewMode === 'PORTA'
                  ? 'text-slate-950 font-black'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Porta Horarios</span>
            </button>
            <button
              onClick={() => setResViewMode('RESERVAS')}
              data-slide-active={resViewMode === 'RESERVAS' ? 'true' : undefined}
              className={`relative z-10 px-3 py-1.5 rounded-[7px] text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${resViewMode === 'RESERVAS'
                  ? 'text-slate-950 font-black'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <Layers className={`w-3.5 h-3.5 shrink-0 ${resViewMode === 'RESERVAS' ? 'text-slate-950' : 'text-amber-500'}`} />
              <span>Lista ({resCounts.lista})</span>
            </button>
            <button
              onClick={() => setResViewMode('FREE_ROOMS')}
              data-slide-active={resViewMode === 'FREE_ROOMS' ? 'true' : undefined}
              className={`relative z-10 px-3 py-1.5 rounded-[7px] text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${resViewMode === 'FREE_ROOMS'
                  ? 'text-slate-950 font-black'
                  : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                }`}
            >
              <DoorOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Libres ({resCounts.libres})</span>
            </button>
          </div>
          </div>
        )}
      </div>

      {/* Render Active Sub-View con transicion direccional deslizable */}
      <div className="overflow-x-clip">
        <div key={subTab} className={subAnimClass}>
          {subTab === 'manual' && (
            <ManualSheetsView
              initialClassData={initialClassData}
              onClearInitialClass={onClearInitialClass}
              initialOpenTrigger={openManualModalTrigger}
              onConsumeTrigger={onConsumeManualModalTrigger}
            />
          )}

          {subTab === 'reservations' && (
            <ReservationsView
              initialOpenTrigger={openReservationModalTrigger}
              onConsumeTrigger={onConsumeReservationModalTrigger}
              controlledViewMode={resViewMode}
              onControlledViewModeChange={setResViewMode}
              onCountsChange={handleCountsChange}
            />
          )}

          {subTab === 'teachers' && (
            <TeacherSchedulesView />
          )}
        </div>
      </div>
    </div>
  );
}

