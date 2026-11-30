import { useEffect, useRef, useState } from 'react'
import { CONFIG } from '../data/cardapio'
import { avisar } from '../lib/mockStore'
import { useClube } from '../lib/clube'
import { moldurasPublicas } from '../lib/api'
import { getSlug } from '../lib/router'
import { MOLDURAS, TEMA, type MolduraCfg } from '../data/tema'

const W = 900, H = 1350, JAN = { x: 60, y: 430, w: 780, h: 600 }   // janela da foto (tudo em proporção: a arte pronta, se existir, usa a mesma)
const C = TEMA.cores, TXT = C['--txt'], OURO = '#d9b36a', LAR = C['--laranja']
const LAYOUT_PADRAO = { tituloY: 200, tituloPasso: 100, tituloTam: 90, rodapeY: 1150, rodapeTam: 46, nomeY: H - 78, nomeTam: 44 }
const SERIF = 'Georgia, "Times New Roman", serif'

function retArred(x: CanvasRenderingContext2D, a: number, b: number, w: number, h: number, r: number) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath() }
function texto(x: CanvasRenderingContext2D, t: string, cx: number, y: number, tam: number, cor: string, peso = 'italic 700') { x.font = `${peso} ${tam}px ${SERIF}`; x.fillStyle = cor; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(t, cx, y, W - 140) }
function logo(x: CanvasRenderingContext2D, cor = LAR) { texto(x, TEMA.nome, W / 2, H - 78, 44, cor, 'normal 800'); x.strokeStyle = OURO; x.lineWidth = 3; for (const [a, b] of [[60, 190], [710, 840]]) { x.beginPath(); x.moveTo(a, H - 92); x.lineTo(b, H - 92); x.stroke() } }
export type Aj = { z: number; x: number; y: number }
export const AJ0: Aj = { z: 1, x: 0, y: 0 }
type Rect = { x: number; y: number; w: number; h: number }
/** Desenha a foto cobrindo o retângulo, com zoom e deslocamento (sempre cobrindo, nunca deixa vão). */
function colocar(x: CanvasRenderingContext2D, img: HTMLImageElement, R: Rect, aj: Aj) {
  const r = Math.max(R.w / img.width, R.h / img.height) * aj.z, w = img.width * r, h = img.height * r
  const dx = Math.max(-(w - R.w) / 2, Math.min((w - R.w) / 2, aj.x)), dy = Math.max(-(h - R.h) / 2, Math.min((h - R.h) / 2, aj.y))
  x.drawImage(img, R.x + (R.w - w) / 2 + dx, R.y + (R.h - h) / 2 + dy, w, h)
}
function foto(x: CanvasRenderingContext2D, img: HTMLImageElement, borda: string, aj: Aj) {
  x.save(); retArred(x, JAN.x, JAN.y, JAN.w, JAN.h, 14); x.clip(); colocar(x, img, JAN, aj); x.restore()
  x.strokeStyle = borda; x.lineWidth = 8; retArred(x, JAN.x, JAN.y, JAN.w, JAN.h, 14); x.stroke()
}
function faixa(x: CanvasRenderingContext2D, t: string, fundo: string, cor: string, borda: string) {
  const w = 640, h = 92, a = (W - w) / 2, b = 1090; x.fillStyle = fundo; retArred(x, a, b, w, h, 16); x.fill(); x.strokeStyle = borda; x.lineWidth = 4; retArred(x, a + 6, b + 6, w - 12, h - 12, 12); x.stroke(); texto(x, t, W / 2, b + 62, 46, cor)
}

