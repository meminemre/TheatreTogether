import React, { useState, useEffect } from 'react';
import { SeatInfo } from '../../types/cinema';
import { Armchair, BedDouble, CupSoda, Sliders, DoorOpen } from 'lucide-react';
import { BoothProximityHint } from '../3d/PlayerController';

interface CrosshairAndHintsProps {
  nearSeat: SeatInfo | null;
  nearPopcorn?: boolean;
  nearBoothHint?: BoothProximityHint;
  popcornMunchUntil?: number | null;
  isSeated: boolean;
  isPointerLocked: boolean;
  isWatchOnlyMode?: boolean;
}

export const CrosshairAndHints: React.FC<CrosshairAndHintsProps> = ({
  nearSeat,
  nearPopcorn = false,
  nearBoothHint = null,
  popcornMunchUntil = null,
  isSeated,
  isPointerLocked,
  isWatchOnlyMode = false
}) => {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [renderSeatedHint, setRenderSeatedHint] = useState(false);
  const [seatedHintVisible, setSeatedHintVisible] = useState(false);

  useEffect(() => {
    if (!popcornMunchUntil) {
      setSecondsLeft(0);
      return;
    }
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((popcornMunchUntil - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 250);
    return () => clearInterval(interval);
  }, [popcornMunchUntil]);

  useEffect(() => {
    if (isSeated && !isWatchOnlyMode) {
      setRenderSeatedHint(true);
      setSeatedHintVisible(true);
      const fadeOutTimer = setTimeout(() => {
        setSeatedHintVisible(false);
      }, 3000);
      const unmountTimer = setTimeout(() => {
        setRenderSeatedHint(false);
      }, 3800);
      return () => {
        clearTimeout(fadeOutTimer);
        clearTimeout(unmountTimer);
      };
    } else {
      setSeatedHintVisible(false);
      setRenderSeatedHint(false);
    }
  }, [isSeated, isWatchOnlyMode]);

  return (
    <>
      {/* Center Reticle Dot */}
      {!isSeated && !isWatchOnlyMode && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-50">
          <div
            className={`rounded-full transition-transform ${
              nearBoothHint &&
              nearBoothHint !== 'console' &&
              nearBoothHint !== 'enter_booth' &&
              nearBoothHint !== 'exit_booth'
                ? 'w-2.5 h-2.5 bg-[#38bdf8] ring-2 ring-white/90 scale-110'
                : 'w-1.5 h-1.5 bg-white/80 ring-1 ring-black/50'
            }`}
          />
        </div>
      )}

      {/* Popcorn Munching Status */}
      {!isWatchOnlyMode && secondsLeft > 0 && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none">
          <div className="px-3 py-1.5 rounded-[8px] bg-[#141417]/95 border border-white/[0.08] text-[#f4f4f6] font-medium text-xs flex items-center gap-2">
            <CupSoda className="w-3.5 h-3.5 text-[#e50914]" />
            <span>Popcorn ({secondsLeft}s)</span>
          </div>
        </div>
      )}

      {/* Near Open-Front Balcony 3D Control Desk or Quick-Access Point Hint */}
      {!isSeated && !isWatchOnlyMode && nearBoothHint && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none">
          <div className="px-3.5 py-1.5 rounded-[8px] bg-[#0c0c0e]/95 border border-sky-500/40 text-[#f4f4f6] flex items-center gap-2 text-xs font-medium shadow-lg">
            {nearBoothHint === 'enter_booth' || nearBoothHint === 'exit_booth' ? (
              <DoorOpen className="w-3.5 h-3.5 text-[#38bdf8]" />
            ) : (
              <Sliders className="w-3.5 h-3.5 text-[#38bdf8]" />
            )}
            <span>
              {nearBoothHint === 'console' ? (
                <>
                  Paneldeki İstediğin Tuşa Bakıp{' '}
                  <kbd className="px-1.5 py-0.5 bg-white/[0.12] text-[#38bdf8] rounded font-mono text-[11px]">
                    E
                  </kbd>{' '}
                  Tuşuna Bas
                </>
              ) : nearBoothHint === 'enter_booth' || nearBoothHint === 'exit_booth' ? (
                <>
                  <kbd className="px-1.5 py-0.5 bg-[#38bdf8]/20 text-[#38bdf8] border border-[#38bdf8]/40 rounded font-mono text-[11px] font-bold">
                    E
                  </kbd>{' '}
                  {nearBoothHint === 'enter_booth'
                    ? 'Tuşuna Bas → Projeksiyon Balkonuna Çık'
                    : 'Tuşuna Bas → Salona İn (Zemin Kat)'}
                </>
              ) : (
                <>
                  <kbd className="px-1.5 py-0.5 bg-[#38bdf8]/20 text-[#38bdf8] border border-[#38bdf8]/40 rounded font-mono text-[11px] font-bold">
                    E
                  </kbd>{' '}
                  Tuşuna Bas → <span className="text-[#38bdf8] font-semibold">{nearBoothHint}</span>
                </>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Near Popcorn Bucket Hint */}
      {!isSeated && !isWatchOnlyMode && !nearBoothHint && nearPopcorn && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none">
          <div className="px-3 py-1.5 rounded-[8px] bg-[#0c0c0e]/92 border border-white/[0.08] text-[#f4f4f6] flex items-center gap-2 text-xs font-medium">
            <CupSoda className="w-3.5 h-3.5 text-[#8e8e93]" />
            <span>
              Press{' '}
              <kbd className="px-1.5 py-0.5 bg-white/[0.08] text-[#f4f4f6] rounded font-mono text-[11px]">
                E
              </kbd>{' '}
              for Popcorn
            </span>
          </div>
        </div>
      )}

      {/* Near VIP Cinema Bed, Okey 101 Chair, or Stadium Recliner Hint */}
      {!isSeated && !isWatchOnlyMode && !nearBoothHint && !nearPopcorn && nearSeat && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none">
          <div
            className={`px-3.5 py-1.5 rounded-[8px] bg-[#0c0c0e]/92 border text-[#f4f4f6] flex items-center gap-2 text-xs font-medium ${
              nearSeat.isOkeySeat ? 'border-emerald-500/40 shadow-lg' : 'border-white/[0.08]'
            }`}
          >
            {nearSeat.isOkeySeat ? (
              <span className="text-sm">🎲</span>
            ) : nearSeat.isBed ? (
              <BedDouble className="w-3.5 h-3.5 text-[#f59e0b]" />
            ) : (
              <Armchair className="w-3.5 h-3.5 text-[#8e8e93]" />
            )}
            <span>
              Press{' '}
              <kbd
                className={`px-1.5 py-0.5 rounded font-mono text-[11px] ${
                  nearSeat.isOkeySeat
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                    : 'bg-white/[0.08] text-[#f4f4f6]'
                }`}
              >
                E
              </kbd>{' '}
              {nearSeat.isOkeySeat
                ? `Okey 101 Masasına Otur (${nearSeat.label || 'Okey Koltuğu'})`
                : nearSeat.isBed
                ? `to Lounge on ${nearSeat.label || 'VIP Cinema Bed'}`
                : `to Sit (${nearSeat.label || `Row ${nearSeat.row}`})`}
            </span>
          </div>
        </div>
      )}

      {/* Seated Action Hint: Shows when seated, fades out smoothly after 3 seconds */}
      {isSeated && !isWatchOnlyMode && renderSeatedHint && (
        <div
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none transition-opacity duration-700 ease-out ${
            seatedHintVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="px-3.5 py-1.5 rounded-[8px] bg-[#0c0c0e]/92 border border-white/[0.08] text-[#f4f4f6] flex items-center gap-2 text-xs font-medium">
            <Armchair className="w-3.5 h-3.5 text-[#8e8e93]" />
            <span>
              Kalkmak için{' '}
              <kbd className="px-1.5 py-0.5 bg-white/[0.1] text-[#f4f4f6] rounded font-mono text-[11px]">
                Space
              </kbd>{' '}
              tuşuna basabilirsiniz
            </span>
          </div>
        </div>
      )}
    </>
  );
};
