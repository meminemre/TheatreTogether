import React, { useMemo } from 'react';
import * as THREE from 'three';
import {
  OkeyTableState,
  OkeyTileColor,
  SeatInfo,
  DEFAULT_AVATAR_CONFIG
} from '../../types/cinema';
import {
  decodeOkeyTile,
  OKEY_COLOR_HEX
} from '../../utils/okey101Engine';
import { PlayerAvatar } from './PlayerAvatar';

export const OKEY_TABLE_WORLD_POS: [number, number, number] = [10.4, 0, 13.5];

export const OKEY_CHAIR_OFFSETS: {
  seatIndex: number;
  label: string;
  dx: number;
  dz: number;
  rotation: number;
}[] = [
  { seatIndex: 0, label: 'Okey 101 • Güney Koltuk (1)', dx: 0, dz: 1.15, rotation: 0 },
  { seatIndex: 1, label: 'Okey 101 • Doğu Koltuk (2)', dx: 1.15, dz: 0, rotation: Math.PI / 2 },
  { seatIndex: 2, label: 'Okey 101 • Kuzey Koltuk (3)', dx: 0, dz: -1.15, rotation: Math.PI },
  { seatIndex: 3, label: 'Okey 101 • Batı Koltuk (4)', dx: -1.15, dz: 0, rotation: -Math.PI / 2 }
];

export const OKEY_SEATS_CONFIG: SeatInfo[] = OKEY_CHAIR_OFFSETS.map((cfg) => ({
  id: `okey-seat-${cfg.seatIndex}`,
  tier: 0,
  row: 0,
  col: cfg.seatIndex + 1,
  position: [
    OKEY_TABLE_WORLD_POS[0] + cfg.dx,
    0.0,
    OKEY_TABLE_WORLD_POS[2] + cfg.dz
  ],
  rotation: cfg.rotation,
  isBed: false,
  isOkeySeat: true,
  okeySeatIndex: cfg.seatIndex,
  label: cfg.label
}));

// Shared single BoxGeometry(0.06, 0.085, 0.015) for all 3D Okey tiles (castShadow = false)
const SHARED_TILE_GEO = new THREE.BoxGeometry(0.06, 0.085, 0.015);
const SHARED_ISTAKA_BASE_GEO = new THREE.BoxGeometry(0.76, 0.032, 0.11);
const SHARED_ISTAKA_BACK_GEO = new THREE.BoxGeometry(0.76, 0.095, 0.022);
const SHARED_ISTAKA_STEP_GEO = new THREE.BoxGeometry(0.76, 0.042, 0.045);

const SHARED_CHAIR_LEG_GEO = new THREE.CylinderGeometry(0.028, 0.022, 0.42, 8);
const SHARED_CHAIR_SEAT_GEO = new THREE.BoxGeometry(0.56, 0.08, 0.54);
const SHARED_CHAIR_BACK_GEO = new THREE.BoxGeometry(0.54, 0.52, 0.07);
const SHARED_CHAIR_ARM_GEO = new THREE.BoxGeometry(0.06, 0.05, 0.46);

const SHARED_SAUCER_GEO = new THREE.CylinderGeometry(0.065, 0.045, 0.012, 12);
const SHARED_GLASS_LOWER_GEO = new THREE.CylinderGeometry(0.024, 0.032, 0.038, 10);
const SHARED_GLASS_UPPER_GEO = new THREE.CylinderGeometry(0.036, 0.024, 0.042, 10);
const SHARED_TEA_LIQUID_GEO = new THREE.CylinderGeometry(0.032, 0.022, 0.055, 10);

