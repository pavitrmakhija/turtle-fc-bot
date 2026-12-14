import { useCallback, useEffect, useState } from "react";
import { Download, LayoutDashboard, LogOut, Shield, Users } from "lucide-react";
import { LoginScreen } from "./components/LoginScreen";
import { ManagersTab } from "./components/ManagersTab";
import { OverviewTab } from "./components/OverviewTab";
import { PlayerEditorModal } from "./components/PlayerEditorModal";
import { PlayersTab } from "./components/PlayersTab";
import type { DashboardManager, DashboardPlayer, OverviewResponse } from "./types";

type Tab = "players" | "managers" | "overview";

export function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [tab, setTab] = useState<Tab>("players");
  const [players, setPlayers] = useState<DashboardPlayer[]>([]);
  const [managers, setManagers] = useState<DashboardManager[]>([]);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<DashboardPlayer | null | undefined>(undefined);
  const [toast, setToast] = useState<{ msg: string; isErr?: boolean } | null>(null);

  const showToast = useCallback((msg: string, isErr = false) => {
    setToast({ msg, isErr });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, mRes, oRes] = await Promise.all([
        fetch("/api/players"),
        fetch("/api/managers"),
        fetch("/api/overview"),
      ]);
      if (pRes.status === 401 || mRes.status === 401 || oRes.status === 401) {
        setAuthenticated(false);
        return;
      }
      const [pData, mData, oData] = await Promise.all([
        pRes.json() as Promise<{ players: DashboardPlayer[] }>,
        mRes.json() as Promise<{ managers: DashboardManager[] }>,
        oRes.json() as Promise<OverviewResponse>,
      ]);
      setPlayers(pData.players ?? []);
      setManagers(mData.managers ?? []);
      setOverview(oData);
    } catch {
      showToast("Could not connect to Dashboard API", true);
    }
  }, [showToast]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/me");
        const data = (await res.json()) as { authenticated?: boolean };
        const ok = Boolean(data.authenticated);
        setAuthenticated(ok);
        if (ok) await loadAll();
      } catch {
        setAuthenticated(false);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, [loadAll]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setAuthenticated(false);
    setPlayers([]);
    setManagers([]);
    setOverview(null);
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090d16] text-xs text-slate-400">
        Checking admin session...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <LoginScreen
        onSuccess={() => {
          setAuthenticated(true);
          void loadAll();
        }}
      />
    );
  }

  const handlePlayerSaved = (saved: DashboardPlayer, created: boolean) => {
    setPlayers((prev) =>
      created ? [saved, ...prev] : prev.map((p) => (p.id === saved.id ? saved : p)),
    );
    setEditingPlayer(undefined);
    showToast(`${created ? "Created" : "Updated"} ${saved.name} (${saved.overall} ${saved.exactPos})`);
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090d16]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-lg ring-1 ring-emerald-500/40">
              🐢
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                Turtle FC Dashboard
              </h1>
              <p className="text-xs text-slate-400">
                Live Player, Manager & Economy Control Center
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#111827] p-1">
              <button
                type="button"
                onClick={() => setTab("players")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === "players" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                <Users className="h-3.5 w-3.5" /> Players ({players.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("managers")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === "managers" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                <Shield className="h-3.5 w-3.5" /> Managers ({managers.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("overview")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === "overview" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" /> Clubs & Wallets
              </button>
            </nav>

            <a
              href="/api/export/players.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111827] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/5"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Export CSV
            </a>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111827] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5 text-red-400" />
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {tab === "players" && (
          <PlayersTab
            players={players}
            onEdit={(p) => setEditingPlayer(p)}
            onAdd={() => setEditingPlayer(null)}
          />
        )}
        {tab === "managers" && (
          <ManagersTab
            managers={managers}
            onUpdated={(m) => {
              setManagers((prev) => prev.map((x) => (x.id === m.id ? m : x)));
              showToast(`Updated ${m.name} (${m.tacticName})`);
            }}
            onError={(msg) => showToast(msg, true)}
          />
        )}
        {tab === "overview" && (
          <OverviewTab overview={overview} onRefresh={loadAll} onToast={showToast} />
        )}
      </main>

      {editingPlayer !== undefined && (
        <PlayerEditorModal
          player={editingPlayer}
          onClose={() => setEditingPlayer(undefined)}
          onSaved={handlePlayerSaved}
          onError={(msg) => showToast(msg, true)}
        />
      )}

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-2.5 text-xs font-medium shadow-xl ring-1 ${
            toast.isErr
              ? "bg-red-950/95 text-red-200 ring-red-500/40"
              : "bg-emerald-950/95 text-emerald-200 ring-emerald-500/40"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
