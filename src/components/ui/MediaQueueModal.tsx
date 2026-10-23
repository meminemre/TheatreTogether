import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Play,
  Pause,
  SkipForward,
  Plus,
  Tv,
  Film,
  Link as LinkIcon,
  CheckCircle2,
  ShieldAlert
} from 'lucide-react';
import { CinemaState, QueueItem, QueueControlMode } from '../../types/cinema';
import { PRESET_VIDEOS, extractYouTubeId } from '../../utils/youtube';
import { RADIAL_EMOJI_OPTIONS } from './EmojiReactionRadialMenu';

interface MediaQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  cinemaState: CinemaState;
  queue: QueueItem[];
  queueControlMode?: QueueControlMode;
  isStaff?: boolean;
  onPlayVideo: (videoId: string, title: string, url: string) => void;
  onAddToQueue: (videoId: string, title: string, url: string) => void;
  onSkipVideo: () => void;
  onTogglePlayback: () => void;
  onSendReaction: (emoji: string) => void;
}

export const MediaQueueModal: React.FC<MediaQueueModalProps> = ({
  isOpen,
  onClose,
  cinemaState,
  queue,
  queueControlMode = 'public',
  isStaff = false,
  onPlayVideo,
  onAddToQueue,
  onSkipVideo,
  onTogglePlayback,
  onSendReaction
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const canModifyQueue = queueControlMode === 'public' || isStaff;

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const triggerStaffOnlyBanner = () => {
    setErrorMsg(
      'Queue Control Mode is set to Staff Only (Admin & Moderators). Regular users cannot add or skip videos.'
    );
    setTimeout(() => setErrorMsg(''), 4000);
  };

  const handlePlaySubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    if (!urlInput.trim()) return;

    const videoId = extractYouTubeId(urlInput);
    if (!videoId) {
      setErrorMsg('Please enter a valid YouTube URL or Video ID');
      setTimeout(() => setErrorMsg(''), 3000);
      return;
    }

    onPlayVideo(videoId, `Video [${videoId}]`, urlInput);
    setUrlInput('');
    setErrorMsg('');
    setSuccessMsg('Video started on screen');
    setTimeout(() => {
      setSuccessMsg('');
      onClose();
    }, 800);
  };

  const handleQueueSubmit = () => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    if (!urlInput.trim()) return;

    const videoId = extractYouTubeId(urlInput);
    if (!videoId) {
      setErrorMsg('Please enter a valid YouTube URL or Video ID');
      setTimeout(() => setErrorMsg(''), 3000);
      return;
    }

    onAddToQueue(videoId, `Queued [${videoId}]`, urlInput);
    setUrlInput('');
    setErrorMsg('');
    setSuccessMsg('Added to queue');
    setTimeout(() => setSuccessMsg(''), 2500);
  };

  const handleSelectPreset = (preset: typeof PRESET_VIDEOS[0]) => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onPlayVideo(preset.videoId, preset.title, preset.url);
    setSuccessMsg(`Playing: ${preset.title}`);
    setTimeout(() => {
      setSuccessMsg('');
      onClose();
    }, 800);
  };

  const handleTogglePlayClick = () => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onTogglePlayback();
  };

  const handleSkipClick = () => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onSkipVideo();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs select-none"
    >
      <div
        className="relative w-full max-w-xl max-h-[88vh] flex flex-col rounded-[10px] bg-[#0c0c0e] border border-white/[0.08] text-[#f4f4f6] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] bg-[#141417]">
          <div className="flex items-center gap-2.5">
            <Tv className="w-4 h-4 text-[#f4f4f6]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#f4f4f6]">Video Queue</h2>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8e8e93]">
              [U]
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-white/[0.06] text-[#8e8e93]">
              {queueControlMode === 'public' ? 'Public' : 'Staff Only'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="h-[32px] w-[32px] rounded-[8px] text-[#8e8e93] hover:text-[#f4f4f6] hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
            title="Close [ESC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!canModifyQueue && (
            <div className="p-3 rounded-[8px] bg-[#141417] border border-white/[0.08] flex items-start gap-2.5 text-xs text-[#8e8e93]">
              <ShieldAlert className="w-4 h-4 text-[#e50914] shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold block text-[#f4f4f6]">
                  Staff Only Mode
                </span>
                <span>
                  Only Cinema Staff can add or skip videos right now.
                </span>
              </div>
            </div>
          )}

          {/* YouTube URL Form */}
          <form onSubmit={handlePlaySubmit} className="space-y-2.5">
            <label className="block text-xs font-medium text-[#8e8e93]">
              YouTube Video URL or ID
            </label>
            <div className="relative">
              <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8e8e93]" />
              <input
                ref={inputRef}
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full h-[36px] pl-9 pr-3 rounded-[8px] bg-[#141417] border border-white/[0.08] text-[#f4f4f6] placeholder-[#8e8e93] text-xs focus:outline-none focus:border-white/25 transition"
              />
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-[8px] bg-[#141417] border border-[#e50914]/40 text-xs text-[#e50914] flex items-center gap-2">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <p className="text-xs font-medium text-[#f4f4f6] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                {successMsg}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 h-[36px] px-4 rounded-[8px] bg-[#e50914] hover:bg-[#e50914]/90 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Play Now
              </button>
              <button
                type="button"
                onClick={handleQueueSubmit}
                className="flex-1 h-[36px] px-4 rounded-[8px] bg-[#141417] hover:bg-white/[0.08] text-[#f4f4f6] font-medium text-xs border border-white/[0.08] flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add to Queue
              </button>
            </div>
          </form>

          {/* Presets */}
          <div>
            <span className="block text-[11px] font-medium text-[#8e8e93] uppercase tracking-wider mb-2">
              Featured Reels
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PRESET_VIDEOS.map((preset) => (
                <button
                  key={preset.videoId}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className="p-2.5 rounded-[8px] bg-[#141417] hover:bg-white/[0.06] border border-white/[0.08] text-left transition cursor-pointer flex flex-col justify-between"
                >
                  <span className="text-xs font-medium text-[#f4f4f6] line-clamp-1 mb-1">
                    {preset.title}
                  </span>
                  <span className="text-[10px] text-[#8e8e93] flex items-center gap-1">
                    <Film className="w-3 h-3" />
                    <span>Select</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Now Playing */}
          <div className="p-3.5 rounded-[8px] bg-[#141417] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#8e8e93]">
              <span className="uppercase tracking-wider font-medium">Now Playing</span>
              <span>Requested by {cinemaState.requestedBy}</span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-semibold text-[#f4f4f6] truncate">
                  {cinemaState.title || 'Screen Ready'}
                </h4>
                <p className="text-[11px] text-[#8e8e93] truncate font-mono">
                  {cinemaState.videoId ? `ID: ${cinemaState.videoId}` : 'Empty'}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTogglePlayClick}
                  className="h-[36px] w-[36px] rounded-[8px] bg-white text-[#0c0c0e] flex items-center justify-center transition cursor-pointer"
                  title={cinemaState.playing ? 'Pause' : 'Play'}
                >
                  {cinemaState.playing ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSkipClick}
                  className="h-[36px] w-[36px] rounded-[8px] bg-[#0c0c0e] border border-white/[0.08] text-[#f4f4f6] hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
                  title="Skip"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Queue List */}
          <div>
            <span className="block text-[11px] font-medium text-[#8e8e93] uppercase tracking-wider mb-2">
              Up Next ({queue.length})
            </span>

            {queue.length === 0 ? (
              <p className="text-xs text-[#8e8e93] p-3 rounded-[8px] bg-[#141417] text-center border border-white/[0.06]">
                Queue is empty.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2.5 rounded-[8px] bg-[#141417] border border-white/[0.06] text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded bg-[#0c0c0e] border border-white/[0.08] flex items-center justify-center font-mono text-[10px] text-[#8e8e93] shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-medium text-[#f4f4f6] truncate">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[10px] text-[#8e8e93] shrink-0 ml-2">
                      {item.addedBy}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Emotes */}
          <div>
            <span className="block text-[11px] font-medium text-[#8e8e93] uppercase tracking-wider mb-2">
              Quick Emotes
            </span>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {RADIAL_EMOJI_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSendReaction(item.id);
                    onClose();
                  }}
                  title={item.label}
                  className="h-[36px] rounded-[8px] bg-[#141417] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-sm transition cursor-pointer"
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
