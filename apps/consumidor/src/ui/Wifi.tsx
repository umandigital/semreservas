import { useState } from 'react'
import { CONFIG } from '../data/cardapio'
import { avisar } from '../lib/mockStore'

/** Rede e senha do Wi-Fi do restaurante, com botão para copiar (o site não conecta o celular sozinho). */
export function WifiInfo() {
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => { try { await navigator.clipboard.writeText(CONFIG.wifi.senha); setCopiado(true); avisar('Senha copiada. Abra os Ajustes de Wi-Fi do aparelho.') } catch { avisar('Copie a senha manualmente.') } }
  return <><p>Rede: <b>{CONFIG.wifi.ssid}</b></p><p>Senha: <b>{CONFIG.wifi.senha}</b></p><button className="sec" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar senha'}</button><p className="nota">O site não conecta o celular sozinho. Abra Ajustes e escolha a rede.</p></>
}
