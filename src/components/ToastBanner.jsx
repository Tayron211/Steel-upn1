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

  // Mensajes para el usuario: sin mencionar Excel, OneDrive, hojas ni backend
  const friendlyMessage = activeMessage
    .replace(/Guardado en Excel:\s*Hoja\s*"[^"]*"\s*/i, 'Guardado correctamente ')
    .replace(/Guardado en Excel:\s*/i, 'Guardado correctamente ')
    .replace(/\bExcel\b\s*/gi, '')
    .replace(/\bOneDrive\b\s*/gi, '')
    .replace(/\bbackend\b\s*/gi, '')
    .replace(/\bHoja\s*"[^"]*"\s*/gi, '')
    .replace(/\bHoja\b\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const lowerMessage = friendlyMessage.toLowerCase();
  const tone = (() => {
    if (type === 'error' || lowerMessage.includes('❌') || lowerMessage.includes('error') || lowerMessage.includes('no se pudo')) return 'error';
    if (type === 'warning' || lowerMessage.includes('⚠️') || lowerMessage.includes('selecciona')) return 'warning';
    if (type === 'success' || lowerMessage.includes('✅') || lowerMessage.includes('eliminad') || lowerMessage.includes('guardado') || lowerMessage.includes('copiad')) return 'success';
    return 'info';
  })();

  const toneStyles = {
    success: {
      border: 'border-emerald-300/25',
      bg: 'linear-gradient(135deg, rgba(6, 24, 18, 0.97), rgba(10, 14, 12, 0.95))'
    },
    error: {
      border: 'border-rose-300/30',
      bg: 'linear-gradient(135deg, rgba(30, 8, 14, 0.97), rgba(14, 9, 12, 0.95))'
    },
    warning: {
      border: 'border-amber-300/30',
      bg: 'linear-gradient(135deg, rgba(30, 21, 6, 0.97), rgba(14, 12, 9, 0.95))'
    },
    info: {
      border: 'border-sky-300/25',
      bg: 'linear-gradient(135deg, rgba(8, 18, 30, 0.97), rgba(9, 13, 17, 0.95))'
    }
  }[tone];

  const renderIcon = () => {
    if (friendlyMessage.includes('✅') || type === 'success') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 stroke-[2.4]" />;
    }
    if (friendlyMessage.includes('⚠️') || type === 'warning') {
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 stroke-[2.4]" />;
    }
    if (friendlyMessage.includes('❌') || type === 'error') {
      return <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 stroke-[2.4]" />;
    }
    if (friendlyMessage.includes('📋') || friendlyMessage.includes('copiad')) {
      return <Copy className="w-3.5 h-3.5 text-amber-400 shrink-0 stroke-[2.4]" />;
    }
    return <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 stroke-[2.4]" />;
  };

  // Strip emojis from message text if we're rendering our own SVG icon to prevent duplicate icons
  const cleanMessage = friendlyMessage.replace(/^[✅⚠️❌📋🏃↺\s]+/, '').trim();

  return createPortal(
    <div 
      key={activeMessage}
      role="status"
      aria-live="polite"
      className={noticeAnchor
        ? `relative w-full max-w-[360px] mx-auto px-2 mb-1 pointer-events-none select-none transition-all ${toastFade.slideRightClass}`
        : `fixed top-[calc(env(safe-area-inset-top,0px)+4.75rem)] sm:top-20 inset-x-0 mx-auto z-[999999] w-[calc(100%-1.5rem)] max-w-[360px] pointer-events-none select-none px-2 transition-all ${toastFade.slideRightClass}`}
    >
      <div className={`pointer-events-auto rounded-[16px] overflow-hidden border ${toneStyles.border}`}>
        <div 
          className="h-9 text-white text-[11px] sm:text-xs font-bold px-3.5 flex items-center justify-between gap-2.5 subpixel-antialiased"
          style={{ background: toneStyles.bg }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {renderIcon()}
            <span title={friendlyMessage} className="truncate leading-tight text-slate-100 dark:text-zinc-100 tracking-tight">
              {cleanMessage || friendlyMessage}
            </span>
          </div>
          <button
            type="button"
            onClick={() => toastFade.requestClose()}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 dark:hover:bg-zinc-800 transition shrink-0 active:scale-90"
            title="Cerrar notificación"
          >
            <X className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </div>
    </div>,
    noticeAnchor || document.body
  );
}