/** Desenha a moldura (procedural) ou usa a arte pronta; a foto fica sempre por baixo da janela. */
function pintar(c: HTMLCanvasElement, img: HTMLImageElement, m: MolduraCfg, arte: HTMLImageElement | null, aj: Aj = AJ0) {
  const x = c.getContext('2d')!; x.clearRect(0, 0, W, H)
  if (arte) {   // arte pronta: a foto vai por baixo (um pouco maior que a janela; a arte, opaca nas bordas, cobre o excesso) e o app escreve os textos por cima
    const J = m.janela ?? JAN, A = { x: J.x - 24, y: J.y - 24, w: J.w + 48, h: J.h + 48 }
    x.fillStyle = C['--bg']; x.fillRect(0, 0, W, H)
    x.save(); x.beginPath(); x.rect(A.x, A.y, A.w, A.h); x.clip(); colocar(x, img, A, aj); x.restore(); x.drawImage(arte, 0, 0, W, H)
    const L = { ...LAYOUT_PADRAO, ...m.layout }, cor = m.corTexto ?? '#f3e8d0'
    m.titulo.forEach((l, i) => texto(x, l, W / 2, L.tituloY + i * L.tituloPasso, L.tituloTam, cor)); texto(x, m.rodape, W / 2, L.rodapeY, L.rodapeTam, m.corRodape ?? cor); texto(x, TEMA.nome, W / 2, L.nomeY, L.nomeTam, m.corNome ?? OURO, 'normal 800'); return }
  if (m.estilo === 'quadro') {            // madeira + quadro-negro
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#7a4524'); g.addColorStop(1, '#4a2813'); x.fillStyle = g; retArred(x, 0, 0, W, H, 40); x.fill()
    x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2; for (let i = 20; i < H; i += 26) { x.beginPath(); x.moveTo(0, i); x.lineTo(W, i + (i % 3)); x.stroke() }
    x.fillStyle = '#26231f'; retArred(x, 34, 34, W - 68, H - 68, 28); x.fill(); x.strokeStyle = '#c98b3c'; x.lineWidth = 6; retArred(x, 34, 34, W - 68, H - 68, 28); x.stroke()
    m.titulo.forEach((l, i) => texto(x, l, W / 2, 190 + i * 110, 104, '#f3e8d0')); x.strokeStyle = LAR; x.lineWidth = 6; x.beginPath(); x.moveTo(260, 390); x.quadraticCurveTo(450, 350, 660, 392); x.stroke()
    foto(x, img, '#f3e8d0', aj); faixa(x, m.rodape, 'rgba(255,255,255,.05)', '#f3e8d0', '#f3e8d0'); logo(x)
  } else if (m.estilo === 'placa') {      // pergaminho + vinho + placa dourada
    x.fillStyle = '#e8d3a3'; retArred(x, 0, 0, W, H, 36); x.fill(); x.fillStyle = C['--bg3']; retArred(x, 34, 34, W - 68, H - 68, 24); x.fill()
    x.setLineDash([10, 10]); x.strokeStyle = '#d9b36a'; x.lineWidth = 3; retArred(x, 52, 52, W - 104, H - 104, 18); x.stroke(); x.setLineDash([])
    const g = x.createLinearGradient(0, 120, 0, 380); g.addColorStop(0, '#f1d58f'); g.addColorStop(1, '#c79a45'); x.fillStyle = g; retArred(x, 90, 120, W - 180, 250, 60); x.fill(); x.strokeStyle = '#8a6425'; x.lineWidth = 5; retArred(x, 100, 130, W - 200, 230, 52); x.stroke()
    m.titulo.forEach((l, i) => texto(x, l, W / 2, 232 + i * 82, 66, '#3b1a0a')); foto(x, img, OURO, aj); faixa(x, m.rodape, '#e8d3a3', '#3b1a0a', '#8a6425'); logo(x)
  } else {                                // vitral em arco
    x.fillStyle = '#4a1226'; retArred(x, 0, 0, W, H, 40); x.fill(); x.fillStyle = C['--bg3']; retArred(x, 34, 34, W - 68, H - 68, 28); x.fill()
    const cores = ['#e8a33a', '#c0392b', '#e8a33a', '#1f7a46', '#c0392b', '#e8a33a', '#c0392b']; const cx = W / 2, cy = 300
    cores.forEach((cor, i) => { const a0 = Math.PI + (i / cores.length) * Math.PI, a1 = Math.PI + ((i + 1) / cores.length) * Math.PI; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 350, a0, a1); x.closePath(); x.fillStyle = cor; x.globalAlpha = .88; x.fill(); x.globalAlpha = 1; x.strokeStyle = '#5a2e12'; x.lineWidth = 6; x.stroke() })
    x.fillStyle = C['--bg3']; x.beginPath(); x.arc(cx, cy, 210, Math.PI, 2 * Math.PI); x.lineTo(cx + 210, cy + 120); x.lineTo(cx - 210, cy + 120); x.closePath(); x.fill()
    m.titulo.forEach((l, i) => texto(x, l, W / 2, 250 + i * 92, 74, '#f3e8d0')); foto(x, img, '#8a6425', aj); faixa(x, m.rodape, '#e8d3a3', '#3b1a0a', '#8a6425'); logo(x)
  }
}

