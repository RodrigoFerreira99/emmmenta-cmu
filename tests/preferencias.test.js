import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { imagensParaAChuva, imagemDoPrato } from '@/lib/imagensDosPratos';

// Preferências guardadas no telemóvel (src/lib/preferencias.js), o cartão "Quando abanas o telemóvel" e as imagens
// da chuva de pratos. O ficheiro do telemóvel é uma imitação em memória (mockDisco). Correr com: npm test

const mockDisco = { conteudo: null, falharAEscrever: false };
jest.mock('expo-file-system', () => ({
  Paths: { document: 'documentos' },
  File: class {
    get exists() {
      return mockDisco.conteudo !== null;
    }
    create() {
      mockDisco.conteudo = '';
    }
    async text() {
      return mockDisco.conteudo;
    }
    async write(texto) {
      if (mockDisco.falharAEscrever) throw new Error('No space left on device');
      mockDisco.conteudo = texto;
    }
  },
}));
jest.mock('@/lib/vibrar', () => ({ vibrarLeve: () => {} }));

// em cada teste carrega-se o módulo de novo, como se a app abrisse
let preferencias;
let EfeitoDoAbanar;
beforeEach(() => {
  Object.assign(mockDisco, { conteudo: null, falharAEscrever: false });
  jest.resetModules();
  jest.doMock('react', () => React);
  preferencias = require('@/lib/preferencias');
  EfeitoDoAbanar = require('@/components/EfeitoDoAbanar').EfeitoDoAbanar;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('limparPreferencias', () => {
  test('só ficam valores conhecidos; o resto passa ao valor por omissão', () => {
    expect(preferencias.limparPreferencias({ efeitoDoAbanar: 'chuva', torneios: 4, outra: 1 })).toEqual({ efeitoDoAbanar: 'chuva', torneios: 4 });
    expect(preferencias.limparPreferencias({ efeitoDoAbanar: 'fogo-de-artificio', torneios: -2 })).toEqual({ efeitoDoAbanar: 'cair', torneios: 0 });
    expect(preferencias.limparPreferencias({ torneios: 2.5 })).toEqual({ efeitoDoAbanar: 'cair', torneios: 0 });
    expect(preferencias.limparPreferencias(null)).toEqual({ efeitoDoAbanar: 'cair', torneios: 0 });
  });
});

describe('Quando abanas o telemóvel', () => {
  test('escolher um efeito guarda-o no telemóvel', async () => {
    await render(<EfeitoDoAbanar />);
    expect(screen.getByRole('radio', { name: 'Tudo a cair' }).props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Chuva de pratos' }));
    expect(screen.getByRole('radio', { name: 'Chuva de pratos' }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByText(/Os pratos de hoje caem do céu/)).toBeTruthy();
    expect(JSON.parse(mockDisco.conteudo)).toEqual({ efeitoDoAbanar: 'chuva', torneios: 0 });
  });

  test('abre com o que estava guardado', async () => {
    mockDisco.conteudo = JSON.stringify({ efeitoDoAbanar: 'gravidade-zero' });
    await render(<EfeitoDoAbanar />);
    await act(async () => {});
    expect(screen.getByRole('radio', { name: 'Gravidade zero' }).props.accessibilityState).toEqual({ selected: true });
  });

  test('se não der para gravar, volta atrás e explica', async () => {
    mockDisco.falharAEscrever = true;
    await render(<EfeitoDoAbanar />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Explosão' }));
    expect(screen.getByText('Não foi possível guardar a escolha neste telemóvel.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Tudo a cair' }).props.accessibilityState).toEqual({ selected: true });
  });
});

describe('contarTorneio (níveis do duelo de pratos)', () => {
  test('cada torneio acabado soma um e fica guardado', async () => {
    mockDisco.conteudo = JSON.stringify({ torneios: 2 });
    await expect(preferencias.contarTorneio()).resolves.toBe(3);
    expect(JSON.parse(mockDisco.conteudo).torneios).toBe(3);
  });
});

describe('imagensParaAChuva', () => {
  const prato = (id, extra = {}) => ({ prato_id: id, prato: 'Bacalhau à Brás', categoria: 'peixe', esgotado: false, ...extra });

  test('o que calhou cai por último; os esgotados não caem; no máximo 12', () => {
    const lista = [prato('a'), prato('b', { esgotado: true }), prato('c', { foto_url: 'https://x/pratos/recorte-c.png' }), prato('d')];
    const { imagens, escolhida } = imagensParaAChuva(lista, lista[3]);
    expect(imagens).toHaveLength(3);
    expect(escolhida).toBe(2);
    expect(imagens[0]).toBe(imagemDoPrato({ nome: 'Bacalhau à Brás', categoria: 'peixe' }));
    expect(imagens[1]).toEqual({ uri: 'https://x/pratos/recorte-c.png' }); // a fotografia recortada
    const muitos = Array.from({ length: 30 }, (_, i) => prato(`p${i}`));
    expect(imagensParaAChuva(muitos, muitos[29]).imagens).toHaveLength(12);
  });
});
