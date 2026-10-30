import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Zap,
  Bot,
  CupSoda,
  ThumbsUp,
  Hand,
  Laugh,
  Compass
} from 'lucide-react';
import { EmoteName } from '../../types/cinema';

export interface RadialEmojiOption {
  id: EmoteName;
  label: string;
  emoji: string;
  shortcut: string;
}

export const RADIAL_EMOJI_OPTIONS: RadialEmojiOption[] = [
  { id: 'hype', label: 'Hype Dance', emoji: '🕺', shortcut: '1' },
  { id: 'floss', label: 'The Floss', emoji: '⚡', shortcut: '2' },
  { id: 'robot', label: 'Robot Boogie', emoji: '🤖', shortcut: '3' },
  { id: 'popcorn', label: 'Eat Popcorn', emoji: '🍿', shortcut: '4' },
  { id: 'applause', label: 'Applause', emoji: '👏', shortcut: '5' },
  { id: 'wave', label: 'Friendly Wave', emoji: '👋', shortcut: '6' },
  { id: 'laugh', label: 'Laugh Out Loud', emoji: '🤣', shortcut: '7' },
  { id: 'zen', label: 'Floating Zen', emoji: '🧘', shortcut: '8' }
];

export const renderReactionIcon = (code: string, className = 'w-5 h-5') => {
  switch (code) {
    case 'hype':
      return <Sparkles className={className} />;
    case 'floss':
    case 'wow':
      return <Zap className={className} />;
    case 'robot':
      return <Bot className={className} />;
    case 'popcorn':
    case '🍿':
      return <CupSoda className={className} />;
    case 'applause':
    case 'clap':
    case '👏':
      return <ThumbsUp className={className} />;
    case 'wave':
      return <Hand className={className} />;
    case 'laugh':
    case '😂':
      return <Laugh className={className} />;
    case 'zen':
    default:
      return <Compass className={className} />;
  }
};

interface EmojiReactionRadialMenuProps {
  isOpen: boolean;
  activeEmote?: EmoteName | null;
  onSelectReaction: (emoteId: EmoteName) => void;
  onClose: () => void;
}

export const EmojiReactionRadialMenu: React.FC<EmojiReactionRadialMenuProps> = ({
  isOpen,
  activeEmote,
  onSelectReaction,
  onClose
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const hoveredIndexRef = useRef<number | null>(null);
  hoveredIndexRef.current = hoveredIndex;

  useEffect(() => {
    if (!isOpen) {
      setHoveredIndex(null);
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist < 36) {
        setHoveredIndex(null);
        return;
      }

      let angle = Math.atan2(dx, -dy);
      if (angle < 0) angle += Math.PI * 2;

      const segmentAngle = (Math.PI * 2) / RADIAL_EMOJI_OPTIONS.length;
      const index =
        Math.floor((angle + segmentAngle / 2) / segmentAngle) % RADIAL_EMOJI_OPTIONS.length;
      setHoveredIndex(index);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      const digitMatch = e.code.match(/^Digit([1-8])$/);
      if (digitMatch) {
        e.preventDefault();
        const idx = parseInt(digitMatch[1], 10) - 1;
        if (RADIAL_EMOJI_OPTIONS[idx]) {
          onSelectReaction(RADIAL_EMOJI_OPTIONS[idx].id);
          onClose();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyB' || e.code === 'KeyE') {
        if (hoveredIndexRef.current !== null && RADIAL_EMOJI_OPTIONS[hoveredIndexRef.current]) {
          e.preventDefault();
          onSelectReaction(RADIAL_EMOJI_OPTIONS[hoveredIndexRef.current].id);
          onClose();
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isOpen, onSelectReaction, onClose]);

  if (!isOpen) return null;

  const radius = 128;
  const activeOption = hoveredIndex !== null ? RADIAL_EMOJI_OPTIONS[hoveredIndex] : null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs select-none pointer-events-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-[340px] h-[340px] flex items-center justify-center"
      >
        {/* Outer Matte Ring */}
        <div className="absolute inset-2 rounded-full border border-white/[0.08] bg-[#0c0c0e]/92 backdrop-blur-md" />

        {/* Center Hub */}
        <div className="absolute w-32 h-32 rounded-full border border-white/[0.08] bg-[#141417] flex flex-col items-center justify-center text-center p-3 z-10">
          {activeOption ? (
            <>
              <span className="text-xl mb-1">{activeOption.emoji}</span>
              <span className="text-xs font-semibold text-[#f4f4f6] tracking-tight">
                {activeOption.label}
              </span>
              <span className="text-[10px] text-[#8e8e93] mt-0.5 font-mono">
                Click or [{activeOption.shortcut}]
              </span>
            </>
          ) : (
            <>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#f4f4f6]">
                Emote Wheel
              </span>
              <span className="text-[10px] text-[#8e8e93] mt-1">
                Press <kbd className="px-1 py-0.5 rounded bg-white/[0.08] text-[#f4f4f6] font-mono">1-8</kbd> or Click
              </span>
            </>
          )}
        </div>

        {/* 8 Selectable Radial Emote Slices */}
        {RADIAL_EMOJI_OPTIONS.map((item, idx) => {
          const angle = (idx / RADIAL_EMOJI_OPTIONS.length) * Math.PI * 2;
          const x = Math.sin(angle) * radius;
          const y = -Math.cos(angle) * radius;
          const isHovered = hoveredIndex === idx;
          const isPerforming = activeEmote === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => setHoveredIndex(idx)}
              onClick={() => {
                onSelectReaction(item.id);
                onClose();
              }}
              style={{
                transform: `translate3d(${x}px, ${y}px, 0) scale(${isHovered ? 1.12 : 1})`
              }}
              className={`absolute z-20 w-[72px] h-[64px] rounded-[10px] flex flex-col items-center justify-center transition-all duration-100 cursor-pointer border ${
                isHovered
                  ? 'bg-[#e50914] border-[#e50914] text-white'
                  : isPerforming
                  ? 'bg-white text-[#0c0c0e] border-white'
                  : 'bg-[#141417]/95 border-white/[0.08] text-[#f4f4f6] hover:border-white/25'
              }`}
            >
              <span className="text-base leading-none">{item.emoji}</span>
              <span className="text-[10px] font-medium tracking-tight mt-1 line-clamp-1 px-1">
                {item.label.split(' ')[0]}
              </span>
              <span
                className={`text-[9px] font-mono ${
                  isHovered
                    ? 'text-white/90'
                    : isPerforming
                    ? 'text-[#0c0c0e]/70'
                    : 'text-[#8e8e93]'
                }`}
              >
                [{item.shortcut}]
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
