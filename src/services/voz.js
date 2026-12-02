import { File } from 'expo-file-system';

import { traduzirErroDeFuncao } from '@/lib/erros';
import { supabase } from '@/lib/supabase';
import { limparPratosLidos } from '@/services/lerMenu';

// Falar com a app (ideias 26 e 40): a gravação (feita por src/components/BotaoDeFalar.js) vai à função "voz" do
// Supabase (supabase/functions/voz/index.js), que a passa a texto. A gravação não fica guardada em lado nenhum.

// Lê a gravação do telemóvel em base64 (o formato em que um ficheiro viaja dentro de um pedido JSON).
async function lerGravacao(uri) {
  try {
    return await new File(uri).base64();
  } catch (erro) {
    console.warn('Erro técnico (ler a gravação):', erro?.message ?? erro);
    throw new Error('Não foi possível ler a gravação. Tenta outra vez.');
  }
}

// O telemóvel grava em m4a; no browser (versão web) a gravação é webm.
export function formatoDaGravacao(uri) {
  const extensao = String(uri ?? '').split('?')[0].split('.').pop().toLowerCase();
  return ['m4a', 'webm', 'wav'].includes(extensao) ? extensao : 'm4a';
}

async function enviar(tarefa, uri) {
  const audio = await lerGravacao(uri);
  const { data, error } = await supabase.functions.invoke('voz', { body: { tarefa, audio, formato: formatoDaGravacao(uri) } });
  if (error) {
    throw await traduzirErroDeFuncao(error, {
      quandoNaoExiste: 'Falar com a app ainda não está ativado. Escreve em vez de falar.',
      geral: 'Não foi possível perceber a gravação. Tenta outra vez ou escreve.',
    });
  }
  return data;
}

/** Ideia 26: o que o cliente disse, em texto (para a pesquisa por frase). */
export async function ouvirPesquisa(uri) {
  const data = await enviar('pesquisa', uri);
  const texto = String(data?.texto ?? '').trim();
  if (!texto) throw new Error('Não percebi nada. Fala mais perto do telemóvel e tenta outra vez.');
  return texto;
}

/**
 * Ideia 40: o menu ditado pelo dono. Devolve { texto, pratos, precoMenuCompleto }, com os pratos confirmados como os
 * da fotografia (limparPratosLidos): um prato sem preço fica com preco null e o Publicar pede-o antes de publicar.
 */
export async function ouvirMenu(uri) {
  const data = await enviar('menu', uri);
  return { texto: String(data?.texto ?? ''), ...limparPratosLidos(data) };
}
