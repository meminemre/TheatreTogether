import {
  OkeyMeldType,
  OkeyTableMeld,
  OkeyTableState,
  OkeyTileColor
} from '../types/cinema';

export const OKEY_COLORS: OkeyTileColor[] = ['red', 'black', 'blue', 'yellow'];

export const OKEY_COLOR_LABELS_TR: Record<OkeyTileColor, string> = {
  red: 'Kırmızı',
  black: 'Siyah',
  blue: 'Mavi',
  yellow: 'Sarı'
};

export const OKEY_COLOR_HEX: Record<OkeyTileColor, string> = {
  red: '#dc2626',
  black: '#18181b',
  blue: '#0284c7',
  yellow: '#d97706'
};

export interface DecodedOkeyTile {
  id: number; // 0..105
  rawColor: OkeyTileColor;
  rawNumber: number; // 1..13
  isFalseJoker: boolean; // Sahte Okey (IDs 104, 105)
  isRealOkey: boolean; // Wildcard Joker (Gösterge + 1)
  effectiveColor: OkeyTileColor; // For False Joker, matches Okey color
  effectiveNumber: number; // For False Joker, matches Okey number
}

/**
 * Decodes any compact tile ID (0..105) in O(1) time given the table's indicatorTileId.
 * - 0..103: 4 colors * 2 copies * 13 numbers (1..13)
 * - 104, 105: 2 False Jokers (Sahte Okey) which take the exact color & number of the Real Okey
 */
export function decodeOkeyTile(tileId: number, indicatorTileId: number): DecodedOkeyTile {
  const cleanInd = Math.max(0, Math.min(103, indicatorTileId || 0));
  const indColorIdx = Math.floor(cleanInd / 26);
  const indColor = OKEY_COLORS[indColorIdx] || 'red';
  const indNumber = (cleanInd % 13) + 1;

  const okeyColor = indColor;
  const okeyNumber = indNumber === 13 ? 1 : indNumber + 1;

  if (tileId >= 104) {
    return {
      id: tileId,
      rawColor: okeyColor,
      rawNumber: okeyNumber,
      isFalseJoker: true,
      isRealOkey: false,
      effectiveColor: okeyColor,
      effectiveNumber: okeyNumber
    };
  }

  const clamped = Math.max(0, Math.min(103, tileId));
  const colorIdx = Math.floor(clamped / 26);
  const color = OKEY_COLORS[colorIdx] || 'red';
  const number = (clamped % 13) + 1;
  const isRealOkey = color === okeyColor && number === okeyNumber;

  return {
    id: clamped,
    rawColor: color,
    rawNumber: number,
    isFalseJoker: false,
    isRealOkey,
    effectiveColor: color,
    effectiveNumber: number
  };
}

export function getOkeyWildcardInfo(indicatorTileId: number): {
  indicatorColor: OkeyTileColor;
  indicatorNumber: number;
  okeyColor: OkeyTileColor;
  okeyNumber: number;
} {
  const cleanInd = Math.max(0, Math.min(103, indicatorTileId || 0));
  const indicatorColor = OKEY_COLORS[Math.floor(cleanInd / 26)] || 'red';
  const indicatorNumber = (cleanInd % 13) + 1;
  return {
    indicatorColor,
    indicatorNumber,
    okeyColor: indicatorColor,
    okeyNumber: indicatorNumber === 13 ? 1 : indicatorNumber + 1
  };
}

/**
 * Generates and Fisher-Yates shuffles a complete 106-tile Turkish Okey 101 deck.
 */
export function createShuffledOkeyDeck(): {
  deck: number[];
  indicatorTileId: number;
} {
  const allTiles: number[] = [];
  for (let i = 0; i < 106; i++) {
    allTiles.push(i);
  }
  for (let i = allTiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = allTiles[i];
    allTiles[i] = allTiles[j];
    allTiles[j] = tmp;
  }

  // Pick a numbered tile (0..103) as the upward-facing Indicator (Gösterge)
  const indIdx = allTiles.findIndex((id) => id < 104);
  const indicatorTileId = indIdx >= 0 ? allTiles.splice(indIdx, 1)[0] : 0;

  return {
    deck: allTiles,
    indicatorTileId
  };
}