const WALNUT_WOOD_MAT = new THREE.MeshStandardMaterial({
  color: '#5c341e',
  emissive: '#2a160b',
  emissiveIntensity: 0.35,
  roughness: 0.36,
  metalness: 0.1
});
const ISTAKA_WOOD_MAT = new THREE.MeshStandardMaterial({
  color: '#8a5232',
  emissive: '#3d2212',
  emissiveIntensity: 0.38,
  roughness: 0.38,
  metalness: 0.08
});
const GREEN_BAIZE_FELT_MAT = new THREE.MeshLambertMaterial({
  color: '#157347',
  emissive: '#0b4228',
  emissiveIntensity: 0.42
});
const GREEN_INNER_FELT_MAT = new THREE.MeshLambertMaterial({
  color: '#198754',
  emissive: '#0f5132',
  emissiveIntensity: 0.45
});
const GOLD_TRIM_MAT = new THREE.MeshStandardMaterial({
  color: '#fbbf24',
  emissive: '#b45309',
  emissiveIntensity: 0.35,
  roughness: 0.25,
  metalness: 0.85
});
const CAFE_LEATHER_MAT = new THREE.MeshLambertMaterial({
  color: '#9a3412',
  emissive: '#431407',
  emissiveIntensity: 0.35
});
const CAFE_LEATHER_ACTIVE_MAT = new THREE.MeshLambertMaterial({
  color: '#0284c7',
  emissive: '#0369a1',
  emissiveIntensity: 0.4
});
const SAUCER_PORCELAIN_MAT = new THREE.MeshLambertMaterial({
  color: '#f8fafc',
  emissive: '#cbd5e1',
  emissiveIntensity: 0.35
});
const TEA_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  transparent: true,
  opacity: 0.45,
  roughness: 0.1,
  metalness: 0.1
});
const TURKISH_TEA_MAT = new THREE.MeshBasicMaterial({
  color: '#b91c1c'
});
const TILE_IVORY_BODY_MAT = new THREE.MeshBasicMaterial({
  color: '#fefce8'
});
const TILE_OKEY_GOLD_BODY_MAT = new THREE.MeshBasicMaterial({
  color: '#fef08a'
});

// Module-scope cache for the 53 distinct tile face materials (4 colors * 13 numbers + False Joker)
const TILE_FACE_MATERIAL_CACHE = new Map<string, THREE.MeshBasicMaterial>();

