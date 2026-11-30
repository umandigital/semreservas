import { useCallback, useEffect, useState } from 'react'
import { entrar, sair, useSessao } from '../lib/dono'
import { auditoria, erroMaster, fatorVerificado, mfaCadastrar, mfaConfirmar, PAPEIS, statusMaster, visaoGeral, type LinhaAuditoria, type StatusMaster, type VisaoGeral } from '../lib/master'

const dh = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
type Secao = 'visao' | 'estab' | 'modulos' | 'auditoria' | 'usuarios'
const MENU: [Secao, string, boolean][] = [['visao', 'Visão geral', true], ['estab', 'Estabelecimentos', false], ['modulos', 'Módulos', false], ['auditoria', 'Auditoria', false], ['usuarios', 'Usuários do Master', false]]

/** Portal Master: entrada, segunda etapa de segurança e painel. Nada aqui concede acesso: quem decide é o banco. */
export default function Master() {
  const { sessao, carregando } = useSessao(); const [st, setSt] = useState<StatusMaster | null>(null); const [erro, setErro] = useState('')
  const checar = useCallback(() => { setErro(''); statusMaster().then(setSt).catch(() => setErro('Não foi possível verificar o acesso. Verifique a internet.')) }, [])
  useEffect(() => { if (sessao) checar(); else setSt(null) }, [sessao?.user.id, checar]) // eslint-disable-line react-hooks/exhaustive-deps
  if (carregando) return <main className="centro"><p>Carregando…</p></main>
  if (!sessao) return <Login />
  if (erro) return <Cartao><p className="alerta" role="alert">{erro}</p><button className="primario grande" onClick={checar}>Tentar de novo</button></Cartao>
  if (!st) return <main className="centro"><p>Verificando acesso…</p></main>
  if (!st.master) return <Cartao><h1>Sem acesso</h1><p>Esta conta não tem acesso ao portal Master.</p><button className="sec grande" onClick={() => sair()}>Sair</button></Cartao>
  if (!st.mfa) return <Mfa aoConcluir={checar} />
  return <Painel st={st} email={sessao.user.email ?? ''} />
}

const Cartao = ({ children }: { children: React.ReactNode }) => <main className="dono-login master-cartao">{children}</main>

function Login() {
  const [email, setEmail] = useState(''); const [senha, setSenha] = useState(''); const [erro, setErro] = useState(''); const [busy, setBusy] = useState(false)
  return <Cartao>
    <h1>Portal Master</h1><p className="nota">SemReservas tecnologia · acesso restrito</p>
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); setErro(''); const r = await entrar(email, senha); if (r) setErro(r); setBusy(false) }}>
      <label className="rot">E-mail<input className="campo" type="email" name="username" autoComplete="username" inputMode="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="rot">Senha<input className="campo" type="password" name="password" autoComplete="current-password" required value={senha} onChange={e => setSenha(e.target.value)} /></label>
      {erro && <p className="alerta" role="alert">{erro}</p>}
      <button className="primario grande" disabled={busy || !email || !senha}>{busy ? 'Entrando…' : 'Entrar'}</button>
    </form>
    <p className="nota">Depois da senha, pedimos o código do aplicativo autenticador.</p>
  </Cartao>
}

/** Segunda etapa: primeira vez cadastra o aplicativo autenticador (QR); depois só pede o código de 6 dígitos. */
function Mfa({ aoConcluir }: { aoConcluir: () => void }) {
  const [fase, setFase] = useState<'carregando' | 'cadastrar' | 'codigo' | 'falha'>('carregando'); const [fator, setFator] = useState<string>(''); const [qr, setQr] = useState(''); const [seg, setSeg] = useState('')
  const [cod, setCod] = useState(''); const [erro, setErro] = useState(''); const [busy, setBusy] = useState(false)
  useEffect(() => { let vivo = true; (async () => {
    try { const f = await fatorVerificado(); if (!vivo) return
      if (f) { setFator(f.id); setFase('codigo') } else { const c = await mfaCadastrar(); if (!vivo) return; setFator(c.id); setQr(c.qr); setSeg(c.segredo); setFase('cadastrar') }
    } catch { if (vivo) setFase('falha') } })(); return () => { vivo = false } }, [])
  const enviar = async () => { setBusy(true); setErro(''); const r = await mfaConfirmar(fator, cod); if (r) { setErro(r); setCod('') } else aoConcluir(); setBusy(false) }
  return <Cartao>
    <h1>Segunda etapa de segurança</h1>
    {fase === 'carregando' && <p>Preparando…</p>}
    {fase === 'falha' && <><p className="alerta" role="alert">Não foi possível preparar a segunda etapa. Se for a primeira vez, confirme que o MFA por aplicativo está ligado no Supabase (Authentication → Sign In / Providers → Multi-Factor).</p><button className="sec grande" onClick={() => sair()}>Sair</button></>}
    {fase === 'cadastrar' && <><p>Primeiro acesso: configure o aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou similar).</p>
      <ol className="nota"><li>No aplicativo, escolha <b>adicionar conta</b> e leia o QR abaixo.</li><li>Digite aqui o código de 6 dígitos que o aplicativo mostrar.</li></ol>
      <img src={qr} alt="QR para o aplicativo autenticador" style={{ width: 200, height: 200, background: '#fff', padding: 8, borderRadius: 12, display: 'block', margin: '8px auto' }} />
      <p className="nota">Não consegue ler o QR? Digite este código no aplicativo: <b style={{ wordBreak: 'break-all' }}>{seg}</b></p></>}
    {fase === 'codigo' && <p>Digite o código de 6 dígitos do seu aplicativo autenticador.</p>}
    {(fase === 'cadastrar' || fase === 'codigo') && <form onSubmit={e => { e.preventDefault(); void enviar() }}>
      <label className="rot">Código<input className="campo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={cod} onChange={e => setCod(e.target.value.replace(/\D/g, ''))} autoFocus /></label>
      {erro && <p className="alerta" role="alert">{erro}</p>}
      <button className="primario grande" disabled={busy || cod.length !== 6}>{busy ? 'Conferindo…' : 'Confirmar'}</button>
      <button type="button" className="link" onClick={() => sair()}>Sair</button></form>}
  </Cartao>
}