export interface ValidatedMeldResult {
  valid: boolean;
  type?: OkeyMeldType;
  orderedTileIds: number[];
  points: number;
  reason?: string;
}

/**
 * Validates whether a list of tile IDs forms an authentic Okey 101 Meld:
 * - Pair ('pair'): 2 identical tiles (same effectiveColor & effectiveNumber, or 1 tile + 1 Real Okey)
 * - Group ('group'): 3 or 4 tiles of the same effectiveNumber in distinct colors (with Real Okeys as wildcards)
 * - Run ('run'): 3 to 13 consecutive numbers (1..13) of the same effectiveColor (with Real Okeys as wildcards)
 */
export function validateOkeyMeld(
  tileIds: number[],
  indicatorTileId: number,
  allowPair = false
): ValidatedMeldResult {
  if (!tileIds || tileIds.length < 2) {
    return { valid: false, orderedTileIds: tileIds || [], points: 0, reason: 'En az 3 taş gerekli' };
  }

  const decoded = tileIds.map((id) => decodeOkeyTile(id, indicatorTileId));
  const wildcards = decoded.filter((t) => t.isRealOkey);
  const fixed = decoded.filter((t) => !t.isRealOkey);

  // 1. Check Pair (Çift)
  if (tileIds.length === 2) {
    if (!allowPair) {
      return { valid: false, orderedTileIds: tileIds, points: 0, reason: 'Seri açarken 2 taşlı per olmaz' };
    }
    if (wildcards.length === 2) {
      const pts = decoded[0].effectiveNumber * 2;
      return { valid: true, type: 'pair', orderedTileIds: tileIds, points: pts };
    }
    if (wildcards.length === 1 && fixed.length === 1) {
      const pts = fixed[0].effectiveNumber * 2;
      return { valid: true, type: 'pair', orderedTileIds: [fixed[0].id, wildcards[0].id], points: pts };
    }
    if (
      fixed.length === 2 &&
      fixed[0].effectiveColor === fixed[1].effectiveColor &&
      fixed[0].effectiveNumber === fixed[1].effectiveNumber
    ) {
      return {
        valid: true,
        type: 'pair',
        orderedTileIds: tileIds,
        points: fixed[0].effectiveNumber * 2
      };
    }
    return { valid: false, orderedTileIds: tileIds, points: 0, reason: 'Geçersiz çift' };
  }

  // Must have >= 3 tiles for Group or Run
  if (fixed.length === 0) {
    // All wildcards (very rare, 2 real okeys max in a 106-tile deck)
    return { valid: false, orderedTileIds: tileIds, points: 0 };
  }

  // 2. Check Group (Per: 3 or 4 of same number in different colors)
  if (tileIds.length >= 3 && tileIds.length <= 4) {
    const targetNum = fixed[0].effectiveNumber;
    const allSameNum = fixed.every((t) => t.effectiveNumber === targetNum);
    if (allSameNum) {
      const seenColors = new Set<OkeyTileColor>();
      let distinctColors = true;
      for (const t of fixed) {
        if (seenColors.has(t.effectiveColor)) {
          distinctColors = false;
          break;
        }
        seenColors.add(t.effectiveColor);
      }
      if (distinctColors) {
        return {
          valid: true,
          type: 'group',
          orderedTileIds: [...fixed.map((f) => f.id), ...wildcards.map((w) => w.id)],
          points: targetNum * tileIds.length
        };
      }
    }
  }

  // 3. Check Run (Seri: 3+ consecutive numbers 1..13 of the same color)
  if (tileIds.length >= 3 && tileIds.length <= 13) {
    const targetColor = fixed[0].effectiveColor;
    const allSameColor = fixed.every((t) => t.effectiveColor === targetColor);
    if (allSameColor) {
      const sortedFixed = [...fixed].sort((a, b) => a.effectiveNumber - b.effectiveNumber);
      let hasDuplicateNum = false;
      for (let i = 1; i < sortedFixed.length; i++) {
        if (sortedFixed[i].effectiveNumber === sortedFixed[i - 1].effectiveNumber) {
          hasDuplicateNum = true;
          break;
        }
      }

      if (!hasDuplicateNum) {
        const minFixed = sortedFixed[0].effectiveNumber;
        const maxFixed = sortedFixed[sortedFixed.length - 1].effectiveNumber;
        const span = maxFixed - minFixed + 1;
        const internalGaps = span - sortedFixed.length;

        if (internalGaps >= 0 && internalGaps <= wildcards.length) {
          const remainingWildcards = wildcards.length - internalGaps;
          // Extend upwards toward 13 first, then downwards toward 1 to maximize points
          const addHigh = Math.min(remainingWildcards, 13 - maxFixed);
          const addLow = remainingWildcards - addHigh;
          const startNum = minFixed - addLow;
          const endNum = maxFixed + addHigh;

          if (startNum >= 1 && endNum <= 13) {
            const orderedIds: number[] = [];
            const wildQueue = [...wildcards];
            let fixedPtr = 0;
            let totalPts = 0;

            for (let n = startNum; n <= endNum; n++) {
              totalPts += n;
              if (fixedPtr < sortedFixed.length && sortedFixed[fixedPtr].effectiveNumber === n) {
                orderedIds.push(sortedFixed[fixedPtr].id);
                fixedPtr++;
              } else {
                const w = wildQueue.shift();
                if (w) orderedIds.push(w.id);
              }
            }

            return {
              valid: true,
              type: 'run',
              orderedTileIds: orderedIds,
              points: totalPts
            };
          }
        }
      }
    }
  }

  return {
    valid: false,
    orderedTileIds: tileIds,
    points: 0,
    reason: 'Geçerli bir seri (aynı renk sıralı) veya grup (farklı renk aynı sayı) değil'
  };
}

