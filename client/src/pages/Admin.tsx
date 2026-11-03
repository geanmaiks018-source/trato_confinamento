import { useMemo, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, CalendarDays, Edit3, FileSpreadsheet, FileText, LogIn, LogOut, RefreshCw, Search, ShieldCheck, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import * as XLSX from "xlsx";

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

type EditForm = { date: string; time: string; baia: string; initialWeight: string; finalWeight: string; observation: string };

export default function Admin() {
  const auth = useAuth();
  const [fromDate, setFromDate] = useState(localDate);
  const [toDate, setToDate] = useState(localDate);
  const [selectedBaia, setSelectedBaia] = useState("");
  const [editing, setEditing] = useState<{ id: number; form: EditForm } | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const utils = trpc.useUtils();
  const isAdmin = auth.user?.role === "admin";
  const filters = { fromDate, toDate, baia: selectedBaia ? Number(selectedBaia) : undefined };
  const list = trpc.feedings.adminList.useQuery(filters, { enabled: isAdmin, retry: false });
  const summary = trpc.feedings.adminSummary.useQuery(filters, { enabled: isAdmin, retry: false });
  const update = trpc.feedings.adminUpdate.useMutation({ onSuccess: async () => { toast.success("Lançamento atualizado."); setEditing(null); await Promise.all([utils.feedings.adminList.invalidate(), utils.feedings.adminSummary.invalidate()]); } });
  const remove = trpc.feedings.adminDelete.useMutation({ onSuccess: async () => { toast.success("Lançamento excluído."); await Promise.all([utils.feedings.adminList.invalidate(), utils.feedings.adminSummary.invalidate()]); } });
  const localUsers = trpc.auth.localUsers.useQuery(undefined, { enabled: isAdmin, retry: false });
  const createLocalUser = trpc.auth.createLocalUser.useMutation({ onSuccess: async () => { toast.success("Usuário criado."); setNewUsername(""); setNewPassword(""); await localUsers.refetch(); } });
  const deleteLocalUser = trpc.auth.deleteLocalUser.useMutation({ onSuccess: async () => { toast.success("Usuário removido."); await localUsers.refetch(); } });

  const maxBaia = useMemo(() => Math.max(...(summary.data?.byBaia.map(item => item.total) ?? [1]), 1), [summary.data]);

  function openEdit(item: NonNullable<typeof list.data>[number]) {
    setEditing({ id: item.id, form: { date: item.date, time: item.time, baia: String(item.baia), initialWeight: String(item.initialWeight), finalWeight: String(item.finalWeight), observation: item.observation ?? "" } });
  }

  async function confirmDelete(id: number) {
    if (window.confirm("Excluir este lançamento? Esta ação não pode ser desfeita.")) await remove.mutateAsync({ id });
  }

  async function handleCreateLocalUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await createLocalUser.mutateAsync({ username: newUsername, password: newPassword });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o usuário.");
    }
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
      Observação: item.observation || "",
    })));
    worksheet["!cols"] = [{ wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 19 }, { wch: 17 }, { wch: 22 }, { wch: 38 }];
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
  if (!auth.user) return <div className="access-screen"><div className="access-mark"><ShieldCheck size={30} /></div><span className="section-kicker">ÁREA RESTRITA</span><h1>Painel do administrador</h1><p>Entre com sua conta Manus para consultar, alterar e excluir os lançamentos.</p><Button onClick={startLogin}><LogIn size={17} /> Entrar no painel</Button><Link href="/" className="back-link"><ArrowLeft size={15} /> Voltar ao registro</Link></div>;
  if (!isAdmin) return <div className="access-screen"><div className="access-mark warning"><ShieldCheck size={30} /></div><span className="section-kicker">SEM PERMISSÃO</span><h1>Acesso administrativo necessário</h1><p>Esta conta está autenticada, mas não possui o perfil de administrador.</p><button className="secondary-action" onClick={() => auth.logout()}><LogOut size={16} /> Sair</button><Link href="/" className="back-link"><ArrowLeft size={15} /> Voltar ao registro</Link></div>;

  return <div className="admin-shell">
    <header className="topbar admin-topbar"><div className="brand-lockup"><img className="company-logo" src="/agropecuaria-prando.jpeg" alt="Logo Agropecuária Prando" /><div className="company-name">AGROPECUARIA PRANDO</div></div><div className="admin-user"><span>{auth.user.name || auth.user.email || "Administrador"}</span><button onClick={() => auth.logout()} aria-label="Sair"><LogOut size={16} /></button></div></header>
    <main className="admin-content">
      <div className="admin-heading"><div><Link href="/" className="back-link"><ArrowLeft size={15} /> Registro operacional</Link><h1>Fechamento do dia</h1><p>Acompanhe o consumo de ração por baia e por trato.</p></div><div className="admin-heading-actions"><button className="export-action" onClick={exportToExcel} disabled={list.isLoading || !list.data?.length}><FileSpreadsheet size={16} /> Exportar Excel</button><button className="secondary-action" onClick={() => { list.refetch(); summary.refetch(); }}><RefreshCw size={16} className={list.isFetching ? "spin" : ""} /> Atualizar</button></div></div>
      <section className="user-management"><div><span className="section-kicker">ACESSOS OPERACIONAIS</span><h2>Usuários sem e-mail</h2><p>Crie logins para os operadores registrarem tratos. Eles não podem editar ou excluir dados.</p></div><form className="user-create-form" onSubmit={handleCreateLocalUser}><input aria-label="Novo usuário" value={newUsername} onChange={event => setNewUsername(event.target.value)} placeholder="Usuário" minLength={3} required /><input aria-label="Senha do novo usuário" type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="Senha (mín. 6 caracteres)" minLength={6} required /><button className="primary-action compact" type="submit" disabled={createLocalUser.isPending}><UserPlus size={15} /> {createLocalUser.isPending ? "Criando..." : "Criar usuário"}</button></form>{localUsers.data?.length ? <div className="user-list">{localUsers.data.map(user => <div className="user-row" key={user.id}><span><UserRound size={15} /> {user.username}</span><button className="icon-danger" onClick={() => handleDeleteLocalUser(user.id, user.username)} aria-label={`Remover ${user.username}`}><Trash2 size={15} /></button></div>)}</div> : <small className="muted-label">Nenhum operador cadastrado.</small>}</section>
      <section className="filter-bar"><div className="filter-field"><CalendarDays size={16} /><label>Data inicial<input type="date" value={fromDate} max={toDate || undefined} onChange={event => setFromDate(event.target.value)} /></label></div><div className="filter-field"><CalendarDays size={16} /><label>Data final<input type="date" value={toDate} min={fromDate || undefined} onChange={event => setToDate(event.target.value)} /></label></div><div className="filter-field"><Search size={16} /><label>Baia<select value={selectedBaia} onChange={event => setSelectedBaia(event.target.value)}><option value="">Todas as baias</option>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>Baia {index + 1}</option>)}</select></label></div><div className="filter-date-label">Período <strong>{formatDate(fromDate)} a {formatDate(toDate)}</strong></div></section>
      <section className="summary-grid"><div className="metric-card accent"><span className="metric-label">TOTAL DE RAÇÃO</span><strong>{kg(summary.data?.total ?? 0)}</strong><small>no dia selecionado</small></div><div className="metric-card"><span className="metric-label">TRATOS REALIZADOS</span><strong>{summary.data?.count ?? 0}</strong><small>lançamentos no dia</small></div><div className="metric-card"><span className="metric-label">MÉDIA POR TRATO</span><strong>{kg(summary.data?.average ?? 0)}</strong><small>média calculada</small></div><div className="metric-card status"><span className="metric-label">STATUS</span><strong><span className="status-dot" /> Operação registrada</strong><small>dados salvos no sistema</small></div></section>
      <section className="baia-section"><div className="section-heading"><div><span className="section-kicker">DISTRIBUIÇÃO</span><h2>Ração por baia</h2></div><span className="muted-label">12 baias</span></div><div className="baia-grid">{Array.from({ length: 12 }, (_, index) => { const item = summary.data?.byBaia.find(row => row.baia === index + 1); const total = item?.total ?? 0; return <div className={`baia-card ${total ? "filled" : ""}`} key={index + 1}><div className="baia-card-top"><span>Baia {index + 1}</span><strong>{total.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}<small> kg</small></strong></div><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(total ? 5 : 0, (total / maxBaia) * 100)}%` }} /></div><small>{item?.count ?? 0} {item?.count === 1 ? "trato" : "tratos"}</small></div>; })}</div></section>
      <section className="history-section"><div className="section-heading"><div><span className="section-kicker">HISTÓRICO</span><h2>Lançamentos do período</h2></div><span className="muted-label">{list.data?.length ?? 0} registros</span></div>{list.isLoading ? <div className="empty-state"><RefreshCw className="spin" /> Carregando lançamentos...</div> : list.data?.length ? <div className="table-wrap"><table><thead><tr><th>Data</th><th>Horário</th><th>Baia</th><th>Peso inicial</th><th>Peso final</th><th>Ração colocada</th><th>Observação</th><th><span className="sr-only">Ações</span></th></tr></thead><tbody>{list.data.map(item => <tr key={item.id}><td>{formatDate(item.date)}</td><td className="time-cell">{item.time}</td><td><span className="baia-pill">Baia {item.baia}</span></td><td>{kg(item.initialWeight)}</td><td>{kg(item.finalWeight)}</td><td className="amount-cell">{kg(item.feedAmount)}</td><td className="observation-cell">{item.observation || "—"}</td><td><div className="row-actions"><button onClick={() => openEdit(item)} aria-label="Editar lançamento"><Edit3 size={15} /></button><button onClick={() => confirmDelete(item.id)} aria-label="Excluir lançamento" className="danger"><Trash2 size={15} /></button></div></td></tr>)}</tbody></table></div> : <div className="empty-state"><FileText size={25} /><strong>Nenhum lançamento encontrado</strong><span>Escolha outro período ou registre um novo trato.</span></div>}</section>
    </main>
    {editing && <div className="modal-backdrop"><div className="edit-modal"><div className="modal-heading"><div><span className="section-kicker">EDIÇÃO ADMINISTRATIVA</span><h2>Alterar lançamento</h2></div><button onClick={() => setEditing(null)} aria-label="Fechar"><X size={19} /></button></div><div className="modal-form"><label>Data<input type="date" value={editing.form.date} onChange={event => setEditing({ ...editing, form: { ...editing.form, date: event.target.value } })} /></label><label>Horário<input type="time" value={editing.form.time} onChange={event => setEditing({ ...editing, form: { ...editing.form, time: event.target.value } })} /></label><label>Baia<select value={editing.form.baia} onChange={event => setEditing({ ...editing, form: { ...editing.form, baia: event.target.value } })}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>Baia {index + 1}</option>)}</select></label><label>Peso inicial (kg)<input type="number" step="0.01" value={editing.form.initialWeight} onChange={event => setEditing({ ...editing, form: { ...editing.form, initialWeight: event.target.value } })} /></label><label>Peso final (kg)<input type="number" step="0.01" value={editing.form.finalWeight} onChange={event => setEditing({ ...editing, form: { ...editing.form, finalWeight: event.target.value } })} /></label><label className="wide">Observação<textarea rows={3} value={editing.form.observation} onChange={event => setEditing({ ...editing, form: { ...editing.form, observation: event.target.value } })} /></label></div><div className="modal-actions"><button className="secondary-action" onClick={() => setEditing(null)}>Cancelar</button><button className="primary-action compact" onClick={saveEdit} disabled={update.isPending}>{update.isPending ? "Salvando..." : "Salvar alteração"}</button></div></div></div>}
  </div>;
}
