import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Armchair,
  Mic,
  MicOff,
  Tv,
  MessageSquare,
  Settings,
  Camera,
  ChevronUp,
  ChevronDown
} from 'lucide-react';

interface MobileTouchControlsProps {
  onMoveVectorChange: (vec: { x: number; z: number }) => void;
  onLookDelta: (delta: { dx: number; dy: number }) => void;
  onSitToggle: () => void;
  onToggleMute: () => void;
  onOpenMediaQueue: () => void;
  onOpenChat: () => void;
  onOpenSettings: () => void;
  onOpenEmoteWheel?: () => void;
  onToggleFullscreen: () => void;
  onToggleWatchOnly?: () => void;
  onToggleCamera?: () => void;
  isSeated: boolean;
  isMuted: boolean;
  isTransmitting: boolean;
  isFullscreen: boolean;
  isWatchOnlyMode?: boolean;
  cameraMode?: 'first' | 'third';
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  onMoveVectorChange,
  onLookDelta,
  onSitToggle,
  onToggleMute,
  onOpenMediaQueue,
  onOpenChat,
  onOpenSettings,
  onOpenEmoteWheel,
  onToggleCamera,
  isSeated,
  isMuted,
  isTransmitting,
  cameraMode = 'first'
}) => {
  const [isDockCollapsed, setIsDockCollapsed] = useState(false);

  // Left Thumb Zone: Virtual Analog Joystick state
  const joystickBaseRef = useRef<HTMLDivElement>(null);
  const [knobPos, setKnobPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joystickTouchId = useRef<number | null>(null);
  const joystickCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const MAX_RADIUS = 44;

  // Right Thumb Zone: Touch Camera Look state
  const lookTouchId = useRef<number | null>(null);
  const prevLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleJoystickTouchStart = useCallback(
    (e: React.TouchEvent) => {
      e.stopPropagation();
      if (joystickTouchId.current !== null) return;

      const touch = e.changedTouches[0];
      joystickTouchId.current = touch.identifier;

      if (joystickBaseRef.current) {
        const rect = joystickBaseRef.current.getBoundingClientRect();
        joystickCenter.current = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2
        };
      }

      const dx = touch.clientX - joystickCenter.current.x;
      const dy = touch.clientY - joystickCenter.current.y;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, MAX_RADIUS);

      const kx = Math.cos(angle) * clampedDist;
      const ky = Math.sin(angle) * clampedDist;

      setKnobPos({ x: kx, y: ky });
      onMoveVectorChange({
        x: kx / MAX_RADIUS,
        z: ky / MAX_RADIUS
      });
    },
    [onMoveVectorChange]
  );

  const handleJoystickTouchMove = useCallback(
    (e: TouchEvent) => {
      if (joystickTouchId.current === null) return;

      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === joystickTouchId.current) {
          if (e.cancelable) e.preventDefault();
          const dx = touch.clientX - joystickCenter.current.x;
          const dy = touch.clientY - joystickCenter.current.y;
          const dist = Math.hypot(dx, dy);
          const angle = Math.atan2(dy, dx);
          const clampedDist = Math.min(dist, MAX_RADIUS);

          const kx = Math.cos(angle) * clampedDist;
          const ky = Math.sin(angle) * clampedDist;

          setKnobPos({ x: kx, y: ky });
          onMoveVectorChange({
            x: kx / MAX_RADIUS,
            z: ky / MAX_RADIUS
          });
          break;
        }
      }
    },
    [onMoveVectorChange]
  );

  const handleJoystickTouchEnd = useCallback(
    (e: TouchEvent) => {
      if (joystickTouchId.current === null) return;

      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joystickTouchId.current) {
          joystickTouchId.current = null;
          setKnobPos({ x: 0, y: 0 });
          onMoveVectorChange({ x: 0, z: 0 });
          break;
        }
      }
    },
    [onMoveVectorChange]
  );

  const handleLookTouchStart = useCallback((e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    if (touch.clientX >= window.innerWidth * 0.45 && lookTouchId.current === null) {
      lookTouchId.current = touch.identifier;
      prevLookPos.current = { x: touch.clientX, y: touch.clientY };
    }
  }, []);

  const handleLookTouchMove = useCallback(
    (e: TouchEvent) => {
      if (lookTouchId.current === null) return;

      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === lookTouchId.current) {
          if (e.cancelable) e.preventDefault();
          const dx = touch.clientX - prevLookPos.current.x;
          const dy = touch.clientY - prevLookPos.current.y;
          prevLookPos.current = { x: touch.clientX, y: touch.clientY };

          onLookDelta({ dx, dy });
          break;
        }
      }
    },
    [onLookDelta]
  );

  const handleLookTouchEnd = useCallback((e: TouchEvent) => {
    if (lookTouchId.current === null) return;

    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  }, []);

  useEffect(() => {
    window.addEventListener('touchmove', handleJoystickTouchMove, { passive: false });
    window.addEventListener('touchend', handleJoystickTouchEnd);
    window.addEventListener('touchcancel', handleJoystickTouchEnd);

    window.addEventListener('touchmove', handleLookTouchMove, { passive: false });
    window.addEventListener('touchend', handleLookTouchEnd);
    window.addEventListener('touchcancel', handleLookTouchEnd);

    return () => {
      window.removeEventListener('touchmove', handleJoystickTouchMove);
      window.removeEventListener('touchend', handleJoystickTouchEnd);
      window.removeEventListener('touchcancel', handleJoystickTouchEnd);

      window.removeEventListener('touchmove', handleLookTouchMove);
      window.removeEventListener('touchend', handleLookTouchEnd);
      window.removeEventListener('touchcancel', handleLookTouchEnd);
    };
  }, [
    handleJoystickTouchMove,
    handleJoystickTouchEnd,
    handleLookTouchMove,
    handleLookTouchEnd
  ]);

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none select-none overflow-hidden"
      style={{
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none'
      }}
    >
      {/* 1. Right Thumb Zone (Touch Camera Look across right half of screen) */}
      <div
        onTouchStart={handleLookTouchStart}
        className="absolute top-0 right-0 w-[55vw] h-full pointer-events-auto"
        style={{ touchAction: 'none' }}
      />

      {/* 2. Left Thumb Zone (Virtual Analog Joystick at bottom: 24px; left: 24px) */}
      <div
        className="fixed bottom-[24px] left-[24px] pointer-events-auto z-30"
        style={{ touchAction: 'none' }}
      >
        <div
          ref={joystickBaseRef}
          onTouchStart={handleJoystickTouchStart}
          className="relative w-28 h-28 rounded-full bg-[#0c0c0e]/75 border border-white/[0.12] backdrop-blur-md flex items-center justify-center"
          style={{ touchAction: 'none' }}
        >
          <div className="absolute top-2 w-1 h-1 rounded-full bg-white/25" />
          <div className="absolute bottom-2 w-1 h-1 rounded-full bg-white/25" />
          <div className="absolute left-2 w-1 h-1 rounded-full bg-white/25" />
          <div className="absolute right-2 w-1 h-1 rounded-full bg-white/25" />

          <div
            className="w-12 h-12 rounded-full bg-white/90 border border-white flex items-center justify-center transition-transform duration-75"
            style={{
              transform: `translate3d(${knobPos.x}px, ${knobPos.y}px, 0)`
            }}
          >
            <div className="w-3.5 h-3.5 rounded-full bg-[#0c0c0e]/40" />
          </div>
        </div>
      </div>

      {/* 3. Mobile Action Dock (Right Edge & Top Bar, >= 44x44px ergonomic targets) */}
      {!isDockCollapsed && (
        <>
          {/* Right Edge Action Column */}
          <div className="fixed bottom-[24px] right-[16px] flex flex-col gap-2.5 pointer-events-auto z-30">
            {/* 🪑 Sit / Stand */}
            <button
              type="button"
              onClick={onSitToggle}
              className={`min-w-[48px] min-h-[48px] px-3 rounded-[10px] flex items-center justify-center gap-1.5 text-xs font-medium border transition active:scale-95 ${
                isSeated
                  ? 'bg-[#e50914] border-[#e50914] text-white'
                  : 'bg-[#0c0c0e]/90 border-white/[0.12] text-[#f4f4f6]'
              }`}
              title="Sit / Stand"
            >
              <Armchair className="w-4 h-4" />
              <span className="text-[11px]">{isSeated ? 'Stand' : 'Sit'}</span>
            </button>

            {/* 💃 Emotes */}
            <button
              type="button"
              onClick={onOpenEmoteWheel}
              className="min-w-[48px] min-h-[48px] px-3 rounded-[10px] bg-[#0c0c0e]/90 border border-white/[0.12] text-[#f4f4f6] flex items-center justify-center gap-1.5 text-xs font-medium active:scale-95 transition"
              title="Emotes & Dances"
            >
              <span className="text-sm leading-none">💃</span>
              <span className="text-[11px]">Emotes</span>
            </button>

            {/* 📺 Video Queue */}
            <button
              type="button"
              onClick={onOpenMediaQueue}
              className="min-w-[48px] min-h-[48px] px-3 rounded-[10px] bg-[#0c0c0e]/90 border border-white/[0.12] text-[#f4f4f6] flex items-center justify-center gap-1.5 text-xs font-medium active:scale-95 transition"
              title="Video Queue"
            >
              <Tv className="w-4 h-4" />
              <span className="text-[11px]">Queue</span>
            </button>

            {/* 💬 Chat */}
            <button
              type="button"
              onClick={onOpenChat}
              className="min-w-[48px] min-h-[48px] px-3 rounded-[10px] bg-[#0c0c0e]/90 border border-white/[0.12] text-[#f4f4f6] flex items-center justify-center gap-1.5 text-xs font-medium active:scale-95 transition"
              title="Chat"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="text-[11px]">Chat</span>
            </button>

            {/* 🎙️ Mic Toggle */}
            <button
              type="button"
              onClick={onToggleMute}
              className={`min-w-[48px] min-h-[48px] px-3 rounded-[10px] flex items-center justify-center gap-1.5 text-xs font-medium border active:scale-95 transition ${
                isMuted
                  ? 'bg-[#141417]/95 border-[#e50914]/60 text-[#e50914]'
                  : isTransmitting
                  ? 'bg-white border-white text-[#0c0c0e]'
                  : 'bg-[#0c0c0e]/90 border-white/[0.12] text-[#f4f4f6]'
              }`}
              title="Mic Toggle"
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span className="text-[11px]">{isMuted ? 'Muted' : 'Mic'}</span>
            </button>
          </div>

          {/* Top Bar Secondary Touch Buttons */}
          <div className="fixed top-3 right-3 flex items-center gap-2 pointer-events-auto z-30">
            {onToggleCamera && (
              <button
                type="button"
                onClick={onToggleCamera}
                className={`min-w-[44px] min-h-[44px] px-2.5 rounded-[10px] border flex items-center justify-center gap-1 text-xs font-medium active:scale-95 transition ${
                  cameraMode === 'third'
                    ? 'bg-white border-white text-[#0c0c0e]'
                    : 'bg-[#0c0c0e]/90 border-white/[0.12] text-[#f4f4f6]'
                }`}
                title="Toggle 1st / 3rd Person Camera"
              >
                <Camera className="w-4 h-4" />
                <span className="text-[11px]">{cameraMode === 'third' ? '3P' : '1P'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              className="min-w-[44px] min-h-[44px] rounded-[10px] bg-[#0c0c0e]/90 border border-white/[0.12] text-[#f4f4f6] flex items-center justify-center active:scale-95 transition"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsDockCollapsed(true)}
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-[10px] bg-[#0c0c0e]/90 border border-white/[0.12] text-[#8e8e93] flex items-center justify-center gap-1 text-[11px] font-medium active:scale-95 transition"
              title="Hide Menu [H]"
            >
              <ChevronDown className="w-4 h-4" />
              <span>[H]</span>
            </button>
          </div>
        </>
      )}

      {/* Flush Bottom Edge ▲ [H] Menu Toggle when collapsed on Mobile */}
      {isDockCollapsed && (
        <button
          type="button"
          onClick={() => setIsDockCollapsed(false)}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 h-[24px] px-3.5 bg-[#0e0e11]/80 rounded-t-[6px] border-t border-x border-white/[0.08] text-[11px] text-[#f4f4f6] pointer-events-auto flex items-center gap-1"
        >
          <ChevronUp className="w-3 h-3" />
          <span>▲ [H] Menu</span>
        </button>
      )}
    </div>
  );
};
