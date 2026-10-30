import React from 'react';
import { Mic, MicOff, AlertTriangle } from 'lucide-react';
import { MicPermissionState } from '../../types/cinema';

interface MinimalMicIndicatorProps {
  isMuted: boolean;
  isTransmitting: boolean;
  speakingLevel: number;
  permissionState?: MicPermissionState;
  onToggleMute: () => void;
}

export const MinimalMicIndicator: React.FC<MinimalMicIndicatorProps> = ({
  isMuted,
  isTransmitting,
  speakingLevel,
  permissionState = 'granted',
  onToggleMute
}) => {
  const needsPermission = permissionState !== 'granted';
  const isActiveMic = !isMuted && !needsPermission;

  const rawLevel = isActiveMic
    ? Math.max(isTransmitting ? 0.14 : 0, Math.min(1, speakingLevel * 1.35))
    : 0;
  const fillPercent = Math.round(rawLevel * 100);

  return (
    <button
      onClick={onToggleMute}
      className={`fixed top-4 left-4 z-50 w-10 h-10 rounded-[8px] bg-[#0c0c0e]/90 border transition-colors duration-150 backdrop-blur-md select-none cursor-pointer flex items-center justify-center group ${
        needsPermission
          ? 'border-[#e50914]/50 text-[#e50914]'
          : isMuted
          ? 'border-[#e50914]/50 text-[#e50914]'
          : fillPercent > 5
          ? 'border-white/40 text-[#f4f4f6]'
          : 'border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6] hover:border-white/20'
      }`}
      title={
        needsPermission
          ? permissionState === 'denied'
            ? 'Microphone Access Denied - Click or press [M] to Retry'
            : 'Click or press [M] to Enable Microphone'
          : isMuted
          ? 'Microphone Muted (Press [M] to Unmute)'
          : 'Microphone Active (Press [M] to Mute)'
      }
    >
      <div className="relative w-5 h-5 flex items-center justify-center">
        {isMuted ? (
          <MicOff className="w-4 h-4 text-[#e50914]" />
        ) : (
          <>
            <Mic
              className={`w-4 h-4 transition-colors ${
                needsPermission ? 'text-[#e50914]' : 'text-[#8e8e93] group-hover:text-[#f4f4f6]'
              }`}
            />

            {isActiveMic && fillPercent > 0 && (
              <div
                className="absolute inset-0 flex items-center justify-center pointer-events-none transition-[clip-path] duration-75 ease-out"
                style={{
                  clipPath: `inset(${100 - fillPercent}% 0 0 0)`
                }}
              >
                <Mic className="w-4 h-4 text-white" />
              </div>
            )}
          </>
        )}

        {needsPermission && (
          <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#e50914] text-white flex items-center justify-center">
            <AlertTriangle className="w-2 h-2" />
          </span>
        )}
      </div>

      <span className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-[#141417] border border-white/[0.08] text-[8px] font-mono text-[#8e8e93] leading-tight">
        M
      </span>
    </button>
  );
};
