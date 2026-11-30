import { lazy, Suspense, useEffect, useState } from 'react'
import { useRota, setMesa, setToken, setSlug, getMesa } from './lib/router'
import { useMenuServidor } from './lib/hooks'
import { IcEstrela, IcGarfo, IcInfo, IcInicio, IcPedido } from './ui/IconsV2'
import { parseRoute } from './lib/route'
import { abrirPlaca, carregarTenant, resolverPlaca } from './lib/supabase'
import { avisar, podarSelecao, useMembro, useSelecao, useToast } from './lib/mockStore'
import { ITENS } from './data/cardapio'
import { Home } from './screens/Home'
import { Cardapio } from './screens/Cardapio'
import { Pedido } from './screens/Pedido'
import { Chamar } from './screens/Chamar'
import { Status } from './screens/Status'
import { Equipe } from './screens/Equipe'
import { Cadastro, Entrar } from './screens/Entrar'
import { Clube, ClubeGanhar, Extrato, Indicar, Troca } from './screens/Clube'
import { Visita } from './screens/Visita'
import { Legal } from './screens/Legal'
import { Conta } from './screens/Conta'
import { Social } from './screens/Social'
import { MetaAtingida } from './screens/MetaAtingida'
import { Aniversario, AvisoPremio, ExtraComprovante } from './screens/Extras'
import { Roleta } from './screens/Roleta'
import { Comentarios } from './screens/Comentarios'
import { Fotos } from './screens/Fotos'
import { Sobre } from './screens/Sobre'
import { BoasVindas } from './screens/BoasVindas'
import { TEMA, aplicarTema } from './data/tema'
import { guardarIndicacao, useClube } from './lib/clube'
import { IconGarfoFaca, IconCartao, IconHome, IconInfo, IconPrancheta, IconSino } from './ui/Icons'

const Master = lazy(() => import('./screens/Master'))   // portal da plataforma: código só baixa quem abre #/master
const Dono = lazy(() => import('./screens/Dono'))   // código do dashboard só baixa quem abre #/dono
type Boot = { fase: 'carregando' } | { fase: 'ok'; nome: string } | { fase: 'placa-invalida' } | { fase: 'erro'; msg: string }
const NOME_PADRAO = 'SemReservas GastroPub'

