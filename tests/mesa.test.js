import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { PratoNaMesa } from '@/components/PratoNaMesa';
import { pedirAcessoACamara } from '@/lib/fotografias';
import { desvioDoPrato, distanciaEntreDedos, inclinacaoDoPrato, novoTamanho } from '@/lib/mesa';

// "Ver o prato na tua mesa" (ideia 48): as contas da inclinação e dos dedos, e a janela com a câmara.
// A câmara e os sensores são simulados. Correr com: npm test

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-camera', () => {
  const mockReact = require('react');
  const { View } = require('react-native');
  return { CameraView: (props) => mockReact.createElement(View, { testID: 'camara', ...props }) };
});
jest.mock('@/lib/fotografias', () => ({ pedirAcessoACamara: jest.fn() }));
const mockSensor = { ouvinte: null };
jest.mock('expo-sensors', () => ({
  DeviceMotion: {
    isAvailableAsync: async () => true,
    setUpdateInterval: () => {},
    addListener: (ouvinte) => {
      mockSensor.ouvinte = ouvinte;
      return { remove: () => (mockSensor.ouvinte = null) };
    },
  },
}));

const PRATOS = [
  { id: 'p1', nome: 'Caldo verde', categoria: 'sopa', preco: 1.8 },
  { id: 'p2', nome: 'Bacalhau à Brás', categoria: 'peixe', preco: 8.5 },
];

beforeEach(() => {
  jest.clearAllMocks();
  pedirAcessoACamara.mockResolvedValue();
});

describe('contas', () => {
  test('telemóvel deitado: o prato visto de cima; em pé: deitado, até 60°', () => {
    expect(inclinacaoDoPrato(0)).toBe(0);
    expect(inclinacaoDoPrato(Math.PI / 3)).toBe(42); // 60° × 0,7
    expect(inclinacaoDoPrato(Math.PI / 2)).toBe(60);
    expect(inclinacaoDoPrato(undefined)).toBe(0);
  });

  test('rodar para os lados desvia o prato um pouco, no máximo 40 pontos', () => {
    expect(desvioDoPrato(0)).toBe(0);
    expect(desvioDoPrato(Math.PI)).toBe(-40);
    expect(desvioDoPrato(-Math.PI)).toBe(40);
  });

  test('dois dedos: entre metade e o dobro do tamanho', () => {
    expect(novoTamanho(200, 100, 150)).toBe(300);
    expect(novoTamanho(200, 100, 500)).toBe(400);
    expect(novoTamanho(200, 100, 10)).toBe(100);
    expect(novoTamanho(200, 0, 100)).toBe(200);
    expect(distanciaEntreDedos([{ pageX: 0, pageY: 0 }, { pageX: 3, pageY: 4 }])).toBe(5);
  });
});

describe('a janela', () => {
  test('mostra a câmara e o prato escolhido; os chips trocam de prato; inclina com o telemóvel', async () => {
    await render(<PratoNaMesa visivel pratos={PRATOS} inicial="p2" aoFechar={jest.fn()} />);
    expect(await screen.findByTestId('camara')).toBeTruthy();
    expect(screen.getByText('Bacalhau à Brás · 8,50 €')).toBeTruthy();

    await act(async () => mockSensor.ouvinte?.({ rotation: { alpha: 0, beta: Math.PI / 2, gamma: 0 } }));
    expect(JSON.stringify(screen.getByTestId('prato-na-mesa').props.style)).toContain('60deg');

    await fireEvent.press(screen.getByRole('radio', { name: 'Caldo verde' }));
    expect(screen.getByText('Caldo verde · 1,80 €')).toBeTruthy();
  });

  test('sem permissão da câmara, explica e deixa fechar', async () => {
    pedirAcessoACamara.mockRejectedValue(new Error('sem câmara'));
    const aoFechar = jest.fn();
    await render(<PratoNaMesa visivel pratos={PRATOS} aoFechar={aoFechar} />);
    expect(await screen.findByText('Sem acesso à câmara não dá para ver o prato na tua mesa.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar' }));
    expect(aoFechar).toHaveBeenCalled();
  });
});
