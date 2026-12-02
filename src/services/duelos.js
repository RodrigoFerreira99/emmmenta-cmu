import { traduzirErro } from '@/lib/erros';
import { supabase } from '@/lib/supabase';

// Duelo de pratos (ideia 23) — o que vai para a base de dados: cada escolha ("este prato ganhou àquele") e as
// vitórias de cada prato hoje, de todos os estudantes. As regras estão na base de dados
// (supabase/migracoes/2026-12-02-cor-vistas-e-duelos.sql): só contas de cliente, só pratos de hoje, o mesmo
// duelo conta uma vez por estudante e por dia, e a app só recebe números (nunca quem votou).

/** Regista que "vencedorId" ganhou a "perdedorId". */
export async function registarDuelo(vencedorId, perdedorId) {
  const { error } = await supabase.rpc('registar_duelo', { vencedor: vencedorId, perdedor: perdedorId });
  if (error) throw traduzirErro(error);
}

/** As vitórias de hoje de cada prato: Map prato_id → { vitorias, duelos } (os que não têm duelos não aparecem). */
export async function buscarVitorias(pratoIds) {
  const ids = [...new Set((pratoIds ?? []).filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.rpc('vitorias_dos_pratos', { ids });
  if (error) throw traduzirErro(error);
  return new Map((data ?? []).map((linha) => [linha.prato_id, { vitorias: linha.vitorias, duelos: linha.duelos }]));
}
