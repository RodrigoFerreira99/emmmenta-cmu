import { describe, expect, test } from '@jest/globals';

import {
  aplicarGolpe,
  danoDoGolpe,
  escolherVencedor,
  maisDesejados,
  nivelDoProvador,
  nomeDaRonda,
  prepararTorneio,
  pratosDoTorneio,
  TEMPERATURA_INICIAL,
} from '@/lib/duelo';

// Duelo de pratos (ideia 23): o torneio, os níveis e o ranking (src/lib/duelo.js). Correr com: npm test

const semAcaso = () => 0; // baralhar com um acaso fixo dá sempre a mesma ordem
const prato = (id, restaurante, extra = {}) => ({ prato_id: id, prato: `Prato ${id}`, categoria: 'carne', restaurante_id: restaurante, esgotado: false, distancia_km: 1, ...extra });

describe('prepararTorneio', () => {
  test('8 pratos de restaurantes diferentes dão quartos de final (4 jogos)', () => {
    const pratos = Array.from({ length: 10 }, (_, i) => prato(`p${i}`, `r${i}`));
    const torneio = prepararTorneio(pratos, semAcaso);
    expect(torneio.ronda).toHaveLength(4);
    expect(new Set(pratosDoTorneio(torneio).map((p) => p.prato_id)).size).toBe(8);
  });

  test('primeiro um prato de cada restaurante; sopas, sobremesas e esgotados ficam de fora', () => {
    const pratos = [
      prato('a1', 'A'),
      prato('a2', 'A'),
      prato('b1', 'B'),
      prato('c1', 'C'),
      prato('d1', 'D'),
      prato('sopa', 'E', { categoria: 'sopa' }),
      prato('esgotado', 'F', { esgotado: true }),
    ];
    const restaurantes = pratosDoTorneio(prepararTorneio(pratos, semAcaso)).map((p) => p.restaurante_id);
    expect(restaurantes.sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  test('sem pratos principais suficientes usa os outros; com menos de 2 não há torneio', () => {
    expect(pratosDoTorneio(prepararTorneio([prato('s', 'A', { categoria: 'sopa' }), prato('d', 'B', { categoria: 'sobremesa' })], semAcaso))).toHaveLength(2);
    expect(prepararTorneio([prato('so', 'A')], semAcaso)).toBeNull();
    expect(prepararTorneio([], semAcaso)).toBeNull();
  });
});

describe('escolherVencedor', () => {
  test('quatro pratos: meias-finais, final e campeão; cada escolha diz quem perdeu', () => {
    let estado = prepararTorneio([prato('a', 'A'), prato('b', 'B'), prato('c', 'C'), prato('d', 'D')], semAcaso);
    expect(nomeDaRonda(estado.ronda.length)).toBe('Meias-finais');
    const perdedores = [];
    while (!estado.campeao) {
      const [primeiro] = estado.ronda[estado.jogo];
      const resultado = escolherVencedor(estado, primeiro);
      perdedores.push(resultado.perdedor.prato_id);
      if (!resultado.estado.campeao && resultado.estado.ronda.length === 1 && resultado.estado.jogo === 0) {
        expect(nomeDaRonda(resultado.estado.ronda.length)).toBe('Final');
      }
      estado = resultado.estado;
    }
    expect(perdedores).toHaveLength(3); // 4 pratos, 3 jogos
    expect(perdedores).not.toContain(estado.campeao.prato_id);
  });
});

describe('níveis (os "ranks" do duelo)', () => {
  test.each([
    [0, 'Novato da cantina', 'Provador', 3],
    [2, 'Novato da cantina', 'Provador', 1],
    [3, 'Provador', 'Crítico', 7],
    [24, 'Crítico', 'Chef dos duelos', 1],
    [40, 'Chef dos duelos', null, null],
  ])('%i torneios → %s', (torneios, nome, seguinte, faltam) => {
    expect(nivelDoProvador(torneios)).toEqual({ nome, seguinte, faltam });
  });
});

describe('maisDesejados', () => {
  test('pelas vitórias de hoje; a empatar, quem ganhou com menos duelos; sem vitórias não entra', () => {
    const pratos = [prato('a', 'A'), prato('b', 'B'), prato('c', 'C'), prato('d', 'D')];
    const vitorias = new Map([
      ['a', { vitorias: 3, duelos: 5 }],
      ['b', { vitorias: 7, duelos: 9 }],
      ['c', { vitorias: 3, duelos: 3 }],
      ['d', { vitorias: 0, duelos: 4 }],
    ]);
    expect(maisDesejados(pratos, vitorias).map((linha) => linha.prato.prato_id)).toEqual(['b', 'c', 'a']);
    expect(maisDesejados(pratos, new Map())).toEqual([]);
  });
});

describe('a luta (cada jogo)', () => {
  test('cada golpe tira entre 18 e 26 graus', () => {
    expect(danoDoGolpe(() => 0)).toBe(18);
    expect(danoDoGolpe(() => 0.999)).toBe(26);
  });

  test('o prato que ataca arrefece o outro; quem chega a 0 perde', () => {
    let estado = { temperaturas: { a: TEMPERATURA_INICIAL, b: TEMPERATURA_INICIAL }, vencedor: null };
    estado = aplicarGolpe(estado.temperaturas, 'a', 30);
    expect(estado).toEqual({ temperaturas: { a: 100, b: 70 }, vencedor: null });
    estado = aplicarGolpe(estado.temperaturas, 'b', 25);
    expect(estado.temperaturas).toEqual({ a: 75, b: 70 });
    estado = aplicarGolpe(estado.temperaturas, 'a', 80);
    expect(estado).toEqual({ temperaturas: { a: 75, b: 0 }, vencedor: 'a' });
  });

  test('sem luta ("reduzir movimento"): um golpe de 100 graus acaba logo', () => {
    expect(aplicarGolpe({ a: 100, b: 100 }, 'b', 100).vencedor).toBe('b');
  });
});