export interface RackAnalysisResult {
  seriesMelds: ValidatedMeldResult[];
  seriesTotalPoints: number;
  canOpenSeries: boolean; // >= 101 points and leaves >= 1 tile to discard (or finishes hand)
  pairMelds: ValidatedMeldResult[];
  pairCount: number;
  canOpenPairs: boolean; // >= 5 pairs
  unmeldedSeriesTileIds: number[];
  unmeldedPairTileIds: number[];
}

/**
 * Automatically finds the highest-scoring non-overlapping Series/Group melds AND Pairs on a player's rack.
 * Also used by the HUD to display live points (e.g., "108 / 101 Sayı") and by AI bots.
 */
export function analyzeRackHand(
  rackTileIds: number[],
  indicatorTileId: number
): RackAnalysisResult {
  const decoded = rackTileIds.map((id) => decodeOkeyTile(id, indicatorTileId));
  const usedInSeries = new Set<number>();
  const seriesMelds: ValidatedMeldResult[] = [];

  // Separate real Okeys so we can use them to complete high-value sets
  const wildcards = decoded.filter((t) => t.isRealOkey);
  const normals = decoded.filter((t) => !t.isRealOkey);

  // 1. Find Runs (3+ consecutive same color) prioritizing higher numbers first
  for (const color of OKEY_COLORS) {
    const colorTiles = normals
      .filter((t) => t.effectiveColor === color && !usedInSeries.has(t.id))
      .sort((a, b) => a.effectiveNumber - b.effectiveNumber);

    // Extract up to 2 passes of runs (since there are 2 copies of each tile)
    for (let pass = 0; pass < 2; pass++) {
      const avail = colorTiles.filter((t) => !usedInSeries.has(t.id));
      const uniqueByNum = new Map<number, DecodedOkeyTile>();
      for (const t of avail) {
        if (!uniqueByNum.has(t.effectiveNumber)) {
          uniqueByNum.set(t.effectiveNumber, t);
        }
      }
      const nums = Array.from(uniqueByNum.keys()).sort((a, b) => a - b);
      let i = 0;
      while (i < nums.length) {
        const runTiles: DecodedOkeyTile[] = [uniqueByNum.get(nums[i])!];
        let j = i + 1;
        while (j < nums.length && nums[j] === nums[j - 1] + 1) {
          runTiles.push(uniqueByNum.get(nums[j])!);
          j++;
        }
        if (runTiles.length >= 3) {
          const ids = runTiles.map((t) => t.id);
          const check = validateOkeyMeld(ids, indicatorTileId, false);
          if (check.valid) {
            ids.forEach((id) => usedInSeries.add(id));
            seriesMelds.push(check);
          }
        }
        i = j;
      }
    }
  }

  // 2. Find Groups (3 or 4 of same number in distinct colors) from remaining normal tiles
  for (let num = 13; num >= 1; num--) {
    for (let pass = 0; pass < 2; pass++) {
      const byColor = new Map<OkeyTileColor, DecodedOkeyTile>();
      for (const t of normals) {
        if (!usedInSeries.has(t.id) && t.effectiveNumber === num && !byColor.has(t.effectiveColor)) {
          byColor.set(t.effectiveColor, t);
        }
      }
      if (byColor.size >= 3) {
        const ids = Array.from(byColor.values())
          .slice(0, 4)
          .map((t) => t.id);
        const check = validateOkeyMeld(ids, indicatorTileId, false);
        if (check.valid) {
          ids.forEach((id) => usedInSeries.add(id));
          seriesMelds.push(check);
        }
      }
    }
  }

  // 3. Use any available Real Okeys (wildcards) to turn 2-tile high-value near-melds into 3-tile melds,
  // or append to an existing meld
  for (const w of wildcards) {
    if (usedInSeries.has(w.id)) continue;
    let bestCandidateIds: number[] | null = null;
    let bestPts = 0;

    const remNormals = normals.filter((t) => !usedInSeries.has(t.id));
    for (let a = 0; a < remNormals.length; a++) {
      for (let b = a + 1; b < remNormals.length; b++) {
        const cand = [remNormals[a].id, remNormals[b].id, w.id];
        const res = validateOkeyMeld(cand, indicatorTileId, false);
        if (res.valid && res.points > bestPts) {
          bestPts = res.points;
          bestCandidateIds = res.orderedTileIds;
        }
      }
    }

    if (bestCandidateIds) {
      const res = validateOkeyMeld(bestCandidateIds, indicatorTileId, false);
      if (res.valid) {
        bestCandidateIds.forEach((id) => usedInSeries.add(id));
        seriesMelds.push(res);
      }
    } else if (seriesMelds.length > 0) {
      // Try attaching wildcard to an existing meld
      for (let mIdx = 0; mIdx < seriesMelds.length; mIdx++) {
        const tryIds = [...seriesMelds[mIdx].orderedTileIds, w.id];
        const res = validateOkeyMeld(tryIds, indicatorTileId, false);
        if (res.valid) {
          usedInSeries.add(w.id);
          seriesMelds[mIdx] = res;
          break;
        }
      }
    }
  }

  const seriesTotalPoints = seriesMelds.reduce((acc, m) => acc + m.points, 0);
  const unmeldedSeriesTileIds = rackTileIds.filter((id) => !usedInSeries.has(id));

  // 4. Find Pairs (Çift)
  const usedInPairs = new Set<number>();
  const pairMelds: ValidatedMeldResult[] = [];
  for (let i = 0; i < normals.length; i++) {
    if (usedInPairs.has(normals[i].id)) continue;
    for (let j = i + 1; j < normals.length; j++) {
      if (usedInPairs.has(normals[j].id)) continue;
      if (
        normals[i].effectiveColor === normals[j].effectiveColor &&
        normals[i].effectiveNumber === normals[j].effectiveNumber
      ) {
        usedInPairs.add(normals[i].id);
        usedInPairs.add(normals[j].id);
        pairMelds.push({
          valid: true,
          type: 'pair',
          orderedTileIds: [normals[i].id, normals[j].id],
          points: normals[i].effectiveNumber * 2
        });
        break;
      }
    }
  }

  for (const w of wildcards) {
    if (usedInPairs.has(w.id)) continue;
    const singleHigh = normals
      .filter((t) => !usedInPairs.has(t.id))
      .sort((a, b) => b.effectiveNumber - a.effectiveNumber)[0];
    if (singleHigh) {
      usedInPairs.add(singleHigh.id);
      usedInPairs.add(w.id);
      pairMelds.push({
        valid: true,
        type: 'pair',
        orderedTileIds: [singleHigh.id, w.id],
        points: singleHigh.effectiveNumber * 2
      });
    }
  }

  const unmeldedPairTileIds = rackTileIds.filter((id) => !usedInPairs.has(id));

  return {
    seriesMelds,
    seriesTotalPoints,
    canOpenSeries: seriesTotalPoints >= 101 && seriesMelds.length > 0,
    pairMelds,
    pairCount: pairMelds.length,
    canOpenPairs: pairMelds.length >= 5,
    unmeldedSeriesTileIds,
    unmeldedPairTileIds
  };
}

