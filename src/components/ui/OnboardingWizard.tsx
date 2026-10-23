import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, AlertCircle, Sparkles } from 'lucide-react';
import {
  AvatarConfig,
  AvatarArchetype,
  AvatarOutfitStyle,
  AvatarHeadwear,
  AvatarBackBling,
  AudioSettings,
  MicPermissionState,
  UserRole,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_AUDIO_SETTINGS
} from '../../types/cinema';
import { AvatarStudioPreview } from '../3d/AvatarStudioPreview';
import { AdvancedVoiceSettingsModal } from './AdvancedVoiceSettingsModal';
import { spatialVoice } from '../../audio/spatialVoiceEngine';
import { playChimeSound } from '../../audio/soundEffects';

export interface JoinedIdentityPayload {
  uid: string;
  email: string;
  universityDomain: string;
  role: UserRole;
  username: string;
  color: string;
  avatarConfig: AvatarConfig;
  audioSettings: AudioSettings;
  joinWatchOnly: boolean;
}

interface OnboardingWizardProps {
  onJoin: (payload: JoinedIdentityPayload) => void;
}

const ARCHETYPES: { id: AvatarArchetype; label: string }[] = [
  { id: 'classic_minimal', label: 'Classic Minimal' },
  { id: 'cinema_pro', label: 'Cinema Pro' },
  { id: 'neo_cyber', label: 'Neo-Cyber' },
  { id: 'cozy_knitted', label: 'Cozy Knitted' },
  { id: 'urban_street', label: 'Urban Street' }
];

const OUTFIT_STYLES: { id: AvatarOutfitStyle; label: string }[] = [
  { id: 'casual_hoodie', label: 'Casual Hoodie' },
  { id: 'cinema_tuxedo', label: 'Cinema Tuxedo' },
  { id: 'neon_cyber_jacket', label: 'Cyber Jacket' },
  { id: 'varsity_jacket', label: 'Varsity Jacket' }
];

const HEADWEAR_OPTIONS: { id: AvatarHeadwear; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'cinema_glasses', label: '3D Glasses' },
  { id: 'crown', label: 'Crown' },
  { id: 'wizard_hat', label: 'Wizard Hat' },
  { id: 'gaming_headset', label: 'Gaming Headset' },
  { id: 'cowboy_hat', label: 'Cowboy Hat' }
];

const BACK_BLING_OPTIONS: { id: AvatarBackBling; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'neon_wings', label: 'Cyber Wings' },
  { id: 'jetpack', label: 'Jetpack' },
  { id: 'katana_blades', label: 'Katana Blades' },
  { id: 'classic_backpack', label: 'Backpack' }
];

const SKIN_TONES = [
  { name: 'Pale', hex: '#fed7aa' },
  { name: 'Tan', hex: '#fcd34d' },
  { name: 'Bronze', hex: '#d97706' },
  { name: 'Mocha', hex: '#78350f' },
  { name: 'Slate', hex: '#94a3b8' },
  { name: 'Ivory', hex: '#f8fafc' }
];

