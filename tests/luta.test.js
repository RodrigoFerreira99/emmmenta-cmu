import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { LutaDePratos } from '@/components/LutaDePratos';

// A luta de cada jogo do duelo de pratos (src/components/LutaDePratos.js): tocar num prato faz esse prato atacar;
// o que arrefecer primeiro perde. Correr com: npm test

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/vibrar', () => ({ vibrarLeve: () => {}, vibrarSucesso: () => {} }));

const prato = (id, nome) => ({ prato_id: id, prato: nome, categoria: 'carne', restaurante: `Restaurante ${id}`, preco: 8, distancia_km: 0.5 });
const ESTADO = { ronda: [[prato('a', 'Francesinha'), prato('b', 'Bitoque')]], jogo: 0, vencedores: [], campeao: null };

// carrega no prato até a luta acabar (cada golpe tira 18 a 26 graus: 4 a 6 golpes)
async function atacarAteAcabar(nome) {
  for (let i = 0; i < 8 && !screen.queryByText('ARREFECEU!'); i++) {
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^Atacar com ${nome}`) }));
  }
}

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

describe('LutaDePratos', () => {
  test('cada golpe arrefece o outro prato; quando chega a 0, ganha quem atacou', async () => {
    const aoVencer = jest.fn();
    await render(<LutaDePratos estado={ESTADO} aoVencer={aoVencer} />);
    expect(screen.getByText('FINAL')).toBeTruthy();
    expect(screen.getAllByText('100°')).toHaveLength(2);

    await fireEvent.press(screen.getByRole('button', { name: /^Atacar com Francesinha/ }));
    expect(screen.getByRole('button', { name: /^Atacar com Bitoque\. Está a (7[4-9]|8[0-2]) graus/ })).toBeTruthy();

    await atacarAteAcabar('Francesinha');
    expect(screen.getByText('ARREFECEU!')).toBeTruthy();
    expect(screen.getByText('Ganhou Francesinha')).toBeTruthy();
    await act(async () => new Promise((resolver) => setTimeout(resolver, 1300)));
    expect(aoVencer).toHaveBeenCalledWith(expect.objectContaining({ prato_id: 'a' }));
  });

  test('depois de acabar, os toques já não contam', async () => {
    const aoVencer = jest.fn();
    await render(<LutaDePratos estado={ESTADO} aoVencer={aoVencer} />);
    await atacarAteAcabar('Bitoque');
    await fireEvent.press(screen.getByRole('button', { name: /^Atacar com Francesinha/ }));
    expect(screen.getByText('Ganhou Bitoque')).toBeTruthy();
    await act(async () => new Promise((resolver) => setTimeout(resolver, 1300)));
    expect(aoVencer).toHaveBeenCalledTimes(1);
    expect(aoVencer).toHaveBeenCalledWith(expect.objectContaining({ prato_id: 'b' }));
  });

  test('com "reduzir movimento", um toque chega', async () => {
    AccessibilityInfo.isReduceMotionEnabled.mockResolvedValue(true);
    const aoVencer = jest.fn();
    await render(<LutaDePratos estado={ESTADO} aoVencer={aoVencer} />);
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: /^Atacar com Bitoque/ }));
    expect(screen.getByText('ARREFECEU!')).toBeTruthy();
  });
});
