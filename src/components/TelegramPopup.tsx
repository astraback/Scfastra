import { useEffect } from 'react';
import { Send, X } from 'lucide-react';

interface TelegramPopupProps {
  onClose: () => void;
}

const TELEGRAM_URL = 'https://t.me/+Y9NZU85sQ3MxNDll';

export function TelegramPopup({ onClose }: TelegramPopupProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="telegram-popup-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[360px] overflow-hidden rounded-[32px] border border-white/10 bg-[#0F141A] px-7 pb-8 pt-10 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Soft curved teal dome backdrop at top */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-60 w-[112%] -translate-x-1/2 rounded-b-[100%] bg-gradient-to-b from-[#134E4A]/75 via-[#113D3A]/45 to-[#0D2E2C]/35"
        />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Telegram popup"
          className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 transition-colors hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Glowing Telegram squircle icon */}
        <div className="relative z-10 mx-auto mb-7 flex h-24 w-24 items-center justify-center rounded-[28px] bg-white/[0.06] ring-1 ring-white/10 shadow-[0_10px_40px_rgba(56,217,234,0.25)]">
          <div className="flex h-[74px] w-[74px] items-center justify-center rounded-[22px] bg-gradient-to-br from-[#60FBD0] via-[#3ED5F0] to-[#6D94FF] shadow-inner">
            <Send className="h-9 w-9 -translate-x-0.5 translate-y-0.5 -rotate-12 fill-white text-white" />
          </div>
        </div>

        {/* Heading & Copy */}
        <div className="relative z-10">
          <h2
            id="telegram-popup-title"
            className="font-display text-[30px] font-extrabold tracking-tight text-white"
          >
            Join Community!
          </h2>
          <p className="mx-auto mt-3 max-w-[260px] text-[15px] leading-relaxed text-slate-400">
            Instant access to notes, latest updates, and direct support.
          </p>
        </div>

        {/* Primary CTA */}
        <div className="relative z-10 mt-8">
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-[#60FBD0] via-[#57D0F8] to-[#7DA0FF] px-6 py-3.5 font-display text-[15px] font-extrabold tracking-[0.12em] text-[#091318] shadow-[0_12px_32px_rgba(87,208,248,0.28)] transition-transform duration-150 hover:scale-[1.015] active:scale-[0.985] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>JOIN TELEGRAM</span>
            <Send className="h-4 w-4 -rotate-12 fill-[#091318] text-[#091318]" />
          </a>

          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="mt-5 inline-block text-xs font-bold tracking-[0.22em] text-[#2DD4BF] transition-opacity hover:opacity-80"
          >
            TELEGRAM GROUP
          </a>
        </div>
      </div>
    </div>
  );
}
