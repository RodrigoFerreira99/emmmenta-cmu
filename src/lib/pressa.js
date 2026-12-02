import { horaEmLisboa } from '@/lib/datas';
import { lotacaoAtual } from '@/services/menus';

// Modo "Com pressa": só os pratos que dão para almoçar já, sem perder tempo.
// Um prato serve se:
//   - o restaurante fica a 5 minutos a pé, no máximo;
//   - o prato não está esgotado;
//   - o restaurante não disse "Cheio agora" (nos últimos 45 minutos);
//   - o restaurante está aberto agora ou abre daqui a meia hora, no máximo (sem horário, conta como aberto).
// Funções sem rede, por isso têm testes (tests/pressa.test.js). Os horários vêm de buscarHorarios().

export const MINUTOS_COM_PRESSA = 5;
export const ABRE_DAQUI_A_MINUTOS = 30;
const METROS_POR_MINUTO_A_PE = 80;

/** Quantos minutos a pé (arredondado para cima) até um sítio a "km" quilómetros. */
export function minutosAPe(km) {
  return Math.max(1, Math.ceil((Number(km) * 1000) / METROS_POR_MINUTO_A_PE));
}

// "12:30" → 750 (minutos desde a meia-noite)
const emMinutos = (hora) => {
  const [h, m] = String(hora).slice(0, 5).split(':').map(Number);
  return h * 60 + m;
};

/**
 * O restaurante dá para ir agora? "horario" é { abertura: '12:00:00', fecho: '15:00:00' } ou null (sem horário).
 * Conta como sim se estiver aberto ou se abrir daqui a ABRE_DAQUI_A_MINUTOS no máximo.
 */
export function daParaIrAgora(horario, agora = new Date()) {
  if (!horario?.abertura || !horario?.fecho) return true;
  const hora = emMinutos(horaEmLisboa(agora));
  return hora >= emMinutos(horario.abertura) - ABRE_DAQUI_A_MINUTOS && hora < emMinutos(horario.fecho);
}

/**
 * Os pratos que servem a quem tem pressa, do mais perto para o mais longe.
 * "horarios" é um Map: id do restaurante → { abertura, fecho } (um restaurante que não esteja lá conta como aberto).
 */
export function pratosComPressa(pratos, horarios = new Map(), agora = new Date()) {
  return (pratos ?? [])
    .filter(
      (prato) =>
        !prato.esgotado &&
        minutosAPe(prato.distancia_km) <= MINUTOS_COM_PRESSA &&
        lotacaoAtual(prato, agora)?.valor !== 'cheio' &&
        daParaIrAgora(horarios.get(prato.restaurante_id), agora)
    )
    .sort((a, b) => a.distancia_km - b.distancia_km);
}
