import React, { useMemo, useState } from 'react';
import {
  Bot,
  Play,
  Layers,
  Sparkles,
  Hand,
  ArrowDownRight,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Trophy,
  RotateCcw
} from 'lucide-react';
import {
  OkeyTableState,
  OkeyTileColor
} from '../../types/cinema';
import {
  analyzeRackHand,
  checkTileLayOffOrOkeySwap,
  decodeOkeyTile,
  OKEY_COLOR_HEX,
  OKEY_COLOR_LABELS_TR,
  sortRackTiles
} from '../../utils/okey101Engine';
import { playOkeySound } from '../../audio/soundEffects';

interface Okey101HudOverlayProps {
  okeyState: OkeyTableState;
  mySeatIndex: number; // 0..3
  onFillBots: () => void;
  onStartRound: () => void;
  onDrawDeck: () => void;
  onTakeDiscard: () => void;
  onOpenMelds: (mode: 'series' | 'pairs') => void;
  onLayOffTile: (tileId: number, meldId: string) => void;
  onDiscardTile: (tileId: number) => void;
  onReorderRack: (newRackTileIds: number[]) => void;
  onLeaveTable: () => void;
}

const TileCard2D: React.FC<{
  tileId: number;
  indicatorTileId: number;
  selected?: boolean;
  inValidMeld?: boolean;
  mustUseHighlight?: boolean;
  small?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
}> = ({
  tileId,
  indicatorTileId,
  selected = false,
  inValidMeld = false,
  mustUseHighlight = false,
  small = false,
  onClick,
  onDoubleClick
}) => {
  const decoded = useMemo(
    () => decodeOkeyTile(tileId, indicatorTileId),
    [tileId, indicatorTileId]
  );

  const hex = OKEY_COLOR_HEX[decoded.effectiveColor as OkeyTileColor] || '#dc2626';

  return (
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title={
        decoded.isRealOkey
          ? `OKEY (Joker) • ${OKEY_COLOR_LABELS_TR[decoded.effectiveColor]} ${decoded.effectiveNumber}`
          : decoded.isFalseJoker
          ? `Sahte Okey (${OKEY_COLOR_LABELS_TR[decoded.effectiveColor]} ${decoded.effectiveNumber})`
          : `${OKEY_COLOR_LABELS_TR[decoded.effectiveColor]} ${decoded.effectiveNumber}`
      }
      className={`relative flex flex-col items-center justify-between rounded-[6px] select-none transition-all cursor-pointer shrink-0 ${
        small ? 'w-[30px] h-[42px] p-1' : 'w-[40px] h-[58px] p-1.5'
      } ${
        decoded.isRealOkey
          ? 'bg-gradient-to-b from-[#fef9c3] to-[#fde047] border-2 border-amber-500 shadow-[0_2px_8px_rgba(245,158,11,0.4)]'
          : 'bg-gradient-to-b from-[#fffbeb] to-[#f5f5f4] border border-stone-300 shadow-[0_2px_4px_rgba(0,0,0,0.45)]'
      } ${
        selected
          ? '-translate-y-2.5 ring-2 ring-[#38bdf8] shadow-[0_6px_14px_rgba(56,189,248,0.45)]'
          : mustUseHighlight
          ? '-translate-y-1.5 ring-2 ring-amber-400'
          : inValidMeld
          ? 'ring-1 ring-emerald-500/80'
          : 'hover:-translate-y-1'
      }`}
    >
      {decoded.isRealOkey && (
        <span className="text-[8px] font-extrabold tracking-tighter text-amber-800 leading-none">
          ★OKEY
        </span>
      )}
      {decoded.isFalseJoker ? (
        <div className="flex flex-col items-center leading-none my-auto">
          <span style={{ color: hex }} className={small ? 'text-xs font-black' : 'text-sm font-black'}>
            ★{decoded.effectiveNumber}
          </span>
          {!small && (
            <span className="text-[7px] font-bold text-stone-500 uppercase mt-0.5">
              Sahte
            </span>
          )}
        </div>
      ) : (
        <span
          style={{ color: hex }}
          className={`font-extrabold leading-none tracking-tight ${
            small ? 'text-sm mt-0.5' : 'text-lg mt-0.5'
          }`}
        >
          {decoded.effectiveNumber}
        </span>
      )}

      {/* Classic recessed circular Okey tile dimple */}
      <span
        style={{ backgroundColor: hex }}
        className={`rounded-full opacity-85 ${small ? 'w-2 h-2' : 'w-2.5 h-2.5'}`}
      />
    </button>
  );
};

