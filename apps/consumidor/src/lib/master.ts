// Portal Master (SemReservas tecnologia). Só funções do banco (master_*), que conferem papel e segunda etapa (MFA) no servidor.
import { supabase } from './supabase'

const db = () => { if (!supabase) throw new Error('sem-config'); return supabase }
export type PapelMaster = 'admin' | 'ops' | 'support' | 'finance' | 'readonly'
export const PAPEIS: Record<PapelMaster, string> = { admin: 'Administrador', ops: 'Operações', support: 'Suporte', finance: 'Financeiro', readonly: 'Somente leitura' }
export type StatusMaster = { master: boolean; role?: PapelMaster; mfa?: boolean }
export const statusMaster = async (): Promise<StatusMaster> => { const { data, error } = await db().rpc('master_status'); if (error) throw error; return data as StatusMaster }

export type VisaoGeral = { por_status: Record<string, number>; novos_30d: number; sem_dono: number; sem_placa: number; acoes_24h: number; admins: number }
export const visaoGeral = async (): Promise<VisaoGeral> => { const { data, error } = await db().rpc('master_overview'); if (error) throw error; return data as VisaoGeral }
export type LinhaAuditoria = { id: number; tenant_id: string | null; tenant_name: string | null; actor: string | null; action: string; detail: Record<string, unknown>; created_at: string }
export const auditoria = async (limite = 100, antes: number | null = null, tenant: string | null = null): Promise<LinhaAuditoria[]> => {
  const { data, error } = await db().rpc('master_audit_list', { p_tenant: tenant, p_limit: limite, p_before: antes }); if (error) throw error; return (data ?? []) as LinhaAuditoria[]
}

/** Texto simples para o erro de uma função do Master. */
export const erroMaster = (e: unknown): string => {
  const m = String((e as { message?: string })?.message ?? e)
  if (/mfa_required/.test(m)) return 'Falta a segunda etapa de segurança. Entre de novo.'
  if (/not_master/.test(m)) return 'Esta conta não tem acesso ao Master.'
  if (/forbidden/.test(m)) return 'Seu papel não permite esta ação.'
  if (/not_authenticated/.test(m)) return 'Sua sessão terminou. Entre de novo.'
  return 'Não foi possível concluir. Verifique a internet e tente de novo.'
}

// ── segunda etapa (MFA por aplicativo autenticador, TOTP) ──
export type FatorMfa = { id: string }
/** Fator já configurado e confirmado, se houver. */
export async function fatorVerificado(): Promise<FatorMfa | null> {
  const { data, error } = await db().auth.mfa.listFactors(); if (error) throw error
  const f = (data?.totp ?? []).find(x => x.status === 'verified'); return f ? { id: f.id } : null
}
/** Começa o cadastro: devolve o QR (imagem), o segredo em texto e o id do fator. Limpa tentativas antigas não concluídas. */
export async function mfaCadastrar(): Promise<{ id: string; qr: string; segredo: string }> {
  const { data: l } = await db().auth.mfa.listFactors()
  for (const f of (l?.all ?? []).filter(x => x.factor_type === 'totp' && x.status === 'unverified')) await db().auth.mfa.unenroll({ factorId: f.id })
  const { data, error } = await db().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Master ' + new Date().toISOString().slice(0, 10) }); if (error) throw error
  return { id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret }
}
/** Confere o código de 6 dígitos. Depois renova a sessão para o banco enxergar a segunda etapa. */
export async function mfaConfirmar(factorId: string, codigo: string): Promise<string | null> {
  const { error } = await db().auth.mfa.challengeAndVerify({ factorId, code: codigo.replace(/\D/g, '') })
  if (error) return /invalid|expired|code/i.test(error.message) ? 'Código incorreto ou vencido. Confira o aplicativo e tente de novo.' : 'Não foi possível confirmar. Tente de novo.'
  await db().auth.refreshSession(); return null
}
