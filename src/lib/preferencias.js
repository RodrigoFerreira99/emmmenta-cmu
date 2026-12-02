import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';

import { EFEITO_POR_OMISSAO, EFEITOS_DO_ABANAR } from '@/lib/queda';

// Preferências do cliente que ficam só neste telemóvel (num pequeno ficheiro, preferencias.json), como os
// favoritos (src/lib/favoritos.js): não vão para a base de dados e mais ninguém as vê.
//
// O que há: o efeito de quando se abana o telemóvel no Início (efeitoDoAbanar, um valor de EFEITOS_DO_ABANAR) e
// quantos torneios do duelo de pratos o estudante já acabou (torneios, para o nível: src/lib/duelo.js).
// Uso num ecrã:  const { preferencias, mudarPreferencia } = usePreferencias();

const NOME_DO_FICHEIRO = 'preferencias.json';

// os valores que cada preferência pode ter (um valor desconhecido, por exemplo de uma versão antiga, é ignorado)
const VALORES = { efeitoDoAbanar: EFEITOS_DO_ABANAR.map((efeito) => efeito.valor) };
// as preferências que são números inteiros (0 ou mais)
const NUMEROS = ['torneios'];
export const PREFERENCIAS_POR_OMISSAO = { efeitoDoAbanar: EFEITO_POR_OMISSAO, torneios: 0 };

const valido = (chave, valor) => (NUMEROS.includes(chave) ? Number.isInteger(valor) && valor >= 0 : Boolean(VALORES[chave]?.includes(valor)));

/** Fica só com as preferências conhecidas e com valores válidos; o resto passa ao valor por omissão. */
export function limparPreferencias(guardadas) {
  const limpas = { ...PREFERENCIAS_POR_OMISSAO };
  for (const chave of Object.keys(PREFERENCIAS_POR_OMISSAO)) {
    if (valido(chave, guardadas?.[chave])) limpas[chave] = guardadas[chave];
  }
  return limpas;
}

let preferencias = PREFERENCIAS_POR_OMISSAO;
let aCarregar = null;
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());
const ouvir = (ouvinte) => {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
};
const lerAtuais = () => preferencias;
const ficheiro = () => new File(Paths.document, NOME_DO_FICHEIRO);

function carregar() {
  if (!aCarregar) {
    aCarregar = (async () => {
      try {
        const guardado = ficheiro();
        if (guardado.exists) preferencias = limparPreferencias(JSON.parse(await guardado.text()));
      } catch (erro) {
        // ficheiro estragado: ficam as preferências por omissão, a app não pára por isto
        console.warn('Erro técnico (ler preferências):', erro?.message ?? erro);
      }
      avisar();
    })();
  }
  return aCarregar;
}

/** Muda uma preferência. O ecrã muda logo; se não for possível gravar, volta atrás e lança um Error em português. */
export async function mudarPreferencia(chave, valor) {
  if (!valido(chave, valor)) throw new Error('Essa opção não existe.');
  await carregar();
  const antes = preferencias;
  preferencias = { ...preferencias, [chave]: valor };
  avisar();
  try {
    const guardado = ficheiro();
    if (!guardado.exists) guardado.create();
    await guardado.write(JSON.stringify(preferencias));
  } catch (erro) {
    console.warn('Erro técnico (guardar preferências):', erro?.message ?? erro);
    preferencias = antes;
    avisar();
    throw new Error('Não foi possível guardar a escolha neste telemóvel.');
  }
}

/** Mais um torneio acabado (duelo de pratos). Devolve quantos são agora. Se não der para gravar, conta na mesma no ecrã. */
export async function contarTorneio() {
  await carregar();
  const agora = preferencias.torneios + 1;
  try {
    await mudarPreferencia('torneios', agora);
  } catch {
    // sem espaço no telemóvel: o nível não sobe desta vez, o jogo continua
  }
  return agora;
}

/** As preferências para um ecrã: o ecrã volta a ser desenhado sempre que mudam. */
export function usePreferencias() {
  const atuais = useSyncExternalStore(ouvir, lerAtuais, lerAtuais);
  useEffect(() => {
    carregar();
  }, []);
  return { preferencias: atuais, mudarPreferencia };
}
