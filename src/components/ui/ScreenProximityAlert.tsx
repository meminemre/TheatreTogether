import React, { useState, useEffect, useRef } from 'react';
import { Volume1 } from 'lucide-react';

interface ScreenProximityAlertProps {
  isFarFromScreen: boolean;
  isVideoPlaying: boolean;
  isWatchOnlyMode: boolean;
  onEnterFocusMode?: () => void;
}

/**
 * Sleek, non-intrusive auto-dismissing toast pill:
 * - Triggers ONLY once when the player crosses the threshold from the Auditorium (Z < 0) into the Lobby (Z > 0).
 * - Automatically fades out and hides after 3 seconds (3000ms) so it never stays stuck on screen.
 * - Immediately clears the timer and hides if the player walks back into the auditorium.
 */
export const ScreenProximityAlert: React.FC<ScreenProximityAlertProps> = ({
  isFarFromScreen,
  isVideoPlaying,
  isWatchOnlyMode
}) => {
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);
  const wasFarRef = useRef<boolean>(isFarFromScreen);

  useEffect(() => {
    const crossedIntoLobby = !wasFarRef.current && isFarFromScreen;
    wasFarRef.current = isFarFromScreen;

    // Immediately hide and clean up if player returns to auditorium or enters watch-only mode or video stops
    if (!isFarFromScreen || !isVideoPlaying || isWatchOnlyMode) {
      setVisible(false);
      const unmountTimer = setTimeout(() => setRendered(false), 300);
      return () => clearTimeout(unmountTimer);
    }

    // Trigger ONLY once when crossing from Auditorium into Lobby while video is playing
    if (crossedIntoLobby && isVideoPlaying && !isWatchOnlyMode) {
      setRendered(true);
      const showFrame = requestAnimationFrame(() => setVisible(true));

      const fadeOutTimer = setTimeout(() => {
        setVisible(false);
      }, 2700);

      const hideTimer = setTimeout(() => {
        setRendered(false);
      }, 3000);

      return () => {
        cancelAnimationFrame(showFrame);
        clearTimeout(fadeOutTimer);
        clearTimeout(hideTimer);
      };
    }
  }, [isFarFromScreen, isVideoPlaying, isWatchOnlyMode]);

  if (!rendered) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none transition-opacity duration-300 ease-out ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#121318]/90 border border-white/[0.08] text-[#f4f4f6] shadow-lg backdrop-blur-sm">
        <Volume1 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="text-[11px] font-medium text-[#e4e4e7] whitespace-nowrap">
          Lobby acoustic zone · Theater audio muffled
        </span>
      </div>
    </div>
  );
};