/**
 * Sorts a player's rack by Series/Groups (Seri Diz) or by Pairs (Çift Diz).
 */
export function sortRackTiles(
  rackTileIds: number[],
  indicatorTileId: number,
  mode: 'series' | 'pairs'
): number[] {
  const analysis = analyzeRackHand(rackTileIds, indicatorTileId);
  if (mode === 'series') {
    const meldedFlat = analysis.seriesMelds.flatMap((m) => m.orderedTileIds);
    const remDecoded = analysis.unmeldedSeriesTileIds
      .map((id) => decodeOkeyTile(id, indicatorTileId))
      .sort((a, b) => {
        if (a.isRealOkey !== b.isRealOkey) return a.isRealOkey ? -1 : 1;
        if (a.effectiveColor !== b.effectiveColor) {
          return OKEY_COLORS.indexOf(a.effectiveColor) - OKEY_COLORS.indexOf(b.effectiveColor);
        }
        return a.effectiveNumber - b.effectiveNumber;
      });
    return [...meldedFlat, ...remDecoded.map((t) => t.id)];
  } else {
    const pairsFlat = analysis.pairMelds.flatMap((m) => m.orderedTileIds);
    const remDecoded = analysis.unmeldedPairTileIds
      .map((id) => decodeOkeyTile(id, indicatorTileId))
      .sort((a, b) => b.effectiveNumber - a.effectiveNumber);
    return [...pairsFlat, ...remDecoded.map((t) => t.id)];
  }
}

