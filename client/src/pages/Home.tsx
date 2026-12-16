import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, CheckCircle2, Cloud, DollarSign, Droplets, KeyRound, LogIn, Menu, ShieldCheck, Truck, UserRound, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { enqueueFeeding, getPendingFeedings, makeClientId, removePendingFeeding, type FeedingPayload } from "@/offlineQueue";

function localDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function localTime() {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function numberValue(value: string) {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function cachedFeedPeriods() {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem("tratocontrole.feed-periods") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cachedBaiaHeadCounts(): Record<number, number> {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem("tratocontrole.baia-head-counts") || "[]");
    if (!Array.isArray(parsed)) return {};
    return parsed.reduce<Record<number, number>>((result, item) => {
      if (item && Number.isInteger(Number(item.baia)) && Number(item.headCount) > 0) result[Number(item.baia)] = Number(item.headCount);
      return result;
    }, {});
  } catch {
    return {};
  }
}

const phaseLabels = { adaptacao: "Adaptação", crescimento: "Crescimento", terminacao: "Terminação" } as const;

export default function Home() {
  const auth = useAuth();
  const periodsQuery = trpc.settings.feedPeriods.useQuery(undefined, { enabled: Boolean(auth.user), retry: false });
  const baiaHeadCountsQuery = trpc.settings.baiaHeadCounts.useQuery(undefined, { enabled: Boolean(auth.user), retry: false });
  const [feedPeriods, setFeedPeriods] = useState(cachedFeedPeriods);
  const [baiaHeadCounts, setBaiaHeadCounts] = useState<Record<number, number>>(cachedBaiaHeadCounts);
  const [date, setDate] = useState(localDate);
  const [time, setTime] = useState(localTime);
  const [baia, setBaia] = useState("1");
  const [initialWeight, setInitialWeight] = useState("");
  const [finalWeight, setFinalWeight] = useState("");
  const [observation, setObservation] = useState("");
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [pendingCount, setPendingCount] = useState(() => typeof window === "undefined" ? 0 : getPendingFeedings().length);
  const createFeeding = trpc.feedings.create.useMutation();
  const localLogin = trpc.auth.localLogin.useMutation({ onSuccess: async (user) => { await auth.refresh(); if (user.role === "viewer") window.location.href = "/admin"; } });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (periodsQuery.data) {
      setFeedPeriods(periodsQuery.data);
      window.localStorage.setItem("tratocontrole.feed-periods", JSON.stringify(periodsQuery.data));
    }
  }, [periodsQuery.data]);

  useEffect(() => {
    if (baiaHeadCountsQuery.data) {
      const next = baiaHeadCountsQuery.data.reduce<Record<number, number>>((result, item) => {
        if (item.headCount > 0) result[item.baia] = item.headCount;
        return result;
      }, {});
      setBaiaHeadCounts(next);
      window.localStorage.setItem("tratocontrole.baia-head-counts", JSON.stringify(baiaHeadCountsQuery.data));
    }
  }, [baiaHeadCountsQuery.data]);

  useEffect(() => {
    if (!auth.loading && auth.user?.role === "viewer" && window.location.pathname === "/") {
      window.location.replace("/admin");
    }
  }, [auth.loading, auth.user?.role]);

  const refreshQueue = useCallback(() => setPendingCount(getPendingFeedings().length), []);
  const syncPending = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    for (const item of getPendingFeedings()) {
      try {
        await createFeeding.mutateAsync(item);
        removePendingFeeding(item.clientId);
      } catch {
        break;
      }
    }
    refreshQueue();
  }, [createFeeding, refreshQueue]);

  useEffect(() => {
    const updateConnection = () => {
      const online = navigator.onLine;
      setIsOnline(online);
      refreshQueue();
      if (online) void syncPending();
    };
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    window.addEventListener("tratocontrole:queue-changed", refreshQueue);
    void syncPending();
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener("tratocontrole:queue-changed", refreshQueue);
    };
  }, [refreshQueue, syncPending]);

  const initial = numberValue(initialWeight);
  const final = numberValue(finalWeight);
  const amount = initial > 0 && final >= 0 && initial >= final ? initial - final : 0;
  const invalidOrder = initialWeight !== "" && finalWeight !== "" && final > initial;
  const currentPeriod = feedPeriods.find(period => period.startDate <= date && (!period.endDate || period.endDate >= date));
  const effectivePrice = currentPeriod?.feedPricePerKg ?? 0;
  const configuredHeadCount = baiaHeadCounts[Number(baia)] ?? 0;

  const canSubmit = useMemo(() => {
    return Boolean(date && time && baia && initialWeight && finalWeight && initial > 0 && final >= 0 && initial >= final && !invalidOrder);
  }, [date, time, baia, initialWeight, finalWeight, initial, invalidOrder]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      toast.error("Confira os pesos: o peso inicial precisa ser maior que zero e o peso final não pode ser maior.");
      return;
    }
    if (!currentPeriod) {
      toast.error("A data informada não está dentro de um período de trato configurado.");
      return;
    }
    if (effectivePrice <= 0) {
      toast.error("O administrador ainda não informou o valor do kg da ração.");
      return;
    }
    const payload: FeedingPayload = {
      clientId: makeClientId(),
      date,
      time,
      baia: Number(baia),
      initialWeight: initial,
      finalWeight: final,
      headCount: configuredHeadCount || null,
      feedPricePerKg: effectivePrice,
      feedType: currentPeriod?.type ?? null,
      observation: observation.trim() || null,
    };
    const clearForm = () => {
      setInitialWeight("");
      setFinalWeight("");
      setObservation("");
      setTime(localTime());
    };
    if (!navigator.onLine) {
      enqueueFeeding(payload);
      refreshQueue();
      clearForm();
      toast.success(`Trato da Baia ${baia} salvo no celular`, { description: "Será sincronizado automaticamente quando a internet voltar." });
      return;
    }
    try {
      const result = await createFeeding.mutateAsync(payload);
      toast.success(`Trato da Baia ${baia} registrado`, { description: `${result.feedAmount.toFixed(2)} kg · ${result.feedCost.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.` });
      clearForm();
    } catch (error) {
      if (!navigator.onLine || error instanceof TypeError) {
        enqueueFeeding(payload);
        refreshQueue();
        clearForm();
        toast.success(`Trato da Baia ${baia} salvo no celular`, { description: "A conexão caiu. O lançamento será sincronizado automaticamente." });
        return;
      }
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar o trato.");
    }
  }

  async function handleLocalLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await localLogin.mutateAsync({ username, password });
      setPassword("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível entrar.");
    }
  }

  if (auth.loading || (auth.user?.role === "viewer" && window.location.pathname === "/")) return <div className="loading-screen"><Cloud className="spin" /> {auth.user?.role === "viewer" ? "Abrindo acompanhamento..." : "Carregando acesso..."}</div>;
  if (!auth.user) return <div className="login-shell"><div className="login-card"><img className="login-logo" src="/agropecuaria-prando.jpeg" alt="Logo Agropecuária Prando" /><div className="company-name">AGROPECUARIA PRANDO</div><span className="section-kicker">ACESSO OPERACIONAL</span><h1>Entrar para registrar trato</h1><p>Use o usuário e a senha fornecidos pelo administrador. Não é necessário ter e-mail.</p><form className="local-login-form" onSubmit={handleLocalLogin}><label><span><UserRound size={14} /> Usuário</span><input autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} placeholder="ex.: operador01" required /></label><label><span><KeyRound size={14} /> Senha</span><input autoComplete="current-password" type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Sua senha" required /></label><button className="primary-action" type="submit" disabled={localLogin.isPending}>{localLogin.isPending ? "Entrando..." : "Entrar no sistema"}<LogIn size={17} /></button></form><div className="login-divider"><span>ou</span></div><Button variant="outline" onClick={startLogin}><LogIn size={17} /> Entrar com conta Manus</Button><small className="login-help">A conta Manus é usada pelo administrador.</small></div></div>;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <img className="company-logo" src="/agropecuaria-prando.jpeg" alt="Logo Agropecuária Prando" />
          <div className="company-name">AGROPECUARIA PRANDO</div>
        </div>
        <nav className="topnav" aria-label="Navegação principal">
          <a className="nav-link active" href="#registrar">Registrar trato</a>
          <Link className="nav-link" href="/admin">{auth.user?.role === "viewer" ? "Acompanhamento" : "Painel administrativo"} <ArrowRight size={15} /></Link>
          <button className="nav-link nav-logout" onClick={() => void auth.logout()}>Sair</button>
        </nav>
        <button className="mobile-menu" aria-label="Menu"><Menu size={21} /></button>
      </header>

      <div className={`connectivity-banner ${isOnline ? "online" : "offline"}`}><span className="connectivity-icon">{isOnline ? <Cloud size={16} /> : <WifiOff size={16} />}</span><span>{isOnline ? "Conectado à internet" : "Sem internet — lançamentos serão salvos no celular"}</span>{pendingCount > 0 && <strong>{pendingCount} pendente{pendingCount === 1 ? "" : "s"} para sincronizar</strong>}</div>
      <main className="main-content" id="registrar">
        <section className="hero-row">
          <div>
            <div className="eyebrow"><span className="eyebrow-dot" /> OPERAÇÃO DE CAMPO</div>
            <h1>Registrar trato<br /><em>sem perder o ritmo.</em></h1>
            <p className="hero-copy">Informe os dois pesos do transbordo. O sistema calcula na hora quanto de ração entrou na baia.</p>
          </div>
          <div className="hero-note">
            <Truck size={20} />
            <div><strong>12 baias cadastradas</strong><span>Você pode lançar vários tratos no mesmo dia.</span></div>
          </div>
        </section>

        <div className="work-grid">
          <section className="form-card">
            <div className="section-heading">
              <div><span className="section-kicker">NOVO LANÇAMENTO</span><h2>Dados do trato</h2></div>
              <span className="kg-chip">KG</span>
            </div>

            <form onSubmit={handleSubmit} className="feeding-form">
              <div className="form-row two-col">
                <label>Data do trato<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label>
                <label>Horário<input type="time" value={time} onChange={event => setTime(event.target.value)} required /></label>
              </div>
              <label>Baia<select value={baia} onChange={event => setBaia(event.target.value)} required>{Array.from({ length: 12 }, (_, index) => { const count = baiaHeadCounts[index + 1]; return <option key={index + 1} value={index + 1}>Baia {index + 1}{count ? ` · ${count} cabeças` : ""}</option>; })}</select></label>
              <div className="form-row two-col weight-fields">
                <label><span>Peso inicial <small>transbordo cheio</small></span><div className="input-with-unit"><input inputMode="decimal" type="number" min="0" step="0.01" placeholder="0,00" value={initialWeight} onChange={event => setInitialWeight(event.target.value)} required /><b>kg</b></div></label>
                <label><span>Peso final <small>após o trato</small></span><div className={`input-with-unit ${invalidOrder ? "has-error" : ""}`}><input inputMode="decimal" type="number" min="0" step="0.01" placeholder="0,00" value={finalWeight} onChange={event => setFinalWeight(event.target.value)} required /><b>kg</b></div></label>
              </div>
              {invalidOrder && <div className="field-error">O peso final não pode ser maior que o peso inicial.</div>}
              <label>Observação <span className="optional">opcional</span><textarea rows={2} placeholder="Ex.: ajuste de sobra, pesagem repetida..." value={observation} onChange={event => setObservation(event.target.value)} /></label>
              <button className="primary-action" type="submit" disabled={createFeeding.isPending || !canSubmit}>{createFeeding.isPending ? "Salvando lançamento..." : "Registrar este trato"}<ArrowRight size={18} /></button>
            </form>
          </section>

          <aside className="result-column">
            <div className={`result-card ${amount > 0 ? "has-value" : ""}`}>
              <div className="result-topline"><span>RAÇÃO COLOCADA</span><Droplets size={19} /></div>
              <div className="result-number">{amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<small>kg</small></div>
              <p>{amount > 0 ? `Baia ${baia} · ${configuredHeadCount ? `${configuredHeadCount} cabeças configuradas` : "quantidade de cabeças não informada"}` : "Preencha os pesos para visualizar o cálculo"}</p>
              <div className="calculation-line"><span>Peso inicial</span><b>{initial.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg</b><span>−</span><span>Peso final</span><b>{final.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg</b></div>
              <div className="cost-line"><span><DollarSign size={13} /> {currentPeriod ? phaseLabels[currentPeriod.type as keyof typeof phaseLabels] : "Valor do trato"}</span><b>{(amount * effectivePrice).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b><small>kg a {effectivePrice.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</small></div>
            </div>
            <div className="tip-card"><div className="tip-icon"><CheckCircle2 size={19} /></div><div><strong>Conferência rápida</strong><p>Confira a diferença antes de enviar. O lançamento ficará disponível no painel do administrador.</p></div></div>
            <div className="security-note"><ShieldCheck size={16} /><span>Alterações e exclusões ficam restritas ao administrador.</span></div>
          </aside>
        </div>

        <section className="how-it-works">
          <div className="section-kicker">FLUXO DO DIA</div>
          <div className="flow-items"><div><span>01</span><strong>Pese o transbordo</strong><p>Registre o peso inicial com a ração.</p></div><div><span>02</span><strong>Faça o trato</strong><p>Selecione a baia correta antes de enviar.</p></div><div><span>03</span><strong>Confira o resultado</strong><p>O total colocado é calculado automaticamente.</p></div></div>
        </section>
      </main>
      <footer className="footer"><span>TratoControle · registro operacional</span><span>Pesos em quilogramas</span><button className="footer-logout" onClick={() => void auth.logout()}>Sair</button></footer>
    </div>
  );
}
