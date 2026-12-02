import { describe, expect, jest, test } from '@jest/globals';

import { ABRE_DAQUI_A_MINUTOS, daParaIrAgora, minutosAPe, pratosComPressa } from '@/lib/pressa';

// Modo "Com pressa" (src/lib/pressa.js): só o que dá para almoçar já. Correr com: npm test

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

// 1 de dezembro, inverno: a hora de Lisboa é a hora UTC
const AS = (hora) => new Date(`2026-12-01T${hora}:00Z`);
const HORARIO = { abertura: '12:00:00', fecho: '15:00:00' };
const prato = (id, km, extra = {}) => ({ prato_id: id, restaurante_id: `r-${id}`, distancia_km: km, esgotado: false, ...extra });

describe('minutosAPe', () => {
  test('a 80 m por minuto, arredondado para cima, nunca menos de 1', () => {
    expect(minutosAPe(0.4)).toBe(5);
    expect(minutosAPe(0.41)).toBe(6);
    expect(minutosAPe(0)).toBe(1);
  });
});

describe('daParaIrAgora', () => {
  test(`aberto, ou a abrir daqui a ${ABRE_DAQUI_A_MINUTOS} minutos no máximo`, () => {
    expect(daParaIrAgora(HORARIO, AS('13:00'))).toBe(true);
    expect(daParaIrAgora(HORARIO, AS('11:30'))).toBe(true);
    expect(daParaIrAgora(HORARIO, AS('11:29'))).toBe(false);
    expect(daParaIrAgora(HORARIO, AS('15:00'))).toBe(false); // à hora de fechar já não
  });

  test('sem horário conta como aberto', () => {
    expect(daParaIrAgora(null, AS('09:00'))).toBe(true);
    expect(daParaIrAgora({ abertura: null, fecho: '15:00:00' }, AS('09:00'))).toBe(true);
  });
});

describe('pratosComPressa', () => {
  test('fica só o que está a 5 min a pé, disponível, sem "Cheio agora" e aberto; do mais perto para o mais longe', () => {
    const pratos = [
      prato('longe', 0.6),
      prato('perto', 0.3),
      prato('muito-perto', 0.1),
      prato('esgotado', 0.1, { esgotado: true }),
      prato('cheio', 0.2, { lotacao: 'cheio', lotacao_em: '2026-12-01T12:50:00Z' }),
      prato('cheio-antigo', 0.25, { lotacao: 'cheio', lotacao_em: '2026-12-01T11:00:00Z' }), // já passaram 45 min
      prato('fechado', 0.2),
    ];
    const horarios = new Map([
      ['r-perto', HORARIO],
      ['r-fechado', { abertura: '19:00:00', fecho: '22:00:00' }],
    ]);
    expect(pratosComPressa(pratos, horarios, AS('13:00')).map((p) => p.prato_id)).toEqual(['muito-perto', 'cheio-antigo', 'perto']);
  });

  test('sem pratos, lista vazia', () => {
    expect(pratosComPressa(null)).toEqual([]);
  });
});
