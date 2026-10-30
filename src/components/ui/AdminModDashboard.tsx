import React, { useState, useEffect } from 'react';
import {
  Shield,
  Film,
  Users,
  FileText,
  Settings,
  X,
  Play,
  Pause,
  SkipForward,
  Clock,
  MicOff,
  MessageSquareOff,
  Ban,
  UserCheck,
  Award,
  Coffee,
  Lock,
  Globe,
  Plus,
  Trash2,
  Lightbulb,
  Sun,
  Moon,
  Sparkles,
  Wrench
} from 'lucide-react';
import {
  UserRole,
  CinemaState,
  PlayerState,
  AuditLogItem,
  RegisteredUserRecord,
  ServerSettings,
  CinemaLightingMode,
  BannedRecord
} from '../../types/cinema';
import { extractYouTubeId } from '../../utils/youtube';
import {
  updateUserRoleInFirestore,
  updateUserModerationInFirestore
} from '../../firebase';
import { BanManager } from './BanManager';

interface AdminModDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  selfId: string;
  selfUid: string;
  selfRole: UserRole;
  cinemaState: CinemaState;
  players: PlayerState[];
  registeredUsers: RegisteredUserRecord[];
  auditLogs: AuditLogItem[];
  serverSettings: ServerSettings;
  lightingMode?: CinemaLightingMode;
  onSetLighting?: (mode: CinemaLightingMode) => void;
  onUpdateServerSettings: (updates: Partial<ServerSettings>) => void;
  onPlayVideo: (videoId: string, title: string, url: string) => void;
  onTogglePlayback: () => void;
  onSkipVideo: () => void;
  onSetBreak: (payload: {
    mode: 'video_timestamp' | 'clock_time' | 'immediate';
    targetVideoSeconds?: number;
    targetClockTime?: string;
    durationMinutes: number;
    reason?: string;
  }) => void;
  onClearBreak: () => void;
  onMuteUser: (payload: {
    targetSocketId?: string;
    targetUid?: string;
    muteType: 'chat' | 'voice';
    muted: boolean;
  }) => void;
  onKickBanUser: (payload: {
    targetSocketId?: string;
    targetUid?: string;
    ban: boolean;
    reason?: string;
  }) => void;
  onSetUserRole: (payload: { targetUid: string; newRole: 'moderator' | 'user' }) => void;
  onRequestSync: () => void;
  bannedRecords?: BannedRecord[];
  onBanUser?: (payload: { uid?: string; ip?: string; username?: string; reason?: string }) => Promise<boolean | void> | void;
  onUnbanUser?: (payload: { banId?: string; uid?: string; ip?: string }) => Promise<boolean | void> | void;
}