const carregar = (src: string) => new Promise<HTMLImageElement | null>(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src })
const MOSTRA = import.meta.env.BASE_URL + 'media/drink.webp'
const arroba = (() => { const m = CONFIG.instagram.match(/instagram\.com\/([^/?#]+)/i); return m ? '@' + m[1] : '' })()
const LEGENDA = `Momento no ${TEMA.nome}! ${arroba}`.trim()
const pct = (n: number, t: number) => (n / t * 100) + '%'

/** Miniatura de uma moldura (escolha). */
function Mini({ m, img, aj, ativa, ao }: { m: MolduraCfg; img: HTMLImageElement | null; aj: Aj; ativa: boolean; ao: () => void }) {
  const r = useRef<HTMLCanvasElement>(null)
  useEffect(() => { (async () => { if (!r.current || !img) return; const arte = m.png ? await carregar(import.meta.env.BASE_URL + m.png) : null; pintar(r.current, img, m, arte, aj) })() }, [img, m, aj])
  return <button className={'mini-m' + (ativa ? ' on' : '')} aria-pressed={ativa} onClick={ao}><canvas ref={r} width={W} height={H} aria-hidden="true" /><span>{m.nome}</span></button>
}

/** Câmera dentro do app: a moldura aparece por cima da imagem ao vivo, para a pessoa enquadrar. Sem permissão ou sem câmera, avisa e o app oferece a galeria. */
function Camera({ m, aoCapturar, aoFechar, aoFalhar }: { m: MolduraCfg; aoCapturar: (i: HTMLImageElement) => void; aoFechar: () => void; aoFalhar: () => void }) {
  const v = useRef<HTMLVideoElement>(null); const [frente, setFrente] = useState(false); const [pronta, setPronta] = useState(false); const J = m.janela ?? JAN
  useEffect(() => {
    let fluxo: MediaStream | null = null; let vivo = true; setPronta(false)
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem-camera')
        fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: frente ? 'user' : 'environment' }, width: { ideal: 1920 } }, audio: false })
        if (!vivo) { fluxo.getTracks().forEach(t => t.stop()); return }
        if (v.current) { v.current.srcObject = fluxo; await v.current.play(); setPronta(true) }
      } catch { if (vivo) aoFalhar() }
    })()
    return () => { vivo = false; fluxo?.getTracks().forEach(t => t.stop()) }
  }, [frente]) // eslint-disable-line react-hooks/exhaustive-deps
  const tirar = () => {
    const el = v.current; if (!el || !el.videoWidth) return
    const c = document.createElement('canvas'); c.width = 1560; c.height = Math.round(1560 * J.h / J.w)
    const va = el.videoWidth / el.videoHeight, ta = J.w / J.h; let sw = el.videoWidth, sh = el.videoHeight, sx = 0, sy = 0
    if (va > ta) { sw = el.videoHeight * ta; sx = (el.videoWidth - sw) / 2 } else { sh = el.videoWidth / ta; sy = (el.videoHeight - sh) / 2 }
    c.getContext('2d')!.drawImage(el, sx, sy, sw, sh, 0, 0, c.width, c.height)
    c.toBlob(b => { if (!b) return; const u = URL.createObjectURL(b), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); aoCapturar(i) }; i.src = u }, 'image/jpeg', 0.93)
  }
  return <div className="cam" role="dialog" aria-modal="true" aria-label="Câmera">
    <div className="cam-quadro" style={{ aspectRatio: `${W} / ${H}` }}>
      <video ref={v} playsInline muted style={{ left: pct(J.x, W), top: pct(J.y, H), width: pct(J.w, W), height: pct(J.h, H), transform: frente ? 'scaleX(-1)' : 'none' }} />
      {m.png ? <img src={import.meta.env.BASE_URL + m.png} alt="" /> : <div className="cam-guia" style={{ left: pct(J.x, W), top: pct(J.y, H), width: pct(J.w, W), height: pct(J.h, H) }} />}
    </div>
    <p className="cam-dica">{pronta ? 'Enquadre dentro da moldura' : 'Abrindo a câmera…'}</p>
    <div className="cam-botoes">
      <button className="sec" onClick={aoFechar}>Cancelar</button>
      <button className="cam-obturador" onClick={tirar} disabled={!pronta} aria-label="Tirar a foto"><i /></button>
      <button className="sec" onClick={() => setFrente(f => !f)}>Virar câmera</button>
    </div>
  </div>
}