function getTileFaceMaterial(
  color: OkeyTileColor,
  number: number,
  isFalseJoker: boolean,
  isRealOkey: boolean
): THREE.MeshBasicMaterial {
  const key = `${color}_${number}_${isFalseJoker ? 'fj' : 'n'}_${isRealOkey ? 'ok' : 'r'}`;
  const cached = TILE_FACE_MATERIAL_CACHE.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Ivory melamine background
    ctx.fillStyle = isRealOkey ? '#fef9c3' : '#fffbeb';
    ctx.fillRect(0, 0, 128, 180);

    // Subtle border
    ctx.strokeStyle = isRealOkey ? '#eab308' : '#d6d3d1';
    ctx.lineWidth = isRealOkey ? 6 : 4;
    ctx.strokeRect(3, 3, 122, 174);

    const hex = OKEY_COLOR_HEX[color] || '#dc2626';

    if (isFalseJoker) {
      // False Okey (Sahte Okey) star emblem + effective number
      ctx.fillStyle = hex;
      ctx.font = 'bold 46px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 64, 58);

      ctx.font = 'bold 44px Inter, system-ui, sans-serif';
      ctx.fillText(String(number), 64, 118);

      ctx.fillStyle = '#78716c';
      ctx.font = 'bold 16px Inter, system-ui, sans-serif';
      ctx.fillText('SAHTE', 64, 154);
    } else {
      // Classic bold Turkish Okey tile number
      ctx.fillStyle = hex;
      ctx.font = 'bold 76px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(number), 64, 76);

      // Authentic carved recessed circular dimple below the number
      ctx.beginPath();
      ctx.arc(64, 138, 16, 0, Math.PI * 2);
      ctx.fillStyle = hex;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(64, 138, 9, 0, Math.PI * 2);
      ctx.fillStyle = isRealOkey ? '#fef9c3' : '#fffbeb';
      ctx.fill();

      if (isRealOkey) {
        ctx.fillStyle = '#ca8a04';
        ctx.font = 'bold 16px Inter, system-ui, sans-serif';
        ctx.fillText('★ OKEY ★', 64, 22);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshBasicMaterial({ map: tex });
  TILE_FACE_MATERIAL_CACHE.set(key, mat);
  return mat;
}

function createOkeyOverheadSignTexture(
  statusText: string,
  indicatorText: string,
  turnText: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#091912';
    ctx.fillRect(0, 0, 768, 192);

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 756, 180);

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 34px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🎲 OKEY 101 TABLE (YÜZBİR OKEY)', 384, 52);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 24px Inter, system-ui, sans-serif';
    ctx.fillText(statusText, 384, 102);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`${indicatorText}  •  ${turnText}`, 384, 152);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface OkeyTileMeshProps {
  tileId: number;
  indicatorTileId: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  faceDown?: boolean;
}

const DEFAULT_TILE_ROTATION: [number, number, number] = [0, 0, 0];

const OkeyTileMesh: React.FC<OkeyTileMeshProps> = React.memo(
  ({ tileId, indicatorTileId, position, rotation = DEFAULT_TILE_ROTATION, faceDown = false }) => {
    const decoded = useMemo(
      () => decodeOkeyTile(tileId, indicatorTileId),
      [tileId, indicatorTileId]
    );

    const materials = useMemo(() => {
      const bodyMat = decoded.isRealOkey ? TILE_OKEY_GOLD_BODY_MAT : TILE_IVORY_BODY_MAT;
      if (faceDown) {
        return [bodyMat, bodyMat, bodyMat, bodyMat, bodyMat, bodyMat];
      }
      const faceMat = getTileFaceMaterial(
        decoded.effectiveColor,
        decoded.effectiveNumber,
        decoded.isFalseJoker,
        decoded.isRealOkey
      );
      // BoxGeometry material indices: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z (Front Face), 5:-Z (Back Face)
      return [bodyMat, bodyMat, bodyMat, bodyMat, faceMat, bodyMat];
    }, [decoded, faceDown]);

    return (
      <mesh
        position={position}
        rotation={rotation}
        geometry={SHARED_TILE_GEO}
        material={materials}
        castShadow={false}
        receiveShadow={false}
      />
    );
  }
);

interface Okey101Table3DProps {
  okeyState: OkeyTableState;
  currentSeatId?: string | null;
  onSelectOkeySeat?: (seat: SeatInfo) => void;
}

export const Okey101Table3D: React.FC<Okey101Table3DProps> = ({
  okeyState,
  currentSeatId,
  onSelectOkeySeat
}) => {
  const indicatorDecoded = useMemo(
    () => decodeOkeyTile(okeyState.indicatorTileId, okeyState.indicatorTileId),
    [okeyState.indicatorTileId]
  );

  const okeyNumber = indicatorDecoded.effectiveNumber === 13 ? 1 : indicatorDecoded.effectiveNumber + 1;
  const colorNameTr =
    indicatorDecoded.effectiveColor === 'red'
      ? 'Kırmızı'
      : indicatorDecoded.effectiveColor === 'black'
      ? 'Siyah'
      : indicatorDecoded.effectiveColor === 'blue'
      ? 'Mavi'
      : 'Sarı';

  const seatedCount = okeyState.seats.filter((s) => Boolean(s.playerId)).length;
  const statusLine =
    okeyState.status === 'waiting'
      ? `4 Players — Press [E] on Chair to Sit (${seatedCount}/4 Seated)`
      : okeyState.status === 'round_over'
      ? okeyState.lastRoundResult?.summaryText || 'El Bitti — Yeni El Bekleniyor'
      : `El #${okeyState.roundNumber} • Ortada ${okeyState.deckCount} Taş • Açılan ${okeyState.tableMelds.length} Per`;

  const indicatorLine = `Gösterge: ${colorNameTr} ${indicatorDecoded.effectiveNumber} (Okey: ${colorNameTr} ${okeyNumber})`;
  const activeSeat = okeyState.seats[okeyState.currentTurnSeat];
  const turnLine =
    okeyState.status === 'playing'
      ? `Sıra: ${activeSeat?.username || `Koltuk ${okeyState.currentTurnSeat + 1}`}`
      : 'Masaya Oturmak İçin Sandalyeye Yaklaşıp [E] Basın';

  const signTex = useMemo(
    () => createOkeyOverheadSignTexture(statusLine, indicatorLine, turnLine),
    [statusLine, indicatorLine, turnLine]
  );

  // Corner positions for the 4 Turkish tea glasses & discard piles
  const cornerConfigs = useMemo(
    () => [
      // Seat 0 (South) discards to South-East corner (+X, +Z)
      { seatIndex: 0, discardPos: [0.52, 0.79, 0.48] as [number, number, number], teaPos: [-0.71, 0.80, 0.71] as [number, number, number], rotY: 0 },
      // Seat 1 (East) discards to North-East corner (+X, -Z)
      { seatIndex: 1, discardPos: [0.48, 0.79, -0.52] as [number, number, number], teaPos: [0.71, 0.80, 0.71] as [number, number, number], rotY: Math.PI / 2 },
      // Seat 2 (North) discards to North-West corner (-X, -Z)
      { seatIndex: 2, discardPos: [-0.52, 0.79, -0.48] as [number, number, number], teaPos: [0.71, 0.80, -0.71] as [number, number, number], rotY: Math.PI },
      // Seat 3 (West) discards to South-West corner (-X, +Z)
      { seatIndex: 3, discardPos: [-0.48, 0.79, 0.52] as [number, number, number], teaPos: [-0.71, 0.80, -0.71] as [number, number, number], rotY: -Math.PI / 2 }
    ],
    []
  );

  // 4 Wooden Istaka Racks positioned along each edge of the table
  const rackEdgeConfigs = useMemo(
    () => [
      { seatIndex: 0, pos: [0, 0.80, 0.67] as [number, number, number], rotY: 0 },
      { seatIndex: 1, pos: [0.67, 0.80, 0] as [number, number, number], rotY: Math.PI / 2 },
      { seatIndex: 2, pos: [0, 0.80, -0.67] as [number, number, number], rotY: Math.PI },
      { seatIndex: 3, pos: [-0.67, 0.80, 0] as [number, number, number], rotY: -Math.PI / 2 }
    ],
    []
  );

  return (
    <>
      <group position={OKEY_TABLE_WORLD_POS}>
        {/* 1. Decorative Turkish Café Lounge Carpet Under Okey Table */}
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[2.25, 32]} />
          <meshLambertMaterial color="#7c2d12" emissive="#451a03" emissiveIntensity={0.45} />
        </mesh>
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.98, 2.18, 32]} />
          <meshBasicMaterial color="#fbbf24" />
        </mesh>

        {/* 2. Classic Walnut Pedestal & 4 Table Legs */}
        <mesh position={[0, 0.37, 0]} material={WALNUT_WOOD_MAT}>
          <cylinderGeometry args={[0.22, 0.32, 0.72, 12]} />
        </mesh>
        {[
          [-0.65, -0.65],
          [0.65, -0.65],
          [-0.65, 0.65],
          [0.65, 0.65]
        ].map(([lx, lz], idx) => (
          <mesh key={`tleg-${idx}`} position={[lx, 0.37, lz]} material={WALNUT_WOOD_MAT}>
            <cylinderGeometry args={[0.045, 0.032, 0.74, 8]} />
          </mesh>
        ))}

        {/* 3. Square Green-Baize (Felt) Okey Tabletop (1.68m x 1.68m at Y = 0.76m) */}
        <mesh position={[0, 0.74, 0]} material={WALNUT_WOOD_MAT}>
          <boxGeometry args={[1.72, 0.06, 1.72]} />
        </mesh>
        <mesh position={[0, 0.772, 0]} material={GREEN_BAIZE_FELT_MAT}>
          <boxGeometry args={[1.56, 0.016, 1.56]} />
        </mesh>
        {/* Inner Melding Zone Felt Frame */}
        <mesh position={[0, 0.781, 0]} rotation={[-Math.PI / 2, 0, 0]} material={GREEN_INNER_FELT_MAT}>
          <planeGeometry args={[1.08, 1.08]} />
        </mesh>

        {/* 4 Raised Walnut Wooden Borders & Gold Corner Trim */}
        <mesh position={[0, 0.79, 0.82]} material={WALNUT_WOOD_MAT}>
          <boxGeometry args={[1.72, 0.045, 0.08]} />
        </mesh>
        <mesh position={[0, 0.79, -0.82]} material={WALNUT_WOOD_MAT}>
          <boxGeometry args={[1.72, 0.045, 0.08]} />
        </mesh>
        <mesh position={[0.82, 0.79, 0]} material={WALNUT_WOOD_MAT}>
          <boxGeometry args={[0.08, 0.045, 1.56]} />
        </mesh>
        <mesh position={[-0.82, 0.79, 0]} material={WALNUT_WOOD_MAT}>
          <boxGeometry args={[0.08, 0.045, 1.56]} />
        </mesh>

        {/* 5. 4 Corner Turkish Tea Glasses (İnce Belli Çay Bardağı) */}
        {cornerConfigs.map((c) => (
          <group key={`tea-${c.seatIndex}`} position={c.teaPos}>
            <mesh position={[0, 0.006, 0]} geometry={SHARED_SAUCER_GEO} material={SAUCER_PORCELAIN_MAT} />
            <mesh position={[0, 0.028, 0]} geometry={SHARED_GLASS_LOWER_GEO} material={TEA_GLASS_MAT} />
            <mesh position={[0, 0.066, 0]} geometry={SHARED_GLASS_UPPER_GEO} material={TEA_GLASS_MAT} />
            <mesh position={[0, 0.04, 0]} geometry={SHARED_TEA_LIQUID_GEO} material={TURKISH_TEA_MAT} />
          </group>
        ))}

        {/* 6. Center Draw Deck Stack (Ortadaki Desteler) & Face-Up Indicator Tile (Gösterge Taşı) */}
        <group position={[0, 0.785, 0]}>
          {/* Brass Center Tray */}
          <mesh position={[0, 0.004, 0]} material={WALNUT_WOOD_MAT}>
            <boxGeometry args={[0.28, 0.008, 0.18]} />
          </mesh>

          {/* Remaining Draw Stack Visual Layers */}
          {okeyState.deckCount > 0 &&
            Array.from({ length: Math.min(6, Math.ceil(okeyState.deckCount / 12)) }).map(
              (_, stackIdx) => (
                <OkeyTileMesh
                  key={`deck-layer-${stackIdx}`}
                  tileId={0}
                  indicatorTileId={okeyState.indicatorTileId}
                  position={[-0.045, 0.016 + stackIdx * 0.015, 0]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  faceDown={true}
                />
              )
            )}

          {/* Upward-Facing Indicator Tile (Gösterge Taşı) */}
          <OkeyTileMesh
            tileId={okeyState.indicatorTileId}
            indicatorTileId={okeyState.indicatorTileId}
            position={[0.052, 0.022, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            faceDown={false}
          />
        </group>

        {/* 7. 4 Corner Discard Piles (Atılan Taşlar — Visible in 3D) */}
        {cornerConfigs.map((c) => {
          const seat = okeyState.seats[c.seatIndex];
          const discards = seat?.discards || [];
          const visibleStack = discards.slice(-4);
          return (
            <group
              key={`discard-pile-${c.seatIndex}`}
              position={c.discardPos}
              rotation={[0, c.rotY, 0]}
            >
              {visibleStack.map((tid, idx) => (
                <OkeyTileMesh
                  key={`disc-${c.seatIndex}-${idx}-${tid}`}
                  tileId={tid}
                  indicatorTileId={okeyState.indicatorTileId}
                  position={[0, 0.008 + idx * 0.015, 0]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  faceDown={false}
                />
              ))}
            </group>
          );
        })}

        {/* 8. All Opened Melds on the Green Baize Felt (Visible to Everyone Around the Table!) */}
        <group position={[0, 0.79, 0]}>
          {okeyState.tableMelds.slice(0, 12).map((meld, meldIdx) => {
            // Arrange melds in 2 columns x 6 rows on the green felt around the center tray
            const col = meldIdx % 2;
            const row = Math.floor(meldIdx / 2);
            const baseX = col === 0 ? -0.34 : 0.14;
            const baseZ = -0.38 + row * 0.14;

            return (
              <group key={meld.id} position={[baseX, 0, baseZ]}>
                {meld.tileIds.map((tid, tIdx) => (
                  <OkeyTileMesh
                    key={`${meld.id}-${tIdx}-${tid}`}
                    tileId={tid}
                    indicatorTileId={okeyState.indicatorTileId}
                    position={[tIdx * 0.044, 0.008, 0]}
                    rotation={[-Math.PI / 2, 0, 0]}
                    faceDown={false}
                  />
                ))}
              </group>
            );
          })}
        </group>

        {/* 9. 4 Angled Wooden 3D Tile Racks (Istaka) with Live 3D Tiles Visible to External Spectators */}
        {rackEdgeConfigs.map((rCfg) => {
          const seat = okeyState.seats[rCfg.seatIndex];
          const rackTiles = seat?.rackTileIds || [];
          const isTurn =
            okeyState.status === 'playing' && okeyState.currentTurnSeat === rCfg.seatIndex;

          return (
            <group
              key={`istaka-rack-${rCfg.seatIndex}`}
              position={rCfg.pos}
              rotation={[0, rCfg.rotY, 0]}
            >
              {/* Wooden Istaka Base & Angled Backboard */}
              <mesh
                position={[0, 0.016, 0]}
                geometry={SHARED_ISTAKA_BASE_GEO}
                material={ISTAKA_WOOD_MAT}
              />
              <mesh
                position={[0, 0.052, -0.032]}
                rotation={[0.28, 0, 0]}
                geometry={SHARED_ISTAKA_BACK_GEO}
                material={ISTAKA_WOOD_MAT}
              />
              <mesh
                position={[0, 0.022, 0.018]}
                geometry={SHARED_ISTAKA_STEP_GEO}
                material={WALNUT_WOOD_MAT}
              />

              {/* Active Turn Gold Indicator Bar along front of Istaka */}
              {isTurn && (
                <mesh position={[0, 0.034, 0.056]} material={GOLD_TRIM_MAT}>
                  <boxGeometry args={[0.76, 0.012, 0.012]} />
                </mesh>
              )}

              {/* Render all tiles currently on this player's rack in 2 rows (up to 11 per row) */}
              {rackTiles.slice(0, 22).map((tid, idx) => {
                const row = idx < 11 ? 0 : 1;
                const col = idx < 11 ? idx : idx - 11;
                const xPos = -0.31 + col * 0.062;
                const yPos = row === 0 ? 0.074 : 0.048;
                const zPos = row === 0 ? -0.015 : 0.024;

                return (
                  <OkeyTileMesh
                    key={`rack3d-${rCfg.seatIndex}-${idx}-${tid}`}
                    tileId={tid}
                    indicatorTileId={okeyState.indicatorTileId}
                    position={[xPos, yPos, zPos]}
                    rotation={[-0.28, 0, 0]}
                    faceDown={false}
                  />
                );
              })}
            </group>
          );
        })}

        {/* 10. 4 Ergonomic Wooden/Leather Cafe Chairs Around the Table */}
        {OKEY_SEATS_CONFIG.map((seatInfo, idx) => {
          const seatState = okeyState.seats[idx];
          const isOccupied = Boolean(seatState?.playerId);
          const isCurrent = currentSeatId === seatInfo.id;
          const relX = seatInfo.position[0] - OKEY_TABLE_WORLD_POS[0];
          const relZ = seatInfo.position[2] - OKEY_TABLE_WORLD_POS[2];

          return (
            <group
              key={seatInfo.id}
              position={[relX, 0, relZ]}
              rotation={[0, seatInfo.rotation, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectOkeySeat?.(seatInfo);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              {/* Floor Ring Highlight */}
              <mesh position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.32, 0.4, 24]} />
                <meshBasicMaterial
                  color={isCurrent ? '#38bdf8' : isOccupied ? '#f59e0b' : '#10b981'}
                />
              </mesh>

              {/* 4 Chair Legs */}
              {[
                [-0.22, -0.22],
                [0.22, -0.22],
                [-0.22, 0.22],
                [0.22, 0.22]
              ].map(([cx, cz], lIdx) => (
                <mesh
                  key={`cleg-${lIdx}`}
                  position={[cx, 0.21, cz]}
                  geometry={SHARED_CHAIR_LEG_GEO}
                  material={WALNUT_WOOD_MAT}
                />
              ))}

              {/* Leather Seat Cushion (Top at Y = 0.42m to match global avatar sitting height) */}
              <mesh
                position={[0, 0.38, 0]}
                geometry={SHARED_CHAIR_SEAT_GEO}
                material={isCurrent ? CAFE_LEATHER_ACTIVE_MAT : CAFE_LEATHER_MAT}
              />

              {/* Curved Wooden Backrest & Armrests */}
              <mesh
                position={[0, 0.68, 0.24]}
                rotation={[0.08, 0, 0]}
                geometry={SHARED_CHAIR_BACK_GEO}
                material={WALNUT_WOOD_MAT}
              />
              <mesh
                position={[-0.26, 0.54, 0.02]}
                geometry={SHARED_CHAIR_ARM_GEO}
                material={WALNUT_WOOD_MAT}
              />
              <mesh
                position={[0.26, 0.54, 0.02]}
                geometry={SHARED_CHAIR_ARM_GEO}
                material={WALNUT_WOOD_MAT}
              />
            </group>
          );
        })}

        {/* 11. Warm Café Pendant Lamp, Overhead Point Lights & Floating 2-Sided Okey 101 Sign */}
        {/* Dedicated Overhead Tabletop & Lounge Point Lights (Zero Shadow, Strictly Confined to Lobby Z > 4) */}
        <pointLight
          position={[0, 2.55, 0]}
          color="#fff4cc"
          intensity={14}
          distance={9.5}
          decay={1.15}
          castShadow={false}
        />
        <pointLight
          position={[0, 1.48, 0]}
          color="#fffaed"
          intensity={8}
          distance={5.5}
          decay={1.1}
          castShadow={false}
        />

        <group position={[0, 3.4, 0]}>
          {/* Ceiling Cord */}
          <mesh position={[0, 1.2, 0]} material={WALNUT_WOOD_MAT}>
            <cylinderGeometry args={[0.015, 0.015, 2.4, 8]} />
          </mesh>
          {/* Brass Shade (Outer) */}
          <mesh position={[0, 0.1, 0]} material={GOLD_TRIM_MAT}>
            <coneGeometry args={[0.58, 0.34, 24, 1, true]} />
          </mesh>
          {/* Inner Warm Reflective Liner */}
          <mesh position={[0, 0.095, 0]}>
            <coneGeometry args={[0.56, 0.32, 24, 1, true]} />
            <meshBasicMaterial color="#fef08a" side={THREE.BackSide} />
          </mesh>
          {/* Warm Glowing Bulb */}
          <mesh position={[0, -0.02, 0]}>
            <sphereGeometry args={[0.12, 14, 14]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          {/* Soft Volumetric-Style Warm Halo Ring Under Lamp */}
          <mesh position={[0, -0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.12, 0.54, 24]} />
            <meshBasicMaterial
              color="#fde047"
              transparent
              opacity={0.38}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* Floating Overhead Signboard */}
          <group position={[0, -0.58, 0]}>
            <mesh material={WALNUT_WOOD_MAT}>
              <boxGeometry args={[2.56, 0.64, 0.08]} />
            </mesh>
            <mesh position={[0, 0, 0.045]}>
              <planeGeometry args={[2.48, 0.58]} />
              <meshBasicMaterial map={signTex} />
            </mesh>
            <mesh position={[0, 0, -0.045]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[2.48, 0.58]} />
              <meshBasicMaterial map={signTex} />
            </mesh>
          </group>
        </group>
      </group>

      {/* 12. Render Seated AI Bot Avatars Around the Okey 101 Table */}
      {okeyState.seats.map((seat, idx) => {
        if (!seat.isBot || !seat.playerId) return null;
        const chairInfo = OKEY_SEATS_CONFIG[idx];
        if (!chairInfo) return null;

        return (
          <PlayerAvatar
            key={`okey-bot-avatar-${idx}-${seat.playerId}`}
            player={{
              id: seat.playerId,
              username: seat.username || `Okey Bot ${idx + 1}`,
              color: seat.color || '#10b981',
              role: 'user',
              avatarConfig: seat.avatarConfig || DEFAULT_AVATAR_CONFIG,
              position: [
                chairInfo.position[0],
                chairInfo.position[1] + 0.42,
                chairInfo.position[2]
              ],
              rotation: chairInfo.rotation,
              isSitting: true,
              seatId: chairInfo.id
            }}
            isSelf={false}
          />
        );
      })}
    </>
  );
};
