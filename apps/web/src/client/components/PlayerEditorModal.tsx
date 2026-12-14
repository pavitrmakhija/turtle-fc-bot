import { useState } from "react";
import { Save, X } from "lucide-react";
import {
  EXACT_POSITIONS,
  PLAYSTYLES,
  TRAITS,
  type DashboardPlayer,
  type Position,
} from "../types";

interface PlayerEditorModalProps {
  player: DashboardPlayer | null; // null => creating new player
  onClose: () => void;
  onSaved: (saved: DashboardPlayer, created: boolean) => void;
  onError: (msg: string) => void;
}

const STAT_KEYS = ["overall", "pac", "sho", "pas", "dri", "def", "phy"] as const;

export function PlayerEditorModal({
  player,
  onClose,
  onSaved,
  onError,
}: PlayerEditorModalProps) {
  const isNew = !player;
  const [form, setForm] = useState({
    name: player?.name ?? "",
    shortName: player?.shortName ?? "",
    club: player?.club ?? "Real Madrid",
    nation: player?.nation ?? "Spain",
    position: (player?.position ?? "FWD") as Position,
    exactPos: player?.exactPos ?? "ST",
    altPositions: player?.altPositions ?? ([] as string[]),
    overall: player?.overall ?? 84,
    pac: player?.pac ?? 84,
    sho: player?.sho ?? 84,
    pas: player?.pas ?? 80,
    dri: player?.dri ?? 84,
    def: player?.def ?? 55,
    phy: player?.phy ?? 78,
    playStyle: player?.playStyle ?? "Finesse Expert",
    trait: player?.trait ?? "Finesse Shot",
    aliasesText: player?.aliases.join(", ") ?? "",
  });
  const [saving, setSaving] = useState(false);

  const toggleAltPos = (pos: string) => {
    setForm((prev) => ({
      ...prev,
      altPositions: prev.altPositions.includes(pos)
        ? prev.altPositions.filter((p) => p !== pos)
        : [...prev.altPositions, pos],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        aliases: form.aliasesText,
      };
      const url = isNew ? "/api/players" : `/api/players/${player.id}`;
      const method = isNew ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { player?: DashboardPlayer; error?: string };
      if (!res.ok || !data.player) {
        onError(data.error ?? "Failed to save player");
        return;
      }
      onSaved(data.player, isNew);
    } catch {
      onError("Network error while saving player");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {isNew ? "Add New Footballer" : `Edit ${player.name} (#${player.id})`}
            </h2>
            <p className="text-xs text-slate-400">
              Changes save straight to PostgreSQL and apply immediately in Discord.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-300">
              Full Name
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <label className="text-xs text-slate-300">
              Short Name (Card / Pitch)
              <input
                required
                value={form.shortName}
                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <label className="text-xs text-slate-300">
              Club
              <input
                value={form.club}
                onChange={(e) => setForm({ ...form, club: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <label className="text-xs text-slate-300">
              Nation
              <input
                value={form.nation}
                onChange={(e) => setForm({ ...form, nation: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="text-xs text-slate-300">
              Line Role
              <select
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value as Position })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {(["GK", "DEF", "MID", "FWD"] as const).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-300">
              Exact Position
              <select
                value={form.exactPos}
                onChange={(e) => setForm({ ...form, exactPos: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {EXACT_POSITIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-300">
              PlayStyle
              <select
                value={form.playStyle}
                onChange={(e) => setForm({ ...form, playStyle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {PLAYSTYLES.map((ps) => (
                  <option key={ps} value={ps}>{ps}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-300">
              Trait
              <select
                value={form.trait}
                onChange={(e) => setForm({ ...form, trait: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {TRAITS.map((tr) => (
                  <option key={tr} value={tr}>{tr}</option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <div className="mb-1.5 text-xs text-slate-300">Alternate Positions</div>
            <div className="flex flex-wrap gap-1.5">
              {EXACT_POSITIONS.filter((p) => p !== form.exactPos).map((pos) => {
                const active = form.altPositions.includes(pos);
                return (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => toggleAltPos(pos)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500"
                        : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                    }`}
                  >
                    {pos}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3.5">
            <div className="mb-2.5 text-xs font-medium uppercase tracking-wider text-slate-400">
              Attributes (1 – 99)
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {STAT_KEYS.map((stat) => (
                <label key={stat} className="text-xs text-slate-300">
                  <div className="flex items-center justify-between uppercase">
                    <span className={stat === "overall" ? "font-bold text-emerald-400" : ""}>
                      {stat === "overall" ? "OVR" : stat}
                    </span>
                    <span className="font-mono text-white">{form[stat]}</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={99}
                    value={form[stat]}
                    onChange={(e) => setForm({ ...form, [stat]: Number(e.target.value) })}
                    className="mt-1 w-full accent-emerald-500"
                  />
                </label>
              ))}
            </div>
          </div>

          <label className="block text-xs text-slate-300">
            Spawn Guess Aliases (comma-separated)
            <input
              value={form.aliasesText}
              onChange={(e) => setForm({ ...form, aliasesText: e.target.value })}
              placeholder="messi, leo, lio"
              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : isNew ? "Create Player" : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