const ROT_STATUS: [string, string][] = [['draft', 'Rascunho'], ['trial', 'Em teste'], ['active', 'Ativos'], ['paused', 'Pausados'], ['closed', 'Encerrados']]
const ROT_ACAO: Record<string, string> = { master_tenant_status: 'Mudou o status do restaurante', master_module_set: 'Ligou ou desligou um módulo', master_admin_set: 'Deu ou mudou um papel no Master', master_admin_removed: 'Tirou o acesso de alguém do Master', club_join: 'Novo cadastro no Clube', menu_item_added: 'Novo item no cardápio', frame_set: 'Mudou uma moldura', team_role_set: 'Mudou a equipe', team_role_removed: 'Tirou alguém da equipe' }

function Painel({ st, email }: { st: StatusMaster; email: string }) {
  const [sec, setSec] = useState<Secao>('visao')
  return <div className="painel master">
    <aside className="painel-nav"><div className="marca-p"><b>SemReservas</b><small>Portal Master</small></div>
      <nav aria-label="Seções">{MENU.map(([k, t, ok]) => <button key={k} className={sec === k ? 'on' : ''} aria-current={sec === k ? 'page' : undefined} disabled={!ok} onClick={() => setSec(k)}>{t}{!ok && <small style={{ marginLeft: 8, opacity: .6 }}>em breve</small>}</button>)}</nav>
      <div className="rodape-p"><small>{email}</small><small>{PAPEIS[st.role!]}</small><button className="sec" onClick={() => sair()}>Sair</button></div></aside>
    <main className="painel-corpo"><h1>{MENU.find(m => m[0] === sec)![1]}</h1>{sec === 'visao' && <Visao />}</main>
  </div>
}

function Visao() {
  const [v, setV] = useState<VisaoGeral | null>(null); const [aud, setAud] = useState<LinhaAuditoria[] | null>(null); const [erro, setErro] = useState('')
  useEffect(() => { Promise.all([visaoGeral(), auditoria(10)]).then(([a, b]) => { setV(a); setAud(b) }).catch(e => setErro(erroMaster(e))) }, [])
  if (erro) return <p className="alerta" role="alert">{erro}</p>
  if (!v) return <p className="nota">Carregando…</p>
  const pl = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`
  const fila: [number, string][] = [[v.sem_dono, v.sem_dono === 1 ? 'restaurante ativo ou em teste sem dono' : 'restaurantes ativos ou em teste sem dono'], [v.sem_placa, v.sem_placa === 1 ? 'restaurante ativo ou em teste sem placa' : 'restaurantes ativos ou em teste sem placa']]
  return <section>
    <h2 className="sub">Restaurantes por situação</h2>
    <div className="grade-p">{ROT_STATUS.map(([k, t]) => <div className="card-p" key={k}><small>{t}</small><b>{v.por_status[k] ?? 0}</b></div>)}<div className="card-p"><small>Novos nos últimos 30 dias</small><b>{v.novos_30d}</b></div></div>
    <h2 className="sub">Fila de trabalho</h2>
    <div className="cartao-p">{fila.every(([n]) => n === 0) ? <p className="nota">Nada pendente.</p> : fila.filter(([n]) => n > 0).map(([n, t]) => <p key={t}><b>{n}</b> {t}</p>)}</div>
    <h2 className="sub">Atividade recente <small className="nota">({pl(v.acoes_24h, 'ação', 'ações')} nas últimas 24 horas)</small></h2>
    <div className="cartao-p">{aud && aud.length ? <ul className="coment">{aud.map(a => <li key={a.id}><b>{ROT_ACAO[a.action] ?? a.action}</b>{a.tenant_name && <> · {a.tenant_name}</>}<small>{dh(a.created_at)}{a.actor ? ` · ${a.actor}` : ''}</small></li>)}</ul> : <p className="nota">Sem registros ainda.</p>}</div>
    <p className="nota">Mostramos o que o sistema registra. Não medimos faturamento dos restaurantes.</p>
  </section>
}
