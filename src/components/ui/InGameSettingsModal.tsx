import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import {
  AvatarConfig,
  AvatarArchetype,
  AvatarOutfitStyle,
  AvatarHeadwear,
  AvatarBackBling,
  AudioSettings,
  DEFAULT_AVATAR_CONFIG
} from '../../types/cinema';
import { AvatarStudioPreview } from '../3d/AvatarStudioPreview';
import { AdvancedVoiceSettingsModal } from './AdvancedVoiceSettingsModal';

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
    'body' | 'outfit' | 'headwear' | 'accessory'
  >('body');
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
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

              {/* Category Selector */}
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
                    className={`flex-1 h-[30px] px-2.5 rounded-[6px] text-xs font-medium transition cursor-pointer ${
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
                {activeCategory === 'body' && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {ARCHETYPES.map((arch) => (
                        <button
                          key={arch.id}
                          type="button"
                          onClick={() =>
                            setLocalAvatar((prev) => ({ ...prev, archetype: arch.id }))
                          }
                          className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                            (localAvatar.archetype || 'classic_minimal') === arch.id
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
                              setLocalAvatar((prev) => ({ ...prev, skinColor: s.hex }))
                            }
                            title={s.name}
                            className={`w-6 h-6 rounded-[6px] border transition cursor-pointer ${
                              localAvatar.skinColor === s.hex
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
                              setLocalAvatar((prev) => ({ ...prev, hairStyle: h }))
                            }
                            className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium capitalize border transition cursor-pointer ${
                              localAvatar.hairStyle === h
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
                            setLocalAvatar((prev) => ({ ...prev, outfitStyle: st.id }))
                          }
                          className={`h-[32px] px-3 rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                            (localAvatar.outfitStyle || 'casual_hoodie') === st.id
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
                            setLocalAvatar((prev) => ({ ...prev, outfitColor: c.hex }))
                          }
                          title={c.name}
                          className={`w-6 h-6 rounded-[6px] border transition cursor-pointer ${
                            localAvatar.outfitColor === c.hex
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

                {activeCategory === 'accessory' && (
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

            <div className="md:col-span-5 h-72 rounded-[8px] overflow-hidden border border-white/[0.08] bg-[#0c0c0e]">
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
