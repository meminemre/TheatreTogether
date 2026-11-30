import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, AlertCircle, Sparkles } from 'lucide-react';
import {
  AvatarConfig,
  AvatarPresetId,
  AvatarArchetype,
  AvatarHairStyle,
  AvatarHeadwear,
  AvatarEyewear,
  AvatarBackBling,
  AvatarFacialHair,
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

export interface IconicPresetItem {
  id: AvatarPresetId;
  label: string;
  sublabel: string;
  gender: 'male' | 'female';
  icon: string;
  previewColor: string;
  tag: string;
}

export const ICONIC_PRESETS: IconicPresetItem[] = [
  {
    id: 'gmod_citizen',
    label: 'Citizen 07',
    sublabel: 'Source Şehir Vatandaşı',
    gender: 'male',
    icon: '🧥',
    previewColor: '#3c5a77',
    tag: 'GMod İnsan'
  },
  {
    id: 'gmod_agent',
    label: 'Suit Agent',
    sublabel: 'G-Man Takım & Çanta',
    gender: 'male',
    icon: '💼',
    previewColor: '#1d283a',
    tag: 'GMod İnsan'
  },
  {
    id: 'gmod_rebel',
    label: 'Rebel Scout',
    sublabel: 'Deri Ceket & Direnişçi',
    gender: 'female',
    icon: '🦺',
    previewColor: '#5b3a28',
    tag: 'GMod İnsan'
  },
  {
    id: 'gmod_scientist',
    label: 'Lab Scientist',
    sublabel: 'Önlük, Kravat & Gözlük',
    gender: 'male',
    icon: '🥼',
    previewColor: '#eceff4',
    tag: 'GMod İnsan'
  },
  {
    id: 'blocky_builder',
    label: 'Blocky Builder',
    sublabel: 'Steve-Style Voxel',
    gender: 'male',
    icon: '⛏️',
    previewColor: '#00a8a8',
    tag: 'Classic Male'
  },
  {
    id: 'blocky_explorer',
    label: 'Blocky Explorer',
    sublabel: 'Alex-Style Braid',
    gender: 'female',
    icon: '🧭',
    previewColor: '#5c7339',
    tag: 'Classic Female'
  },
  {
    id: 'brick_classic',
    label: 'Brick Classic',
    sublabel: 'Retro Blox Noob',
    gender: 'male',
    icon: '🧱',
    previewColor: '#0055bf',
    tag: 'Retro Unisex'
  },
  {
    id: 'cyber_runner',
    label: 'Cyber Runner',
    sublabel: 'Trinity / Neon Coat',
    gender: 'female',
    icon: '⚡',
    previewColor: '#09090b',
    tag: 'Sci-Fi Female'
  },
  {
    id: 'star_plumber',
    label: 'Star Plumber',
    sublabel: 'Retro Arcade Overalls',
    gender: 'male',
    icon: '🍄',
    previewColor: '#dc2626',
    tag: 'Arcade Male'
  },
  {
    id: 'tomb_adventurer',
    label: 'Tomb Adventurer',
    sublabel: 'Classic Raider',
    gender: 'female',
    icon: '🏺',
    previewColor: '#0d9488',
    tag: 'Action Female'
  }
];

const ARCHETYPES: { id: AvatarArchetype; label: string }[] = [
  { id: 'street_hoodie', label: 'Street Hoodie' },
  { id: 'varsity_jacket', label: 'Varsity Jacket' },
  { id: 'cinema_suit', label: 'Cinema Suit' },
  { id: 'cozy_oversized', label: 'Cozy Oversized' },
  { id: 'techwear_vest', label: 'Techwear Vest' }
];

const HAIR_STYLE_OPTIONS: { id: AvatarHairStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'textured_quiff', label: 'Textured Quiff' },
  { id: 'soft_bob', label: 'Soft Bob' },
  { id: 'long_ponytail', label: 'Long Ponytail' },
  { id: 'wavy_curtains', label: 'Wavy Curtains' },
  { id: 'space_buns', label: 'Space Buns' },
  { id: 'curly_afro_puff', label: 'Curly Afro' },
  { id: 'messy_fringe', label: 'Messy Fringe' }
];

