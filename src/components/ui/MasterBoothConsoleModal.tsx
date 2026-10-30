import React, { useState } from 'react';
import {
  Sliders,
  X,
  Play,
  Pause,
  SkipForward,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Sun,
  Speaker,
  Lock,
  Unlock,
  Sparkles,
  Film,
  Volume2
} from 'lucide-react';
import {
  BoothControlState,
  CinemaState,
  QueueControlMode,
  QueueItem,
  SurroundSoundMode
} from '../../types/cinema';
import { IMAX_SPEAKER_POSITIONS, theaterSurroundSound } from '../../audio/theaterSurroundSound';

interface MasterBoothConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  cinemaState: CinemaState;
  queue: QueueItem[];
  boothState: BoothControlState;
  onUpdateBoothState: (updates: Partial<BoothControlState>) => void;
  queueControlMode: QueueControlMode;
  isStaff: boolean;
  isLowPowerDevice?: boolean;
  onToggleLowPowerGI?: () => void;
  onPlayVideo: (videoId: string, title: string, url: string) => void;
  onAddToQueue: (videoId: string, title: string, url: string) => void;
  onSkipVideo: () => void;
  onTogglePlayback: () => void;
  onReorderQueue?: (fromIdx: number, toIdx: number) => void;
  onRemoveFromQueue?: (id: string) => void;
}

function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.slice(1).split('/')[0];
      return id && id.length === 11 ? id : null;
    }
    const v = u.searchParams.get('v');
    if (v && v.length === 11) return v;
    const parts = u.pathname.split('/');
    const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts');
    if (embedIdx !== -1 && parts[embedIdx + 1]?.length === 11) {
      return parts[embedIdx + 1];
    }
  } catch {}
  return null;
}

