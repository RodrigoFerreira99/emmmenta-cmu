import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import Conta from '@/app/(cliente)/conta';
import { mesEAno } from '@/lib/datas';
import { buscarMinhasIdas, resumoDasIdas } from '@/services/idas';
import { buscarRestaurantesPorIds } from '@/services/restaurantes';

// Separador Conta do cliente, como um perfil: quem és, os números, os favoritos e as opções. Correr com: npm test

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockSair = jest.fn();
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    sessao: { user: { id: 'u1', email: 'ana@email.pt', created_at: '2026-11-10T09:00:00Z' } },
    perfil: { nome: 'Ana Sousa', tipo: 'cliente' },
    sair: mockSair,
  }),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  // no teste, "ficar à frente" acontece quando o ecrã aparece e sempre que a função muda
  useFocusEffect: (efeito) => jest.requireActual('react').useEffect(efeito, [efeito]),
}));
const mockFavoritos = { ids: new Set() };
jest.mock('@/lib/favoritos', () => ({
  useFavoritos: () => ({ favoritos: mockFavoritos.ids, eFavorito: (id) => mockFavoritos.ids.has(id), alternarFavorito: jest.fn() }),
}));
jest.mock('@/lib/preferencias', () => ({
  usePreferencias: () => ({ preferencias: { efeitoDoAbanar: 'chuva' }, mudarPreferencia: jest.fn() }),
}));
jest.mock('@/lib/lembretes', () => ({
  ...jest.requireActual('@/lib/lembretes'),
  lerLembrete: jest.fn(async () => ({ hora: 12, minuto: 30 })),
}));
jest.mock('@/services/restaurantes', () => ({ buscarRestaurantesPorIds: jest.fn() }));
jest.mock('@/services/idas', () => ({ ...jest.requireActual('@/services/idas'), buscarMinhasIdas: jest.fn() }));

const TASCA = { id: 'r1', nome: 'Tasca do Sancho', tipoCozinha: 'Portuguesa', temMenuHoje: true };
const PESCADOR = { id: 'r2', nome: 'O Pescador', tipoCozinha: null, temMenuHoje: false };

beforeEach(() => {
  jest.clearAllMocks();
  mockFavoritos.ids = new Set(['r2', 'r1']);
  buscarRestaurantesPorIds.mockResolvedValue([PESCADOR, TASCA]);
  buscarMinhasIdas.mockResolvedValue([
    { restaurante_id: 'r1', dia: '2026-12-01' },
    { restaurante_id: 'r1', dia: '2026-11-28' },
    { restaurante_id: 'r2', dia: '2026-11-27' },
  ]);
});

describe('contas sem ecrã', () => {
  test('resumoDasIdas: quantos almoços e em quantos restaurantes diferentes', () => {
    expect(resumoDasIdas([{ restaurante_id: 'a' }, { restaurante_id: 'a' }, { restaurante_id: 'b' }])).toEqual({ almocos: 3, restaurantes: 2 });
    expect(resumoDasIdas(null)).toEqual({ almocos: 0, restaurantes: 0 });
  });

  test('mesEAno: o mês por extenso, em Lisboa', () => {
    expect(mesEAno('2026-11-10T09:00:00Z')).toBe('novembro de 2026');
    expect(mesEAno('2026-07-31T23:30:00Z')).toBe('agosto de 2026'); // no verão, Lisboa está uma hora à frente de UTC
  });
});

describe('Conta do cliente — o perfil', () => {
  test('mostra a inicial, o nome, o email e desde quando tem conta', async () => {
    await render(<Conta />);
    expect(screen.getByText('A')).toBeTruthy();
    expect(screen.getByText('Ana Sousa')).toBeTruthy();
    expect(screen.getByText('ana@email.pt')).toBeTruthy();
    expect(screen.getByText('Na Emmmenta desde novembro de 2026')).toBeTruthy();
  });

  test('os números: almoços marcados, restaurantes diferentes e favoritos', async () => {
    await render(<Conta />);
    await waitFor(() => expect(screen.getByLabelText('3 almoços marcados')).toBeTruthy());
    expect(screen.getByLabelText('2 restaurantes')).toBeTruthy();
    expect(screen.getByLabelText('2 favoritos')).toBeTruthy();
  });

  test('sem rede, os números ficam com um traço', async () => {
    buscarMinhasIdas.mockRejectedValue(new Error('Sem ligação'));
    await render(<Conta />);
    await screen.findByText('Tasca do Sancho');
    expect(screen.getByLabelText('sem dados de almoços marcados')).toBeTruthy();
  });
});

describe('Conta do cliente — os favoritos', () => {
  test('cartões com o nome e se já têm menu hoje; tocar abre o restaurante', async () => {
    await render(<Conta />);
    expect(await screen.findByText('Tasca do Sancho')).toBeTruthy();
    expect(buscarRestaurantesPorIds).toHaveBeenCalledWith(['r1', 'r2']);
    expect(screen.getByText('Menu de hoje')).toBeTruthy();
    expect(screen.getByText('Ainda sem menu')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tasca do Sancho, com menu hoje' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/restaurante/[id]', params: { id: 'r1' } });
  });

  test('sem favoritos, diz como os guardar', async () => {
    mockFavoritos.ids = new Set();
    buscarRestaurantesPorIds.mockResolvedValue([]);
    await render(<Conta />);
    expect(screen.getByText('Toca no coração de um restaurante para o guardares aqui.')).toBeTruthy();
  });

  test('sem rede, mostra a mensagem e deixa tentar outra vez', async () => {
    buscarRestaurantesPorIds.mockRejectedValueOnce(new Error('Sem ligação à internet. Verifica a rede e tenta outra vez.'));
    await render(<Conta />);
    expect(await screen.findByText('Sem ligação à internet. Verifica a rede e tenta outra vez.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar outra vez' }));
    expect(await screen.findByText('Tasca do Sancho')).toBeTruthy();
  });
});

describe('Conta do cliente — as opções', () => {
  test('cada linha mostra o valor atual', async () => {
    await render(<Conta />);
    expect(screen.getByRole('button', { name: 'Ao abanar o telemóvel: Chuva de pratos' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Lembrete do almoço: 12h30' })).toBeTruthy();
  });

  test('"Ao abanar o telemóvel" abre a folha com os quatro efeitos', async () => {
    await render(<Conta />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ao abanar o telemóvel: Chuva de pratos' }));
    expect(screen.getByRole('radio', { name: 'Explosão' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar Ao abanar o telemóvel' }));
    expect(screen.queryByRole('radio', { name: 'Explosão' })).toBeNull();
  });

  test('"Conta e privacidade" abre o ecrã e "Terminar sessão" sai', async () => {
    await render(<Conta />);
    await fireEvent.press(screen.getByRole('button', { name: 'Conta e privacidade' }));
    expect(router.push).toHaveBeenCalledWith('/definicoes');
    await fireEvent.press(screen.getByRole('button', { name: 'Terminar sessão' }));
    expect(mockSair).toHaveBeenCalledTimes(1);
  });
});
