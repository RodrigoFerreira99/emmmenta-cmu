// Duelo de pratos (ideia 23): um torneio entre os pratos de hoje perto do estudante. Em cada jogo aparecem dois
// pratos e o estudante toca no que lhe apetece mais; o vencedor passa à ronda seguinte, até sobrar um: o campeão,
// que é o almoço de hoje. Cada escolha conta para o ranking "Os mais desejados hoje" (todos os estudantes, na base
// de dados, src/services/duelos.js), e cada torneio acabado faz o estudante subir de nível (guardado no telemóvel).
//
// Aqui ficam só as contas, sem rede nem ecrã, por isso têm testes (tests/duelo.test.js).
// O ecrã é src/components/DueloDePratos.js.

const PRATOS_PRINCIPAIS = ['carne', 'peixe', 'vegetariano'];

// Baralha uma lista (algoritmo de Fisher-Yates). "aleatorio" é Math.random, ou uma função fixa nos testes.
function baralhar(lista, aleatorio) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Escolhe os pratos do torneio: só disponíveis, de preferência pratos principais e de restaurantes diferentes.
 * O torneio tem 8, 4 ou 2 pratos (tem de dar para ir fazendo pares até à final). Com menos de 2, devolve null.
 * Devolve o estado inicial: { ronda: [[a, b], …], jogo: 0, vencedores: [], campeao: null }.
 */
export function prepararTorneio(pratos, aleatorio = Math.random) {
  const disponiveis = (pratos ?? []).filter((prato) => !prato.esgotado);
  const principais = disponiveis.filter((prato) => PRATOS_PRINCIPAIS.includes(prato.categoria));
  const candidatos = baralhar(principais.length >= 2 ? principais : disponiveis, aleatorio);

  // primeiro um prato de cada restaurante; se não chegar, os outros
  const vistos = new Set();
  const umPorRestaurante = candidatos.filter((prato) => !vistos.has(prato.restaurante_id) && vistos.add(prato.restaurante_id));
  const resto = candidatos.filter((prato) => !umPorRestaurante.includes(prato));
  const escolhidos = [...umPorRestaurante, ...resto];

  const tamanho = [8, 4, 2].find((n) => escolhidos.length >= n);
  if (!tamanho) return null;
  return { ronda: emPares(baralhar(escolhidos.slice(0, tamanho), aleatorio)), jogo: 0, vencedores: [], campeao: null };
}

function emPares(lista) {
  const pares = [];
  for (let i = 0; i < lista.length; i += 2) pares.push([lista[i], lista[i + 1]]);
  return pares;
}

/**
 * O estudante escolheu "vencedor" no jogo atual. Devolve { estado, perdedor }: o estado seguinte (o jogo seguinte,
 * a ronda seguinte ou o campeão) e o prato que perdeu (para registar o duelo).
 */
export function escolherVencedor(estado, vencedor) {
  const [a, b] = estado.ronda[estado.jogo];
  const perdedor = vencedor.prato_id === a.prato_id ? b : a;
  const vencedores = [...estado.vencedores, vencedor];
  if (estado.jogo + 1 < estado.ronda.length) return { estado: { ...estado, jogo: estado.jogo + 1, vencedores }, perdedor };
  if (vencedores.length === 1) return { estado: { ...estado, vencedores, campeao: vencedor }, perdedor };
  return { estado: { ronda: emPares(vencedores), jogo: 0, vencedores: [], campeao: null }, perdedor };
}

/** O nome da ronda pelo número de jogos que tem: 4 → "Quartos de final", 2 → "Meias-finais", 1 → "Final". */
export function nomeDaRonda(jogos) {
  return { 4: 'Quartos de final', 2: 'Meias-finais', 1: 'Final' }[jogos] ?? 'Ronda';
}

// Os níveis do estudante, pelo número de torneios que acabou (os "ranks" do jogo).
export const NIVEIS = [
  { minimo: 0, nome: 'Novato da cantina' },
  { minimo: 3, nome: 'Provador' },
  { minimo: 10, nome: 'Crítico' },
  { minimo: 25, nome: 'Chef dos duelos' },
];

/** O nível de quem acabou "torneios" torneios e quantos faltam para o seguinte (null se já está no último). */
export function nivelDoProvador(torneios) {
  const feitos = Math.max(0, Number(torneios) || 0);
  let indice = 0;
  while (indice + 1 < NIVEIS.length && feitos >= NIVEIS[indice + 1].minimo) indice += 1;
  const seguinte = NIVEIS[indice + 1] ?? null;
  return { nome: NIVEIS[indice].nome, seguinte: seguinte?.nome ?? null, faltam: seguinte ? seguinte.minimo - feitos : null };
}

/**
 * "Os mais desejados hoje": os pratos do torneio ordenados pelas vitórias de todos os estudantes hoje
 * ("vitorias" é um Map: prato_id → { vitorias, duelos }, de buscarVitorias). Só entram pratos com vitórias.
 */
export function maisDesejados(pratos, vitorias, quantos = 3) {
  return (pratos ?? [])
    .map((prato) => ({ prato, ...(vitorias?.get(prato.prato_id) ?? { vitorias: 0, duelos: 0 }) }))
    .filter((linha) => linha.vitorias > 0)
    .sort((a, b) => b.vitorias - a.vitorias || a.duelos - b.duelos || a.prato.distancia_km - b.prato.distancia_km)
    .slice(0, quantos);
}

/** Todos os pratos que entraram no torneio (os da primeira ronda), para pedir as vitórias de uma vez. */
export function pratosDoTorneio(estadoInicial) {
  return (estadoInicial?.ronda ?? []).flat();
}

// ---------------------------------------------------------------------------
// A luta (cada jogo do duelo é uma luta entre os dois pratos)
// ---------------------------------------------------------------------------
// Cada prato começa "a escaldar" (100 graus). Tocar num prato faz esse prato atacar: o outro arrefece entre 18 e 26
// graus. O primeiro a chegar a 0 arrefeceu e perde: o que ganhou é o prato de que o estudante gosta mais.
// Com "reduzir movimento" ligado não há luta: um toque chega (golpe de 100 graus).

export const TEMPERATURA_INICIAL = 100;

/** Quantos graus um golpe tira: de 18 a 26 (inteiro). */
export function danoDoGolpe(aleatorio = Math.random) {
  return 18 + Math.floor(aleatorio() * 9);
}

/**
 * O prato "atacante" ('a' ou 'b') ataca o outro. "temperaturas" é { a, b }. Devolve as temperaturas novas e, se o
 * outro chegou a 0, quem venceu ('a' ou 'b'); senão, vencedor null.
 */
export function aplicarGolpe(temperaturas, atacante, dano) {
  const alvo = atacante === 'a' ? 'b' : 'a';
  const novas = { ...temperaturas, [alvo]: Math.max(0, temperaturas[alvo] - dano) };
  return { temperaturas: novas, vencedor: novas[alvo] === 0 ? atacante : null };
}
