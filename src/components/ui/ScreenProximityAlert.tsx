import React, { useState, useEffect } from 'react';
import { VolumeX, Volume1, Film, X, ArrowDown } from 'lucide-react';

interface ScreenProximityAlertProps {
  isFarFromScreen: boolean;
  isVideoPlaying: boolean;
  isWatchOnlyMode: boolean;
  onEnterFocusMode: () => void;
}

export const ScreenProximityAlert: React.FC<ScreenProximityAlertProps> = ({
  isFarFromScreen,
  isVideoPlaying,
  isWatchOnlyMode,
  onEnterFocusMode
}) => {
  const [isDismissed, setIsDismissed] = useState(false);
  const [dismissUntil, setDismissUntil] = useState<number>(0);

  // When user approaches screen again, automatically reset dismissal
  useEffect(() => {
    if (!isFarFromScreen) {
      setIsDismissed(false);
      setDismissUntil(0);
    }
  }, [isFarFromScreen]);

  // Check dismissal expiration
  const shouldShow =
    isFarFromScreen &&
    isVideoPlaying &&
    !isWatchOnlyMode &&
    (!isDismissed || Date.now() > dismissUntil);

  if (!shouldShow) return null;

  const handleDismiss = () => {
    setIsDismissed(true);
    setDismissUntil(Date.now() + 25000); // Mute prompt for 25 seconds
  };

  return (
    <aside
      role="status"
      aria-live="polite"
      className="fixed top-20 left-1/2 -translate-x-1/2 z-40 max-w-lg w-[92%] sm:w-auto flex items-center gap-3 px-4 py-2.5 rounded-[12px] bg-[#141417]/95 border border-amber-500/40 text-[#f4f4f6] backdrop-blur-md shadow-2xl transition-all duration-300 animate-in fade-in slide-in-from-top-4 select-none"
    >
      {/* Pulsing Audio Warning Icon */}
      <div className="relative flex items-center justify-center w-8 h-8 rounded-full bg-amber-500/15 text-amber-400 shrink-0 border border-amber-500/30">
        <Volume1 className="w-4 h-4 animate-pulse" />
        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500 animate-ping" />
      </div>

      {/* Alert Message */}
      <div className="flex-1 min-w-0 pr-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-tight text-[#f4f4f6]">
            Ekrandan Uzaktasınız (Ses Azaldı)
          </span>
          <span className="hidden sm:inline-block px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px] uppercase tracking-wide">
            Ses Düşüşü
          </span>
        </div>
        <p className="text-[11px] text-[#a1a1aa] leading-tight line-clamp-1 mt-0.5">
          Film sesini net duymak için sinema salonuna yaklaşın veya [Z] ile koltuğa oturun.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onEnterFocusMode}
          className="h-[30px] px-3 rounded-[6px] bg-[#e50914] hover:bg-[#e50914]/90 text-white font-medium text-xs flex items-center gap-1.5 transition cursor-pointer shadow-sm active:scale-95"
          title="Salonda bir koltuğa oturup odaklan [Z]"
        >
          <Film className="w-3.5 h-3.5" />
          <span>Salona Geç</span>
          <span className="hidden sm:inline text-[10px] opacity-80 font-mono">[Z]</span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          className="h-[30px] w-[30px] rounded-[6px] text-[#8e8e93] hover:text-[#f4f4f6] hover:bg-white/[0.08] flex items-center justify-center transition cursor-pointer"
          title="Kapat"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
