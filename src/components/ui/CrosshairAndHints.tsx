import React, { useState, useEffect } from 'react';
import { SeatInfo } from '../../types/cinema';
import { Armchair, CupSoda } from 'lucide-react';

interface CrosshairAndHintsProps {
  nearSeat: SeatInfo | null;
  nearPopcorn?: boolean;
  popcornMunchUntil?: number | null;
  isSeated: boolean;
  isPointerLocked: boolean;
  isWatchOnlyMode?: boolean;
}

export const CrosshairAndHints: React.FC<CrosshairAndHintsProps> = ({
  nearSeat,
  nearPopcorn = false,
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
      {isPointerLocked && !isSeated && !isWatchOnlyMode && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-20">
          <div className="w-1.5 h-1.5 rounded-full bg-white/75 ring-1 ring-black/50" />
        </div>
      )}

      {/* Popcorn Munching Status */}
      {!isWatchOnlyMode && secondsLeft > 0 && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none">
          <div className="px-3 py-1.5 rounded-[8px] bg-[#141417]/95 border border-white/[0.08] text-[#f4f4f6] font-medium text-xs flex items-center gap-2">
            <CupSoda className="w-3.5 h-3.5 text-[#e50914]" />
            <span>Popcorn ({secondsLeft}s)</span>
          </div>
        </div>
      )}

      {/* Near Popcorn Bucket Hint */}
      {!isSeated && !isWatchOnlyMode && nearPopcorn && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none">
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

      {/* Near Seat Hint (Disappears immediately when seated) */}
      {!isSeated && !isWatchOnlyMode && !nearPopcorn && nearSeat && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none">
          <div className="px-3 py-1.5 rounded-[8px] bg-[#0c0c0e]/92 border border-white/[0.08] text-[#f4f4f6] flex items-center gap-2 text-xs font-medium">
            <Armchair className="w-3.5 h-3.5 text-[#8e8e93]" />
            <span>
              Press{' '}
              <kbd className="px-1.5 py-0.5 bg-white/[0.08] text-[#f4f4f6] rounded font-mono text-[11px]">
                E
              </kbd>{' '}
              to Sit
            </span>
          </div>
        </div>
      )}

      {/* Seated Action Hint: Shows when seated, fades out smoothly after 3 seconds */}
      {isSeated && !isWatchOnlyMode && renderSeatedHint && (
        <div
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none transition-opacity duration-700 ease-out ${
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
