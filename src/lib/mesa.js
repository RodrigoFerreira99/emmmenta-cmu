// "Ver o prato na tua mesa" (ideia 48): as contas da inclinação, sem ecrã nem sensores, por isso têm testes
// (tests/mesa.test.js). O ecrã é src/components/PratoNaMesa.js.
//
// Não é realidade aumentada "a sério" (essa precisa de bibliotecas que não vêm no Expo Go): é a câmara da app com o
// prato por cima, que se inclina como o telemóvel (DeviceMotion, do expo-sensors) para parecer pousado na mesa.

const GRAUS = 180 / Math.PI;

/**
 * Quanto o prato se deita para trás, em graus, conforme a inclinação do telemóvel ("beta", em radianos, do
 * DeviceMotion: 0 = telemóvel deitado na mesa, π/2 = telemóvel em pé). Com o telemóvel deitado vê-se o prato de
 * cima (0°); quanto mais em pé, mais deitado se vê o prato, até 60°.
 */
export function inclinacaoDoPrato(beta) {
  const graus = Number.isFinite(beta) ? beta * GRAUS : 0;
  return Math.round(Math.min(60, Math.max(0, graus * 0.7)));
}

/** Desvio para o lado (em pontos) quando o telemóvel roda para os lados ("gamma", em radianos): no máximo 40. */
export function desvioDoPrato(gamma) {
  const graus = Number.isFinite(gamma) ? gamma * GRAUS : 0;
  return Math.round(Math.min(40, Math.max(-40, -graus * 1.2))) || 0; // "|| 0": nunca -0
}

/** O tamanho do prato depois de afastar ou juntar dois dedos: entre metade e o dobro do tamanho inicial. */
export function novoTamanho(tamanhoInicial, distanciaInicial, distanciaAgora) {
  if (!(distanciaInicial > 0) || !(distanciaAgora > 0)) return tamanhoInicial;
  const escala = Math.min(2, Math.max(0.5, distanciaAgora / distanciaInicial));
  return Math.round(tamanhoInicial * escala);
}

/** Distância entre dois dedos no ecrã ({ pageX, pageY } de cada toque). */
export function distanciaEntreDedos([a, b]) {
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}
