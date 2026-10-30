import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, Users, Send, ChevronRight, ChevronLeft } from 'lucide-react';
import { ChatMessage, PlayerState } from '../../types/cinema';
import { playPopcornSound } from '../../audio/soundEffects';

interface ChatDrawerProps {
  messages: ChatMessage[];
  players: PlayerState[];
  selfId: string;
  onSendMessage: (text: string) => void;
  onFocusChange: (isFocused: boolean) => void;
  isOpen?: boolean;
  onToggleOpen?: (open: boolean) => void;
}

interface LiveFeedItem {
  msg: ChatMessage;
  expiresAt: number;
}

const LIVE_FEED_DURATION_MS = 9000;

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  messages,
  players,
  selfId,
  onSendMessage,
  onFocusChange,
  isOpen: controlledIsOpen,
  onToggleOpen
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;
  const setIsOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(isOpen) : next;
    setInternalIsOpen(val);
    onToggleOpen?.(val);
  };

  // Collapsible / Hideable state just like the bottom dock bar
  const [isChatHidden, setIsChatHidden] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'players'>('chat');
  const [inputVal, setInputVal] = useState('');

  // Minecraft-style live downward feed when chat drawer is closed
  const [liveFeed, setLiveFeed] = useState<LiveFeedItem[]>([]);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const initializedHistoryRef = useRef<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const releaseFocusToCanvas = () => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    inputRef.current?.blur();
    onFocusChange(false);
    const canvas = document.querySelector('canvas') as HTMLElement | null;
    canvas?.focus?.();
  };

  // Sync focus when isOpen or isChatHidden changes
  useEffect(() => {
    if (isChatHidden) {
      releaseFocusToCanvas();
      return;
    }
    if (isOpen && activeTab === 'chat') {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      focusTimerRef.current = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          onFocusChange(true);
        }
      }, 40);
    } else {
      releaseFocusToCanvas();
    }
    return () => {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, [isOpen, isChatHidden, activeTab]);

  // Press Enter (when not typing) to open chat & focus input; Escape to blur/close
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isInputActive =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (!isInputActive && e.code === 'Enter' && !isChatHidden) {
        e.preventDefault();
        setIsOpen(true);
        setActiveTab('chat');
      } else if (e.code === 'Escape') {
        if (document.activeElement === inputRef.current || isOpen) {
          releaseFocusToCanvas();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isChatHidden, isOpen]);

  // Track new messages for the Minecraft-style downward feed & scroll open drawer
  useEffect(() => {
    if (!initializedHistoryRef.current) {
      messages.forEach((m) => seenMessageIdsRef.current.add(m.id));
      initializedHistoryRef.current = true;
      return;
    }

    const now = Date.now();
    const newItems: LiveFeedItem[] = [];
    for (const m of messages) {
      if (!seenMessageIdsRef.current.has(m.id)) {
        seenMessageIdsRef.current.add(m.id);
        newItems.push({
          msg: m,
          expiresAt: now + LIVE_FEED_DURATION_MS
        });
      }
    }

    if (newItems.length > 0) {
      setLiveFeed((prev) => [...prev, ...newItems].slice(-7));
    }

    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Prune expired Minecraft-style live feed items
  useEffect(() => {
    if (liveFeed.length === 0) return;
    const interval = setInterval(() => {
      const now = Date.now();
      setLiveFeed((prev) => prev.filter((item) => item.expiresAt > now));
    }, 500);
    return () => clearInterval(interval);
  }, [liveFeed.length]);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (!nextOpen) {
      releaseFocusToCanvas();
    }
  };

  const handleHideChatHud = () => {
    setIsOpen(false);
    setIsChatHidden(true);
    releaseFocusToCanvas();
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputVal.trim();
    if (!trimmed) {
      releaseFocusToCanvas();
      return;
    }
    onSendMessage(trimmed);
    setInputVal('');
    playPopcornSound();
    // Immediately blur input & restore WASD movement focus after sending
    releaseFocusToCanvas();
  };

  return (
    <>
      {/* ================================================================= */}
      {/* COLLAPSED TOP-RIGHT EDGE MICRO-TAB (When Chat HUD is Hidden)      */}
      {/* ================================================================= */}
      {isChatHidden && (
        <button
          type="button"
          onClick={() => setIsChatHidden(false)}
          style={{
            position: 'fixed',
            top: '0px',
            right: '16px',
            height: '18px',
            padding: '0 12px',
            background: 'rgba(14, 14, 17, 0.65)',
            borderBottomLeftRadius: '6px',
            borderBottomRightRadius: '6px',
            borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
            borderRight: '1px solid rgba(255, 255, 255, 0.08)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            fontSize: '11px',
            color: '#8e8e93',
            zIndex: 50
          }}
          className="flex items-center justify-center gap-1 font-medium tracking-tight opacity-45 hover:opacity-100 hover:text-[#f4f4f6] transition-opacity cursor-pointer select-none"
          title="Show Chat"
        >
          <span>▼ Chat</span>
        </button>
      )}

      {/* ================================================================= */}
      {/* VISIBLE TOP-RIGHT CHAT HEADER, MINECRAFT LIVE FEED & DRAWER       */}
      {/* ================================================================= */}
      {!isChatHidden && (
        <div className="fixed top-4 right-4 z-50 select-none flex flex-col items-end">
          {/* Header Controls (Desktop) */}
          <div className="hidden md:flex items-center gap-1.5 mb-2">
            <button
              type="button"
              onClick={handleToggle}
              className="h-[36px] px-3 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] hover:border-white/20 text-xs font-medium text-[#f4f4f6] flex items-center gap-2 transition cursor-pointer"
              title="Toggle Chat [T]"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#8e8e93]" />
              <span>Chat</span>
              <span className="text-[10px] text-[#8e8e93] font-mono">[T]</span>
              {isOpen ? (
                <ChevronRight className="w-3.5 h-3.5 text-[#8e8e93]" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5 text-[#8e8e93]" />
              )}
            </button>

            <div
              className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] text-xs font-medium text-[#f4f4f6] flex items-center gap-1.5"
              title={`${players.length} in room`}
            >
              <Users className="w-3.5 h-3.5 text-[#8e8e93]" />
              <span>{players.length}</span>
            </div>

            <button
              type="button"
              onClick={handleHideChatHud}
              className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] hover:border-white/20 text-[11px] font-medium text-[#8e8e93] hover:text-[#f4f4f6] flex items-center gap-1 transition cursor-pointer"
              title="Hide Chat HUD"
            >
              <span>▲</span>
              <span>Hide</span>
            </button>
          </div>

          {/* MINECRAFT-STYLE DOWNWARD LIVE CHAT STREAM (When Drawer is Closed) */}
          {!isOpen && liveFeed.length > 0 && (
            <div className="w-72 sm:w-80 flex flex-col gap-1 pointer-events-none items-end">
              {liveFeed.map(({ msg }) => {
                const isSystem = msg.senderId === 'system';
                return (
                  <div
                    key={msg.id}
                    className="w-full px-2.5 py-1.5 rounded-[6px] bg-[#0c0c0e]/75 border border-white/[0.06] text-xs text-[#f4f4f6] backdrop-blur-[4px] transition-opacity duration-300"
                  >
                    {isSystem ? (
                      <span className="text-[#8e8e93] text-[11px]">
                        <strong className="text-[#f4f4f6] font-semibold">
                          {msg.username}:{' '}
                        </strong>
                        {msg.text}
                      </span>
                    ) : (
                      <div className="break-words leading-snug">
                        <span
                          className="font-semibold mr-1.5"
                          style={{ color: msg.color || '#f4f4f6' }}
                        >
                          &lt;{msg.username}&gt;
                        </span>
                        <span className="text-[#f4f4f6]">{msg.text}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* EXPANDED CHAT PANEL */}
          {isOpen && (
            <div
              className="w-80 sm:w-96 rounded-[10px] bg-[#0c0c0e]/95 border border-white/[0.08] p-3 flex flex-col text-[#f4f4f6]"
              style={{
                height: 'min(460px, 62vh)'
              }}
            >
              {/* Tabs + Mobile Hide Button */}
              <div className="flex items-center gap-1 pb-2 mb-2 border-b border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className={`flex-1 h-[32px] rounded-[6px] text-xs font-medium transition cursor-pointer ${
                    activeTab === 'chat'
                      ? 'bg-[#141417] text-[#f4f4f6] border border-white/[0.08]'
                      : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  Chat ({messages.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('players')}
                  className={`flex-1 h-[32px] rounded-[6px] text-xs font-medium transition cursor-pointer ${
                    activeTab === 'players'
                      ? 'bg-[#141417] text-[#f4f4f6] border border-white/[0.08]'
                      : 'text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  Room ({players.length})
                </button>
                <button
                  type="button"
                  onClick={handleHideChatHud}
                  className="md:hidden h-[32px] px-2.5 rounded-[6px] text-[11px] font-medium text-[#8e8e93] hover:text-[#f4f4f6] bg-[#141417] border border-white/[0.08] cursor-pointer"
                  title="Hide Chat"
                >
                  ▲ Hide
                </button>
              </div>

              {activeTab === 'chat' && (
                <>
                  <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs">
                    {messages.map((m) => {
                      const isSelf = m.senderId === selfId;
                      const isSystem = m.senderId === 'system';

                      if (isSystem) {
                        return (
                          <div
                            key={m.id}
                            className="p-2 rounded-[6px] bg-[#141417] border border-white/[0.06] text-[11px] text-[#8e8e93]"
                          >
                            <span className="font-semibold text-[#f4f4f6]">
                              {m.username}:{' '}
                            </span>
                            <span>{m.text}</span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={m.id}
                          className={`p-2 rounded-[8px] border flex flex-col ${
                            isSelf
                              ? 'bg-[#141417] border-white/[0.14] ml-4'
                              : 'bg-[#141417]/70 border-white/[0.06] mr-4'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-[#8e8e93] mb-0.5">
                            <span className="font-semibold text-[#f4f4f6]">
                              {m.username} {isSelf && '(You)'}
                            </span>
                            <span>
                              {new Date(m.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                          </div>
                          <p className="text-[#f4f4f6] break-words text-xs">{m.text}</p>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>

                  <form
                    onSubmit={handleSend}
                    className="mt-2 pt-2 border-t border-white/[0.08] flex items-center gap-1.5"
                  >
                    <input
                      ref={inputRef}
                      type="text"
                      value={inputVal}
                      onChange={(e) => setInputVal(e.target.value)}
                      onFocus={() => onFocusChange(true)}
                      onBlur={() => onFocusChange(false)}
                      onKeyDown={(e) => {
                        if (e.code === 'Escape') {
                          e.stopPropagation();
                          releaseFocusToCanvas();
                        }
                      }}
                      maxLength={150}
                      placeholder="Write a message..."
                      className="flex-1 h-[36px] px-3 bg-[#141417] border border-white/[0.08] rounded-[8px] text-xs text-[#f4f4f6] placeholder-[#8e8e93] focus:outline-none focus:border-white/25"
                    />
                    <button
                      type="submit"
                      className="h-[36px] w-[36px] rounded-[8px] bg-[#e50914] hover:bg-[#e50914]/90 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </>
              )}

              {activeTab === 'players' && (
                <div className="flex-1 overflow-y-auto space-y-1.5 text-xs pr-1">
                  {players.map((p) => {
                    const isSelf = p.id === selfId;
                    return (
                      <div
                        key={p.id}
                        className="p-2 rounded-[8px] bg-[#141417] border border-white/[0.06] flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2">
                          <div
                            className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="font-medium text-[#f4f4f6]">
                            {p.username}{' '}
                            {isSelf && (
                              <span className="text-[10px] text-[#8e8e93]">(You)</span>
                            )}
                          </span>
                        </div>

                        <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-[#8e8e93]">
                          {p.isSitting ? 'Seated' : p.zone || 'Lobby'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
};
