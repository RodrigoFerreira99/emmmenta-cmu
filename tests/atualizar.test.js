import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AppState } from 'react-native';

import { ouvirAtualizar } from '@/lib/atualizar';
import { ESPERA_PELOS_PRATOS_MS, esperarPelosPratos } from '@/services/pratos';

// Quando é que os ecrãs voltam a pedir os dados (src/lib/atualizar.js): ao voltar à app e quando muda o dia
// em Lisboa (RN01). O relógio e o estado da app são simulados. Correr com: npm test

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

let mudarEstado; // a função que a app pôs à escuta do AppState
const remover = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-01T13:00:00Z')); // 13h em Lisboa (no inverno é a hora UTC)
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_tipo, ouvinte) => {
    mudarEstado = ouvinte;
    return { remove: remover };
  });
});
afterEach(() => jest.useRealTimers());

describe('ouvirAtualizar', () => {
  test('ao voltar do segundo plano, avisa (o dia é o mesmo)', () => {
    const avisos = [];
    const parar = ouvirAtualizar((aviso) => avisos.push(aviso));
    mudarEstado('inactive'); // no iPhone passa por aqui antes
    mudarEstado('background');
    expect(avisos).toEqual([]);
    mudarEstado('active');
    expect(avisos).toEqual([{ mudouDeDia: false }]);
    parar();
  });

  test('puxar o centro de notificações (inactive → active) não conta: a app não chegou a sair', () => {
    const avisar = jest.fn();
    const parar = ouvirAtualizar(avisar);
    mudarEstado('inactive');
    mudarEstado('active');
    expect(avisar).not.toHaveBeenCalled();
    parar();
  });

  test('voltar no dia seguinte diz que mudou o dia, e só uma vez', () => {
    const avisos = [];
    const parar = ouvirAtualizar((aviso) => avisos.push(aviso));
    mudarEstado('background');
    jest.setSystemTime(new Date('2026-12-02T12:30:00Z'));
    mudarEstado('active');
    expect(avisos).toEqual([{ mudouDeDia: true }]);
    jest.advanceTimersByTime(60 * 1000); // o relógio já não volta a avisar
    expect(avisos).toHaveLength(1);
    parar();
  });

  test('à meia-noite de Lisboa, com a app aberta, avisa sozinho', () => {
    jest.setSystemTime(new Date('2026-12-01T23:59:50Z'));
    const avisos = [];
    const parar = ouvirAtualizar((aviso) => avisos.push(aviso));
    jest.advanceTimersByTime(60 * 1000);
    expect(avisos).toEqual([{ mudouDeDia: true }]);
    parar();
  });

  test('depois de parar, não avisa mais e larga o AppState', () => {
    const avisar = jest.fn();
    ouvirAtualizar(avisar)();
    expect(remover).toHaveBeenCalledTimes(1);
    jest.setSystemTime(new Date('2026-12-03T10:00:00Z'));
    jest.advanceTimersByTime(60 * 1000);
    expect(avisar).not.toHaveBeenCalled();
  });
});

describe('esperarPelosPratos', () => {
  test('os 5 pratos de um menu novo dão um só pedido, depois do último', () => {
    const acao = jest.fn();
    const espera = esperarPelosPratos(acao);
    for (let i = 0; i < 5; i++) {
      espera.avisar();
      jest.advanceTimersByTime(200);
    }
    expect(acao).not.toHaveBeenCalled();
    jest.advanceTimersByTime(ESPERA_PELOS_PRATOS_MS);
    expect(acao).toHaveBeenCalledTimes(1);
  });

  test('parar cancela o que estava à espera (o ecrã fechou)', () => {
    const acao = jest.fn();
    const espera = esperarPelosPratos(acao);
    espera.avisar();
    espera.parar();
    jest.advanceTimersByTime(ESPERA_PELOS_PRATOS_MS * 2);
    expect(acao).not.toHaveBeenCalled();
  });
});
