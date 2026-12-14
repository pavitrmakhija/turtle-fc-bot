import { useState } from "react";
import { Edit3, Save, X } from "lucide-react";
import type { DashboardManager } from "../types";

interface ManagersTabProps {
  managers: DashboardManager[];
  onUpdated: (mgr: DashboardManager) => void;
  onError: (msg: string) => void;
}

export function ManagersTab({ managers, onUpdated, onError }: ManagersTabProps) {
  const [editing, setEditing] = useState<DashboardManager | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/managers/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing),
      });
      const data = (await res.json()) as { manager?: DashboardManager; error?: string };
      if (!res.ok || !data.manager) {
        onError(data.error ?? "Failed to update manager");
        return;
      }
      onUpdated(data.manager);
      setEditing(null);
    } catch {
      onError("Network error updating manager");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {managers.map((m) => (
          <div
            key={m.id}
            onClick={() => setEditing({ ...m })}
            className="cursor-pointer rounded-xl border border-white/10 bg-[#111827] p-4 transition hover:border-emerald-500/40"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold text-white">{m.name}</h3>
                <p className="text-xs text-slate-400">
                  {m.club} • {m.nation}
                </p>
              </div>
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                {m.overall}
              </span>
            </div>
            <div className="mt-3 rounded-lg bg-slate-900/90 px-3 py-2 text-xs">
              <div className="font-medium text-amber-300">{m.tacticName}</div>
              <div className="mt-1 flex items-center justify-between text-slate-400">
                <span>
                  {m.preferredFormation} • {m.mentality}
                </span>
                <span className="text-emerald-400">+{m.chemistryBoost}% Chem</span>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-end text-xs text-slate-400">
              <Edit3 className="mr-1 h-3.5 w-3.5" /> Edit Tactic
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#111827] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-semibold text-white">Edit {editing.name}</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block text-xs text-slate-300">
              Signature Tactic Name
              <input
                value={editing.tacticName}
                onChange={(e) => setEditing({ ...editing, tacticName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-300">
                Formation
                <input
                  value={editing.preferredFormation}
                  onChange={(e) => setEditing({ ...editing, preferredFormation: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="text-xs text-slate-300">
                Mentality
                <select
                  value={editing.mentality}
                  onChange={(e) => setEditing({ ...editing, mentality: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-2 text-sm text-white"
                >
                  {["BALANCED", "ATTACKING", "COUNTER", "HIGH_PRESS", "PARK_THE_BUS"].map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-300">
                Overall ({editing.overall})
                <input
                  type="number"
                  min={60}
                  max={99}
                  value={editing.overall}
                  onChange={(e) => setEditing({ ...editing, overall: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="text-xs text-slate-300">
                Chemistry Boost ({editing.chemistryBoost}%)
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={editing.chemistryBoost}
                  onChange={(e) => setEditing({ ...editing, chemistryBoost: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                <Save className="h-4 w-4" /> Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