/**
 * Checks if a single tile (`tileId`) can be laid off (`İşleme`) or swapped with a Real Okey
 * on an existing table meld (`meld`).
 */
export function checkTileLayOffOrOkeySwap(
  tileId: number,
  meld: OkeyTableMeld,
  indicatorTileId: number
): {
  canLayOff: boolean;
  newTileIds?: number[];
  newPoints?: number;
  canSwapOkey: boolean;
  swappedOkeyTileId?: number;
  swappedMeldTileIds?: number[];
} {
  if (meld.type === 'pair') {
    return { canLayOff: false, canSwapOkey: false };
  }

  const candidateTile = decodeOkeyTile(tileId, indicatorTileId);

  // 1. Check if meld contains a Real Okey that this exact tile can replace (Okey Swap / Yerden Okey Alma)
  if (!candidateTile.isRealOkey) {
    const decodedMeld = meld.tileIds.map((id) => decodeOkeyTile(id, indicatorTileId));
    const okeyIdx = decodedMeld.findIndex((t) => t.isRealOkey);
    if (okeyIdx >= 0) {
      const trialIds = [...meld.tileIds];
      const okeyId = trialIds[okeyIdx];
      trialIds[okeyIdx] = tileId;
      // Verify that replacing the Okey at that exact position keeps the meld valid without needing a wildcard
      const fixedTrial = trialIds.map((id) => decodeOkeyTile(id, indicatorTileId));
      const anyWildLeft = fixedTrial.some((t) => t.isRealOkey);
      if (!anyWildLeft) {
        const res = validateOkeyMeld(trialIds, indicatorTileId, false);
        if (res.valid && res.type === meld.type) {
          return {
            canLayOff: true,
            newTileIds: res.orderedTileIds,
            newPoints: res.points,
            canSwapOkey: true,
            swappedOkeyTileId: okeyId,
            swappedMeldTileIds: res.orderedTileIds
          };
        }
      }
    }
  }

  // 2. Check normal Lay Off (İşleme) at start or end of meld
  const tryFront = validateOkeyMeld([tileId, ...meld.tileIds], indicatorTileId, false);
  if (tryFront.valid && tryFront.type === meld.type) {
    return {
      canLayOff: true,
      newTileIds: tryFront.orderedTileIds,
      newPoints: tryFront.points,
      canSwapOkey: false
    };
  }

  const tryBack = validateOkeyMeld([...meld.tileIds, tileId], indicatorTileId, false);
  if (tryBack.valid && tryBack.type === meld.type) {
    return {
      canLayOff: true,
      newTileIds: tryBack.orderedTileIds,
      newPoints: tryBack.points,
      canSwapOkey: false
    };
  }

  return { canLayOff: false, canSwapOkey: false };
}

