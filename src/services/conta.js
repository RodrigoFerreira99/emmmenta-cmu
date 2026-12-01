import { traduzirErroDeFuncao } from '@/lib/erros';
import { limparFavoritos } from '@/lib/favoritos';
import { desligarLembrete } from '@/lib/lembretes';
import { supabase } from '@/lib/supabase';

// RGPD (RNF04) — apagar a conta. Quem chama isto é o AuthContext (apagarConta), depois de confirmar a palavra-passe.

/**
 * Apaga a conta que tem a sessão aberta e tudo o que é dela: perfil, restaurante, menus, pratos, idas e fotografias.
 * É feito no servidor, pela função "apagar-conta" (supabase/functions/apagar-conta): a app não tem, nem deve ter,
 * poder para apagar contas. Lança um Error em português se não for possível.
 */
export async function apagarContaNoServidor() {
  const { error } = await supabase.functions.invoke('apagar-conta', { body: { confirmacao: 'APAGAR' } });
  if (error) {
    throw await traduzirErroDeFuncao(error, {
      quandoNaoExiste: 'Apagar a conta ainda não está disponível.',
      geral: 'Não foi possível apagar a conta. Tenta outra vez.',
    });
  }
}

/** O que a app guarda só neste telemóvel: os favoritos e os lembretes. Se falhar, não impede de apagar a conta. */
export async function esquecerNesteTelemovel() {
  const passos = [limparFavoritos(), desligarLembrete('almoco'), desligarLembrete('publicar')];
  await Promise.all(
    passos.map((passo) =>
      passo.catch((erro) => console.warn('Erro técnico (esquecer neste telemóvel):', erro?.message ?? erro))
    )
  );
}
