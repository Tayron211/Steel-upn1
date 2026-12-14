import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, AlertTriangle, AlertCircle, Info, Copy } from 'lucide-react';
import { useFadeModal } from '../utils/useFadeModal';

export default function ToastBanner({ message, type = 'info', onClose, duration = 3200 }) {
  const toastFade = useFadeModal(message, onClose, 360);
  const activeMessage = typeof toastFade.cachedData === 'string' ? toastFade.cachedData : (typeof message === 'string' ? message : '');

  // Auto-cierre suave con animación fade si el componente padre no maneja temporizador
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      toastFade.requestClose();
    }, duration);
    return () => clearTimeout(timer);
  }, [message, duration, toastFade.requestClose]);

  if (!toastFade.shouldRender || !activeMessage || typeof document === 'undefined') return null;

  const noticeAnchor = document.getElementById('upn-notice-anchor');

  const renderIcon = () => {
    if (activeMessage.includes('✅') || type === 'success') {
      return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 stroke-[2.4]" />;
    }
    if (activeMessage.includes('⚠️') || type === 'warning') {
      return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 stroke-[2.4]" />;
    }
    if (activeMessage.includes('❌') || type === 'error') {
      return <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 stroke-[2.4]" />;
    }
    if (activeMessage.includes('📋') || activeMessage.includes('copiad')) {
      return <Copy className="w-4 h-4 text-amber-400 shrink-0 stroke-[2.4]" />;
    }
    return <Info className="w-4 h-4 text-amber-400 shrink-0 stroke-[2.4]" />;
  };

  // Strip emojis from message text if we're rendering our own SVG icon to prevent duplicate icons
  const cleanMessage = activeMessage.replace(/^[✅⚠️❌📋🏃↺\s]+/, '').trim();

  return createPortal(
    <div 
      key={activeMessage}
      role="status"
      aria-live="polite"
      className={noticeAnchor
        ? `relative w-full max-w-md mx-auto px-2 mb-1 pointer-events-none select-none transition-all ${toastFade.slideRightClass}`
        : `fixed top-[calc(env(safe-area-inset-top,0px)+4.75rem)] sm:top-20 inset-x-0 mx-auto z-[999999] w-[calc(100%-1.5rem)] max-w-md pointer-events-none select-none px-2 transition-all ${toastFade.slideRightClass}`}
    >
      <div className="pointer-events-auto rounded-[18px] overflow-hidden border border-amber-300/25 shadow-[0_18px_50px_rgba(0,0,0,0.5)]">
        <div 
          className="text-white text-xs sm:text-sm font-bold px-4 py-3 flex items-center justify-between gap-3 subpixel-antialiased"
          style={{
            background: 'rgba(9, 10, 14, 0.68)',
            backdropFilter: 'blur(26px) saturate(190%)',
            WebkitBackdropFilter: 'blur(26px) saturate(190%)',
            clipPath: 'inset(0 round 18px)',
            WebkitClipPath: 'inset(0 round 18px)',
            transform: 'translateZ(0)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)'
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {renderIcon()}
            <span className="break-words leading-tight text-slate-100 dark:text-zinc-100 tracking-tight">
              {cleanMessage || activeMessage}
            </span>
          </div>
          <button
            type="button"
            onClick={() => toastFade.requestClose()}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 dark:hover:bg-zinc-800 transition shrink-0 active:scale-90"
            title="Cerrar notificación"
          >
            <X className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>
      </div>
    </div>,
    noticeAnchor || document.body
  );
}