const OUTFIT_COLORS = [
  { name: 'Cinema Red', hex: '#e50914' },
  { name: 'Royal Blue', hex: '#2563eb' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Crimson', hex: '#be123c' },
  { name: 'Charcoal', hex: '#334155' },
  { name: 'Pure White', hex: '#f4f4f6' },
  { name: 'Onyx', hex: '#18181b' }
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({ onJoin }) => {
  const [activeCategory, setActiveCategory] = useState<
    'body' | 'outfit' | 'headwear' | 'accessory'
  >('body');
  const [authError, setAuthError] = useState<string>('');
  const [watchOnlyChecked, setWatchOnlyChecked] = useState<boolean>(false);
  const [showAdvancedAudio, setShowAdvancedAudio] = useState<boolean>(false);

  const [username, setUsername] = useState(() => {
    return (
      localStorage.getItem('theatretogether_user') ||
      `Player_${Math.floor(100 + Math.random() * 900)}`
    );
  });

  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(() => {
    const saved = localStorage.getItem('theatretogether_avatar');
    if (saved) {
      try {
        return { ...DEFAULT_AVATAR_CONFIG, ...JSON.parse(saved) };
      } catch {}
    }
    return DEFAULT_AVATAR_CONFIG;
  });

  const [audioSettings, setAudioSettings] = useState<AudioSettings>(DEFAULT_AUDIO_SETTINGS);
  const [availableDevices, setAvailableDevices] = useState<MediaDeviceInfo[]>([]);
  const [, setPermissionState] = useState<MicPermissionState>(
    spatialVoice.permissionState
  );
  const [isLoopbackTesting, setIsLoopbackTesting] = useState(false);

  const [speakingLevel, setSpeakingLevel] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [meterPercent, setMeterPercent] = useState(0);
  const rafMeterRef = useRef<number | null>(null);

  const refreshDevices = async () => {
    const devices = await spatialVoice.getAvailableAudioDevices();
    setAvailableDevices(devices);
    if (devices.length > 0 && !audioSettings.selectedDeviceId) {
      setAudioSettings((prev) => ({
        ...prev,
        selectedDeviceId: spatialVoice.selectedDeviceId || devices[0].deviceId
      }));
    }
  };

  const handleEnableMicrophone = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: audioSettings.echoCancellation,
          noiseSuppression: audioSettings.noiseSuppression,
          autoGainControl: audioSettings.autoGainControl
        }
      });
      stream.getTracks().forEach((t) => t.stop());
      await spatialVoice.getAudioContext().resume();

      const ok = await spatialVoice.startMicrophone(
        audioSettings.selectedDeviceId || undefined,
        {
          thresholdDb: audioSettings.thresholdDb,
          inputMode: audioSettings.inputMode,
          inputGain: audioSettings.inputGain,
          echoCancellation: audioSettings.echoCancellation,
          noiseSuppression: audioSettings.noiseSuppression,
          autoGainControl: audioSettings.autoGainControl
        }
      );

      if (ok) {
        setPermissionState('granted');
        await refreshDevices();
      } else {
        setPermissionState(spatialVoice.permissionState);
      }
    } catch (err: any) {
      const errName = err?.name || '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setPermissionState('no_device');
      } else {
        setPermissionState('denied');
      }
    }
  };

  useEffect(() => {
    spatialVoice.onPermissionChange = (st) => {
      setPermissionState(st);
    };

    refreshDevices();

    const loop = () => {
      const status = spatialVoice.sampleLocalDecibels();
      const pct =
        status.db <= -90
          ? 0
          : Math.min(100, Math.max(0, ((status.db + 85) / 78) * 100));
      setMeterPercent(pct);
      setIsSpeaking(status.isGateOpen);
      setSpeakingLevel(
        status.isGateOpen ? Math.min(1, Math.max(0, (status.db + 75) / 55)) : 0
      );
      rafMeterRef.current = requestAnimationFrame(loop);
    };
    rafMeterRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafMeterRef.current) cancelAnimationFrame(rafMeterRef.current);
      spatialVoice.onPermissionChange = undefined;
    };
  }, []);

  const handleToggleNoiseSuppression = () => {
    const next = !audioSettings.noiseSuppression;
    setAudioSettings((prev) => ({
      ...prev,
      noiseSuppression: next,
      echoCancellation: next
    }));
    spatialVoice.setHardwareProcessing({
      noiseSuppression: next,
      echoCancellation: next,
      autoGainControl: true
    });
  };

  const handleDeviceChange = async (deviceId: string) => {
    setAudioSettings((prev) => ({ ...prev, selectedDeviceId: deviceId }));
    const ok = await spatialVoice.startMicrophone(deviceId, {
      echoCancellation: audioSettings.echoCancellation,
      noiseSuppression: audioSettings.noiseSuppression,
      autoGainControl: audioSettings.autoGainControl
    });
    if (ok) {
      await spatialVoice.getAudioContext().resume();
      setPermissionState('granted');
    }
  };

  const handleToggleLoopback = async () => {
    if (isLoopbackTesting) {
      setIsLoopbackTesting(false);
      spatialVoice.setLoopbackTest(false);
      return;
    }

    if (!spatialVoice.hasActiveMicrophone()) {
      await handleEnableMicrophone();
    }

    if (spatialVoice.hasActiveMicrophone()) {
      await spatialVoice.getAudioContext().resume();
      setIsLoopbackTesting(true);
      spatialVoice.setLoopbackTest(true);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const rawName = username.trim();
    if (rawName.length < 2) {
      setAuthError('Please enter a username (at least 2 characters).');
      return;
    }

    const resolvedName = rawName.slice(0, 24);
    const isAdmin = resolvedName.toLowerCase() === 'admin';
    const resolvedRole: UserRole = isAdmin ? 'admin' : 'user';

    let storedUid = localStorage.getItem('theatretogether_uid');
    if (!storedUid) {
      storedUid = `user_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('theatretogether_uid', storedUid);
    }
    const resolvedUid = isAdmin ? 'user_admin' : storedUid;
    const resolvedEmail = `${resolvedName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')}@theatretogether.app`;

    localStorage.setItem('theatretogether_user', resolvedName);
    localStorage.setItem('theatretogether_avatar', JSON.stringify(avatarConfig));

    if (isLoopbackTesting) {
      setIsLoopbackTesting(false);
      spatialVoice.setLoopbackTest(false);
    }

    await spatialVoice.getAudioContext().resume();
    if (!watchOnlyChecked) {
      playChimeSound();
      if (!spatialVoice.hasActiveMicrophone()) {
        spatialVoice
          .startMicrophone(audioSettings.selectedDeviceId || undefined, {
            thresholdDb: audioSettings.thresholdDb,
            inputMode: audioSettings.inputMode,
            inputGain: audioSettings.inputGain,
            echoCancellation: audioSettings.echoCancellation,
            noiseSuppression: audioSettings.noiseSuppression,
            autoGainControl: audioSettings.autoGainControl
          })
          .catch(() => {});
      }
    }

    onJoin({
      uid: resolvedUid,
      email: resolvedEmail,
      universityDomain: 'theatretogether.app',
      role: resolvedRole,
      username: resolvedName,
      color: avatarConfig.outfitColor,
      avatarConfig,
      audioSettings,
      joinWatchOnly: watchOnlyChecked
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c0e] text-[#f4f4f6] p-4 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-5xl min-h-[560px] bg-[#0c0c0e] border border-white/[0.08] rounded-[12px] overflow-hidden flex flex-col lg:flex-row">
        {/* ================================================================= */}
        {/* LEFT COLUMN (60% WIDTH): 3D AVATAR STAGE & HORIZONTAL PILLS       */}
        {/* ================================================================= */}
        <div className="w-full lg:w-[60%] flex flex-col justify-between bg-[#0c0c0e] border-b lg:border-b-0 lg:border-r border-white/[0.08] p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-[#8e8e93] tracking-tight">
                TheatreTogether
              </span>
              <h2 className="text-base font-semibold text-[#f4f4f6] tracking-tight">
                Avatar Studio
              </h2>
            </div>
            <span className="text-xs text-[#8e8e93]">Drag to rotate 360°</span>
          </div>

          {/* 3D Avatar Preview Stage */}
          <div className="flex-1 my-3 min-h-[280px] sm:min-h-[320px] rounded-[8px] overflow-hidden border border-white/[0.06] bg-[#0c0c0e]">
            <AvatarStudioPreview
              avatarConfig={avatarConfig}
              speakingLevel={speakingLevel}
              isSpeaking={isSpeaking}
            />
          </div>

          {/* Bottom Horizontal Category Selectors & Option Pills */}
          <div className="space-y-3">
            {/* 4 Category Tabs: Body, Outfit, Headwear, Accessory */}
            <div className="flex items-center gap-1 p-1 bg-[#141417] border border-white/[0.08] rounded-[8px]">
              {(
                [
                  { id: 'body', label: 'Body' },
                  { id: 'outfit', label: 'Outfit' },
                  { id: 'headwear', label: 'Headwear' },
                  { id: 'accessory', label: 'Accessory' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`flex-1 h-[32px] px-3 rounded-[6px] text-xs font-medium transition cursor-pointer ${
                    activeCategory === tab.id
                      ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                      : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Category Options */}
            <div className="min-h-[78px] flex flex-col justify-center space-y-2.5">
              {activeCategory === 'body' && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {ARCHETYPES.map((arch) => (
                      <button
                        key={arch.id}
                        type="button"
                        onClick={() =>
                          setAvatarConfig((prev) => ({ ...prev, archetype: arch.id }))
                        }
                        className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                          (avatarConfig.archetype || 'classic_minimal') === arch.id
                            ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                            : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                        }`}
                      >
                        {arch.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {SKIN_TONES.map((s) => (
                        <button
                          key={s.hex}
                          type="button"
                          onClick={() =>
                            setAvatarConfig((prev) => ({ ...prev, skinColor: s.hex }))
                          }
                          title={s.name}
                          className={`w-6 h-6 rounded-[6px] border transition cursor-pointer ${
                            avatarConfig.skinColor === s.hex
                              ? 'border-white scale-105'
                              : 'border-white/[0.12] opacity-75 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: s.hex }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      {(['none', 'short', 'spiky', 'long'] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() =>
                            setAvatarConfig((prev) => ({ ...prev, hairStyle: h }))
                          }
                          className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium capitalize border transition cursor-pointer ${
                            avatarConfig.hairStyle === h
                              ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                              : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                          }`}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {activeCategory === 'outfit' && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {OUTFIT_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          setAvatarConfig((prev) => ({ ...prev, outfitStyle: st.id }))
                        }
                        className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                          (avatarConfig.outfitStyle || 'casual_hoodie') === st.id
                            ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                            : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {OUTFIT_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() =>
                          setAvatarConfig((prev) => ({ ...prev, outfitColor: c.hex }))
                        }
                        title={c.name}
                        className={`w-6 h-6 rounded-[6px] border transition cursor-pointer ${
                          avatarConfig.outfitColor === c.hex
                            ? 'border-white scale-105'
                            : 'border-white/[0.12] opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </>
              )}

              {activeCategory === 'headwear' && (
                <div className="flex flex-wrap gap-1.5">
                  {HEADWEAR_OPTIONS.map((hw) => (
                    <button
                      key={hw.id}
                      type="button"
                      onClick={() =>
                        setAvatarConfig((prev) => ({ ...prev, headwear: hw.id }))
                      }
                      className={`h-[34px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                        avatarConfig.headwear === hw.id
                          ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                          : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                      }`}
                    >
                      {hw.label}
                    </button>
                  ))}
                </div>
              )}

              {activeCategory === 'accessory' && (
                <div className="flex flex-wrap gap-1.5">
                  {BACK_BLING_OPTIONS.map((bb) => (
                    <button
                      key={bb.id}
                      type="button"
                      onClick={() =>
                        setAvatarConfig((prev) => ({ ...prev, backBling: bb.id }))
                      }
                      className={`h-[34px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                        (avatarConfig.backBling || 'none') === bb.id
                          ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                          : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                      }`}
                    >
                      {bb.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* RIGHT COLUMN (40% WIDTH): FIXED PANEL #111114 MINIMALIST FORM     */}
        {/* ================================================================= */}
        <form
          onSubmit={handleJoinSubmit}
          className="w-full lg:w-[40%] bg-[#111114] p-6 sm:p-8 flex flex-col justify-between space-y-6"
        >
          <div className="space-y-5">
            <div>
              <h1 className="text-lg font-semibold text-[#f4f4f6] tracking-tight">
                Join Session
              </h1>
              <p className="text-xs text-[#8e8e93] mt-0.5">
                Configure your display name and voice input before entering.
              </p>
            </div>

            {/* 1. Username Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#8e8e93]">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setAuthError('');
                }}
                minLength={2}
                maxLength={24}
                required
                placeholder="Enter username..."
                className="w-full h-[36px] px-3 bg-[#141417] border border-white/[0.08] rounded-[8px] text-xs text-[#f4f4f6] placeholder-[#8e8e93] focus:outline-none focus:border-white/30"
              />
            </div>

            {/* 2. Microphone Row: Single Dropdown + Compact [Test Mic] Toggle + 4px Volume Line */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#8e8e93]">
                  Microphone
                </label>
                <button
                  type="button"
                  onClick={() => setShowAdvancedAudio(true)}
                  className="text-[11px] text-[#8e8e93] hover:text-[#f4f4f6] underline underline-offset-2 transition cursor-pointer"
                >
                  Advanced Audio
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  {availableDevices.length === 0 ? (
                    <button
                      type="button"
                      onClick={handleEnableMicrophone}
                      className="w-full h-[36px] px-3 bg-[#141417] border border-white/[0.08] rounded-[8px] text-xs text-[#f4f4f6] text-left truncate hover:border-white/20 transition cursor-pointer"
                    >
                      Enable Microphone...
                    </button>
                  ) : (
                    <>
                      <select
                        value={audioSettings.selectedDeviceId}
                        onChange={(e) => handleDeviceChange(e.target.value)}
                        className="w-full h-[36px] pl-3 pr-8 bg-[#141417] border border-white/[0.08] rounded-[8px] text-xs text-[#f4f4f6] focus:outline-none focus:border-white/30 appearance-none truncate cursor-pointer"
                      >
                        {availableDevices.map((d, index) => (
                          <option key={d.deviceId || index} value={d.deviceId}>
                            {d.label || `Microphone ${index + 1}`}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-[#8e8e93] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleToggleLoopback}
                  className={`h-[36px] px-3 rounded-[8px] text-xs font-medium border shrink-0 transition cursor-pointer ${
                    isLoopbackTesting
                      ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                      : 'bg-[#141417] text-[#f4f4f6] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  {isLoopbackTesting ? 'Stop Test' : 'Test Mic'}
                </button>
              </div>

              {/* Thin 4px Horizontal Volume Line right underneath */}
              <div className="w-full h-[4px] bg-[#141417] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#22c55e] transition-all duration-75"
                  style={{ width: `${meterPercent}%` }}
                />
              </div>

              {/* Minimalist Native Browser Noise Suppression & Echo Cancellation Toggle */}
              <div className="pt-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-xs text-[#f4f4f6] font-medium">
                    Native Noise Suppression
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleNoiseSuppression}
                  className={`h-[24px] px-2.5 rounded-[6px] text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                    audioSettings.noiseSuppression
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                  }`}
                  title="Toggle built-in browser noise suppression and acoustic echo cancellation"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      audioSettings.noiseSuppression ? 'bg-emerald-400' : 'bg-zinc-500'
                    }`}
                  />
                  <span>{audioSettings.noiseSuppression ? 'Enabled' : 'Disabled'}</span>
                </button>
              </div>
            </div>

            {authError && (
              <div className="p-2.5 rounded-[8px] bg-[#141417] border border-[#e50914]/50 text-[#f4f4f6] text-xs flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-[#e50914] shrink-0" />
                <span>{authError}</span>
              </div>
            )}
          </div>

          {/* 3. Primary Action Button & Subtle Watch-Only Mode Checkbox */}
          <div className="space-y-3 pt-4 border-t border-white/[0.08]">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={watchOnlyChecked}
                onChange={(e) => setWatchOnlyChecked(e.target.checked)}
                className="w-4 h-4 rounded-[4px] bg-[#141417] border border-white/[0.15] accent-[#e50914] cursor-pointer"
              />
              <span className="text-xs text-[#8e8e93] hover:text-[#f4f4f6] transition">
                Watch-Only Mode (auto-seat & full-screen video)
              </span>
            </label>

            <button
              type="submit"
              className="w-full h-[36px] px-4 rounded-[8px] bg-[#e50914] hover:bg-[#c80812] text-[#ffffff] text-xs font-semibold tracking-tight transition cursor-pointer"
            >
              Join Cinema
            </button>

            <div className="pt-1 text-center">
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  window.history.pushState(null, '', '/admin');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }}
                className="text-[11px] text-[#8e8e93] hover:text-[#f4f4f6] transition inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Yönetici Paneli (Admin Portal)</span>
              </a>
            </div>
          </div>
        </form>
      </div>

      {/* Advanced Audio Modal (Opened ONLY if 'Advanced Audio' is clicked) */}
      {showAdvancedAudio && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowAdvancedAudio(false)}
        >
          <div
            className="w-full max-w-lg bg-[#141417] border border-white/[0.08] rounded-[12px] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.08]">
              <span className="text-sm font-semibold text-[#f4f4f6]">
                Advanced Audio & Sensitivity
              </span>
              <button
                type="button"
                onClick={() => setShowAdvancedAudio(false)}
                className="h-[28px] px-2.5 rounded-[6px] bg-[#0c0c0e] border border-white/[0.08] text-xs text-[#8e8e93] hover:text-[#f4f4f6] cursor-pointer"
              >
                Done
              </button>
            </div>
            <AdvancedVoiceSettingsModal
              isOpen={true}
              onClose={() => setShowAdvancedAudio(false)}
              audioSettings={audioSettings}
              onUpdateSettings={(partial) =>
                setAudioSettings((prev) => ({ ...prev, ...partial }))
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};
