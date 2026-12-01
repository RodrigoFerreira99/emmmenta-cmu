import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { hojeEmLisboa } from '@/lib/datas';

// Quando é que um ecrã tem de voltar a pedir os dados, além de quando abre:
//
//  1. Ao voltar à app. Enquanto a app está em segundo plano (ou com o telemóvel bloqueado), o tempo real do
//     Supabase não chega: um prato pode ter esgotado entretanto (RF04).
//  2. Quando muda o dia em Lisboa. O menu de ontem deixa de valer à meia-noite (RN01), mesmo com a app aberta.
//     Uma app deixada em segundo plano de um dia para o outro apanha as duas coisas ao voltar.
//
// Uso num ecrã:
//   useAtualizar(({ mudouDeDia }) => { ...voltar a pedir os dados... });
// Se mudouDeDia for true, o que está no ecrã é de ontem: apaga-se logo, sem esperar pela resposta.

const VER_O_DIA_A_CADA_MS = 30 * 1000;

/** A mesma coisa sem React: chama aoAtualizar({ mudouDeDia }). Devolve a função que pára de ouvir. */
export function ouvirAtualizar(aoAtualizar) {
  let dia = hojeEmLisboa();
  let esteveEmSegundoPlano = false;

  function ver({ voltou }) {
    const hoje = hojeEmLisboa();
    const mudouDeDia = hoje !== dia;
    dia = hoje;
    if (voltou || mudouDeDia) aoAtualizar({ mudouDeDia });
  }

  const subscricao = AppState.addEventListener('change', (estado) => {
    // "inactive" (por exemplo, puxar o centro de notificações no iPhone) não conta: a app não chegou a sair
    if (estado === 'background') esteveEmSegundoPlano = true;
    else if (estado === 'active' && esteveEmSegundoPlano) {
      esteveEmSegundoPlano = false;
      ver({ voltou: true });
    }
  });
  const relogio = setInterval(() => ver({ voltou: false }), VER_O_DIA_A_CADA_MS);

  return () => {
    subscricao.remove();
    clearInterval(relogio);
  };
}

export function useAtualizar(aoAtualizar) {
  // o ouvinte é criado uma só vez; chama sempre a versão mais recente da função, através desta referência
  const maisRecente = useRef(aoAtualizar);
  useEffect(() => {
    maisRecente.current = aoAtualizar;
  }, [aoAtualizar]);
  useEffect(() => ouvirAtualizar((informacao) => maisRecente.current(informacao)), []);
}
