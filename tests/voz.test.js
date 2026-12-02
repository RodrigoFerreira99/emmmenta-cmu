import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { LerMenuDaFoto } from '@/components/LerMenuDaFoto';
import { PesquisaComIa } from '@/components/PesquisaComIa';
import { formatoDaGravacao, ouvirMenu, ouvirPesquisa } from '@/services/voz';

// Falar com a app (ideias 26 e 40): a gravação (o microfone é simulado em tests/configurar.js), o envio à função
// "voz" e o que os ecrãs fazem com o que se ouviu. Correr com: npm test

const mockFuncao = { pedidos: [], resposta: { data: { texto: 'peixe até 8 euros aqui perto' }, error: null } };
jest.mock('@/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: async (nome, opcoes) => {
        mockFuncao.pedidos.push({ nome, ...opcoes.body });
        return mockFuncao.resposta;
      },
    },
  },
}));
jest.mock('expo-file-system', () => ({ File: class { async base64() { return 'Z3JhdmFjYW8='.repeat(20); } } }));
jest.mock('@/lib/vibrar', () => ({ vibrarLeve: () => {} }));
jest.mock('@/lib/fotografias', () => ({ escolherDaGaleria: jest.fn(), pedirAcessoACamara: jest.fn() }));
// a pesquisa por frase é a verdadeira, mas sem IA (o plano B com regras simples)
jest.mock('@/services/assistente', () => {
  const real = jest.requireActual('@/services/assistente');
  return { ...real, interpretarPesquisa: async (texto) => ({ filtros: real.interpretarPesquisaSemIa(texto), comIa: false }) };
});

beforeEach(() => {
  mockFuncao.pedidos = [];
  mockFuncao.resposta = { data: { texto: 'peixe até 8 euros aqui perto' }, error: null };
  require('expo-audio').__simular.permitido = true;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('serviço', () => {
  test('o formato vem da extensão do ficheiro (telemóvel: m4a; browser: webm)', () => {
    expect(formatoDaGravacao('file:///cache/Audio/abc.m4a')).toBe('m4a');
    expect(formatoDaGravacao('blob:https://x/abc.webm')).toBe('webm');
    expect(formatoDaGravacao('file:///sem-extensao')).toBe('m4a');
  });

  test('ouvirPesquisa envia a gravação e devolve o texto; sem texto, explica', async () => {
    await expect(ouvirPesquisa('file:///g.m4a')).resolves.toBe('peixe até 8 euros aqui perto');
    expect(mockFuncao.pedidos[0]).toMatchObject({ nome: 'voz', tarefa: 'pesquisa', formato: 'm4a' });
    mockFuncao.resposta = { data: { texto: '  ' }, error: null };
    await expect(ouvirPesquisa('file:///g.m4a')).rejects.toThrow('Não percebi nada');
  });

  test('ouvirMenu confirma os pratos como os da fotografia (um prato sem preço fica sem preço)', async () => {
    mockFuncao.resposta = {
      data: { texto: 'arroz de pato oito e meio e pudim', pratos: [{ nome: 'arroz de pato', categoria: 'carne', preco: 8.5 }, { nome: 'Pudim', categoria: 'sobremesa', preco: null }], preco_menu_completo: null },
      error: null,
    };
    await expect(ouvirMenu('file:///g.m4a')).resolves.toEqual({
      texto: 'arroz de pato oito e meio e pudim',
      pratos: [
        { nome: 'arroz de pato', categoria: 'carne', preco: 8.5 },
        { nome: 'Pudim', categoria: 'sobremesa', preco: null },
      ],
      precoMenuCompleto: null,
    });
    expect(mockFuncao.pedidos[0].tarefa).toBe('menu');
  });
});

describe('pesquisa a falar (ideia 26)', () => {
  test('falar, acabar e a app põe os filtros sozinha', async () => {
    const aoAplicar = jest.fn();
    await render(<PesquisaComIa aoAplicar={aoAplicar} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Dizer em voz alta' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'A ouvir. Tocar para acabar' }));
    expect(await screen.findByText('Percebi: Peixe · até 8,00 € · até 1 km (sem IA)')).toBeTruthy();
    expect(aoAplicar).toHaveBeenCalledWith(expect.objectContaining({ categoria: 'peixe', precoMax: 8 }));
    expect(screen.getByLabelText('Diz o que te apetece').props.value).toBe('peixe até 8 euros aqui perto');
  });

  test('sem a permissão do microfone, explica e não grava', async () => {
    require('expo-audio').__simular.permitido = false;
    await render(<PesquisaComIa aoAplicar={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Dizer em voz alta' }));
    expect(await screen.findByText(/Sem a permissão do microfone/)).toBeTruthy();
    expect(mockFuncao.pedidos).toEqual([]);
  });
});

describe('ditar o menu (ideia 40)', () => {
  test('os pratos ditados vão para a lista do Publicar e aparece o que se ouviu', async () => {
    mockFuncao.resposta = { data: { texto: 'bacalhau à brás oito e meio', pratos: [{ nome: 'Bacalhau à Brás', categoria: 'peixe', preco: 8.5 }] }, error: null };
    const aoLer = jest.fn(() => 'Foi lido 1 prato.');
    await render(<LerMenuDaFoto aoLer={aoLer} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ditar o menu' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'A ouvir. Tocar para acabar' }));
    expect(await screen.findByText('Ouvi: «bacalhau à brás oito e meio». Foi lido 1 prato.')).toBeTruthy();
    expect(aoLer).toHaveBeenCalledWith(expect.objectContaining({ pratos: [{ nome: 'Bacalhau à Brás', categoria: 'peixe', preco: 8.5 }] }));
  });

  test('se o serviço falhar, explica (os pratos escrevem-se à mão)', async () => {
    mockFuncao.resposta = { data: null, error: new Error('falhou') };
    await render(<LerMenuDaFoto aoLer={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ditar o menu' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'A ouvir. Tocar para acabar' }));
    expect(await screen.findByText('Não foi possível perceber a gravação. Tenta outra vez ou escreve.')).toBeTruthy();
  });
});
