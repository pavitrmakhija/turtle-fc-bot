import { useMemo, useState } from "react";
import { Edit3, Plus, Search } from "lucide-react";
import type { DashboardPlayer, Position } from "../types";

interface PlayersTabProps {
  players: DashboardPlayer[];
  onEdit: (player: DashboardPlayer) => void;
  onAdd: () => void;
}

type SortKey = "overall" | "pac" | "sho" | "pas" | "dri" | "def" | "phy" | "name";

export function PlayersTab({ players, onEdit, onAdd }: PlayersTabProps) {
  const [query, setQuery] = useState("");
  const [posFilter, setPosFilter] = useState<"ALL" | Position>("ALL");
  const [clubFilter, setClubFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("overall");

  const clubs = useMemo(
    () => Array.from(new Set(players.map((p) => p.club))).sort(),
    [players],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...players]
      .filter((p) => (posFilter === "ALL" ? true : p.position === posFilter))
      .filter((p) => (clubFilter === "ALL" ? true : p.club === clubFilter))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.club.toLowerCase().includes(q) ||
          p.nation.toLowerCase().includes(q) ||
          p.playStyle.toLowerCase().includes(q) ||
          p.exactPos.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        if (sortBy === "name") return a.name.localeCompare(b.name);
        return b[sortBy] - a[sortBy] || a.id - b.id;
      });
  }, [players, query, posFilter, clubFilter, sortBy]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#111827] p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search player, club, nation, PlayStyle..."
            className="w-full rounded-lg border border-white/10 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1">
          {(["ALL", "FWD", "MID", "DEF", "GK"] as const).map((pos) => (
            <button
              key={pos}
              type="button"
              onClick={() => setPosFilter(pos)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                posFilter === pos
                  ? "bg-emerald-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {pos}
            </button>
          ))}
        </div>

        <select
          value={clubFilter}
          onChange={(e) => setClubFilter(e.target.value)}
          className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
        >
          <option value="ALL">All Clubs ({clubs.length})</option>
          {clubs.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
        >
          <option value="overall">Sort: OVR</option>
          <option value="pac">Sort: PAC</option>
          <option value="sho">Sort: SHO</option>
          <option value="pas">Sort: PAS</option>
          <option value="dri">Sort: DRI</option>
          <option value="def">Sort: DEF</option>
          <option value="phy">Sort: PHY</option>
          <option value="name">Sort: Name</option>
        </select>

        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          Add Player
        </button>
      </div>

      <div className="text-xs text-slate-400">
        Showing <span className="font-semibold text-white">{filtered.length}</span> of{" "}
        {players.length} footballers — click any row to edit stats, PlayStyle, or positions.
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#111827]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-white/10 bg-slate-900/70 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">OVR</th>
              <th className="px-4 py-3">Player</th>
              <th className="px-4 py-3">Pos</th>
              <th className="px-4 py-3">Club / Nation</th>
              <th className="px-4 py-3">PlayStyle & Trait</th>
              <th className="px-3 py-3 text-center">PAC</th>
              <th className="px-3 py-3 text-center">SHO</th>
              <th className="px-3 py-3 text-center">PAS</th>
              <th className="px-3 py-3 text-center">DRI</th>
              <th className="px-3 py-3 text-center">DEF</th>
              <th className="px-3 py-3 text-center">PHY</th>
              <th className="px-4 py-3 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.map((p) => (
              <tr
                key={p.id}
                onClick={() => onEdit(p)}
                className="cursor-pointer transition hover:bg-white/[0.04]"
              >
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-flex h-7 w-9 items-center justify-center rounded-md text-xs font-bold ${
                      p.overall >= 90
                        ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                        : p.overall >= 85
                          ? "bg-sky-500/20 text-sky-300"
                          : "bg-slate-800 text-slate-200"
                    }`}
                  >
                    {p.overall}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-white">{p.name}</div>
                  <div className="text-xs text-slate-400">#{p.id}</div>
                </td>
                <td className="px-4 py-2.5">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-200">
                    {p.exactPos}
                  </span>
                  {p.altPositions.length > 0 && (
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {p.altPositions.join(", ")}
                    </div>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <div className="text-slate-200">{p.club}</div>
                  <div className="text-xs text-slate-400">{p.nation}</div>
                </td>
                <td className="px-4 py-2.5">
                  <span className="inline-block rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                    {p.playStyle}
                  </span>
                  <div className="mt-0.5 text-xs text-slate-400">{p.trait}</div>
                </td>
                <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-200">{p.pac}</td>
                <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-200">{p.sho}</td>
                <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-200">{p.pas}</td>
                <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-200">{p.dri}</td>
                <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-200">{p.def}</td>
                <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-200">{p.phy}</td>
                <td className="px-4 py-2.5 text-right">
                  <Edit3 className="ml-auto h-4 w-4 text-slate-400" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
