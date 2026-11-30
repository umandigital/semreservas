import type { CSSProperties } from 'react'
import { IcEstrela } from './IconsV2'

/** Barra de pontos de 0 até o maior prêmio. Em cada preço de prêmio há uma estrelinha (cheia se já alcançou) e a pontuação dele. */
export function BarraPremios({ saldo, premios }: { saldo: number; premios: { custo: number; nome: string }[] }) {
  const max = Math.max(1, ...premios.map(p => p.custo)); const pct = (n: number) => Math.min(100, Math.max(0, (n / max) * 100)); const marcos = [...premios].sort((a, b) => a.custo - b.custo)
  const posic = (n: number): CSSProperties => { const p = pct(n); return { left: p + '%', transform: p > 90 ? 'translateX(-100%)' : p < 8 ? 'none' : 'translateX(-50%)' } }
  const prox = marcos.find(p => p.custo > saldo)
  return <div className="n2-bp" role="img" aria-label={`${saldo} pontos de ${max}. ${prox ? `Próximo prêmio com ${prox.custo} pontos: ${prox.nome}.` : 'Todos os prêmios já podem ser trocados.'}`}>
    <div className="n2-bp-estrelas">{marcos.map(p => <span key={p.custo} className={'n2-bp-m' + (saldo >= p.custo ? ' ok' : '')} style={posic(p.custo)}><IcEstrela f={saldo >= p.custo} /></span>)}</div>
    <div className="n2-barra"><i style={{ width: pct(saldo) + '%' }} />{marcos.map(p => <u key={p.custo} className="n2-bp-risco" style={{ left: pct(p.custo) + '%' }} />)}</div>
    <div className="n2-bp-nums"><span className="n2-bp-n" style={{ left: 0 }}>0</span>{marcos.map(p => <span key={p.custo} className={'n2-bp-n' + (saldo >= p.custo ? ' ok' : '')} style={posic(p.custo)}>{p.custo}</span>)}</div>
  </div>
}