/**
 * Checks if a discarded tile is an "İşlek Taş" (directly fits any meld currently open on the table).
 */
export function isTilePlayableOnTableMelds(
  tileId: number,
  tableMelds: OkeyTableMeld[],
  indicatorTileId: number
): boolean {
  for (const meld of tableMelds) {
    const check = checkTileLayOffOrOkeySwap(tileId, meld, indicatorTileId);
    if (check.canLayOff || check.canSwapOkey) {
      return true;
    }
  }
  return false;
}

/**
 * Computes end-of-round penalty scores according to authentic Turkish Okey 101 rules.
 */
export function computeRoundScores(
  state: OkeyTableState,
  winnerSeat: number,
  finishType: 'normal' | 'elden' | 'okey_discard' | 'deck_empty'
): [number, number, number, number] {
  const deltas: [number, number, number, number] = [0, 0, 0, 0];

  if (finishType === 'deck_empty') {
    // When deck runs out without anyone finishing, opened players count remaining tiles, unopened get +202
    for (let s = 0; s < 4; s++) {
      const seat = state.seats[s];
      let pen = seat.penaltyScore;
      if (!seat.hasOpened) {
        pen += 202;
      } else {
        let handSum = 0;
        for (const tid of seat.rackTileIds) {
          const dec = decodeOkeyTile(tid, state.indicatorTileId);
          handSum += dec.isRealOkey ? 101 : dec.effectiveNumber;
        }
        pen += seat.openMode === 'pairs' ? handSum * 2 : handSum;
      }
      deltas[s] = pen;
    }
    return deltas;
  }

  const isDoubleFinish = finishType === 'elden' || finishType === 'okey_discard';
  const winnerSeatObj = state.seats[winnerSeat];
  const winnerOpenedPairs = winnerSeatObj?.openMode === 'pairs';
  const multiplier = (isDoubleFinish ? 2 : 1) * (winnerOpenedPairs ? 2 : 1);

  for (let s = 0; s < 4; s++) {
    const seat = state.seats[s];
    if (s === winnerSeat) {
      deltas[s] = seat.penaltyScore - 101 * multiplier;
      continue;
    }

    let basePenalty = 0;
    if (!seat.hasOpened) {
      basePenalty = 202 * (isDoubleFinish ? 2 : 1);
    } else {
      let handSum = 0;
      for (const tid of seat.rackTileIds) {
        const dec = decodeOkeyTile(tid, state.indicatorTileId);
        handSum += dec.isRealOkey ? 101 : dec.effectiveNumber;
      }
      const pairMult = seat.openMode === 'pairs' ? 2 : 1;
      basePenalty = handSum * pairMult * (isDoubleFinish ? 2 : 1);
    }
    deltas[s] = seat.penaltyScore + basePenalty;
  }

  return deltas;
}