const HEADWEAR_OPTIONS: { id: AvatarHeadwear; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'baseball_cap', label: 'Baseball Cap' },
  { id: 'cozy_beanie', label: 'Cozy Beanie' },
  { id: 'forehead_3d_glasses', label: '3D Glasses (Forehead)' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'crown', label: 'Crown' }
];

const EYEWEAR_OPTIONS: { id: AvatarEyewear; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'retro_3d_glasses', label: 'Retro Red/Cyan 3D' },
  { id: 'wayfarer_sunglasses', label: 'Wayfarer Sunglasses' },
  { id: 'round_wire_glasses', label: 'Round Wire Glasses' },
  { id: 'cyber_visor', label: 'Cyber Visor' }
];

const BACK_BLING_OPTIONS: { id: AvatarBackBling; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'mini_backpack', label: 'Mini Backpack' },
  { id: 'popcorn_bucket_pack', label: 'Popcorn Bucket Pack' },
  { id: 'cape', label: 'Cape' },
  { id: 'guitar_case', label: 'Guitar Case' },
  { id: 'angel_cyber_wings', label: 'Angel/Cyber Wings' }
];

export const FACIAL_HAIR_OPTIONS: { id: AvatarFacialHair; label: string }[] = [
  { id: 'none', label: 'Yok' },
  { id: 'stubble', label: 'Kirli Sakal' },
  { id: 'mustache', label: 'Bıyık' },
  { id: 'goatee', label: 'Keçi Sakalı' },
  { id: 'full_beard', label: 'Tam Sakal' }
];

export const EYE_COLORS = [
  { name: 'Dark Brown', hex: '#4b3621' },
  { name: 'Hazel', hex: '#6b5335' },
  { name: 'Steel Blue', hex: '#3b6e8c' },
  { name: 'Forest Green', hex: '#4d7c52' },
  { name: 'Pale Teal', hex: '#4ea898' },
  { name: 'Slate Gray', hex: '#475569' }
];

const SKIN_TONES = [
  { name: 'Fair', hex: '#f4d6c4' },
  { name: 'Light Warm', hex: '#e8be9e' },
  { name: 'Olive Tan', hex: '#d8a47f' },
  { name: 'Warm Bronze', hex: '#b9815a' },
  { name: 'Rich Chestnut', hex: '#8c593b' },
  { name: 'Deep Umber', hex: '#543422' }
];

const HAIR_COLORS = [
  { name: 'Natural Black', hex: '#1b1817' },
  { name: 'Dark Brown', hex: '#2c1e16' },
  { name: 'Chestnut', hex: '#5c3d28' },
  { name: 'Dirty Blonde', hex: '#b88b4a' },
  { name: 'Auburn Red', hex: '#8f3d26' },
  { name: 'Silver Gray', hex: '#b8bec8' },
  { name: 'Cyber Cyan', hex: '#06b6d4' }
];

