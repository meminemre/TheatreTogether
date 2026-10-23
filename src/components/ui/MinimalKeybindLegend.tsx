import React, { useState, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Tv,
  MessageSquare,
  Sparkles,
  Camera,
  Maximize2,
  Settings,
  ChevronDown,
  Shield,
  RefreshCw
} from 'lucide-react';

interface MinimalKeybindLegendProps {
  onToggleMediaQueue: () => void;
  onToggleChat: () => void;
  onToggleSettings: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSitToggle: () => void;
  onToggleCamera?: () => void;
  onToggleWatchOnly?: () => void;
  onToggleEmoteWheel?: () => void;
  onToggleAdminPanel?: () => void;
  onResyncVideo?: () => void;
  isSeated: boolean;
  isMuted: boolean;
  isFullscreen: boolean;
  isWatchOnlyMode?: boolean;
  isStaff?: boolean;
  cameraMode?: 'first' | 'third';
}

export const MinimalKeybindLegend: React.FC<MinimalKeybindLegendProps> = ({
  onToggleMediaQueue,
  onToggleChat,
  onToggleSettings,
  onToggleMute,
  onToggleCamera,
  onToggleWatchOnly,
  onToggleEmoteWheel,
  onToggleAdminPanel,
  onResyncVideo,
  isMuted,
  isWatchOnlyMode = false,
  isStaff = false,
  cameraMode = 'first'
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Global [H] keybind to toggle the bottom dock between Expanded and Collapsed states
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      if (e.code === 'KeyH' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsCollapsed((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      {/* Collapsed State Micro-Tab: Strictly flush at bottom: 0px */}
      {isCollapsed && (
        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 h-[18px] px-3 bg-[#0e0e11]/65 rounded-t-[6px] text-[11px] text-[#8e8e93] opacity-40 hover:opacity-100 hover:text-[#f4f4f6] transition-opacity flex items-center justify-center cursor-pointer select-none"
        >
          ▲ [H] Menu
        </button>
      )}

      {/* Expanded State Dock: Strictly anchored at bottom: 12px */}
      <div
        className={`fixed bottom-[12px] left-1/2 -translate-x-1/2 z-40 hidden md:flex items-center gap-1 px-[10px] py-[6px] rounded-[10px] bg-[#0e0e11]/88 backdrop-blur-[8px] border border-white/[0.08] text-[#f4f4f6] select-none transition-transform duration-200 ease-out ${
          isCollapsed
            ? 'translate-y-[120%] pointer-events-none opacity-0'
            : 'translate-y-0 pointer-events-auto opacity-100'
        }`}
      >
        {/* Mic [M] */}
        <button
          type="button"
          onClick={onToggleMute}
          className={`h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium transition cursor-pointer ${
            isMuted
              ? 'text-[#e50914] hover:bg-white/[0.06]'
              : 'text-[#f4f4f6] hover:bg-white/[0.06]'
          }`}
          title="Toggle Microphone [M]"
        >
          {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          <span>Mic</span>
          <span className="text-[10px] text-[#8e8e93] font-mono">[M]</span>
        </button>

        {/* Video Queue [U] */}
        <button
          type="button"
          onClick={onToggleMediaQueue}
          className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
          title="Video Queue [U]"
        >
          <Tv className="w-3.5 h-3.5" />
          <span>Video Queue</span>
          <span className="text-[10px] text-[#8e8e93] font-mono">[U]</span>
        </button>

        {/* Resync [R] */}
        {onResyncVideo && (
          <button
            type="button"
            onClick={onResyncVideo}
            className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
            title="Resync Video Playback [R]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#10b981]" />
            <span>Resync</span>
            <span className="text-[10px] text-[#8e8e93] font-mono">[R]</span>
          </button>
        )}

        {/* Chat [T] */}
        <button
          type="button"
          onClick={onToggleChat}
          className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
          title="Chat [T]"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat</span>
          <span className="text-[10px] text-[#8e8e93] font-mono">[T]</span>
        </button>

        {/* Emotes [B] */}
        <button
          type="button"
          onClick={onToggleEmoteWheel}
          className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
          title="Emotes & Dances [B]"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Emotes</span>
          <span className="text-[10px] text-[#8e8e93] font-mono">[B]</span>
        </button>

        {/* Camera [C] */}
        <button
          type="button"
          onClick={onToggleCamera}
          className={`h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium transition cursor-pointer ${
            cameraMode === 'third'
              ? 'bg-white text-[#0c0c0e]'
              : 'text-[#f4f4f6] hover:bg-white/[0.06]'
          }`}
          title="Toggle 1st / 3rd Person Camera [C]"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Camera</span>
          <span
            className={`text-[10px] font-mono ${
              cameraMode === 'third' ? 'text-[#0c0c0e]/70' : 'text-[#8e8e93]'
            }`}
          >
            [C]
          </span>
        </button>

        {/* Focus [Z] */}
        <button
          type="button"
          onClick={onToggleWatchOnly}
          className={`h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium transition cursor-pointer ${
            isWatchOnlyMode
              ? 'bg-[#e50914] text-white'
              : 'text-[#f4f4f6] hover:bg-white/[0.06]'
          }`}
          title="Watch-Only Focus Mode [Z]"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Focus</span>
          <span
            className={`text-[10px] font-mono ${
              isWatchOnlyMode ? 'text-white/80' : 'text-[#8e8e93]'
            }`}
          >
            [Z]
          </span>
        </button>

        {/* Settings [O] */}
        <button
          type="button"
          onClick={onToggleSettings}
          className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
          title="Settings [O]"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings</span>
          <span className="text-[10px] text-[#8e8e93] font-mono">[O]</span>
        </button>

        {/* Staff [P] (if Admin / Moderator) */}
        {isStaff && (
          <button
            type="button"
            onClick={onToggleAdminPanel}
            className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1.5 text-xs font-medium text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
            title="Staff Dashboard [P]"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Staff</span>
            <span className="text-[10px] text-[#8e8e93] font-mono">[P]</span>
          </button>
        )}

        <div className="w-[1px] h-4 bg-white/[0.08] mx-0.5" />

        {/* Hide [H] */}
        <button
          type="button"
          onClick={() => setIsCollapsed(true)}
          className="h-[32px] px-2.5 rounded-[6px] flex items-center gap-1 text-xs font-medium text-[#8e8e93] hover:text-[#f4f4f6] hover:bg-white/[0.06] transition cursor-pointer"
          title="Hide Dock [H]"
        >
          <ChevronDown className="w-3.5 h-3.5" />
          <span>Hide</span>
          <span className="text-[10px] text-[#8e8e93] font-mono">[H]</span>
        </button>
      </div>
    </>
  );
};
