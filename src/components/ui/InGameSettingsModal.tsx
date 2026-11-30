import React, { useState } from 'react';
import { X, Check, Volume2, VolumeX, Tv, ShieldCheck, Sparkles } from 'lucide-react';
import {
  AvatarConfig,
  AvatarArchetype,
  AvatarHairStyle,
  AvatarHeadwear,
  AvatarEyewear,
  AvatarBackBling,
  AudioSettings,
  DEFAULT_AVATAR_CONFIG
} from '../../types/cinema';
import { AvatarStudioPreview } from '../3d/AvatarStudioPreview';
import { AdvancedVoiceSettingsModal } from './AdvancedVoiceSettingsModal';
import { spatialVoice } from '../../audio/spatialVoiceEngine';
import { setMasterAudioVolume } from '../../audio/soundEffects';
import { ICONIC_PRESETS, FACIAL_HAIR_OPTIONS, EYE_COLORS } from './OnboardingWizard';

interface InGameSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  uid?: string;
  username?: string;
  avatarConfig: AvatarConfig;
  onUpdateAvatar: (config: AvatarConfig, newUsername?: string) => void;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (settings: Partial<AudioSettings>) => void;
  speakingLevel?: number;
  isSpeaking?: boolean;
}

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

export const InGameSettingsModal: React.FC<InGameSettingsModalProps> = ({
  isOpen,
  onClose,
  username = '',
  avatarConfig,
  onUpdateAvatar,
  audioSettings,
  onUpdateAudioSettings,
  speakingLevel = 0,
  isSpeaking = false
}) => {
  const [activeTab, setActiveTab] = useState<'avatar' | 'audio'>('avatar');
  const [activeCategory, setActiveCategory] = useState<
    'outfit' | 'hair' | 'headwear' | 'eyewear' | 'backbling'
  >('outfit');
  const [localAvatar, setLocalAvatar] = useState<AvatarConfig>({
    ...DEFAULT_AVATAR_CONFIG,
    ...avatarConfig
  });
  const [localUsername, setLocalUsername] = useState<string>(username);

  React.useEffect(() => {
    setLocalUsername(username);
    setLocalAvatar({ ...DEFAULT_AVATAR_CONFIG, ...avatarConfig });
  }, [username, avatarConfig, isOpen]);

  if (!isOpen) return null;

  const masterVolume = audioSettings.masterVolume ?? 1.0;
  const videoVolume = audioSettings.videoVolume ?? 0.85;
  const antiTrollProtection = audioSettings.antiTrollProtection ?? true;

  const handleMasterVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    spatialVoice.setMasterVolume(clamped);
    setMasterAudioVolume(clamped);
    onUpdateAudioSettings({ masterVolume: clamped });
  };

  const handleVideoVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    onUpdateAudioSettings({ videoVolume: clamped });
  };

  const handleToggleAntiTroll = (enabled: boolean) => {
    spatialVoice.setAntiTrollProtection(enabled);
    onUpdateAudioSettings({ antiTrollProtection: enabled });
  };

  const handleApplyAvatar = () => {
    const cleanName = localUsername.trim().slice(0, 24);
    onUpdateAvatar(localAvatar, cleanName.length >= 2 ? cleanName : undefined);
    if (cleanName.length >= 2) {
      localStorage.setItem('theatretogether_user', cleanName);
    }
    localStorage.setItem('theatretogether_avatar', JSON.stringify(localAvatar));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-[#0c0c0e] border border-white/[0.08] rounded-[12px] text-[#f4f4f6] overflow-hidden p-5 sm:p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold text-[#f4f4f6] tracking-tight">
              Settings
            </h2>
            <div className="flex items-center gap-1 p-1 bg-[#141417] rounded-[8px] border border-white/[0.08]">
              <button
                onClick={() => setActiveTab('avatar')}
                className={`h-[30px] px-3 rounded-[6px] text-xs font-medium transition cursor-pointer ${
                  activeTab === 'avatar'
                    ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                    : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                }`}
              >
                Avatar & Profile
              </button>
              <button
                onClick={() => setActiveTab('audio')}
                className={`h-[30px] px-3 rounded-[6px] text-xs font-medium transition cursor-pointer ${
                  activeTab === 'audio'
                    ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                    : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                }`}
              >
                Audio & Sensitivity
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-[32px] w-[32px] flex items-center justify-center rounded-[8px] text-[#8e8e93] hover:text-[#f4f4f6] hover:bg-[#141417] transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Volume & Anti-Troll Loudness Protection Controls */}
        <div className="mb-5 p-3.5 rounded-[8px] bg-[#141417] border border-white/[0.08] space-y-3.5">
          {/* 1. Master Volume Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMasterVolumeChange(masterVolume > 0 ? 0 : 1.0)}
                  className="text-[#f4f4f6] hover:text-[#e50914] transition cursor-pointer"
                  title={masterVolume > 0 ? 'Mute Master Audio' : 'Unmute Master Audio'}
                >
                  {masterVolume <= 0.001 ? (
                    <VolumeX className="w-4 h-4 text-[#e50914]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#10b981]" />
                  )}
                </button>
                <span className="font-semibold text-[#f4f4f6]">
                  Genel Ses (Master Volume — Tüm Salon & Sesli Sohbet)
                </span>
              </div>
              <span className="font-mono font-semibold text-[#f4f4f6]">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={masterVolume}
              onChange={(e) => handleMasterVolumeChange(Number(e.target.value))}
              className="w-full h-2 bg-[#0c0c0e] rounded-lg appearance-none cursor-pointer accent-[#e50914] focus:outline-none"
            />
          </div>

          {/* 2. Dedicated Main Video Volume Slider */}
          <div className="space-y-1.5 pt-2.5 border-t border-white/[0.06]">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleVideoVolumeChange(videoVolume > 0 ? 0 : 0.85)}
                  className="text-[#f4f4f6] hover:text-[#e50914] transition cursor-pointer"
                  title={videoVolume > 0 ? 'Videoyu Sessize Al' : 'Video Sesini Aç'}
                >
                  {videoVolume <= 0.001 ? (
                    <VolumeX className="w-4 h-4 text-[#e50914]" />
                  ) : (
                    <Tv className="w-4 h-4 text-[#10b981]" />
                  )}
                </button>
                <span className="font-semibold text-[#f4f4f6]">
                  Ana Video Sesi (Main Video Volume — Yalnızca Senin İçin)
                </span>
              </div>
              <span className="font-mono font-semibold text-[#f4f4f6]">
                {Math.round(videoVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={videoVolume}
              onChange={(e) => handleVideoVolumeChange(Number(e.target.value))}
              className="w-full h-2 bg-[#0c0c0e] rounded-lg appearance-none cursor-pointer accent-[#e50914] focus:outline-none"
            />
          </div>

          {/* 3. Anti-Troll / Loudness Limiter Protection Toggle */}
          <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  antiTrollProtection ? 'text-[#10b981]' : 'text-[#8e8e93]'
                }`}
              />
              <div>
                <span className="text-xs font-semibold text-[#f4f4f6] block">
                  Aşırı Ses & Troll Koruması (Anti-Earrape Limiter)
                </span>
                <span className="text-[11px] text-[#8e8e93] block">
                  Aşırı yüksek sesli videoları ve mikrofona bağıran/troll yapan kişilerin ses patlamalarını otomatik bastırır.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleToggleAntiTroll(!antiTrollProtection)}
              className={`h-[28px] px-3 rounded-[6px] text-xs font-semibold border shrink-0 transition cursor-pointer ${
                antiTrollProtection
                  ? 'bg-[#10b981]/20 text-[#10b981] border-[#10b981]/40'
                  : 'bg-[#0c0c0e] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
              }`}
            >
              {antiTrollProtection ? 'Aktif' : 'Kapalı'}
            </button>
          </div>

          {/* 4. Native Browser Noise Suppression & Echo Cancellation Toggle */}
          <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  audioSettings.noiseSuppression ? 'text-emerald-400' : 'text-[#8e8e93]'
                }`}
              />
              <div>
                <span className="text-xs font-semibold text-[#f4f4f6] block">
                  Tarayıcı Gürültü Engelleme (Native Noise Suppression)
                </span>
                <span className="text-[11px] text-[#8e8e93] block">
                  Klavye tıkırtılarını, fan uğultusunu ve arka plan gürültüsünü filtreler.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !audioSettings.noiseSuppression;
                spatialVoice.setHardwareProcessing({
                  noiseSuppression: next,
                  echoCancellation: next,
                  autoGainControl: true
                });
                onUpdateAudioSettings({
                  noiseSuppression: next,
                  echoCancellation: next
                });
              }}
              className={`h-[28px] px-3 rounded-[6px] text-xs font-semibold border shrink-0 transition cursor-pointer flex items-center gap-1.5 ${
                audioSettings.noiseSuppression
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                  : 'bg-[#0c0c0e] text-[#8e8e93] border-white/[0.08] hover:text-[#f4f4f6]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  audioSettings.noiseSuppression ? 'bg-emerald-400' : 'bg-zinc-500'
                }`}
              />
              {audioSettings.noiseSuppression ? 'Aktif' : 'Kapalı'}
            </button>
          </div>
        </div>

        {/* Tab 1: Live Avatar & Username Customizer */}
        {activeTab === 'avatar' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-7 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#8e8e93] mb-1.5">
                  Display Username
                </label>
                <input
                  type="text"
                  value={localUsername}
                  onChange={(e) => setLocalUsername(e.target.value)}
                  minLength={2}
                  maxLength={24}
                  placeholder="Enter username..."
                  className="w-full h-[36px] px-3 bg-[#141417] border border-white/[0.08] rounded-[8px] text-[#f4f4f6] text-xs focus:outline-none focus:border-white/30"
                />
              </div>

              {/* Mode Selector: Custom Avatar vs Iconic Presets */}
              <div className="flex items-center gap-1.5 p-1 bg-[#141417] border border-white/[0.08] rounded-[8px]">
                <button
                  type="button"
                  onClick={() => {
                    setLocalAvatar((prev) => ({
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
                  className={`flex-1 h-[30px] px-2 rounded-[6px] text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    localAvatar.characterType !== 'preset'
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
                    const defaultPreset = localAvatar.presetId || 'gmod_citizen';
                    const found =
                      ICONIC_PRESETS.find((p) => p.id === defaultPreset) || ICONIC_PRESETS[0];
                    setLocalAvatar((prev) => ({
                      ...prev,
                      characterType: 'preset',
                      presetId: found.id,
                      archetype: found.id as any,
                      gender: found.gender
                    }));
                  }}
                  className={`flex-1 h-[30px] px-2 rounded-[6px] text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    localAvatar.characterType === 'preset'
                      ? 'bg-[#f4f4f6] text-[#0c0c0e] shadow-sm'
                      : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  <span>⭐</span>
                  GMod & Iconic
                </button>
              </div>

              {localAvatar.characterType === 'preset' ? (
                <div className="space-y-2.5">
                  {/* 10 GMod & Iconic Preset Cards Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[190px] overflow-y-auto pr-1">
                    {ICONIC_PRESETS.map((preset) => {
                      const isSelected =
                        (localAvatar.presetId || 'gmod_citizen') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setLocalAvatar((prev) => ({
                              ...prev,
                              characterType: 'preset',
                              presetId: preset.id,
                              archetype: preset.id as any,
                              gender: preset.gender
                            }));
                          }}
                          className={`p-2.5 rounded-[8px] border text-left transition cursor-pointer flex flex-col justify-between min-h-[74px] ${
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
                          setLocalAvatar((prev) => ({ ...prev, gender: 'male' }))
                        }
                        className={`h-[26px] px-3 rounded-[5px] text-xs font-semibold transition cursor-pointer ${
                          (localAvatar.gender || 'male') === 'male'
                            ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                            : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                        }`}
                      >
                        ♂ Male
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLocalAvatar((prev) => ({ ...prev, gender: 'female' }))
                        }
                        className={`h-[26px] px-3 rounded-[5px] text-xs font-semibold transition cursor-pointer ${
                          localAvatar.gender === 'female'
                            ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                            : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                        }`}
                      >
                        ♀ Female
                      </button>
                    </div>
                  </div>

                  {/* Category Selector */}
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
                        className={`flex-1 h-[30px] px-2 rounded-[6px] text-xs font-medium transition cursor-pointer ${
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
                  <div className="min-h-[120px] space-y-3">
                    {activeCategory === 'outfit' && (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {ARCHETYPES.map((arch) => (
                            <button
                              key={arch.id}
                              type="button"
                              onClick={() =>
                                setLocalAvatar((prev) => ({ ...prev, archetype: arch.id }))
                              }
                              className={`h-[30px] px-2.5 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                                (localAvatar.archetype || 'street_hoodie') === arch.id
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
                                  setLocalAvatar((prev) => ({ ...prev, outfitColor: c.hex }))
                                }
                                title={c.name}
                                className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                  localAvatar.outfitColor === c.hex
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
                                  setLocalAvatar((prev) => ({
                                    ...prev,
                                    accentColor: c.hex,
                                    outfitStyle: c.hex
                                  }))
                                }
                                title={c.name}
                                className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                  (localAvatar.accentColor || '#f4f4f6') === c.hex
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
                                setLocalAvatar((prev) => ({ ...prev, hairStyle: h.id }))
                              }
                              className={`h-[30px] px-2.5 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                                localAvatar.hairStyle === h.id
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
                                  setLocalAvatar((prev) => ({
                                    ...prev,
                                    skinTone: s.hex,
                                    skinColor: s.hex
                                  }))
                                }
                                title={s.name}
                                className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                  (localAvatar.skinTone || localAvatar.skinColor) === s.hex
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
                                  setLocalAvatar((prev) => ({ ...prev, hairColor: hc.hex }))
                                }
                                title={hc.name}
                                className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                  localAvatar.hairColor === hc.hex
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
                                  setLocalAvatar((prev) => ({ ...prev, eyeColor: ec.hex }))
                                }
                                title={ec.name}
                                className={`w-5 h-5 rounded-[5px] border transition cursor-pointer ${
                                  (localAvatar.eyeColor || '#3b6e8c') === ec.hex
                                    ? 'border-white scale-110'
                                    : 'border-white/[0.12] opacity-75 hover:opacity-100'
                                }`}
                                style={{ backgroundColor: ec.hex }}
                              />
                            ))}
                          </div>
                          {localAvatar.gender !== 'female' && (
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[11px] text-[#8e8e93] mr-0.5">Sakal:</span>
                              {FACIAL_HAIR_OPTIONS.map((fh) => (
                                <button
                                  key={fh.id}
                                  type="button"
                                  onClick={() =>
                                    setLocalAvatar((prev) => ({ ...prev, facialHair: fh.id }))
                                  }
                                  className={`h-[24px] px-2 rounded-[5px] text-[11px] font-medium border transition cursor-pointer ${
                                    (localAvatar.facialHair || 'none') === fh.id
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
                              setLocalAvatar((prev) => ({ ...prev, headwear: hw.id }))
                            }
                            className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                              localAvatar.headwear === hw.id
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
                              setLocalAvatar((prev) => ({
                                ...prev,
                                eyewear: ew.id,
                                expression: ew.id
                              }))
                            }
                            className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                              (localAvatar.eyewear || 'none') === ew.id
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
                              setLocalAvatar((prev) => ({ ...prev, backBling: bb.id }))
                            }
                            className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                              (localAvatar.backBling || 'none') === bb.id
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

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleApplyAvatar}
                  className="w-full h-[36px] px-4 rounded-[8px] font-semibold text-xs text-white bg-[#e50914] hover:bg-[#c80812] transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Changes</span>
                </button>
              </div>
            </div>

            <div className="md:col-span-5 h-72 md:h-[340px] rounded-[8px] overflow-hidden border border-white/[0.08] bg-[#0c0c0e]">
              <AvatarStudioPreview
                avatarConfig={localAvatar}
                speakingLevel={speakingLevel}
                isSpeaking={isSpeaking}
              />
            </div>
          </div>
        )}

        {/* Tab 2: Audio Settings */}
        {activeTab === 'audio' && (
          <div className="space-y-4">
            <AdvancedVoiceSettingsModal
              isOpen={true}
              onClose={onClose}
              audioSettings={audioSettings}
              onUpdateSettings={onUpdateAudioSettings}
            />
          </div>
        )}
      </div>
    </div>
  );
};
