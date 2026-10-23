import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Volume2,
  Mic,
  Headphones,
  Sliders,
  Check,
  ShieldCheck,
  Sparkles,
  Zap
} from 'lucide-react';
import { spatialVoice } from '../../audio/spatialVoiceEngine';
import { setMasterAudioVolume } from '../../audio/soundEffects';
import { AudioSettings } from '../../types/cinema';

interface AdvancedVoiceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  audioSettings: AudioSettings;
  onUpdateSettings: (settings: Partial<AudioSettings>) => void;
}

export const AdvancedVoiceSettingsModal: React.FC<AdvancedVoiceSettingsModalProps> = ({
  isOpen,
  onClose,
  audioSettings,
  onUpdateSettings
}) => {
  const [currentDb, setCurrentDb] = useState<number>(-100);
  const [isGateOpen, setIsGateOpen] = useState<boolean>(false);
  const [isLoopbackTesting, setIsLoopbackTesting] = useState<boolean>(spatialVoice.isLoopbackTesting);
  const rafRef = useRef<number | null>(null);

  // 60FPS Live meter sampling from Web Audio Analyser
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const sampleLoop = () => {
      if (!isMounted) return;
      const status = spatialVoice.sampleLocalDecibels();
      setCurrentDb(status.db);
      setIsGateOpen(status.isGateOpen);
      rafRef.current = requestAnimationFrame(sampleLoop);
    };

    rafRef.current = requestAnimationFrame(sampleLoop);

    return () => {
      isMounted = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isOpen]);

  // Sync loopback state
  useEffect(() => {
    setIsLoopbackTesting(spatialVoice.isLoopbackTesting);
  }, [isOpen]);

  // Handle Escape key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Percentage on a -100 dB to 0 dB scale
  const currentDbPercent = Math.max(0, Math.min(100, (currentDb + 100)));
  const thresholdPercent = Math.max(0, Math.min(100, (audioSettings.thresholdDb + 100)));

  const handleThresholdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    spatialVoice.setThresholdDb(val);
    onUpdateSettings({ thresholdDb: val });
  };

  const handleGainChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    spatialVoice.setInputGain(val);
    onUpdateSettings({ inputGain: val });
  };

  const masterVolume = audioSettings.masterVolume ?? 1.0;

  const handleMasterVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Math.max(0, Math.min(1, Number(e.target.value)));
    spatialVoice.setMasterVolume(val);
    setMasterAudioVolume(val);
    onUpdateSettings({ masterVolume: val });
  };

  const handleLoopbackToggle = () => {
    const next = !isLoopbackTesting;
    setIsLoopbackTesting(next);
    spatialVoice.setLoopbackTest(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl text-white overflow-hidden p-6 sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white tracking-tight">
                Advanced Voice & Noise Gate
              </h2>
              <p className="text-xs text-slate-400">
                Discord-style live sensitivity calibration & acoustic processing
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-6">
          {/* ========================================================= */}
          {/* 0. MASTER VOLUME SLIDER (THEATRE AUDIO & VIDEO PLAYBACK)  */}
          {/* ========================================================= */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Headphones className="w-4 h-4 text-rose-400" />
                Master Volume (Theatre Audio & Video Playback)
              </span>
              <span className="font-mono text-rose-400 font-bold">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Controls the master gain node for 3D spatial voice, theatre acoustics, and cinema video playback.
            </p>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={masterVolume}
              onChange={handleMasterVolumeChange}
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-rose-500 focus:outline-none"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>0% (Muted)</span>
              <span>50%</span>
              <span>100% (Max Volume)</span>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 1. DISCORD-STYLE LIVE DECIBEL METER & THRESHOLD SLIDER     */}
          {/* ========================================================= */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-emerald-400" />
                Input Sensitivity (Noise Gate)
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-slate-400 text-[11px]">
                  Current: <strong className={isGateOpen ? 'text-emerald-400' : 'text-slate-400'}>{currentDb.toFixed(1)} dB</strong>
                </span>
                <span className="text-slate-600">|</span>
                <span className="font-mono text-[11px] text-amber-300">
                  Threshold: <strong>{audioSettings.thresholdDb} dB</strong>
                </span>
              </div>
            </div>

            {/* Visual Gate Status Label */}
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">
                Determines when your mic transmits audio over WebRTC
              </span>
              <span
                className={`font-semibold px-2 py-0.5 rounded text-[10px] tracking-wide uppercase transition-colors ${
                  isGateOpen
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {isGateOpen ? 'Gate Open (Transmitting)' : 'Gate Closed (Muted)'}
              </span>
            </div>

            {/* Live Discord-Style Horizontal dB Meter Bar with Integrated Slider */}
            <div className="relative pt-2 pb-1">
              {/* Background Meter Track */}
              <div className="relative h-5 w-full bg-slate-900 rounded-lg overflow-hidden border border-slate-800">
                {/* Live Audio Level Fill */}
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${currentDbPercent}%`,
                    backgroundColor: isGateOpen ? '#22c55e' : '#475569',
                    boxShadow: isGateOpen ? '0 0 14px rgba(34, 197, 94, 0.6)' : 'none'
                  }}
                />

                {/* Subdued dB Tick Marks (-100, -80, -60, -40, -20, 0) */}
                <div className="absolute inset-0 flex justify-between px-2 items-center pointer-events-none opacity-25">
                  <span className="text-[9px] font-mono text-white">-100</span>
                  <span className="text-[9px] font-mono text-white">-80</span>
                  <span className="text-[9px] font-mono text-white">-60</span>
                  <span className="text-[9px] font-mono text-white">-40</span>
                  <span className="text-[9px] font-mono text-white">-20</span>
                  <span className="text-[9px] font-mono text-white">0 dB</span>
                </div>
              </div>

              {/* Threshold Marker Slider */}
              <div className="relative mt-2.5">
                <input
                  type="range"
                  min="-100"
                  max="0"
                  step="1"
                  value={audioSettings.thresholdDb}
                  onChange={handleThresholdChange}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500 focus:outline-none"
                />
                <div
                  className="absolute -top-1 pointer-events-none transform -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${thresholdPercent}%` }}
                >
                  <span className="w-0.5 h-4 bg-amber-400 shadow-sm" />
                </div>
              </div>

              <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
                <span>Quiet (-100 dB)</span>
                <span>Default (-50 dB)</span>
                <span>Loud (0 dB)</span>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 2. MIC GAIN / BOOST SLIDER                                */}
          {/* ========================================================= */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-blue-400" />
                Mic Boost / Input Volume
              </span>
              <span className="font-mono text-blue-400 font-bold">
                {Math.round(audioSettings.inputGain * 100)}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Boost soft microphones up to 200% using software gain amplification.
            </p>
            <input
              type="range"
              min="0"
              max="2.0"
              step="0.05"
              value={audioSettings.inputGain}
              onChange={handleGainChange}
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500 focus:outline-none"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>0% (Silent)</span>
              <span>100% (Standard)</span>
              <span>200% (High Boost)</span>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 3. HARDWARE AUDIO PROCESSING TOGGLES                      */}
          {/* ========================================================= */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                Native WebRTC Browser Filters
              </span>
              <span className="text-[10px] text-slate-500 font-mono">Zero-Latency DSP</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Noise Suppression */}
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${audioSettings.noiseSuppression ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                  <span className="text-slate-300">Noise Suppression</span>
                </div>
                <input
                  type="checkbox"
                  checked={audioSettings.noiseSuppression}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    spatialVoice.setHardwareProcessing({ noiseSuppression: checked });
                    onUpdateSettings({ noiseSuppression: checked });
                  }}
                  className="rounded bg-slate-800 border-slate-700 text-emerald-500 focus:ring-0 cursor-pointer"
                />
              </label>

              {/* Echo Cancellation */}
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${audioSettings.echoCancellation ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                  <span className="text-slate-300">Echo Cancellation</span>
                </div>
                <input
                  type="checkbox"
                  checked={audioSettings.echoCancellation}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    spatialVoice.setHardwareProcessing({ echoCancellation: checked });
                    onUpdateSettings({ echoCancellation: checked });
                  }}
                  className="rounded bg-slate-800 border-slate-700 text-emerald-500 focus:ring-0 cursor-pointer"
                />
              </label>

              {/* Auto Gain Control */}
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${audioSettings.autoGainControl ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                  <span className="text-slate-300">Auto Gain Control</span>
                </div>
                <input
                  type="checkbox"
                  checked={audioSettings.autoGainControl}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    spatialVoice.setHardwareProcessing({ autoGainControl: checked });
                    onUpdateSettings({ autoGainControl: checked });
                  }}
                  className="rounded bg-slate-800 border-slate-700 text-emerald-500 focus:ring-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 4. MIC LOOPBACK TEST TOGGLE ("Listen to Myself")          */}
          {/* ========================================================= */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/40 border border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                <Headphones className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-200">
                  Mic Loopback Monitor
                </span>
                <p className="text-[11px] text-slate-400">
                  Hear your voice in real-time to adjust threshold and clarity.
                </p>
              </div>
            </div>

            <button
              onClick={handleLoopbackToggle}
              className={`px-3.5 py-1.5 rounded-xl font-bold text-xs transition border cursor-pointer ${
                isLoopbackTesting
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                  : 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-600/30'
              }`}
            >
              {isLoopbackTesting ? 'Stop Listening' : 'Listen to Myself'}
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition cursor-pointer"
          >
            Done & Apply
          </button>
        </div>
      </div>
    </div>
  );
};