const OUTFIT_COLORS = [
  { name: 'Cinema Red', hex: '#e50914' },
  { name: 'Royal Blue', hex: '#2563eb' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Amber Gold', hex: '#f59e0b' },
  { name: 'Violet', hex: '#7c3aed' },
  { name: 'Rose Pink', hex: '#ec4899' },
  { name: 'Pure White', hex: '#f4f4f6' },
  { name: 'Onyx Black', hex: '#18181b' }
];

const ACCENT_COLORS = [
  { name: 'Crisp White', hex: '#f4f4f6' },
  { name: 'Cyber Cyan', hex: '#38bdf8' },
  { name: 'Gold Trim', hex: '#fbbf24' },
  { name: 'Neon Emerald', hex: '#34d399' },
  { name: 'Hot Rose', hex: '#fb7185' },
  { name: 'Onyx', hex: '#18181b' }
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({ onJoin }) => {
  const [activeCategory, setActiveCategory] = useState<
    'outfit' | 'hair' | 'headwear' | 'eyewear' | 'backbling'
  >('outfit');
  const [authError, setAuthError] = useState<string>('');
  const [watchOnlyChecked, setWatchOnlyChecked] = useState<boolean>(false);
  const [showAdvancedAudio, setShowAdvancedAudio] = useState<boolean>(false);

  const [username, setUsername] = useState(() => {
    const tabUser = sessionStorage.getItem('theatretogether_tab_user');
    if (tabUser) return tabUser;
    const generated = `Player_${Math.floor(100 + Math.random() * 900)}`;
    sessionStorage.setItem('theatretogether_tab_user', generated);
    return generated;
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

    let lastPct = 0;
    let lastGate = false;
    let lastLvl = 0;

    const timer = window.setInterval(() => {
      if (!spatialVoice.hasActiveMicrophone()) {
        if (lastPct !== 0 || lastGate !== false || lastLvl !== 0) {
          lastPct = 0;
          lastGate = false;
          lastLvl = 0;
          setMeterPercent(0);
          setIsSpeaking(false);
          setSpeakingLevel(0);
        }
        return;
      }

      const status = spatialVoice.sampleLocalDecibels();
      const pct =
        status.db <= -90
          ? 0
          : Math.round(Math.min(100, Math.max(0, ((status.db + 85) / 78) * 100)));
      const lvl = status.isGateOpen
        ? Math.round(Math.min(1, Math.max(0, (status.db + 75) / 55)) * 20) / 20
        : 0;

      if (Math.abs(pct - lastPct) >= 2) {
        lastPct = pct;
        setMeterPercent(pct);
      }
      if (status.isGateOpen !== lastGate) {
        lastGate = status.isGateOpen;
        setIsSpeaking(status.isGateOpen);
      }
      if (Math.abs(lvl - lastLvl) >= 0.05) {
        lastLvl = lvl;
        setSpeakingLevel(lvl);
      }
    }, 90);

    return () => {
      window.clearInterval(timer);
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

    let tabUid = sessionStorage.getItem('theatretogether_tab_uid');
    if (!tabUid) {
      tabUid = `user_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36).slice(-4)}`;
      sessionStorage.setItem('theatretogether_tab_uid', tabUid);
    }
    const resolvedUid = tabUid;
    const resolvedEmail = `${resolvedName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')}@theatretogether.app`;

    sessionStorage.setItem('theatretogether_tab_user', resolvedName);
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

          {/* Mode Selector & Bottom Avatar Customizer */}
          <div className="space-y-3">
            {/* Top Mode Selector: Custom Avatar vs Iconic Presets */}
            <div className="flex items-center gap-1.5 p-1 bg-[#141417] border border-white/[0.08] rounded-[8px]">
              <button
                type="button"
                onClick={() => {
                  setAvatarConfig((prev) => ({
                    ...prev,
                    characterType: 'custom',
                    presetId: undefined,
                    archetype: [
                      'gmod_citizen',
                      'gmod_agent',
                      'gmod_rebel',
                      'gmod_scientist',
                      'blocky_builder',
                      'blocky_explorer',
                      'brick_classic',
                      'cyber_runner',
                      'star_plumber',
                      'tomb_adventurer'
                    ].includes(prev.archetype as any)
                      ? 'street_hoodie'
                      : prev.archetype
                  }));
                }}
                className={`flex-1 h-[32px] px-2 rounded-[6px] text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  avatarConfig.characterType !== 'preset'
                    ? 'bg-[#f4f4f6] text-[#0c0c0e] shadow-sm'
                    : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Custom Avatar
              </button>
              <button
                type="button"
                onClick={() => {
                  const defaultPreset = avatarConfig.presetId || 'gmod_citizen';
                  const found =
                    ICONIC_PRESETS.find((p) => p.id === defaultPreset) || ICONIC_PRESETS[0];
                  setAvatarConfig((prev) => ({
                    ...prev,
                    characterType: 'preset',
                    presetId: found.id,
                    archetype: found.id as any,
                    gender: found.gender
                  }));
                }}
                className={`flex-1 h-[32px] px-2 rounded-[6px] text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  avatarConfig.characterType === 'preset'
                    ? 'bg-[#f4f4f6] text-[#0c0c0e] shadow-sm'
                    : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                }`}
              >
                <span>⭐</span>
                GMod & Iconic
              </button>
            </div>

            {avatarConfig.characterType === 'preset' ? (
              <div className="space-y-2.5">
                {/* 10 GMod & Iconic Preset Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[186px] overflow-y-auto pr-1">
                  {ICONIC_PRESETS.map((preset) => {
                    const isSelected =
                      (avatarConfig.presetId || 'gmod_citizen') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setAvatarConfig((prev) => ({
                            ...prev,
                            characterType: 'preset',
                            presetId: preset.id,
                            archetype: preset.id as any,
                            gender: preset.gender
                          }));
                        }}
                        className={`p-2.5 rounded-[8px] border text-left transition cursor-pointer flex flex-col justify-between min-h-[76px] ${
                          isSelected
                            ? 'bg-[#1e1e24] border-white text-[#f4f4f6] ring-1 ring-white/50'
                            : 'bg-[#141417] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6] hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-base">{preset.icon}</span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              preset.gender === 'female'
                                ? 'bg-pink-500/15 text-pink-300 border border-pink-500/30'
                                : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                            }`}
                          >
                            {preset.gender === 'female' ? '♀ Female' : '♂ Male'}
                          </span>
                        </div>
                        <div className="mt-1">
                          <span className="text-xs font-semibold text-[#f4f4f6] block leading-tight">
                            {preset.label}
                          </span>
                          <span className="text-[10px] text-[#8e8e93] block truncate">
                            {preset.sublabel}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Locked Customization Banner */}
                <div className="p-2.5 bg-[#18181b] border border-amber-500/30 rounded-[8px] flex items-center gap-2.5">
                  <span className="text-base">🔒</span>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-amber-300 block">
                      Iconic Preset — Customization Locked
                    </span>
                    <span className="text-[11px] text-[#8e8e93] block truncate">
                      This legendary character model uses optimized classic geometry and locked signature colors.
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Gender / Body Style Selector */}
                <div className="flex items-center justify-between p-2 rounded-[8px] bg-[#141417] border border-white/[0.06]">
                  <span className="text-xs font-medium text-[#8e8e93]">
                    Gender / Body Style:
                  </span>
                  <div className="flex items-center gap-1 bg-[#0c0c0e] p-0.5 rounded-[6px] border border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() =>
                        setAvatarConfig((prev) => ({ ...prev, gender: 'male' }))
                      }
                      className={`h-[26px] px-3 rounded-[5px] text-xs font-semibold transition cursor-pointer ${
                        (avatarConfig.gender || 'male') === 'male'
                          ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                          : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                      }`}
                    >
                      ♂ Male
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAvatarConfig((prev) => ({ ...prev, gender: 'female' }))
                      }
                      className={`h-[26px] px-3 rounded-[5px] text-xs font-semibold transition cursor-pointer ${
                        avatarConfig.gender === 'female'
                          ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                          : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                      }`}
                    >
                      ♀ Female
                    </button>
                  </div>
                </div>

                {/* 5 Category Tabs: Outfit, Hair & Skin, Headwear, Eyewear, Back Bling */}
                <div className="flex items-center gap-1 p-1 bg-[#141417] border border-white/[0.08] rounded-[8px]">
                  {(
                    [
                      { id: 'outfit', label: 'Outfit' },
                      { id: 'hair', label: 'Hair & Face' },
                      { id: 'headwear', label: 'Headwear' },
                      { id: 'eyewear', label: 'Eyewear' },
                      { id: 'backbling', label: 'Back Bling' }
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveCategory(tab.id)}
                      className={`flex-1 h-[32px] px-2 rounded-[6px] text-xs font-medium transition cursor-pointer ${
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
                <div className="min-h-[86px] flex flex-col justify-center space-y-2.5">
                  {activeCategory === 'outfit' && (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {ARCHETYPES.map((arch) => (
                          <button
                            key={arch.id}
                            type="button"
                            onClick={() =>
                              setAvatarConfig((prev) => ({ ...prev, archetype: arch.id }))
                            }
                            className={`h-[30px] px-2.5 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                              (avatarConfig.archetype || 'street_hoodie') === arch.id
                                ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                                : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                            }`}
                          >
                            {arch.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#8e8e93] mr-0.5">Primary:</span>
                          {OUTFIT_COLORS.map((c) => (
                            <button
                              key={c.hex}
                              type="button"
                              onClick={() =>
                                setAvatarConfig((prev) => ({ ...prev, outfitColor: c.hex }))
                              }
                              title={c.name}
                              className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                avatarConfig.outfitColor === c.hex
                                  ? 'border-white scale-110'
                                  : 'border-white/[0.12] opacity-75 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: c.hex }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#8e8e93] mr-0.5">Accent:</span>
                          {ACCENT_COLORS.map((c) => (
                            <button
                              key={c.hex}
                              type="button"
                              onClick={() =>
                                setAvatarConfig((prev) => ({
                                  ...prev,
                                  accentColor: c.hex,
                                  outfitStyle: c.hex
                                }))
                              }
                              title={c.name}
                              className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                (avatarConfig.accentColor || '#f4f4f6') === c.hex
                                  ? 'border-white scale-110'
                                  : 'border-white/[0.12] opacity-75 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: c.hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {activeCategory === 'hair' && (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {HAIR_STYLE_OPTIONS.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() =>
                              setAvatarConfig((prev) => ({ ...prev, hairStyle: h.id }))
                            }
                            className={`h-[30px] px-2.5 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                              avatarConfig.hairStyle === h.id
                                ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                                : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                            }`}
                          >
                            {h.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#8e8e93] mr-0.5">Skin:</span>
                          {SKIN_TONES.map((s) => (
                            <button
                              key={s.hex}
                              type="button"
                              onClick={() =>
                                setAvatarConfig((prev) => ({
                                  ...prev,
                                  skinTone: s.hex,
                                  skinColor: s.hex
                                }))
                              }
                              title={s.name}
                              className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                (avatarConfig.skinTone || avatarConfig.skinColor) === s.hex
                                  ? 'border-white scale-110'
                                  : 'border-white/[0.12] opacity-75 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: s.hex }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#8e8e93] mr-0.5">Hair:</span>
                          {HAIR_COLORS.map((hc) => (
                            <button
                              key={hc.hex}
                              type="button"
                              onClick={() =>
                                setAvatarConfig((prev) => ({ ...prev, hairColor: hc.hex }))
                              }
                              title={hc.name}
                              className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                avatarConfig.hairColor === hc.hex
                                  ? 'border-white scale-110'
                                  : 'border-white/[0.12] opacity-75 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: hc.hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#8e8e93] mr-0.5">Göz:</span>
                          {EYE_COLORS.map((ec) => (
                            <button
                              key={ec.hex}
                              type="button"
                              onClick={() =>
                                setAvatarConfig((prev) => ({ ...prev, eyeColor: ec.hex }))
                              }
                              title={ec.name}
                              className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                (avatarConfig.eyeColor || '#3b6e8c') === ec.hex
                                  ? 'border-white scale-110'
                                  : 'border-white/[0.12] opacity-75 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: ec.hex }}
                            />
                          ))}
                        </div>
                        {avatarConfig.gender !== 'female' && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[11px] text-[#8e8e93] mr-0.5">Sakal:</span>
                            {FACIAL_HAIR_OPTIONS.map((fh) => (
                              <button
                                key={fh.id}
                                type="button"
                                onClick={() =>
                                  setAvatarConfig((prev) => ({ ...prev, facialHair: fh.id }))
                                }
                                className={`h-[24px] px-2 rounded-[5px] text-[11px] font-medium border transition cursor-pointer ${
                                  (avatarConfig.facialHair || 'none') === fh.id
                                    ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                                    : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                                }`}
                              >
                                {fh.label}
                              </button>
                            ))}
                          </div>
                        )}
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

                  {activeCategory === 'eyewear' && (
                    <div className="flex flex-wrap gap-1.5">
                      {EYEWEAR_OPTIONS.map((ew) => (
                        <button
                          key={ew.id}
                          type="button"
                          onClick={() =>
                            setAvatarConfig((prev) => ({
                              ...prev,
                              eyewear: ew.id,
                              expression: ew.id
                            }))
                          }
                          className={`h-[34px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                            (avatarConfig.eyewear || 'none') === ew.id
                              ? 'bg-[#f4f4f6] text-[#0c0c0e] border-[#f4f4f6]'
                              : 'bg-[#141417] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
                          }`}
                        >
                          {ew.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeCategory === 'backbling' && (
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
            )}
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