export const MasterBoothConsoleModal: React.FC<MasterBoothConsoleModalProps> = ({
  isOpen,
  onClose,
  cinemaState,
  queue,
  boothState,
  onUpdateBoothState,
  queueControlMode,
  isStaff,
  isLowPowerDevice = false,
  onToggleLowPowerGI,
  onPlayVideo,
  onAddToQueue,
  onSkipVideo,
  onTogglePlayback,
  onReorderQueue,
  onRemoveFromQueue
}) => {
  const [activeTab, setActiveTab] = useState<'lighting_gi' | 'surround_audio' | 'playlist'>('lighting_gi');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoTitleInput, setVideoTitleInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const canControlMedia = queueControlMode === 'public' || isStaff;

  const handleQueueSubmit = (playImmediately: boolean) => {
    setErrorMsg(null);
    const ytId = extractYouTubeId(videoUrlInput);
    if (!ytId) {
      setErrorMsg('Please enter a valid YouTube URL or 11-character Video ID.');
      return;
    }
    const title = videoTitleInput.trim() || `IMAX Feature (${ytId})`;
    const cleanUrl = `https://www.youtube.com/watch?v=${ytId}`;
    if (playImmediately) {
      onPlayVideo(ytId, title, cleanUrl);
    } else {
      onAddToQueue(ytId, title, cleanUrl);
    }
    setVideoUrlInput('');
    setVideoTitleInput('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 select-none">
      <div className="w-full max-w-3xl rounded-[12px] bg-[#0e0f14] border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Console Header */}
        <div className="px-6 py-4 bg-[#13151c] border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[8px] bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <Sliders className="w-4 h-4 text-[#38bdf8]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#f4f4f6] tracking-tight">
                Master IMAX Projection & Theater Console
              </h2>
              <p className="text-xs text-[#8e8e93]">
                Upper Projection Booth · Dual Laser Optics · LTCGI & 7.1 Surround Processor
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-[8px] bg-white/[0.05] hover:bg-white/[0.1] text-[#8e8e93] hover:text-[#f4f4f6] flex items-center justify-center transition cursor-pointer"
            title="Close Console [Esc]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-0 bg-[#13151c] border-b border-white/[0.08] flex items-center gap-2">
          <button
            onClick={() => setActiveTab('lighting_gi')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'lighting_gi'
                ? 'border-[#38bdf8] text-[#f4f4f6]'
                : 'border-transparent text-[#8e8e93] hover:text-[#f4f4f6]'
            }`}
          >
            <Sun className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>LTCGI Lighting & Doors</span>
          </button>

          <button
            onClick={() => setActiveTab('surround_audio')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'surround_audio'
                ? 'border-[#38bdf8] text-[#f4f4f6]'
                : 'border-transparent text-[#8e8e93] hover:text-[#f4f4f6]'
            }`}
          >
            <Speaker className="w-3.5 h-3.5 text-[#10b981]" />
            <span>7.1 Surround Sound Engine</span>
          </button>

          <button
            onClick={() => setActiveTab('playlist')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'playlist'
                ? 'border-[#38bdf8] text-[#f4f4f6]'
                : 'border-transparent text-[#8e8e93] hover:text-[#f4f4f6]'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-[#f59e0b]" />
            <span>Playlist Queue ({queue.length})</span>
          </button>
        </div>

        {/* Console Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {activeTab === 'lighting_gi' && (
            <div className="space-y-6">
              {/* 1. Automated vs Manual House Lighting Override */}
              <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-[#f4f4f6]">
                      Auditorium House & Wall Sconce Lighting
                    </h3>
                    <p className="text-[11px] text-[#8e8e93]">
                      Auto mode fades lights to pitch-black (0.02) on playback and restores warm gold (0.65) on pause/break.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-[#38bdf8]">
                    Mode: {boothState.lightingOverride.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto Cue (Default)' },
                      { id: 'dim', label: 'Force Pitch-Black' },
                      { id: 'intermission', label: 'Warm Intermission' },
                      { id: 'bright', label: 'Full House Bright' }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onUpdateBoothState({ lightingOverride: opt.id })}
                      className={`py-2 px-3 rounded-[8px] text-xs font-medium border transition cursor-pointer ${
                        boothState.lightingOverride === opt.id
                          ? 'bg-sky-500/20 border-sky-500/50 text-[#f4f4f6]'
                          : 'bg-[#0e0f14] border-white/[0.07] text-[#8e8e93] hover:text-[#f4f4f6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. LTCGI Screen-Bounce & Volumetric Projector Beam Sliders */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#f4f4f6] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#38bdf8]" />
                      <span>LTCGI / Custom GI Screen Bounce</span>
                    </span>
                    <span className="text-xs font-mono text-[#38bdf8]">
                      {Math.round(boothState.ltcgiIntensity * 100)}%
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8e8e93]">
                    Real-time 6Hz color-bleed illumination cast off the curved IMAX screen onto Cinema Beds and seats.
                  </p>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={boothState.ltcgiIntensity}
                    onChange={(e) =>
                      onUpdateBoothState({ ltcgiIntensity: parseFloat(e.target.value) })
                    }
                    className="w-full h-1.5 bg-[#0e0f14] rounded-lg appearance-none cursor-pointer accent-[#38bdf8]"
                  />
                </div>

                <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#f4f4f6]">
                      Volumetric Laser Projector Beam
                    </span>
                    <span className="text-xs font-mono text-[#f59e0b]">
                      {Math.round(boothState.projectorBeamIntensity * 100)}%
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8e8e93]">
                    Controls the optical light cone projecting from the upper booth window to the curved screen.
                  </p>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={boothState.projectorBeamIntensity}
                    onChange={(e) =>
                      onUpdateBoothState({ projectorBeamIntensity: parseFloat(e.target.value) })
                    }
                    className="w-full h-1.5 bg-[#0e0f14] rounded-lg appearance-none cursor-pointer accent-[#f59e0b]"
                  />
                </div>
              </div>

              {/* 3. Quest / Mobile Custom Vertex GI Mode & Automated Acoustic Door Lock */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] flex items-center justify-between gap-4">
                  <div>
                    <h4 className="text-xs font-semibold text-[#f4f4f6]">
                      Quest / Mobile Custom Vertex GI
                    </h4>
                    <p className="text-[11px] text-[#8e8e93] mt-0.5">
                      Zero-shadow harmonic vertex-color GI fallback for standalone VR & mobile GPUs.
                    </p>
                  </div>
                  <button
                    onClick={onToggleLowPowerGI}
                    className={`px-3.5 py-2 rounded-[8px] text-xs font-medium border transition cursor-pointer shrink-0 ${
                      isLowPowerDevice
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0e0f14] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                    }`}
                  >
                    {isLowPowerDevice ? 'Quest GI Active' : 'Desktop LTCGI'}
                  </button>
                </div>

                <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] flex items-center justify-between gap-4">
                  <div>
                    <h4 className="text-xs font-semibold text-[#f4f4f6]">
                      Automated Acoustic Double Doors (Z = 0)
                    </h4>
                    <p className="text-[11px] text-[#8e8e93] mt-0.5">
                      {boothState.doorsMode === 'locked_open'
                        ? 'Kapılar sürekli açık konumda tutuluyor (Geçiş serbest).'
                        : '2.8m otomatik yaklaşma sensörü aktif (Kapı kilidi devre dışı, serbest geçiş).'}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      const nextMode = boothState.doorsMode === 'locked_open' ? 'auto' : 'locked_open';
                      onUpdateBoothState({ doorsMode: nextMode, doorsLocked: false });
                    }}
                    className={`px-3.5 py-2 rounded-[8px] text-xs font-medium border flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                      boothState.doorsMode === 'locked_open'
                        ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    }`}
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>{boothState.doorsMode === 'locked_open' ? 'Hep Açık' : 'Otomatik Sensör'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'surround_audio' && (
            <div className="space-y-6">
              {/* Surround Profile Selector */}
              <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-[#f4f4f6]">
                      IMAX Multi-Channel Surround Sound Profile
                    </h3>
                    <p className="text-[11px] text-[#8e8e93]">
                      Simulates positioned HRTF virtual speaker arrays inside the auditorium (Z &lt; 0) and muffles to 350Hz in the lobby (Z &gt; 0).
                    </p>
                  </div>
                  <span className="text-xs font-mono text-emerald-400">
                    Cutoff: {theaterSurroundSound.getCurrentCutoffHz()} Hz
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  {(
                    [
                      {
                        mode: 'stereo' as SurroundSoundMode,
                        title: '2.0 Stereo',
                        desc: 'Front Left & Right Screen Arrays'
                      },
                      {
                        mode: 'surround_5_1' as SurroundSoundMode,
                        title: '5.1 Surround',
                        desc: 'Front L/C/R + Side Surrounds + LFE'
                      },
                      {
                        mode: 'surround_7_1' as SurroundSoundMode,
                        title: '7.1 IMAX Surround',
                        desc: 'Full 8-Channel Spatial Array + LFE Sub'
                      }
                    ]
                  ).map((item) => (
                    <button
                      key={item.mode}
                      onClick={() => {
                        onUpdateBoothState({ audioSurroundMode: item.mode });
                        theaterSurroundSound.setSurroundMode(item.mode);
                      }}
                      className={`p-3 rounded-[8px] border text-left transition cursor-pointer ${
                        boothState.audioSurroundMode === item.mode
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-[#f4f4f6]'
                          : 'bg-[#0e0f14] border-white/[0.07] text-[#8e8e93] hover:text-[#f4f4f6]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{item.title}</div>
                      <div className="text-[10px] text-[#8e8e93] mt-0.5">{item.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive 7.1 Virtual Speaker Calibration Array */}
              <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold text-[#f4f4f6]">
                      Virtual Speaker Array Calibration Test
                    </h4>
                    <p className="text-[11px] text-[#8e8e93]">
                      Click any positioned virtual speaker node or sweep all channels to verify 3D HRTF acoustic panning.
                    </p>
                  </div>
                  <button
                    onClick={() => theaterSurroundSound.playChannelTestTone()}
                    className="px-3 py-1.5 rounded-[8px] bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-xs font-medium text-[#f4f4f6] flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-[#38bdf8]" />
                    <span>Sweep All Channels</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {IMAX_SPEAKER_POSITIONS.map((spk) => (
                    <button
                      key={spk.id}
                      onClick={() => theaterSurroundSound.playChannelTestTone(spk.id)}
                      className="p-2.5 rounded-[8px] bg-[#0e0f14] hover:bg-white/[0.06] border border-white/[0.07] text-left transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-semibold text-[#38bdf8]">
                          {spk.id}
                        </span>
                        <span className="text-[10px] font-mono text-[#8e8e93]">
                          [{spk.position[0]}, {spk.position[2]}]
                        </span>
                      </div>
                      <div className="text-[11px] text-[#f4f4f6] mt-0.5 truncate">{spk.label}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'playlist' && (
            <div className="space-y-5">
              {/* Now Playing & Transport Controls */}
              <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#8e8e93]">
                    Active IMAX Feature · Requested by {cinemaState.requestedBy}
                  </div>
                  <div className="text-sm font-semibold text-[#f4f4f6] truncate mt-0.5">
                    {cinemaState.title}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={onTogglePlayback}
                    disabled={!canControlMedia}
                    className="h-[36px] px-3.5 rounded-[8px] bg-[#e50914] hover:bg-[#e50914]/90 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {cinemaState.playing && !cinemaState.isPaused ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={onSkipVideo}
                    disabled={!canControlMedia}
                    className="h-[36px] px-3 rounded-[8px] bg-white/[0.07] hover:bg-white/[0.12] disabled:opacity-40 text-[#f4f4f6] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Skip Next</span>
                  </button>

                  <button
                    onClick={() =>
                      onUpdateBoothState({ autoPlayNext: !boothState.autoPlayNext })
                    }
                    className={`h-[36px] px-3 rounded-[8px] text-xs font-medium border transition cursor-pointer ${
                      boothState.autoPlayNext
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0e0f14] border-white/[0.08] text-[#8e8e93]'
                    }`}
                  >
                    Auto-Play: {boothState.autoPlayNext ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Add Video to Playlist Queue */}
              <div className="p-4 rounded-[10px] bg-[#14161f] border border-white/[0.07] space-y-3">
                <h4 className="text-xs font-semibold text-[#f4f4f6]">
                  Cue New YouTube Video to IMAX Screen or Playlist
                </h4>
                {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={videoUrlInput}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    placeholder="YouTube URL or Video ID (e.g. qIcTM8WXFjk)"
                    className="h-[38px] px-3 rounded-[8px] bg-[#0e0f14] border border-white/[0.09] text-xs text-[#f4f4f6] placeholder-[#8e8e93]/60 focus:outline-none focus:border-[#38bdf8]"
                  />
                  <input
                    type="text"
                    value={videoTitleInput}
                    onChange={(e) => setVideoTitleInput(e.target.value)}
                    placeholder="Custom Feature Title (Optional)"
                    className="h-[38px] px-3 rounded-[8px] bg-[#0e0f14] border border-white/[0.09] text-xs text-[#f4f4f6] placeholder-[#8e8e93]/60 focus:outline-none focus:border-[#38bdf8]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleQueueSubmit(false)}
                    disabled={!canControlMedia}
                    className="h-[36px] px-4 rounded-[8px] bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 disabled:opacity-40 text-[#f4f4f6] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#38bdf8]" />
                    <span>Add to Queue</span>
                  </button>
                  <button
                    onClick={() => handleQueueSubmit(true)}
                    disabled={!canControlMedia}
                    className="h-[36px] px-4 rounded-[8px] bg-white/[0.07] hover:bg-white/[0.12] disabled:opacity-40 text-[#f4f4f6] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-[#10b981]" />
                    <span>Play Now</span>
                  </button>
                </div>
              </div>

              {/* Active Queue List with Reorder Controls */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#8e8e93]">
                  Up Next in Playlist Queue ({queue.length})
                </div>
                {queue.length === 0 ? (
                  <div className="p-6 rounded-[10px] bg-[#14161f]/60 border border-white/[0.05] text-center text-xs text-[#8e8e93]">
                    No videos queued. Add a YouTube link above to schedule the next screening.
                  </div>
                ) : (
                  queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-[8px] bg-[#14161f] border border-white/[0.07] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#f4f4f6] truncate">
                          {idx + 1}. {item.title}
                        </div>
                        <div className="text-[11px] text-[#8e8e93]">
                          Added by {item.addedBy} · ID: {item.videoId}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onReorderQueue && (
                          <>
                            <button
                              onClick={() => idx > 0 && onReorderQueue(idx, idx - 1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-[#f4f4f6] cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                idx < queue.length - 1 && onReorderQueue(idx, idx + 1)
                              }
                              disabled={idx === queue.length - 1}
                              className="p-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-[#f4f4f6] cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {onRemoveFromQueue && (
                          <button
                            onClick={() => onRemoveFromQueue(item.id)}
                            className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
