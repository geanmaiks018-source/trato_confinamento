import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, CalendarDays, Edit3, FileSpreadsheet, FileText, LogIn, LogOut, RefreshCw, Save, Search, ShieldCheck, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

function localDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function formatDate(value: string) {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function kg(value: number) {
  return `${Number(value).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;
}

function brl(value: number) {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

type EditForm = { date: string; time: string; baia: string; initialWeight: string; finalWeight: string; observation: string };
type FeedPhase = "adaptacao" | "crescimento" | "terminacao";
type PhaseForm = { type: FeedPhase; startDate: string; endDate: string; indefinite: boolean; feedPricePerKg: string };
const phaseLabels: Record<FeedPhase, string> = { adaptacao: "Adaptação", crescimento: "Crescimento", terminacao: "Terminação" };

export default function Admin() {
  const auth = useAuth();
  const [fromDate, setFromDate] = useState(localDate);
  const [toDate, setToDate] = useState(localDate);
  const [selectedBaia, setSelectedBaia] = useState("");
  const [editing, setEditing] = useState<{ id: number; form: EditForm } | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"user" | "viewer">("user");
  const [phaseForms, setPhaseForms] = useState<PhaseForm[]>([
    { type: "adaptacao", startDate: "", endDate: "", indefinite: false, feedPricePerKg: "" },
    { type: "crescimento", startDate: "", endDate: "", indefinite: false, feedPricePerKg: "" },
    { type: "terminacao", startDate: "", endDate: "", indefinite: false, feedPricePerKg: "" },
  ]);
  const [headCountForms, setHeadCountForms] = useState<string[]>(Array.from({ length: 12 }, () => ""));
  const utils = trpc.useUtils();
  const isAdmin = auth.user?.role === "admin";
  const isViewer = auth.user?.role === "viewer";
  const canView = isAdmin || isViewer;
  const filters = { fromDate, toDate, baia: selectedBaia ? Number(selectedBaia) : undefined };
  const list = trpc.feedings.adminList.useQuery(filters, { enabled: canView, retry: false });
  const summary = trpc.feedings.adminSummary.useQuery(filters, { enabled: canView, retry: false });
  const feedPeriods = trpc.settings.feedPeriods.useQuery(undefined, { enabled: canView, retry: false });
  const baiaHeadCounts = trpc.settings.baiaHeadCounts.useQuery(undefined, { enabled: canView, retry: false });
  const saveFeedPeriods = trpc.settings.setFeedPeriods.useMutation({ onSuccess: async () => { await feedPeriods.refetch(); toast.success("Períodos e valores das fases salvos. Os lançamentos existentes e novos usarão a fase da data."); }, onError: error => toast.error(error.message || "Não foi possível salvar os períodos.") });
  const saveBaiaHeadCounts = trpc.settings.setBaiaHeadCounts.useMutation({ onSuccess: async () => { await Promise.all([baiaHeadCounts.refetch(), utils.feedings.adminList.invalidate(), utils.feedings.adminSummary.invalidate()]); toast.success("Quantidade de cabeças salva. Os novos lançamentos guardarão esse snapshot."); }, onError: error => toast.error(error.message || "Não foi possível salvar as cabeças por baia.") });
  const update = trpc.feedings.adminUpdate.useMutation({ onSuccess: async () => { toast.success("Lançamento atualizado."); setEditing(null); await Promise.all([utils.feedings.adminList.invalidate(), utils.feedings.adminSummary.invalidate()]); } });
  const remove = trpc.feedings.adminDelete.useMutation({ onSuccess: async () => { toast.success("Lançamento excluído."); await Promise.all([utils.feedings.adminList.invalidate(), utils.feedings.adminSummary.invalidate()]); }, onError: error => { toast.error(error.message || "Não foi possível excluir o lançamento."); } });
  const localUsers = trpc.auth.localUsers.useQuery(undefined, { enabled: isAdmin, retry: false });
  const createLocalUser = trpc.auth.createLocalUser.useMutation({ onSuccess: async () => { toast.success("Usuário criado."); setNewUsername(""); setNewPassword(""); await localUsers.refetch(); } });
  const deleteLocalUser = trpc.auth.deleteLocalUser.useMutation({ onSuccess: async () => { toast.success("Usuário removido."); await localUsers.refetch(); } });

  const maxBaia = useMemo(() => Math.max(...(summary.data?.byBaia.map(item => item.total) ?? [1]), 1), [summary.data]);
  const consumptionByDay = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of list.data ?? []) totals.set(item.date, Number(((totals.get(item.date) ?? 0) + Number(item.feedAmount)).toFixed(2)));
    return Array.from(totals.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([date, total]) => ({ date: formatDate(date).slice(0, 5), total }));
  }, [list.data]);
  const totalCost = Number(summary.data?.totalCost ?? 0);
  useEffect(() => {
    if (feedPeriods.data?.length === 3) setPhaseForms(feedPeriods.data.map(period => ({ type: period.type, startDate: period.startDate, endDate: period.endDate ?? "", indefinite: !period.endDate, feedPricePerKg: String(period.feedPricePerKg) })));
  }, [feedPeriods.data]);

  useEffect(() => {
    if (baiaHeadCounts.data) setHeadCountForms(Array.from({ length: 12 }, (_, index) => { const value = baiaHeadCounts.data.find(item => item.baia === index + 1)?.headCount ?? 0; return value > 0 ? String(value) : ""; }));
  }, [baiaHeadCounts.data]);

  function openEdit(item: NonNullable<typeof list.data>[number]) {
    setEditing({ id: item.id, form: { date: item.date, time: item.time, baia: String(item.baia), initialWeight: String(item.initialWeight), finalWeight: String(item.finalWeight), observation: item.observation ?? "" } });
  }

  async function confirmDelete(id: number) {
    if (!window.confirm("Excluir este lançamento? Esta ação não pode ser desfeita.")) return;
    try {
      await remove.mutateAsync({ id });
    } catch {
      // O onError exibe a mensagem amigável e evita uma rejeição sem tratamento.
    }
  }

  async function handleCreateLocalUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await createLocalUser.mutateAsync({ username: newUsername, password: newPassword, role: newRole });
      setNewRole("user");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o usuário.");
    }
  }

  async function savePhases(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const periods = phaseForms.map(({ indefinite, ...period }) => ({ ...period, endDate: indefinite ? null : period.endDate, feedPricePerKg: Number(period.feedPricePerKg.replace(",", ".")) }));
    if (periods.some(period => !period.startDate || (!period.endDate && !phaseForms.find(item => item.type === period.type)?.indefinite) || !Number.isFinite(period.feedPricePerKg) || period.feedPricePerKg <= 0)) {
      toast.error("Preencha as três fases com datas e valores válidos.");
      return;
    }
    await saveFeedPeriods.mutateAsync({ periods });
  }

  async function saveHeadCounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const baias = headCountForms.map((value, index) => ({ baia: index + 1, headCount: value.trim() ? Number(value) : 0 }));
    if (baias.some(item => !Number.isInteger(item.headCount) || item.headCount < 0 || item.headCount > 100000)) {
      toast.error("Informe quantidades inteiras entre 0 e 100.000 cabeças.");
      return;
    }
    await saveBaiaHeadCounts.mutateAsync({ baias });
  }

  async function handleDeleteLocalUser(id: number, username: string | null) {
    if (username && window.confirm(`Remover o usuário ${username}?`)) await deleteLocalUser.mutateAsync({ id });
  }

  function exportToExcel() {
    const rows = list.data ?? [];
    if (!rows.length) {
      toast.error("Não há lançamentos para exportar com os filtros atuais.");
      return;
    }
    const worksheet = XLSX.utils.json_to_sheet(rows.map(item => ({
      Data: formatDate(item.date),
      Horário: item.time,
      Baia: `Baia ${item.baia}`,
      "Peso inicial (kg)": Number(item.initialWeight),
      "Peso final (kg)": Number(item.finalWeight),
      "Ração colocada (kg)": Number(item.feedAmount),
      "Cabeças na baia": item.headCount ?? "",
      "Fase do trato": item.feedType ? phaseLabels[item.feedType as FeedPhase] : "—",
      "Valor do kg (R$)": Number(item.feedPricePerKg ?? 0),
      "Custo do trato (R$)": Number((Number(item.feedAmount) * Number(item.feedPricePerKg ?? 0)).toFixed(2)),
      "Custo do trato por cabeça (R$)": item.headCount ? Number((Number(item.feedAmount) * Number(item.feedPricePerKg ?? 0) / Number(item.headCount)).toFixed(2)) : "",
      Observação: item.observation || "",
    })));
    worksheet["!cols"] = [{ wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 19 }, { wch: 17 }, { wch: 22 }, { wch: 17 }, { wch: 18 }, { wch: 17 }, { wch: 21 }, { wch: 27 }, { wch: 38 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Lançamentos");
    const baiaLabel = selectedBaia ? `-baia-${selectedBaia}` : "-todas-baias";
    XLSX.writeFile(workbook, `lancamentos-${fromDate}-a-${toDate}${baiaLabel}.xlsx`);
    toast.success(`${rows.length} lançamento(s) exportado(s) para Excel.`);
  }

  async function saveEdit() {
    if (!editing) return;
    const initialWeight = Number(editing.form.initialWeight.replace(",", "."));
    const finalWeight = Number(editing.form.finalWeight.replace(",", "."));
    if (!editing.form.date || !editing.form.time || initialWeight <= 0 || finalWeight < 0 || finalWeight > initialWeight) {
      toast.error("Confira os dados e os pesos do lançamento.");
      return;
    }
    await update.mutateAsync({ id: editing.id, data: { date: editing.form.date, time: editing.form.time, baia: Number(editing.form.baia), initialWeight, finalWeight, observation: editing.form.observation.trim() || null } });
  }

  if (auth.loading) return <div className="loading-screen"><RefreshCw className="spin" /> Carregando acesso...</div>;
  if (!auth.user) return <div className="access-screen"><div className="access-mark"><ShieldCheck size={30} /></div><span className="section-kicker">ÁREA RESTRITA</span><h1>Acompanhamento do trato</h1><p>Entre com seu usuário e senha para consultar os registros.</p><Button onClick={() => { window.location.href = "/"; }}><LogIn size={17} /> Entrar no sistema</Button><Link href="/" className="back-link"><ArrowLeft size={15} /> Voltar ao registro</Link></div>;
  if (!canView) return <div className="access-screen"><div className="access-mark warning"><ShieldCheck size={30} /></div><span className="section-kicker">SEM PERMISSÃO</span><h1>Acesso de acompanhamento necessário</h1><p>Este usuário pode registrar tratos, mas não possui acesso ao acompanhamento.</p><button className="secondary-action" onClick={() => auth.logout()}><LogOut size={16} /> Sair</button><Link href="/" className="back-link"><ArrowLeft size={15} /> Voltar ao registro</Link></div>;

  return <div className="admin-shell">
    <header className="topbar admin-topbar"><div className="brand-lockup"><img className="company-logo" src="/agropecuaria-prando.jpeg" alt="Logo Agropecuária Prando" /><div className="company-name">AGROPECUARIA PRANDO</div></div><div className="admin-user"><span>{auth.user.name || auth.user.email || (isViewer ? "Visualizador" : "Administrador")}</span><button onClick={() => auth.logout()} aria-label="Sair"><LogOut size={16} /></button></div></header>
    <main className="admin-content">
      <div className="admin-heading"><div><Link href="/" className="back-link"><ArrowLeft size={15} /> Registro operacional</Link><h1>{isViewer ? "Acompanhamento do trato" : "Fechamento do dia"}</h1><p>{isViewer ? "Visualização dos tratos realizados no sítio." : "Acompanhe o consumo de ração por baia e por trato."}</p></div><div className="admin-heading-actions">{isAdmin && <button className="export-action" onClick={exportToExcel} disabled={list.isLoading || !list.data?.length}><FileSpreadsheet size={16} /> Exportar Excel</button>}<button className="secondary-action" onClick={() => { list.refetch(); summary.refetch(); }}><RefreshCw size={16} className={list.isFetching ? "spin" : ""} /> Atualizar</button></div></div>
      {isAdmin && <section className="phase-management"><div><span className="section-kicker">FASES DO TRATO</span><h2>Período e valor por fase</h2><p>O sistema identifica automaticamente a fase pela data. Ao salvar, todos os lançamentos são recalculados pela fase correspondente à data; os valores antigos serão substituídos.</p></div><form className="phase-form" onSubmit={savePhases}>{phaseForms.map((period, index) => <div className="phase-row" key={period.type}><strong>{phaseLabels[period.type]}</strong><label>Início<input type="date" value={period.startDate} onChange={event => setPhaseForms(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, startDate: event.target.value } : item))} required /></label><label>Fim{period.indefinite ? <span className="indefinite-label">Em uso / sem data final</span> : <input type="date" value={period.endDate} onChange={event => setPhaseForms(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, endDate: event.target.value } : item))} required />}<span className="indefinite-toggle"><input type="checkbox" checked={period.indefinite} onChange={event => setPhaseForms(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, indefinite: event.target.checked, endDate: event.target.checked ? "" : item.endDate } : item))} /> Ainda em uso</span></label><label>R$/kg<input inputMode="decimal" type="number" min="0.01" step="0.0001" value={period.feedPricePerKg} onChange={event => setPhaseForms(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, feedPricePerKg: event.target.value } : item))} required /></label></div>)}<button className="primary-action compact" type="submit" disabled={saveFeedPeriods.isPending}>{saveFeedPeriods.isPending ? "Salvando fases..." : "Salvar fases e valores"}</button></form></section>}
      {isAdmin && <section className="headcount-management"><div><span className="section-kicker">LOTE POR BAIA</span><h2>Quantidade de cabeças</h2><p>Informe quantos animais estão em cada baia. O custo diário por cabeça será calculado nos dias filtrados sem multiplicar as cabeças pela quantidade de tratos. Deixe em branco quando ainda não souber.</p></div><form className="headcount-form" onSubmit={saveHeadCounts}><div className="headcount-grid">{headCountForms.map((value, index) => <div className="headcount-field" key={index + 1}><label>Baia {index + 1}<input type="number" min="0" max="100000" step="1" inputMode="numeric" placeholder="Não informado" value={value} onChange={event => setHeadCountForms(current => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} /></label></div>)}</div><button className="primary-action compact" type="submit" disabled={saveBaiaHeadCounts.isPending}><Save size={15} /> {saveBaiaHeadCounts.isPending ? "Salvando cabeças..." : "Salvar cabeças por baia"}</button></form></section>}
      {isAdmin && <section className="user-management"><div><span className="section-kicker">ACESSOS OPERACIONAIS</span><h2>Usuários sem e-mail</h2><p>Crie operadores para registrar tratos ou visualizadores para acompanhar os dados sem editar.</p></div><form className="user-create-form" onSubmit={handleCreateLocalUser}><input aria-label="Novo usuário" value={newUsername} onChange={event => setNewUsername(event.target.value)} placeholder="Usuário" minLength={3} required /><input aria-label="Senha do novo usuário" type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="Senha (mín. 6 caracteres)" minLength={6} required /><select aria-label="Perfil do novo usuário" value={newRole} onChange={event => setNewRole(event.target.value as "user" | "viewer")}><option value="user">Operador — registra</option><option value="viewer">Visualizador — somente consulta</option></select><button className="primary-action compact" type="submit" disabled={createLocalUser.isPending}><UserPlus size={15} /> {createLocalUser.isPending ? "Criando..." : "Criar usuário"}</button></form>{localUsers.data?.length ? <div className="user-list">{localUsers.data.map(user => <div className="user-row" key={user.id}><span><UserRound size={15} /> {user.username} <small>{user.role === "viewer" ? "Visualizador" : "Operador"}</small></span><button className="icon-danger" onClick={() => handleDeleteLocalUser(user.id, user.username)} aria-label={`Remover ${user.username}`}><Trash2 size={15} /></button></div>)}</div> : <small className="muted-label">Nenhum usuário local cadastrado.</small>}</section>}
      <section className="filter-bar"><div className="filter-field"><CalendarDays size={16} /><label>Data inicial<input type="date" value={fromDate} max={toDate || undefined} onChange={event => setFromDate(event.target.value)} /></label></div><div className="filter-field"><CalendarDays size={16} /><label>Data final<input type="date" value={toDate} min={fromDate || undefined} onChange={event => setToDate(event.target.value)} /></label></div><div className="filter-field"><Search size={16} /><label>Baia<select value={selectedBaia} onChange={event => setSelectedBaia(event.target.value)}><option value="">Todas as baias</option>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>Baia {index + 1}</option>)}</select></label></div><div className="filter-date-label">Período <strong>{formatDate(fromDate)} a {formatDate(toDate)}</strong></div></section>
      <section className="summary-grid"><div className="metric-card accent"><span className="metric-label">TOTAL DE RAÇÃO</span><strong>{kg(summary.data?.total ?? 0)}</strong><small>no período selecionado</small></div><div className="metric-card"><span className="metric-label">CUSTO DA RAÇÃO</span><strong>{brl(totalCost)}</strong><small>preços históricos preservados</small></div><div className="metric-card"><span className="metric-label">CUSTO MÉDIO DIÁRIO / CABEÇA</span><strong>{summary.data?.costPerHeadPerDay !== null && summary.data?.costPerHeadPerDay !== undefined ? brl(summary.data.costPerHeadPerDay) : "—"}</strong><small>{summary.data?.daysWithHeadcount ? `R$/cabeça/dia · ${summary.data.daysWithHeadcount} dia(s)` : "configure as cabeças por baia"}</small></div><div className="metric-card"><span className="metric-label">TRATOS REALIZADOS</span><strong>{summary.data?.count ?? 0}</strong><small>lançamentos no período</small></div><div className="metric-card"><span className="metric-label">MÉDIA POR TRATO</span><strong>{kg(summary.data?.average ?? 0)}</strong><small>média calculada</small></div><div className="metric-card status"><span className="metric-label">STATUS</span><strong><span className="status-dot" /> Operação registrada</strong><small>dados salvos no sistema</small></div></section>
      <section className="consumption-chart"><div className="section-heading"><div><span className="section-kicker">CONSUMO NO PERÍODO</span><h2>Ração por dia</h2></div><span className="muted-label">kg colocados</span></div>{consumptionByDay.length ? <div className="chart-area"><ResponsiveContainer width="100%" height={250}><BarChart data={consumptionByDay} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}><CartesianGrid vertical={false} stroke="#e7efea" /><XAxis dataKey="date" tick={{ fill: "#718383", fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: "#718383", fontSize: 10 }} axisLine={false} tickLine={false} width={42} /><Tooltip formatter={(value: number) => [`${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`, "Ração"]} labelFormatter={label => `Dia ${label}`} contentStyle={{ border: "1px solid #dce9e1", borderRadius: 8, fontSize: 11 }} /><Bar dataKey="total" fill="#4f8767" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div> : <div className="empty-state chart-empty"><span>Nenhum consumo registrado no período selecionado.</span></div>}</section>
      <section className="baia-section"><div className="section-heading"><div><span className="section-kicker">DISTRIBUIÇÃO</span><h2>Ração por baia</h2></div><span className="muted-label">12 baias</span></div><div className="baia-grid">{Array.from({ length: 12 }, (_, index) => { const item = summary.data?.byBaia.find(row => row.baia === index + 1); const total = item?.total ?? 0; const historicalHeads = item?.headCountVaries ? "Quantidade variável" : item?.headCount ? `${item.headCount} cabeças` : "Cabeças não informadas"; return <div className={`baia-card ${total ? "filled" : ""}`} key={index + 1}><div className="baia-card-top"><span>Baia {index + 1}</span><strong>{total.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}<small> kg</small></strong></div><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(total ? 5 : 0, (total / maxBaia) * 100)}%` }} /></div><div className="baia-card-meta"><span>{historicalHeads}</span><strong>{item?.costPerHeadPerDay !== null && item?.costPerHeadPerDay !== undefined ? `${brl(item.costPerHeadPerDay)}/dia` : "—"}</strong></div><small>{item?.count ?? 0} {item?.count === 1 ? "trato" : "tratos"}</small></div>; })}</div></section>
      <section className="history-section"><div className="section-heading"><div><span className="section-kicker">HISTÓRICO</span><h2>Lançamentos do período</h2></div><span className="muted-label">{list.data?.length ?? 0} registros</span></div>{list.isLoading ? <div className="empty-state"><RefreshCw className="spin" /> Carregando lançamentos...</div> : list.data?.length ? <div className="table-wrap"><table><thead><tr><th>Data</th><th>Horário</th><th>Baia</th><th>Peso inicial</th><th>Peso final</th><th>Ração colocada</th><th>Cabeças</th><th>Fase</th><th>Valor do kg</th><th>Custo do trato</th><th>Custo/cabeça</th><th>Observação</th>{isAdmin && <th><span className="sr-only">Ações</span></th>}</tr></thead><tbody>{list.data.map(item => { const cost = Number(item.feedAmount) * Number(item.feedPricePerKg ?? 0); return <tr key={item.id}><td>{formatDate(item.date)}</td><td className="time-cell">{item.time}</td><td><span className="baia-pill">Baia {item.baia}</span></td><td>{kg(item.initialWeight)}</td><td>{kg(item.finalWeight)}</td><td className="amount-cell">{kg(item.feedAmount)}</td><td>{item.headCount ? `${item.headCount} cab.` : "—"}</td><td>{item.feedType ? phaseLabels[item.feedType as FeedPhase] : "—"}</td><td>{Number(item.feedPricePerKg ?? 0) > 0 ? brl(Number(item.feedPricePerKg)) : "—"}</td><td className="amount-cell">{Number(item.feedPricePerKg ?? 0) > 0 ? brl(cost) : "—"}</td><td>{item.headCount && Number(item.feedPricePerKg ?? 0) > 0 ? brl(cost / Number(item.headCount)) : "—"}</td><td className="observation-cell">{item.observation || "—"}</td>{isAdmin && <td><div className="row-actions"><button onClick={() => openEdit(item)} aria-label="Editar lançamento"><Edit3 size={15} /></button><button onClick={() => void confirmDelete(item.id)} aria-label="Excluir lançamento" className="danger" disabled={remove.isPending} title={remove.isPending ? "Excluindo..." : "Excluir lançamento"}><Trash2 size={15} /></button></div></td>}</tr>; })}</tbody></table></div> : <div className="empty-state"><FileText size={25} /><strong>Nenhum lançamento encontrado</strong><span>Escolha outro período ou registre um novo trato.</span></div>}</section>
    </main>
    {editing && <div className="modal-backdrop"><div className="edit-modal"><div className="modal-heading"><div><span className="section-kicker">EDIÇÃO ADMINISTRATIVA</span><h2>Alterar lançamento</h2></div><button onClick={() => setEditing(null)} aria-label="Fechar"><X size={19} /></button></div><div className="modal-form"><label>Data<input type="date" value={editing.form.date} onChange={event => setEditing({ ...editing, form: { ...editing.form, date: event.target.value } })} /></label><label>Horário<input type="time" value={editing.form.time} onChange={event => setEditing({ ...editing, form: { ...editing.form, time: event.target.value } })} /></label><label>Baia<select value={editing.form.baia} onChange={event => setEditing({ ...editing, form: { ...editing.form, baia: event.target.value } })}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>Baia {index + 1}</option>)}</select></label><label>Peso inicial (kg)<input type="number" step="0.01" value={editing.form.initialWeight} onChange={event => setEditing({ ...editing, form: { ...editing.form, initialWeight: event.target.value } })} /></label><label>Peso final (kg)<input type="number" step="0.01" value={editing.form.finalWeight} onChange={event => setEditing({ ...editing, form: { ...editing.form, finalWeight: event.target.value } })} /></label><label className="wide">Observação<textarea rows={3} value={editing.form.observation} onChange={event => setEditing({ ...editing, form: { ...editing.form, observation: event.target.value } })} /></label></div><div className="modal-actions"><button className="secondary-action" onClick={() => setEditing(null)}>Cancelar</button><button className="primary-action compact" onClick={saveEdit} disabled={update.isPending}>{update.isPending ? "Salvando..." : "Salvar alteração"}</button></div></div></div>}
  </div>;
}