export const AdminModDashboard: React.FC<AdminModDashboardProps> = ({
  isOpen,
  onClose,
  selfUid,
  selfRole,
  cinemaState,
  players,
  registeredUsers,
  auditLogs,
  serverSettings,
  lightingMode,
  onSetLighting,
  onUpdateServerSettings,
  onPlayVideo,
  onTogglePlayback,
  onSkipVideo,
  onSetBreak,
  onClearBreak,
  onMuteUser,
  onKickBanUser,
  onSetUserRole,
  onRequestSync,
  bannedRecords = [],
  onBanUser,
  onUnbanUser
}) => {
  const [activeTab, setActiveTab] = useState<'media' | 'moderation' | 'bans' | 'roster_logs' | 'staff'>('media');

  // Tab 1: Media & Scheduled Break state
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [mediaError, setMediaError] = useState('');

  const [breakMode, setBreakMode] = useState<'video_timestamp' | 'clock_time' | 'immediate'>('video_timestamp');
  const [breakTargetMinute, setBreakTargetMinute] = useState<number>(15);
  const [breakClockTime, setBreakClockTime] = useState<string>('15:30');
  const [breakDurationMins, setBreakDurationMins] = useState<number>(5);
  const [breakReason, setBreakReason] = useState<string>('Popcorn & Refreshment Intermission');

  // Whitelist input state for Strict Admin-Only / Whitelist Login mode
  const [newWhitelistEntry, setNewWhitelistEntry] = useState<string>('');

  useEffect(() => {
    if (isOpen && (selfRole === 'admin' || selfRole === 'moderator')) {
      onRequestSync();
    }
  }, [isOpen, selfRole, onRequestSync]);

  if (!isOpen) return null;

  const isAdmin = selfRole === 'admin';
  const isStaff = selfRole === 'admin' || selfRole === 'moderator';

  if (!isStaff) {
    return null;
  }

  const handleLoadUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setMediaError('');
    const videoId = extractYouTubeId(videoUrl);
    if (!videoId) {
      setMediaError('Invalid YouTube URL. Please enter a valid watch, youtu.be, or embed URL.');
      return;
    }
    const cleanTitle = videoTitle.trim() || `Staff Feature (${videoId})`;
    onPlayVideo(videoId, cleanTitle, videoUrl.trim());
    setVideoUrl('');
    setVideoTitle('');
  };

  const handleScheduleBreakSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSetBreak({
      mode: breakMode,
      targetVideoSeconds: breakMode === 'video_timestamp' ? Math.max(10, breakTargetMinute * 60) : undefined,
      targetClockTime: breakMode === 'clock_time' ? breakClockTime : undefined,
      durationMinutes: breakDurationMins,
      reason: breakReason
    });
  };

  const handleMuteAction = async (
    targetSocketId: string | undefined,
    targetUid: string | undefined,
    muteType: 'chat' | 'voice',
    muted: boolean
  ) => {
    onMuteUser({ targetSocketId, targetUid, muteType, muted });
    if (targetUid && !targetUid.startsWith('guest_')) {
      try {
        await updateUserModerationInFirestore(
          targetUid,
          muteType === 'chat' ? { isMutedChat: muted } : { isMutedVoice: muted }
        );
      } catch {}
    }
  };

  const handleKickBanAction = async (
    targetSocketId: string | undefined,
    targetUid: string | undefined,
    ban: boolean
  ) => {
    onKickBanUser({
      targetSocketId,
      targetUid,
      ban,
      reason: ban ? 'Banned by Cinema Staff' : 'Kicked by Cinema Staff'
    });
    if (ban && targetUid && !targetUid.startsWith('guest_')) {
      try {
        await updateUserModerationInFirestore(targetUid, { isBanned: true });
      } catch {}
    }
  };

  const handleRoleChange = async (targetUid: string, newRole: 'moderator' | 'user') => {
    onSetUserRole({ targetUid, newRole });
    if (!targetUid.startsWith('guest_')) {
      try {
        await updateUserRoleInFirestore(targetUid, newRole);
      } catch {}
    }
  };

  const currentLighting: CinemaLightingMode = lightingMode || serverSettings.lightingMode || 'auto';

  const handleSelectLighting = (mode: CinemaLightingMode) => {
    onSetLighting?.(mode);
    onUpdateServerSettings({ lightingMode: mode });
  };

  const handleAddWhitelistEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newWhitelistEntry.trim().toLowerCase();
    if (!clean) return;
    const nextList = Array.from(new Set([...(serverSettings.whitelistedIdentifiers || []), clean]));
    onUpdateServerSettings({ whitelistedIdentifiers: nextList });
    setNewWhitelistEntry('');
  };

  const handleRemoveWhitelistEntry = (item: string) => {
    if (item === 'admin') return;
    const nextList = (serverSettings.whitelistedIdentifiers || []).filter((w) => w !== item);
    onUpdateServerSettings({ whitelistedIdentifiers: nextList });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 select-none">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden text-white flex flex-col max-h-[88vh]">
        {/* Top Header */}
        <div className="px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center border ${
                isAdmin
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                  : 'bg-indigo-500/20 border-indigo-500/40 text-indigo-400'
              }`}
            >
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black tracking-tight text-white">
                  Staff Management Dashboard
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    isAdmin
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                  }`}
                >
                  {selfRole.toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Server-verified hierarchical controls · Shortcut{' '}
                <kbd className="px-1 py-0.5 bg-slate-800 rounded font-mono text-[10px]">[P]</kbd>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 bg-slate-950/50 border-b border-slate-800 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('media')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'media'
                ? 'border-amber-400 text-amber-300 bg-amber-500/10'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>🎬 Media, Queue & Break Control</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('moderation')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'moderation'
                ? 'border-blue-400 text-blue-300 bg-blue-500/10'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>🛡️ User Moderation ({players.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bans')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'bans'
                ? 'border-rose-400 text-rose-300 bg-rose-500/10'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Ban className="w-4 h-4" />
            <span>🚫 Ban Manager ({bannedRecords.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('roster_logs')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'roster_logs'
                ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>👥 Server Roster {isAdmin ? '& Audit Logs' : ''}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('staff')}
              className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 border-b-2 transition cursor-pointer ${
                activeTab === 'staff'
                  ? 'border-rose-400 text-rose-300 bg-rose-500/10'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>⚙️ Staff & Auth Security (Admin)</span>
            </button>
          )}
        </div>

        {/* Tab Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* =================================================================== */}
          {/* TAB 1: MEDIA, QUEUE PERMISSIONS & SCHEDULED BREAK CONTROL           */}
          {/* =================================================================== */}
          {activeTab === 'media' && (
            <div className="space-y-6">
              {/* GLOBAL QUEUE CONTROL MODE TOGGLE (Staff Only vs Public) */}
              <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Global Queue Control Mode</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Control whether any connected player can add/skip YouTube videos or restrict media controls to Staff Only.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateServerSettings({ queueControlMode: 'public' })}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                      serverSettings.queueControlMode === 'public'
                        ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200 shadow-sm'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Public (Everyone)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateServerSettings({ queueControlMode: 'staff_only' })}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                      serverSettings.queueControlMode === 'staff_only'
                        ? 'bg-rose-600/25 border-rose-500 text-rose-200 shadow-sm'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Staff Only (Admin & Mods)</span>
                  </button>
                </div>
              </div>

              {/* CINEMA THEATRE LIGHTING PRESETS (Staff Controls) */}
              <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-2">
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>Theatre Lighting Presets (Aydınlatma Modları)</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Synchronize real-time 3D ambient lighting across all connected clients.
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-800 border border-slate-700 text-amber-300 w-fit">
                    Active: {currentLighting.replace('_', ' ').toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                  {/* Auto (Cinema Default) */}
                  <button
                    type="button"
                    onClick={() => handleSelectLighting('auto')}
                    className={`p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2.5 cursor-pointer ${
                      currentLighting === 'auto'
                        ? 'bg-amber-500/15 border-amber-400 text-amber-200 shadow-sm ring-1 ring-amber-400/30'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Sun className="w-4 h-4 text-amber-400" />
                      {currentLighting === 'auto' && (
                        <span className="text-[9px] font-black uppercase tracking-wider text-amber-400 bg-amber-400/20 px-1.5 py-0.5 rounded">
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Auto (Default)</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        Dims on play, bright on pause
                      </div>
                    </div>
                  </button>

                  {/* Cinema Dim */}
                  <button
                    type="button"
                    onClick={() => handleSelectLighting('cinema_dim')}
                    className={`p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2.5 cursor-pointer ${
                      currentLighting === 'cinema_dim'
                        ? 'bg-orange-500/15 border-orange-400 text-orange-200 shadow-sm ring-1 ring-orange-400/30'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Moon className="w-4 h-4 text-orange-400" />
                      {currentLighting === 'cinema_dim' && (
                        <span className="text-[9px] font-black uppercase tracking-wider text-orange-400 bg-orange-400/20 px-1.5 py-0.5 rounded">
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Cinema Dim</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        Warm movie-optimized dimming
                      </div>
                    </div>
                  </button>

                  {/* Concert Mode */}
                  <button
                    type="button"
                    onClick={() => handleSelectLighting('concert_mode')}
                    className={`p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2.5 cursor-pointer ${
                      currentLighting === 'concert_mode'
                        ? 'bg-fuchsia-500/15 border-fuchsia-400 text-fuchsia-200 shadow-sm ring-1 ring-fuchsia-400/30'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Sparkles className="w-4 h-4 text-fuchsia-400 animate-pulse" />
                      {currentLighting === 'concert_mode' && (
                        <span className="text-[9px] font-black uppercase tracking-wider text-fuchsia-400 bg-fuchsia-400/20 px-1.5 py-0.5 rounded">
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Concert Mode</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        Dynamic pulsating neon colors
                      </div>
                    </div>
                  </button>

                  {/* Maintenance Lights */}
                  <button
                    type="button"
                    onClick={() => handleSelectLighting('maintenance')}
                    className={`p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2.5 cursor-pointer ${
                      currentLighting === 'maintenance'
                        ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200 shadow-sm ring-1 ring-cyan-400/30'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Wrench className="w-4 h-4 text-cyan-400" />
                      {currentLighting === 'maintenance' && (
                        <span className="text-[9px] font-black uppercase tracking-wider text-cyan-400 bg-cyan-400/20 px-1.5 py-0.5 rounded">
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Maintenance</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        Bright white cleaning lights
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left: Direct Media & Projector Control */}
                <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Film className="w-4 h-4 text-amber-400" />
                      <span>Live Cinema Projector</span>
                    </h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        cinemaState.playing && !cinemaState.isPaused
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {cinemaState.playing && !cinemaState.isPaused ? 'PLAYING' : 'PAUSED'}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-xs font-bold text-white truncate">{cinemaState.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Requested by {cinemaState.requestedBy}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onTogglePlayback}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {cinemaState.playing && !cinemaState.isPaused ? (
                        <>
                          <Pause className="w-4 h-4" />
                          <span>Pause Movie</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>Resume Movie</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={onSkipVideo}
                      className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 border border-slate-700 transition cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4" />
                      <span>Skip Video</span>
                    </button>
                  </div>

                  <form onSubmit={handleLoadUrl} className="space-y-3 pt-3 border-t border-slate-800">
                    <label className="block text-xs font-bold text-slate-300">
                      Load New YouTube / Media URL Immediately
                    </label>
                    <input
                      type="text"
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <input
                      type="text"
                      value={videoTitle}
                      onChange={(e) => setVideoTitle(e.target.value)}
                      placeholder="Optional Movie / Feature Title..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    {mediaError && <p className="text-xs text-rose-400">{mediaError}</p>}
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition cursor-pointer"
                    >
                      Load onto Giant Screen Now
                    </button>
                  </form>
                </div>

                {/* Right: Scheduled Break Planner */}
                <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <span>Scheduled Intermission Break Planner</span>
                    </h3>
                    {cinemaState.scheduledBreak && (
                      <button
                        type="button"
                        onClick={onClearBreak}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[11px] font-bold transition cursor-pointer"
                      >
                        Cancel Break
                      </button>
                    )}
                  </div>

                  {cinemaState.scheduledBreak && (
                    <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <Coffee className="w-4 h-4 text-amber-400" />
                        <span>
                          {cinemaState.scheduledBreak.isActive
                            ? 'Break Currently Active!'
                            : 'Break Scheduled'}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-300/90">
                        {cinemaState.scheduledBreak.reason} ({cinemaState.scheduledBreak.durationMinutes} min) ·
                        By {cinemaState.scheduledBreak.scheduledBy}
                      </p>
                    </div>
                  )}

                  <form onSubmit={handleScheduleBreakSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Trigger Mode
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'video_timestamp', label: 'At Video Minute' },
                          { id: 'clock_time', label: 'At Clock Time' },
                          { id: 'immediate', label: 'Start Now' }
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setBreakMode(m.id as any)}
                            className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                              breakMode === m.id
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {breakMode === 'video_timestamp' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Pause at Video Minute (e.g. Minute 45)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={300}
                          value={breakTargetMinute}
                          onChange={(e) => setBreakTargetMinute(Number(e.target.value))}
                          className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                    )}

                    {breakMode === 'clock_time' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Pause at Exact Clock Time (24h HH:MM, e.g. 15:30)
                        </label>
                        <input
                          type="time"
                          value={breakClockTime}
                          onChange={(e) => setBreakClockTime(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Break Duration (Minutes)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={breakDurationMins}
                          onChange={(e) => setBreakDurationMins(Number(e.target.value))}
                          className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Break Banner Label
                        </label>
                        <input
                          type="text"
                          value={breakReason}
                          onChange={(e) => setBreakReason(e.target.value)}
                          maxLength={80}
                          className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition cursor-pointer"
                    >
                      {breakMode === 'immediate'
                        ? `🍿 Start ${breakDurationMins}-Min Break Right Now`
                        : `⏰ Schedule ${breakDurationMins}-Min Break`}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================== */}
          {/* TAB 2: USER MODERATION (Mod + Admin)                                */}
          {/* =================================================================== */}
          {activeTab === 'moderation' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Connected Cinema Audience ({players.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Moderators have full moderation powers over standard users, but cannot restrict or ban other Moderators or Admins.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Zone</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {players.map((p) => {
                      const pRole = p.role || 'user';
                      const isSelfRow = p.uid === selfUid;
                      const isProtectedFromMod =
                        isSelfRow ||
                        pRole === 'admin' ||
                        (selfRole === 'moderator' && pRole !== 'user');

                      return (
                        <tr key={p.id} className="hover:bg-slate-900/60">
                          <td className="py-3 px-4 font-bold text-white flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: p.color }}
                            />
                            <span>{p.username}</span>
                            {isSelfRow && (
                              <span className="text-[10px] text-slate-400">(You)</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                pRole === 'admin'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                  : pRole === 'moderator'
                                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {pRole}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-300">{p.zone || 'Lobby'}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              {p.isMutedChat && (
                                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                                  Chat Muted
                                </span>
                              )}
                              {p.isMutedVoice && (
                                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                                  Voice Muted
                                </span>
                              )}
                              {!p.isMutedChat && !p.isMutedVoice && (
                                <span className="text-emerald-400 text-[11px]">Active</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isProtectedFromMod ? (
                              <span className="text-[11px] text-slate-500 italic">
                                Protected ({pRole})
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMuteAction(p.id, p.uid, 'chat', !p.isMutedChat)
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 border transition cursor-pointer ${
                                    p.isMutedChat
                                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                  }`}
                                >
                                  <MessageSquareOff className="w-3.5 h-3.5" />
                                  <span>{p.isMutedChat ? 'Unmute Chat' : 'Mute Chat'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMuteAction(p.id, p.uid, 'voice', !p.isMutedVoice)
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 border transition cursor-pointer ${
                                    p.isMutedVoice
                                      ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                  }`}
                                >
                                  <MicOff className="w-3.5 h-3.5" />
                                  <span>{p.isMutedVoice ? 'Unmute Voice' : 'Mute Voice'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleKickBanAction(p.id, p.uid, true)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600 border border-rose-500/50 text-rose-200 hover:text-white font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Ban / Kick</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =================================================================== */}
          {/* TAB 3: SERVER ROSTER & AUDIT LOGS (Admin-only for logs)             */}
          {/* =================================================================== */}
          {activeTab === 'roster_logs' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className={isAdmin ? 'lg:col-span-5 space-y-3' : 'lg:col-span-12 space-y-3'}>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-400" />
                  <span>Registered Server Users ({registeredUsers.length})</span>
                </h3>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 max-h-96 overflow-y-auto divide-y divide-slate-800/60">
                  {registeredUsers.map((u) => (
                    <div
                      key={u.uid}
                      className="p-3 flex items-center justify-between text-xs hover:bg-slate-900/50"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: u.color }}
                        />
                        <div className="truncate">
                          <div className="font-bold text-white truncate">{u.username}</div>
                          <div className="text-[10px] text-slate-400">{u.emailDomain}</div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          u.role === 'admin'
                            ? 'bg-rose-500/20 text-rose-300'
                            : u.role === 'moderator'
                            ? 'bg-indigo-500/20 text-indigo-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {u.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {isAdmin && (
                <div className="lg:col-span-7 space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-amber-400" />
                    <span>Join / Leave & Moderation Audit History ({auditLogs.length})</span>
                  </h3>
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 max-h-96 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                          <th className="py-2.5 px-3">Time</th>
                          <th className="py-2.5 px-3">Actor</th>
                          <th className="py-2.5 px-3">Event</th>
                          <th className="py-2.5 px-3">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-900/50">
                            <td className="py-2 px-3 font-mono text-[10px] text-slate-400 whitespace-nowrap">
                              {new Date(log.timestamp).toLocaleTimeString()}
                            </td>
                            <td className="py-2 px-3 font-bold text-white whitespace-nowrap">
                              {log.actorUsername}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                                {log.actionType}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-300">{log.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =================================================================== */}
          {/* TAB 4: STAFF MANAGEMENT & AUTHENTICATION MODES (Admin-Only)         */}
          {/* =================================================================== */}
          {activeTab === 'staff' && isAdmin && (
            <div className="space-y-6">
              {/* Authentication & Login Mode Configuration */}
              <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-400" />
                      <span>Server Authentication & Login Mode</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Toggle between Open Access (anyone can sign up with a username or email) and Strict Admin-Only / Whitelist Login.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateServerSettings({ authMode: 'open_access' })}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        serverSettings.authMode === 'open_access'
                          ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      🌐 Open Access (Username / Email)
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateServerSettings({ authMode: 'strict_whitelist' })}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        serverSettings.authMode === 'strict_whitelist'
                          ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      🔒 Strict Admin-Only / Whitelist
                    </button>
                  </div>
                </div>

                {/* Whitelist Editor when in Strict Whitelist Mode */}
                {serverSettings.authMode === 'strict_whitelist' && (
                  <div className="pt-3 border-t border-slate-800/80 space-y-3">
                    <form onSubmit={handleAddWhitelistEntry} className="flex gap-2">
                      <input
                        type="text"
                        value={newWhitelistEntry}
                        onChange={(e) => setNewWhitelistEntry(e.target.value)}
                        placeholder="Add allowed username or email to whitelist..."
                        className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add to Whitelist</span>
                      </button>
                    </form>

                    <div className="flex flex-wrap gap-2">
                      {(serverSettings.whitelistedIdentifiers || []).map((item) => (
                        <span
                          key={item}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 flex items-center gap-2"
                        >
                          <span>{item}</span>
                          {item !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleRemoveWhitelistEntry(item)}
                              className="text-slate-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Staff & Moderator Role Management */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Award className="w-4 h-4 text-rose-400" />
                    <span>Staff & Moderator Role Management</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Promote trusted members to Moderator or revoke Moderator privileges.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                        <th className="py-3 px-4">Registered User</th>
                        <th className="py-3 px-4">Domain</th>
                        <th className="py-3 px-4">Current Role</th>
                        <th className="py-3 px-4 text-right">Privilege Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {registeredUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-slate-900/50">
                          <td className="py-3 px-4 font-bold text-white flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: u.color }}
                            />
                            <span>{u.username}</span>
                          </td>
                          <td className="py-3 px-4 text-slate-400">{u.emailDomain}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                u.role === 'admin'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                  : u.role === 'moderator'
                                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {u.role === 'admin' ? (
                              <span className="text-[11px] text-rose-400 font-semibold">
                                System Admin
                              </span>
                            ) : u.role === 'moderator' ? (
                              <button
                                type="button"
                                onClick={() => handleRoleChange(u.uid, 'user')}
                                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-[11px] transition cursor-pointer"
                              >
                                Revoke Moderator
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRoleChange(u.uid, 'moderator')}
                                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] transition cursor-pointer inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Promote to Moderator</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================== */}
          {/* TAB 5: BAN MANAGER (UID & IP MODERATION)                            */}
          {/* =================================================================== */}
          {activeTab === 'bans' && (
            <BanManager
              bannedRecords={bannedRecords}
              onBanUser={onBanUser || (async () => {})}
              onUnbanUser={onUnbanUser || (async () => {})}
              currentUserRole={selfRole}
            />
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Live Countdown Overlay displayed on all players' screens during an active Scheduled Break
 */
export const ScheduledBreakCountdownOverlay: React.FC<{
  cinemaState: CinemaState;
  isStaff: boolean;
  onEndBreakEarly?: () => void;
}> = ({ cinemaState, isStaff, onEndBreakEarly }) => {
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const sb = cinemaState.scheduledBreak;

  useEffect(() => {
    if (!sb || !sb.isActive || !sb.breakEndsAt) {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const rem = Math.max(0, Math.ceil((sb.breakEndsAt! - Date.now()) / 1000));
      setRemainingSeconds(rem);
    };
    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [sb]);

  if (!sb || !sb.isActive || remainingSeconds <= 0) return null;

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 pointer-events-auto select-none">
      <div className="px-5 py-3 rounded-2xl bg-slate-950/95 border border-amber-400/60 backdrop-blur-xl shadow-2xl flex items-center gap-4 text-white">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 text-xl shrink-0 animate-bounce">
          🍿
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400">
              Sinema Molası • Intermission
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 font-mono text-sm font-black text-amber-200">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-0.5 font-medium">{sb.reason || 'Mısır & İçecek Molası'}</p>
        </div>
        {onEndBreakEarly && (
          <button
            type="button"
            onClick={onEndBreakEarly}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer shadow-md"
          >
            Arayı Bitir ve Devam Et
          </button>
        )}
      </div>
    </div>
  );
};
