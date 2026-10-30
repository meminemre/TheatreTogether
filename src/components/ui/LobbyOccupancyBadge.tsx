import React from 'react';
import { Users, Armchair, Footprints } from 'lucide-react';
import { TheaterOccupancy } from '../../types/cinema';

interface LobbyOccupancyBadgeProps {
  occupancy: TheaterOccupancy;
  isInLobby: boolean;
}

/**
 * Sleek In-Lobby Occupancy Counter Badge:
 * - Appears when the player is exploring the theater lobby (Z > 0).
 * - Displays real-time breakdown of players sitting in the auditorium vs wandering in the lobby.
 * - Conforms to Three.js design guidelines: solid/alpha background (no backdrop-filter stall), static indicator.
 */
export const LobbyOccupancyBadge: React.FC<LobbyOccupancyBadgeProps> = ({
  occupancy,
  isInLobby
}) => {
  if (!isInLobby) return null;

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-30 select-none pointer-events-auto transition-opacity duration-300 animate-fadeIn"
      title="Canlı Doluluk: Sinema Salonu ve Lobi Katılımcıları"
    >
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-[#0c0c0e]/95 border border-white/[0.1] shadow-xl text-xs text-[#f4f4f6]">
        {/* Lobby Tag */}
        <div className="flex items-center gap-1.5 pr-2 border-r border-white/[0.08] text-[#94a3b8] font-medium text-[11px]">
          <Users className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span className="hidden sm:inline">Lobi Doluluk</span>
          <span className="sm:hidden">Lobi</span>
        </div>

        {/* Auditorium Seated Counter */}
        <div
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#052e16]/80 border border-[#10b981]/30 text-[#4ade80] font-mono text-[11px]"
          title="Sinema salonunda koltuğa veya yatağa oturmuş izleyiciler"
        >
          <Armchair className="w-3.5 h-3.5 shrink-0 text-[#10b981]" />
          <span className="font-semibold">{occupancy.auditoriumSeated}</span>
          <span className="hidden md:inline text-[10px] text-[#86efac]/80 font-sans">Salonda</span>
        </div>

        {/* Lobby Wandering Counter */}
        <div
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#082f49]/80 border border-[#0284c7]/30 text-[#38bdf8] font-mono text-[11px]"
          title="Lobi ve fuaye alanında gezen katılımcılar"
        >
          <Footprints className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
          <span className="font-semibold">{occupancy.lobbyWandering}</span>
          <span className="hidden md:inline text-[10px] text-[#7dd3fc]/80 font-sans">Lobide</span>
        </div>

        {/* Total Badge */}
        <div className="text-[10px] font-mono text-[#64748b] pl-1 hidden lg:inline">
          ({occupancy.total} toplam)
        </div>
      </div>
    </div>
  );
};