export function App() {
  const [hash, ir] = useRota(); const [entrou, setEntrou] = useState(() => { try { return sessionStorage.getItem('sr-entrou') === '1' } catch { return false } }); const [rota, query = ''] = hash.split('?'); const membro = useMembro(); const [boot, setBoot] = useState<Boot>({ fase: 'carregando' }); const sel = useSelecao()
  const equipe = rota === '/equipe' || rota.startsWith('/equipe/')

  useEffect(() => { aplicarTema(); guardarIndicacao() }, [])
  const clube = useClube(); const menuV = useMenuServidor()
  useEffect(() => { podarSelecao(id => ITENS.some(x => x.id === id)) }, [menuV])   // seleção com prato que não existe mais (ou de outra conta neste aparelho) não conta no selo do Pedido
  // Voltou do login (Google ou código): quem ainda não completou o cadastro vai direto para "Falta só um passo"
  useEffect(() => {
    const v = clube.v; if (!v?.logado) return
    try { if (localStorage.getItem('sr-entrando')) { localStorage.removeItem('sr-entrando'); ir(v.membro ? '/' : '/cadastro') } } catch { /* ignora */ }
  }, [clube.v?.logado, clube.v?.membro])
  // Visita do dia: ao abrir o app na mesa, quem é do Clube ganha o check-in sem fazer nada (1 por dia)
  useEffect(() => {
    const v = clube.v; if (!v?.membro || v.hoje.visitou || !getMesa()) return
    clube.checkin().then(r => { if (r.credited) avisar(`Visita registrada! +${r.credited} pontos.`) }).catch(() => { /* fora do horário ou longe: sem aviso */ })
  }, [clube.v?.membro?.nome, clube.v?.hoje.visitou])
  useEffect(() => {
    const r = parseRoute(location.pathname, import.meta.env.BASE_URL)
    ;(async () => {
      try {
        if (r.kind === 'placa') {
          const p = await resolverPlaca(r.token)
          if (!p) return setBoot({ fase: 'placa-invalida' })
          abrirPlaca(r.token); setMesa(p.table_label); setToken(r.token); setSlug(p.tenant_slug); history.replaceState(null, '', import.meta.env.BASE_URL + '#/')
          return setBoot({ fase: 'ok', nome: p.tenant_name })
        }
        const t = await carregarTenant((import.meta.env.VITE_DEFAULT_TENANT as string) || 'gastropub')
        setBoot({ fase: 'ok', nome: t?.name ?? NOME_PADRAO })
      } catch { setBoot({ fase: 'ok', nome: NOME_PADRAO }) } // protótipo funciona mesmo sem o banco
    })()
  }, [])

  if (equipe) return <Equipe tokenUrl={rota.slice(8) || undefined} />
  if (rota === '/master') return <Suspense fallback={<main className="centro"><p>Carregando…</p></main>}><Master /></Suspense>
  if (rota === '/dono') return <Suspense fallback={<main className="centro"><p>Carregando…</p></main>}><Dono /></Suspense>
  if (boot.fase === 'carregando') return <main className="centro"><p>Carregando…</p></main>
  if (boot.fase === 'placa-invalida') return <main className="centro"><h1>Placa indisponível</h1><p>Esta placa foi desativada. Chame um atendente.</p></main>
  if (!entrou) return <BoasVindas nome={boot.fase === 'ok' ? boot.nome : NOME_PADRAO} mesa={getMesa()} entrar={() => { try { sessionStorage.setItem('sr-entrou', '1') } catch { /* ignora */ } setEntrou(true) }} />
  const total = Object.entries(sel.qtd).filter(([id]) => ITENS.some(x => x.id === id)).reduce((a, [, q]) => a + q, 0)
  const nome = boot.fase === 'ok' ? boot.nome : NOME_PADRAO
  const tela = (() => {
    if (rota === '/cardapio') return <Cardapio ir={ir} />
    if (rota === '/entrar') return <Entrar ir={ir} volta={new URLSearchParams(query).get('de') || '/'} />
    if (rota === '/clube') return <Clube ir={ir} />
    if (rota === '/clube/ganhar') return <ClubeGanhar ir={ir} />
    if (rota === '/clube/extrato') return <Extrato ir={ir} />
    if (rota.startsWith('/troca/')) return <Troca id={rota.slice(7)} ir={ir} />
    if (rota === '/cadastro') return <Cadastro ir={ir} />
    if (rota.startsWith('/comentarios/')) return <Comentarios id={rota.slice(13)} ir={ir} />
    if (rota === '/fotos') return <Fotos ir={ir} />
    if (rota === '/visita' || rota === '/pesquisa') return <Visita ir={ir} />
    if (rota === '/clube/indicar') return <Indicar ir={ir} />
    if (rota === '/regulamento' || rota === '/privacidade' || rota === '/termos') return <Legal id={rota.slice(1)} ir={ir} />
    if (rota === '/roleta') return <Roleta ir={ir} />
    if (rota === '/conta') return <Conta ir={ir} />
    if (rota === '/instagram') return <Social ir={ir} canal="instagram" />
    if (rota === '/google') return <Social ir={ir} canal="google" />
    if (rota === '/aniversario') return <Aniversario ir={ir} />
    if (rota.startsWith('/extra/')) return <ExtraComprovante id={rota.slice(7)} ir={ir} />
    if (rota === '/sobre' || rota === '/servicos' || rota === '/contato') return <Sobre ir={ir} />
    if (rota === '/pedido') return <Pedido ir={ir} />
    if (rota === '/chamar') return <Chamar ir={ir} />
    if (rota.startsWith('/chamado/')) return <Status id={rota.slice(9)} ir={ir} />
    return <Home nome={nome} ir={ir} />
  })()
  return (
    <Casca>
      {!['/', '/cardapio', '/clube'].includes(rota) && <header className="topo">
        <img className="topo-logo" src={import.meta.env.BASE_URL + TEMA.logo} alt={nome} />
        {getMesa() && <span className="mesa-chip">Mesa {getMesa()}</span>}
        <button className="chamar" onClick={() => ir('/chamar')}><IconSino /><span>Chamar garçom</span></button>
      </header>}
      <main className={rota === '/cardapio' ? 'cheio' : ''}>{tela}</main>
      <Toast />
      {rota === '/' && <AvisoPremio ir={ir} />}
      {(rota === '/' || rota === '/clube') && <MetaAtingida ir={ir} />}
      <nav className="rodape" aria-label="Principal">
        <Aba on={rota === '/'} onClick={() => ir('/')} icone={<IcInicio f={rota === '/'} />} t="Início" />
        <Aba on={rota === '/cardapio' || rota.startsWith('/comentarios/')} onClick={() => ir('/cardapio')} icone={<IcGarfo />} t="Cardápio" />
        <Aba on={rota === '/pedido'} onClick={() => ir('/pedido')} icone={<IcPedido />} t="Pedido" n={total} />
        <Aba on={rota === '/clube' || rota.startsWith('/clube/') || rota === '/entrar' || rota === '/cadastro' || rota.startsWith('/troca/')} onClick={() => ir('/clube')} icone={<IcEstrela f={rota === '/clube' || rota.startsWith('/clube/')} />} t="Clube" />
        <Aba on={['/sobre', '/servicos', '/contato', '/conta'].includes(rota)} onClick={() => ir('/sobre')} icone={<IcInfo />} t="Sobre" />
      </nav>
    </Casca>
  )
}
const Toast = () => { const m = useToast(); return m ? <div className="toast" role="status">{m}</div> : null }
const Casca = ({ children }: { children: React.ReactNode }) => <div className="casca">{import.meta.env.VITE_MODO_TESTE === '1' && <div className="proto">Versão de testes</div>}{children}</div>
const Aba = ({ on, onClick, icone, t, n }: { on: boolean; onClick: () => void; icone: React.ReactNode; t: string; n?: number }) =>
  <button className={'aba' + (on ? ' on' : '')} onClick={onClick} aria-current={on ? 'page' : undefined}>{icone}<span>{t}</span>{!!n && <i className="badge">{n}</i>}</button>
