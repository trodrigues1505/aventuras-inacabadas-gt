import { supabase } from '../lib/supabase'

/**
 * Excluir conta/dados (leva 3).
 *
 * Caminho completo: RPC delete_my_account (migration 004,
 * security definer) apaga as linhas do jogador e o usuário do
 * Auth. Sem a migration, o cliente apaga as próprias linhas
 * tabela a tabela (RLS permite) e encerra a sessão — o login do
 * Google continua existindo, mas sem nenhum dado do jogo; entrar
 * de novo começa uma aventura nova. A interface diz exatamente
 * qual dos dois aconteceu.
 *
 * NUNCA testar isto numa conta real.
 */

const TABLES_IN_ORDER: { table: string; column: string }[] = [
  { table: 'mission_tags', column: '' }, // sem user_id: cai com as missões/tags
  { table: 'subtasks', column: 'user_id' },
  { table: 'mission_links', column: 'user_id' },
  { table: 'missions', column: 'user_id' },
  { table: 'tags', column: 'user_id' },
  { table: 'kanban_columns', column: 'user_id' },
  { table: 'player_inventory', column: 'user_id' },
  { table: 'crew', column: 'user_id' },
  { table: 'player_worlds', column: 'player_id' },
  { table: 'player_state', column: 'user_id' },
  { table: 'profiles', column: 'user_id' },
]

export type DeleteResult = {
  /** true = usuário do Auth também apagado (migration 004). */
  authUserDeleted: boolean
  warnings: string[]
}

export async function deleteMyAccount(userId: string): Promise<DeleteResult> {
  // 1) Caminho completo via RPC, se a migration 004 estiver aplicada.
  const { error: rpcError } = await (supabase.rpc as any)('delete_my_account')
  if (!rpcError) {
    await supabase.auth.signOut().catch(() => undefined)
    return { authUserDeleted: true, warnings: [] }
  }

  // 2) Sem RPC: apaga as próprias linhas e encerra a sessão.
  const warnings: string[] = []
  for (const { table, column } of TABLES_IN_ORDER) {
    if (!column) continue
    const { error } = await (supabase.from(table) as any).delete().eq(column, userId)
    if (error) warnings.push(`${table}: ${error.message}`)
  }
  // Desafios não têm policy de delete no cliente (escrita é por RPC);
  // sem a migration 004 eles podem restar órfãos sem dono visível.
  await supabase.auth.signOut().catch(() => undefined)
  return { authUserDeleted: false, warnings }
}
