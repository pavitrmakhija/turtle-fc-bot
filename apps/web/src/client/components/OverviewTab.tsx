import { Coins, RefreshCw, Shield, Swords, Trophy, Users } from "lucide-react";
import type { DashboardUser, OverviewResponse } from "../types";

interface OverviewTabProps {
  overview: OverviewResponse | null;
  onRefresh: () => void;
  onToast: (msg: string, isErr?: boolean) => void;
}

export function OverviewTab({ overview, onRefresh, onToast }: OverviewTabProps) {
  if (!overview) {
    return <div className="py-12 text-center text-sm text-slate-400">Loading live server stats...</div>;
  }

  const grantCoins = async (user: DashboardUser, delta: number) => {
    const res = await fetch(`/api/users/${user.id}/coins`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta }),
    });
    if (!res.ok) {
      onToast("Failed to update coins", true);
      return;
    }
    onToast(`Granted +${delta} Coins to ${user.username}`);
    onRefresh();
  };

  const resetCooldowns = async (user: DashboardUser) => {
    const res = await fetch(`/api/users/${user.id}/reset-cooldowns`, { method: "POST" });
    if (!res.ok) {
      onToast("Failed to reset cooldowns", true);
      return;
    }
    onToast(`Reset Daily & Weekly pack timers for ${user.username}`);
    onRefresh();
  };

  const stats = [
    { label: "Players", value: overview.counts.playerCount, icon: Users },
    { label: "Managers", value: overview.counts.managerCount, icon: Shield },
    { label: "Discord Users", value: overview.counts.userCount, icon: Coins },
    { label: "Duels Played", value: overview.counts.duelCount, icon: Swords },
    { label: "Pro Clubs", value: overview.counts.clubCount, icon: Trophy },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-white/10 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{s.label}</span>
              <s.icon className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">{s.value.toLocaleString()}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-[#111827] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-white">Players Wallet & Admin Controls</h3>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          {overview.users.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No Discord users recorded yet — run `/daily` in Discord to appear here.
            </p>
          ) : (
            <div className="space-y-2">
              {overview.users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/70 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-white">{u.username}</div>
                    <div className="text-slate-400">
                      🪙 {u.coins.toLocaleString()} Coins • {u.wins}W-{u.draws}D-{u.losses}L • ELO {u.tacticsRating}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => grantCoins(u, 500)}
                      className="rounded bg-emerald-600/20 px-2 py-1 font-medium text-emerald-300 hover:bg-emerald-600/35"
                    >
                      +500 🪙
                    </button>
                    <button
                      type="button"
                      onClick={() => resetCooldowns(u)}
                      className="rounded bg-sky-600/20 px-2 py-1 font-medium text-sky-300 hover:bg-sky-600/35"
                    >
                      Reset Packs
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111827] p-4">
          <h3 className="mb-3 font-semibold text-white">Pro Clubs League Table</h3>
          {overview.clubs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No Pro Clubs founded yet — run `/proclub create` in Discord.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="py-2">Club</th>
                    <th className="py-2 text-center">Div</th>
                    <th className="py-2 text-center">W-D-L</th>
                    <th className="py-2 text-center">GD</th>
                    <th className="py-2 text-right">PTS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {overview.clubs.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 font-medium text-white">
                        [{c.tag}] {c.name}
                      </td>
                      <td className="py-2 text-center text-slate-300">{c.division}</td>
                      <td className="py-2 text-center text-slate-300">
                        {c.wins}-{c.draws}-{c.losses}
                      </td>
                      <td className="py-2 text-center text-slate-300">{c.goalsFor - c.goalsAgainst}</td>
                      <td className="py-2 text-right font-bold text-emerald-400">{c.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