export function Fotos({ ir }: { ir?: (r: string) => void }) {
  const c = useClube(); const m0 = c.v?.membro; const pts = (a: string) => c.v?.regras.find(r => r.action === a)?.points ?? 0
  const pontuar = async (a: string) => { if (!m0) return; try { const g = await c.ganhar(a); if (g) avisar(`+${g} pontos no seu Clube!`) } catch { /* sem pontos */ } }
  const ref = useRef<HTMLCanvasElement>(null); const [img, setImg] = useState<HTMLImageElement | null>(null); const [propria, setPropria] = useState(false); const [m, setM] = useState<MolduraCfg>(MOLDURAS[0])
  const [amostra, setAmostra] = useState<HTMLImageElement | null>(null); const [lista, setLista] = useState<MolduraCfg[]>(MOLDURAS)
  const [aj, setAj] = useState<Aj>(AJ0); const [mover, setMover] = useState(false); const [camera, setCamera] = useState(false); const [busy, setBusy] = useState(false)
  const galeria = useRef<HTMLInputElement>(null); const camArq = useRef<HTMLInputElement>(null)
  // Textos e liga/desliga das molduras vêm do painel do dono; sem resposta do servidor valem os embutidos
  useEffect(() => { moldurasPublicas(getSlug()).then(rs => { if (!rs.length) return; const l = MOLDURAS.filter(b => rs.find(r => r.frame_id === b.id)?.enabled !== false).map(b => { const r = rs.find(x => x.frame_id === b.id); return r ? { ...b, titulo: r.title, rodape: r.footer } : b }); if (l.length) { setLista(l); setM(a => l.find(x => x.id === a.id) ?? l[0]) } }).catch(() => { /* mantém as embutidas */ }) }, [])
  useEffect(() => { void carregar(MOSTRA).then(setAmostra) }, [])
  const base = img ?? amostra
  useEffect(() => { (async () => { if (!ref.current || !base) return; const arte = m.png ? await carregar(import.meta.env.BASE_URL + m.png) : null; pintar(ref.current, base, m, arte, propria ? aj : AJ0) })() }, [base, m, aj, propria])
  const usar = (i: HTMLImageElement) => { setImg(i); setPropria(true); setAj(AJ0) }
  const escolher = (f?: File) => {
    if (!f) return
    if (!/^image\//.test(f.type)) return avisar('Escolha um arquivo de imagem.')
    if (f.size > 20e6) return avisar('Escolha uma imagem de até 20 MB.')
    const u = URL.createObjectURL(f), i = new Image(); i.onload = () => { usar(i); URL.revokeObjectURL(u) }; i.onerror = () => avisar('Não consegui abrir esta imagem. Tente outra.'); i.src = u   // a foto não sai do aparelho
  }
  // mover e dar zoom na foto: arrastar com o dedo (ou mouse), pinça com dois dedos ou o controle de aproximar
  const dedos = useRef(new Map<number, { x: number; y: number }>()); const dist0 = useRef(0); const z0 = useRef(1)
  const emCanvas = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { k: W / r.width } }
  const apertou = (e: React.PointerEvent) => { if (!mover || !propria) return; ref.current!.setPointerCapture(e.pointerId); dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (dedos.current.size === 2) { const [a, b] = [...dedos.current.values()]; dist0.current = Math.hypot(a.x - b.x, a.y - b.y); z0.current = aj.z } }
  const moveu = (e: React.PointerEvent) => {
    if (!mover || !propria || !dedos.current.has(e.pointerId)) return
    const ant = dedos.current.get(e.pointerId)!; const { k } = emCanvas(e); dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (dedos.current.size === 2) { const [a, b] = [...dedos.current.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (dist0.current) setAj(o => ({ ...o, z: Math.max(1, Math.min(4, z0.current * d / dist0.current)) })) }
    else setAj(o => ({ ...o, x: o.x + (e.clientX - ant.x) * k, y: o.y + (e.clientY - ant.y) * k }))
  }
  const soltou = (e: React.PointerEvent) => { dedos.current.delete(e.pointerId) }
  const exportar = () => new Promise<Blob | null>(r => ref.current!.toBlob(r, 'image/jpeg', 0.92))
  const baixar = (blob: Blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'semreservas-foto.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
  const copiarLegenda = async () => { try { await navigator.clipboard.writeText(LEGENDA); avisar('Legenda copiada. Cole ao publicar.') } catch { avisar('Copie a legenda: ' + LEGENDA) } }
  /** Compartilhar (menu do celular: Instagram, WhatsApp, etc.) ou salvar. O app nunca publica sozinho: quem escolhe o destino é a pessoa. */
  const salvarOuCompartilhar = async () => {
    if (!propria) return avisar('Escolha ou tire uma foto primeiro.')
    setBusy(true)
    try {
      const blob = await exportar(); if (!blob) return avisar('Não foi possível gerar a imagem. Tente de novo.')
      const arq = new File([blob], 'semreservas-foto.jpg', { type: 'image/jpeg' })
      if (navigator.canShare?.({ files: [arq] })) {
        try { await navigator.share({ files: [arq], title: TEMA.nome, text: LEGENDA }); void pontuar('photo_frame'); void pontuar('share_photo'); return } catch (e) { if ((e as Error)?.name === 'AbortError') return /* a pessoa desistiu */ }
      }
      baixar(blob); void pontuar('photo_frame'); avisar('A imagem foi salva no aparelho. Agora é só publicar onde quiser.')
    } finally { setBusy(false) }
  }
  const tirar = () => { if (typeof navigator.mediaDevices?.getUserMedia === 'function') setCamera(true); else camArq.current?.click() }
  return (
    <section className="tela-int fotos">
      {camera && <Camera m={m} aoCapturar={i => { setCamera(false); usar(i) }} aoFechar={() => setCamera(false)} aoFalhar={() => { setCamera(false); avisar('Não consegui abrir a câmera. Vou abrir a câmera do aparelho.'); setTimeout(() => camArq.current?.click(), 300) }} />}
      <h1>Fotos com moldura</h1>
      {!propria && <p className="selo-demo">Prévia demonstrativa: tire ou escolha a sua foto</p>}
      <canvas ref={ref} width={W} height={H} className={'tela-foto' + (mover ? ' movendo' : '')} aria-label="Pré-visualização da foto com moldura" onPointerDown={apertou} onPointerMove={moveu} onPointerUp={soltou} onPointerCancel={soltou} />
      {propria && <div className="aj-foto">
        <label className="rot">Aproximar<input type="range" min={1} max={3} step={0.05} value={aj.z} onChange={e => setAj(o => ({ ...o, z: Number(e.target.value) }))} aria-label="Aproximar a foto" /></label>
        <div className="dois"><button className={'sec' + (mover ? ' on' : '')} aria-pressed={mover} onClick={() => setMover(!mover)}>{mover ? 'Pronto, parar de mover' : 'Mover a foto'}</button><button className="sec" onClick={() => setAj(AJ0)}>Centralizar</button></div>
        {mover && <p className="nota">Arraste a foto com o dedo. Com dois dedos, afaste ou aproxime.</p>}</div>}
      <h2>Escolha uma moldura</h2>
      <div className="minis">{lista.map(x => <Mini key={x.id} m={x} img={base} aj={propria ? aj : AJ0} ativa={m.id === x.id} ao={() => setM(x)} />)}</div>
      <input ref={galeria} type="file" accept="image/*" hidden onChange={e => { escolher(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={camArq} type="file" accept="image/*" capture="environment" hidden onChange={e => { escolher(e.target.files?.[0]); e.target.value = '' }} />
      <div className="dois"><button className={propria ? 'sec' : 'primario'} onClick={tirar}>{propria ? 'Tirar outra' : 'Tirar foto'}</button><button className={propria ? 'sec' : 'primario'} onClick={() => galeria.current?.click()}>{propria ? 'Trocar foto' : 'Escolher da galeria'}</button></div>
      {propria && <><button className="primario grande" onClick={salvarOuCompartilhar} disabled={busy}>{busy ? 'Preparando…' : 'Compartilhar ou salvar'}{m0 && pts('photo_frame') ? ` (+${pts('photo_frame')} pontos)` : ''}</button>
        <button className="link" onClick={copiarLegenda}>Copiar legenda para publicar</button></>}
      <p className="nota">Você escolhe a foto e onde publicar. Nada é publicado automaticamente e a foto não sai do seu aparelho.</p>
      {ir && !m0 && <button className="link" onClick={() => ir('/entrar')}>Entre no Clube para ganhar pontos por isso</button>}
    </section>
  )
}