export const Okey101HudOverlay: React.FC<Okey101HudOverlayProps> = ({
  okeyState,
  mySeatIndex,
  onFillBots,
  onStartRound,
  onDrawDeck,
  onTakeDiscard,
  onOpenMelds,
  onLayOffTile,
  onDiscardTile,
  onReorderRack,
  onLeaveTable
}) => {
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);

  const mySeat = okeyState.seats[mySeatIndex];
  const rackTileIds = mySeat?.rackTileIds || [];
  const isMyTurn =
    okeyState.status === 'playing' && okeyState.currentTurnSeat === mySeatIndex;

  const indicatorDecoded = useMemo(
    () => decodeOkeyTile(okeyState.indicatorTileId, okeyState.indicatorTileId),
    [okeyState.indicatorTileId]
  );
  const okeyNumber =
    indicatorDecoded.effectiveNumber === 13 ? 1 : indicatorDecoded.effectiveNumber + 1;

  // Live rack meld & point analysis
  const handAnalysis = useMemo(
    () => analyzeRackHand(rackTileIds, okeyState.indicatorTileId),
    [rackTileIds, okeyState.indicatorTileId]
  );

  const validSeriesTileSet = useMemo(() => {
    const s = new Set<number>();
    handAnalysis.seriesMelds.forEach((m) => m.orderedTileIds.forEach((id) => s.add(id)));
    return s;
  }, [handAnalysis]);

  const validPairsTileSet = useMemo(() => {
    const s = new Set<number>();
    handAnalysis.pairMelds.forEach((m) => m.orderedTileIds.forEach((id) => s.add(id)));
    return s;
  }, [handAnalysis]);

  // Check if taking the previous player's discard would allow immediate >= 101 or >= 5 pairs open (or if already opened, fits hand/table)
  const canTakeDiscard = useMemo(() => {
    if (
      !isMyTurn ||
      okeyState.turnPhase !== 'need_draw' ||
      okeyState.lastDiscardTileId === null
    ) {
      return false;
    }
    const trialHand = [...rackTileIds, okeyState.lastDiscardTileId];
    const trialAnalysis = analyzeRackHand(trialHand, okeyState.indicatorTileId);
    const usedInSeries = trialAnalysis.seriesMelds.some((m) =>
      m.orderedTileIds.includes(okeyState.lastDiscardTileId!)
    );
    const usedInPairs = trialAnalysis.pairMelds.some((m) =>
      m.orderedTileIds.includes(okeyState.lastDiscardTileId!)
    );
    if (mySeat?.hasOpened) {
      if (mySeat.openMode === 'pairs') return usedInPairs;
      const fitsTable = okeyState.tableMelds.some(
        (meld) =>
          checkTileLayOffOrOkeySwap(
            okeyState.lastDiscardTileId!,
            meld,
            okeyState.indicatorTileId
          ).canLayOff
      );
      return usedInSeries || fitsTable;
    }
    return (
      (trialAnalysis.canOpenSeries && usedInSeries) ||
      (trialAnalysis.canOpenPairs && usedInPairs)
    );
  }, [isMyTurn, okeyState, rackTileIds, mySeat]);

  const handleSortRuns = () => {
    playOkeySound('draw_clack');
    const sorted = sortRackTiles(rackTileIds, okeyState.indicatorTileId, 'series');
    onReorderRack(sorted);
    setSelectedTileId(null);
    setSelectedSlotIdx(null);
  };

  const handleSortPairs = () => {
    playOkeySound('draw_clack');
    const sorted = sortRackTiles(rackTileIds, okeyState.indicatorTileId, 'pairs');
    onReorderRack(sorted);
    setSelectedTileId(null);
    setSelectedSlotIdx(null);
  };

  const handleTileClick = (tileId: number, idx: number) => {
    playOkeySound('draw_clack');
    if (selectedSlotIdx !== null && selectedSlotIdx !== idx) {
      // Swap the two tiles on the rack
      const next = [...rackTileIds];
      const tmp = next[selectedSlotIdx];
      next[selectedSlotIdx] = next[idx];
      next[idx] = tmp;
      onReorderRack(next);
      setSelectedTileId(tileId);
      setSelectedSlotIdx(idx);
      return;
    }
    if (selectedSlotIdx === idx) {
      setSelectedTileId(null);
      setSelectedSlotIdx(null);
    } else {
      setSelectedTileId(tileId);
      setSelectedSlotIdx(idx);
    }
  };

  const handleTileDoubleClick = (tileId: number) => {
    if (isMyTurn && okeyState.turnPhase === 'need_discard') {
      onDiscardTile(tileId);
      setSelectedTileId(null);
      setSelectedSlotIdx(null);
    }
  };

  const topRowTiles = rackTileIds.slice(0, 11);
  const bottomRowTiles = rackTileIds.slice(11, 22);
  const seatedCount = okeyState.seats.filter((s) => Boolean(s.playerId)).length;

  return (
    <div className="fixed inset-x-0 bottom-14 z-40 pointer-events-none flex flex-col items-center px-3 select-none">
      {/* 1. Top-Center Okey 101 Table Status & Players Bar */}
      <div className="pointer-events-auto mb-2 w-full max-w-4xl rounded-[10px] bg-[#0c1410]/95 border border-emerald-500/30 px-3.5 py-2 shadow-xl backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Game Title, Indicator & Okey Badge */}
          <div className="flex items-center gap-2.5">
            <div className="px-2 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
              <span>🎲 OKEY 101</span>
              <span className="text-[10px] font-mono text-emerald-200">
                El #{okeyState.roundNumber}
              </span>
            </div>

            {/* Gösterge & Okey Info */}
            <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-black/40 border border-white/[0.08] text-xs">
              <span className="text-[#8e8e93]">Gösterge:</span>
              <span
                style={{ color: OKEY_COLOR_HEX[indicatorDecoded.effectiveColor] }}
                className="font-bold"
              >
                {OKEY_COLOR_LABELS_TR[indicatorDecoded.effectiveColor]}{' '}
                {indicatorDecoded.effectiveNumber}
              </span>
              <span className="text-white/20">|</span>
              <span className="text-amber-300 font-semibold">
                ★ Okey: {OKEY_COLOR_LABELS_TR[indicatorDecoded.effectiveColor]} {okeyNumber}
              </span>
            </div>

            <div className="px-2 py-1 rounded bg-black/40 border border-white/[0.08] text-xs font-mono text-[#f4f4f6]">
              Deste: <span className="text-emerald-400 font-bold">{okeyState.deckCount}</span>
            </div>
          </div>

          {/* Right: Bot Fill, New Round & Leave Table Controls */}
          <div className="flex items-center gap-1.5">
            {seatedCount < 4 && (
              <button
                type="button"
                onClick={onFillBots}
                className="h-[30px] px-2.5 rounded-[7px] bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>+ Boş Koltukları Botla Doldur ({4 - seatedCount})</span>
              </button>
            )}

            {(okeyState.status === 'waiting' || okeyState.status === 'round_over') && (
              <button
                type="button"
                onClick={onStartRound}
                className="h-[30px] px-3 rounded-[7px] bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                {okeyState.status === 'round_over' ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Yeni El Dağıt</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Oyunu Başlat</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onLeaveTable}
              className="h-[30px] px-2.5 rounded-[7px] bg-[#e50914]/90 hover:bg-[#e50914] text-white font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
              title="Masadan Kalk [Space]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Masadan Kalk</span>
            </button>
          </div>
        </div>

        {/* 4 Players Turn & Score Strip */}
        <div className="grid grid-cols-4 gap-1.5 mt-2 pt-2 border-t border-white/[0.08]">
          {okeyState.seats.map((s, idx) => {
            const activeTurn =
              okeyState.status === 'playing' && okeyState.currentTurnSeat === idx;
            const isMe = idx === mySeatIndex;
            return (
              <div
                key={`seat-pill-${idx}`}
                className={`px-2.5 py-1.5 rounded-[7px] border flex items-center justify-between text-xs ${
                  activeTurn
                    ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                    : 'bg-black/35 border-white/[0.07] text-[#d4d4d8]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 truncate font-semibold">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: s.color || '#10b981' }}
                    />
                    <span className="truncate">
                      {s.username || `Boş Koltuk ${idx + 1}`}
                    </span>
                    {isMe && (
                      <span className="text-[9px] px-1 rounded bg-sky-500/30 text-sky-300">
                        SEN
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#8e8e93] flex items-center gap-1.5 mt-0.5">
                    <span>
                      {s.hasOpened
                        ? s.openMode === 'pairs'
                          ? 'Çift Açtı'
                          : `Açtı (${s.openedPoints})`
                        : 'Açmadı'}
                    </span>
                    <span>•</span>
                    <span>{s.rackTileIds.length} Taş</span>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0 ml-1">
                  <div className="text-[11px] font-bold text-amber-300">
                    {s.totalScore + s.penaltyScore}p
                  </div>
                  {activeTurn && (
                    <span className="text-[9px] font-bold text-emerald-400 uppercase">
                      SIRA ONDA
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Round Over Banner or Last Action Feed */}
        {okeyState.status === 'round_over' && okeyState.lastRoundResult ? (
          <div className="mt-2 p-2.5 rounded-[8px] bg-amber-500/15 border border-amber-400/40 flex items-center justify-between text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="font-semibold">{okeyState.lastRoundResult.summaryText}</span>
            </div>
            <button
              type="button"
              onClick={onStartRound}
              className="px-3 py-1 rounded bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs cursor-pointer"
            >
              Yeni El Başlat
            </button>
          </div>
        ) : (
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-emerald-200/90">
            <span>{okeyState.lastActionText || 'Okey 101 masasına hoş geldiniz!'}</span>
            {okeyState.mustUseTakenTileId !== null && isMyTurn && (
              <span className="flex items-center gap-1 text-amber-300 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                Yandan aldığın taşı bu el açarak veya işleyerek kullanmalısın!
              </span>
            )}
          </div>
        )}
      </div>

      {/* 2. Interactive Table Melds Bar (For Laying Off 'İşleme' & Swapping Okey) */}
      {okeyState.tableMelds.length > 0 && (
        <div className="pointer-events-auto mb-2 w-full max-w-4xl rounded-[10px] bg-[#0f3823]/92 border border-emerald-400/30 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center justify-between text-[11px] text-emerald-200 mb-1.5">
            <span className="font-semibold uppercase tracking-wider">
              Masada Açılan Perler ({okeyState.tableMelds.length}) —{' '}
              {mySeat?.hasOpened && isMyTurn && selectedTileId !== null
                ? 'Seçili Taşı İşlemek veya Okeyi Almak İçin Pere Tıklayın!'
                : 'Canlı Masa Görünümü'}
            </span>
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {okeyState.tableMelds.map((meld) => {
              const check =
                mySeat?.hasOpened &&
                isMyTurn &&
                okeyState.turnPhase === 'need_discard' &&
                selectedTileId !== null
                  ? checkTileLayOffOrOkeySwap(
                      selectedTileId,
                      meld,
                      okeyState.indicatorTileId
                    )
                  : { canLayOff: false, canSwapOkey: false };

              const interactive = check.canLayOff || check.canSwapOkey;

              return (
                <div
                  key={meld.id}
                  onClick={() => {
                    if (interactive && selectedTileId !== null) {
                      onLayOffTile(selectedTileId, meld.id);
                      setSelectedTileId(null);
                      setSelectedSlotIdx(null);
                    }
                  }}
                  className={`flex items-center gap-0.5 p-1.5 rounded-[7px] border transition ${
                    interactive
                      ? 'bg-emerald-400/25 border-emerald-300 ring-2 ring-emerald-300 cursor-pointer hover:scale-105'
                      : 'bg-black/35 border-white/[0.1]'
                  }`}
                >
                  {meld.tileIds.map((tid, idx) => (
                    <TileCard2D
                      key={`${meld.id}-${idx}-${tid}`}
                      tileId={tid}
                      indicatorTileId={okeyState.indicatorTileId}
                      small={true}
                    />
                  ))}
                  {interactive && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-400 text-black font-bold text-[10px]">
                      {check.canSwapOkey ? '★ Okeyi Al!' : '+ İşle'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Bottom 2-Tier Wooden Rack (Istaka) HUD & Turkish Okey Action Bar */}
      <div className="pointer-events-auto w-full max-w-4xl rounded-[12px] bg-gradient-to-b from-[#5c341d] via-[#4a2815] to-[#361c0d] border-2 border-[#854d27] p-3 shadow-2xl">
        {/* Action Controls Header Inside Istaka */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 pb-2 border-b border-amber-200/15">
          {/* Left: Sort & Live Meld Point Counter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSortRuns}
              className="h-[32px] px-2.5 rounded-[7px] bg-black/45 hover:bg-black/65 border border-amber-200/20 text-amber-100 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span>Seri Diz</span>
            </button>

            <button
              type="button"
              onClick={handleSortPairs}
              className="h-[32px] px-2.5 rounded-[7px] bg-black/45 hover:bg-black/65 border border-amber-200/20 text-amber-100 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Çift Diz</span>
            </button>

            {/* Live Point Counter Badge */}
            <div className="px-2.5 py-1 rounded-[7px] bg-black/50 border border-amber-200/15 text-xs flex items-center gap-2 text-amber-100">
              <span>
                Seri Puanı:{' '}
                <strong
                  className={
                    handAnalysis.seriesTotalPoints >= 101
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }
                >
                  {handAnalysis.seriesTotalPoints} / 101 pts
                </strong>
              </span>
              <span className="text-white/20">•</span>
              <span>
                Çift:{' '}
                <strong
                  className={
                    handAnalysis.pairCount >= 5 ? 'text-emerald-400' : 'text-purple-300'
                  }
                >
                  {handAnalysis.pairCount} / 5 Çift
                </strong>
              </span>
            </div>
          </div>

          {/* Right: Turn Actions (Draw, Take Discard, Open 101 / 5 Pairs, Discard) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Draw from Deck */}
            <button
              type="button"
              disabled={!isMyTurn || okeyState.turnPhase !== 'need_draw'}
              onClick={onDrawDeck}
              className="h-[32px] px-3 rounded-[7px] bg-sky-500 hover:bg-sky-400 disabled:opacity-35 disabled:pointer-events-none text-black font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Hand className="w-3.5 h-3.5" />
              <span>Taş Çek ({okeyState.deckCount})</span>
            </button>

            {/* Take Previous Discard */}
            <button
              type="button"
              disabled={!canTakeDiscard}
              onClick={onTakeDiscard}
              title={
                !canTakeDiscard
                  ? 'Yandaki taşı yalnızca elinizi 101+ (veya 5 çift) açabiliyorsanız ya da masaya işleyebiliyorsanız alabilirsiniz'
                  : 'Yandaki atılan taşı al'
              }
              className="h-[32px] px-2.5 rounded-[7px] bg-amber-500 hover:bg-amber-400 disabled:opacity-35 disabled:pointer-events-none text-black font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <span>Yandan Al</span>
              {okeyState.lastDiscardTileId !== null && (
                <span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px] font-mono">
                  {(() => {
                    const d = decodeOkeyTile(
                      okeyState.lastDiscardTileId,
                      okeyState.indicatorTileId
                    );
                    return `${OKEY_COLOR_LABELS_TR[d.effectiveColor][0]}${d.effectiveNumber}`;
                  })()}
                </span>
              )}
            </button>

            {/* Open Series (101+) or Additional Melds */}
            <button
              type="button"
              disabled={
                !isMyTurn ||
                okeyState.turnPhase !== 'need_discard' ||
                mySeat?.openMode === 'pairs' ||
                (mySeat?.hasOpened
                  ? handAnalysis.seriesMelds.length === 0
                  : !handAnalysis.canOpenSeries)
              }
              onClick={() => onOpenMelds('series')}
              className="h-[32px] px-3 rounded-[7px] bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:pointer-events-none text-black font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {mySeat?.hasOpened
                  ? `Per İndir (+${handAnalysis.seriesTotalPoints}p)`
                  : `Eli Aç (${handAnalysis.seriesTotalPoints}/101)`}
              </span>
            </button>

            {/* Open 5+ Pairs */}
            {!mySeat?.hasOpened && (
              <button
                type="button"
                disabled={
                  !isMyTurn ||
                  okeyState.turnPhase !== 'need_discard' ||
                  !handAnalysis.canOpenPairs
                }
                onClick={() => onOpenMelds('pairs')}
                className="h-[32px] px-2.5 rounded-[7px] bg-purple-500 hover:bg-purple-400 disabled:opacity-35 disabled:pointer-events-none text-white font-bold text-xs flex items-center gap-1 transition cursor-pointer"
              >
                <span>Çift Aç ({handAnalysis.pairCount}/5)</span>
              </button>
            )}

            {/* Discard Selected Tile */}
            <button
              type="button"
              disabled={
                !isMyTurn ||
                okeyState.turnPhase !== 'need_discard' ||
                selectedTileId === null
              }
              onClick={() => {
                if (selectedTileId !== null) {
                  onDiscardTile(selectedTileId);
                  setSelectedTileId(null);
                  setSelectedSlotIdx(null);
                }
              }}
              className="h-[32px] px-3 rounded-[7px] bg-[#e50914] hover:bg-[#e50914]/90 disabled:opacity-35 disabled:pointer-events-none text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>Taşı At</span>
            </button>
          </div>
        </div>

        {/* Tier 1 (Upper Wooden Rack Shelf) */}
        <div className="flex items-center justify-center gap-1.5 min-h-[64px] px-2 py-1.5 rounded-[8px] bg-[#2c1609]/85 border-b-4 border-[#704020] shadow-inner overflow-x-auto">
          {topRowTiles.map((tid, idx) => (
            <TileCard2D
              key={`hud-top-${idx}-${tid}`}
              tileId={tid}
              indicatorTileId={okeyState.indicatorTileId}
              selected={selectedSlotIdx === idx}
              inValidMeld={
                validSeriesTileSet.has(tid) || validPairsTileSet.has(tid)
              }
              mustUseHighlight={okeyState.mustUseTakenTileId === tid}
              onClick={() => handleTileClick(tid, idx)}
              onDoubleClick={() => handleTileDoubleClick(tid)}
            />
          ))}
        </div>

        {/* Tier 2 (Lower Wooden Rack Shelf) */}
        <div className="flex items-center justify-center gap-1.5 min-h-[64px] mt-1.5 px-2 py-1.5 rounded-[8px] bg-[#241207]/90 border-b-4 border-[#63371b] shadow-inner overflow-x-auto">
          {bottomRowTiles.map((tid, idx) => {
            const actualIdx = idx + 11;
            return (
              <TileCard2D
                key={`hud-bot-${actualIdx}-${tid}`}
                tileId={tid}
                indicatorTileId={okeyState.indicatorTileId}
                selected={selectedSlotIdx === actualIdx}
                inValidMeld={
                  validSeriesTileSet.has(tid) || validPairsTileSet.has(tid)
                }
                mustUseHighlight={okeyState.mustUseTakenTileId === tid}
                onClick={() => handleTileClick(tid, actualIdx)}
                onDoubleClick={() => handleTileDoubleClick(tid)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
