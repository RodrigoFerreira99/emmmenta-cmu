import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Text } from 'react-native';

import Definicoes from '@/app/definicoes';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { PRIVACIDADE } from '@/lib/privacidade';
import { validarMudancaDePalavraPasse, validarNome } from '@/lib/validarConta';

// "Conta e privacidade" (RF01, RNF04): mudar o nome e a palavra-passe, ver o que a app faz com os dados e apagar a
// conta. O AuthContext é o verdadeiro; o Supabase é uma imitação que regista o que lhe foi pedido. Correr com: npm test

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));

const PALAVRA_PASSE_CERTA = 'certa-de-teste';
const mockBd = { perfil: null, pedidos: [], erros: {}, sessao: null };
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: mockBd.sessao } }),
      onAuthStateChange: (ouvir) => {
        mockBd.ouvir = ouvir;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      signInWithPassword: async ({ email, password }) => {
        mockBd.pedidos.push(['entrar', email]);
        return { error: password === 'certa-de-teste' ? null : { message: 'Invalid login credentials' } };
      },
      updateUser: async () => {
        mockBd.pedidos.push(['mudarPalavraPasse']);
        return { error: mockBd.erros.updateUser ?? null };
      },
      signOut: async () => {
        mockBd.pedidos.push(['sair']);
        mockBd.ouvir('SIGNED_OUT', null);
        return { error: null };
      },
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockBd.perfil, error: null }) }) }),
      update: (colunas) => ({
        eq: (_coluna, id) => ({
          select: () => ({
            single: async () => {
              mockBd.pedidos.push(['nome', id, colunas]);
              return mockBd.erros.nome ? { data: null, error: mockBd.erros.nome } : { data: { ...mockBd.perfil, ...colunas }, error: null };
            },
          }),
        }),
      }),
    }),
    functions: {
      invoke: async (nome, { body }) => {
        mockBd.pedidos.push(['funcao', nome, body]);
        return { error: mockBd.erros.funcao ?? null };
      },
    },
  },
}));
const mockTelemovel = { esquecido: [] };
jest.mock('@/lib/favoritos', () => ({ limparFavoritos: async () => void mockTelemovel.esquecido.push('favoritos') }));
jest.mock('@/lib/lembretes', () => ({ desligarLembrete: async (tipo) => void mockTelemovel.esquecido.push(tipo) }));

// o ecrã só aparece com sessão (como na app, com o Stack.Protected)
function ComSessao() {
  const { sessao, perfil } = useAuth();
  if (!sessao) return <Text>Sem sessão</Text>;
  return perfil ? <Definicoes /> : null;
}
const abrir = async () => {
  await render(
    <AuthProvider>
      <ComSessao />
    </AuthProvider>
  );
  await screen.findByText('A tua conta');
};
const escrever = (etiqueta, valor) => fireEvent.changeText(screen.getByLabelText(etiqueta), valor);
const carregar = (nome) => fireEvent.press(screen.getByRole('button', { name: nome }));
// carrega no botão "Apagar a conta" do aviso do sistema
const confirmarNoAviso = async () => {
  const botoes = Alert.alert.mock.calls.at(-1)[2];
  await act(async () => botoes.find((botao) => botao.style === 'destructive').onPress());
};
const pedidosDe = (tipo) => mockBd.pedidos.filter((pedido) => pedido[0] === tipo);

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockBd, {
    perfil: { id: 'u1', nome: 'Ana', tipo: 'cliente' },
    pedidos: [],
    erros: {},
    sessao: { user: { id: 'u1', email: 'ana@email.pt' } },
  });
  mockTelemovel.esquecido = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('validações', () => {
  test('nome', () => {
    expect(validarNome('Ana')).toBeNull();
    expect(validarNome('   ')).toBe('Escreve o teu nome.');
    expect(validarNome('a'.repeat(61))).toBe('O nome pode ter no máximo 60 caracteres.');
  });

  test('palavra-passe: pede a atual, pelo menos 8 caracteres, diferente da atual e repetida sem enganos', () => {
    expect(validarMudancaDePalavraPasse({ atual: 'antiga', nova: 'nova-de-teste', repetida: 'nova-de-teste' })).toEqual({});
    expect(validarMudancaDePalavraPasse({ atual: '', nova: '', repetida: '' })).toEqual({
      atual: 'Escreve a palavra-passe atual.',
      nova: 'Escreve a palavra-passe nova.',
    });
    expect(validarMudancaDePalavraPasse({ atual: 'x', nova: 'curta', repetida: 'curta' }).nova).toMatch(/pelo menos 8/);
    expect(validarMudancaDePalavraPasse({ atual: 'igual-de-teste', nova: 'igual-de-teste', repetida: 'igual-de-teste' }).nova).toMatch(/diferente/);
    expect(validarMudancaDePalavraPasse({ atual: 'x', nova: 'nova-de-teste', repetida: 'outra' }).repetida).toMatch(/não são iguais/);
  });
});

describe('Conta e privacidade — nome', () => {
  test('guarda o nome (sem espaços a mais) e só o da própria conta', async () => {
    await abrir();
    expect(screen.getByText('ana@email.pt')).toBeTruthy();
    await escrever('Nome', '  Ana   Maria ');
    await carregar('Guardar nome');
    expect(await screen.findByText('Nome guardado.')).toBeTruthy();
    expect(pedidosDe('nome')).toEqual([['nome', 'u1', { nome: 'Ana Maria' }]]);
  });

  test('sem nome não grava; sem rede, explica', async () => {
    await abrir();
    await escrever('Nome', '  ');
    await carregar('Guardar nome');
    expect(screen.getByText('Escreve o teu nome.')).toBeTruthy();
    expect(pedidosDe('nome')).toEqual([]);

    mockBd.erros.nome = { message: 'Network request failed' };
    await escrever('Nome', 'Rita');
    await carregar('Guardar nome');
    expect(await screen.findByText('Sem ligação à internet. Verifica a rede e tenta outra vez.')).toBeTruthy();
  });
});

describe('Conta e privacidade — palavra-passe', () => {
  const preencher = async (atual, nova, repetida = nova) => {
    await carregar('Mudar a palavra-passe');
    await escrever('Palavra-passe atual', atual);
    await escrever('Palavra-passe nova', nova);
    await escrever('Repete a palavra-passe nova', repetida);
    await carregar('Guardar palavra-passe nova');
  };

  test('confirma a atual e só depois muda', async () => {
    await abrir();
    await preencher(PALAVRA_PASSE_CERTA, 'nova-de-teste');
    expect(await screen.findByText('Palavra-passe mudada.')).toBeTruthy();
    expect(mockBd.pedidos).toEqual([['entrar', 'ana@email.pt'], ['mudarPalavraPasse']]);
  });

  test('com a atual errada não muda nada', async () => {
    await abrir();
    await preencher('errada', 'nova-de-teste');
    expect(await screen.findByText('A palavra-passe atual não está certa.')).toBeTruthy();
    expect(pedidosDe('mudarPalavraPasse')).toEqual([]);
  });

  test('se as duas novas forem diferentes, nem fala com o servidor', async () => {
    await abrir();
    await preencher(PALAVRA_PASSE_CERTA, 'nova-de-teste', 'nova-de-tesse');
    expect(screen.getByText('As duas palavras-passe novas não são iguais.')).toBeTruthy();
    expect(mockBd.pedidos).toEqual([]);
  });
});

describe('Conta e privacidade — os teus dados', () => {
  test('a janela mostra tudo e fecha-se', async () => {
    await abrir();
    await carregar('Como tratamos os teus dados');
    for (const seccao of PRIVACIDADE) {
      expect(screen.getByText(seccao.titulo)).toBeTruthy();
      for (const ponto of seccao.pontos) expect(screen.getByText(ponto)).toBeTruthy();
    }
    await carregar('Fechar');
    expect(screen.queryByText(PRIVACIDADE[0].titulo)).toBeNull();
  });
});

describe('Conta e privacidade — apagar a conta', () => {
  const pedirParaApagar = async (palavraPasse) => {
    await carregar('Quero apagar a conta');
    if (palavraPasse) await escrever('Escreve a palavra-passe para confirmar', palavraPasse);
    await carregar('Apagar a conta para sempre');
  };

  test('confirma a palavra-passe, apaga no servidor, esquece o que está no telemóvel e termina a sessão', async () => {
    await abrir();
    await pedirParaApagar(PALAVRA_PASSE_CERTA);
    expect(Alert.alert).toHaveBeenCalledWith('Apagar a conta?', 'Isto não se pode desfazer.', expect.anything());
    expect(mockBd.pedidos).toEqual([]); // até confirmar no aviso não acontece nada

    await confirmarNoAviso();
    expect(await screen.findByText('Sem sessão')).toBeTruthy();
    expect(mockBd.pedidos).toEqual([
      ['entrar', 'ana@email.pt'],
      ['funcao', 'apagar-conta', { confirmacao: 'APAGAR' }],
      ['sair'],
    ]);
    expect(mockTelemovel.esquecido.sort()).toEqual(['almoco', 'favoritos', 'publicar']);
  });

  test('sem palavra-passe, ou com a palavra-passe errada, não apaga nada', async () => {
    await abrir();
    await pedirParaApagar('');
    expect(screen.getByText('Escreve a palavra-passe.')).toBeTruthy();
    expect(Alert.alert).not.toHaveBeenCalled();

    await escrever('Escreve a palavra-passe para confirmar', 'errada');
    await carregar('Apagar a conta para sempre');
    await confirmarNoAviso();
    expect(await screen.findByText('A palavra-passe atual não está certa.')).toBeTruthy();
    expect(pedidosDe('funcao')).toEqual([]);
    expect(mockTelemovel.esquecido).toEqual([]);
  });

  test('se o servidor falhar, a conta continua e nada é esquecido', async () => {
    mockBd.erros.funcao = new Error('falhou');
    await abrir();
    await pedirParaApagar(PALAVRA_PASSE_CERTA);
    await confirmarNoAviso();
    expect(await screen.findByText('Não foi possível apagar a conta. Tenta outra vez.')).toBeTruthy();
    expect(pedidosDe('sair')).toEqual([]);
    expect(mockTelemovel.esquecido).toEqual([]);
  });

  test('"Cancelar" fecha e apaga o que se escreveu', async () => {
    await abrir();
    await carregar('Quero apagar a conta');
    await escrever('Escreve a palavra-passe para confirmar', PALAVRA_PASSE_CERTA);
    await carregar('Cancelar');
    await carregar('Quero apagar a conta');
    await waitFor(() => expect(screen.getByLabelText('Escreve a palavra-passe para confirmar').props.value).toBe(''));
  });

  test('ao restaurante diz que os menus e as fotografias também desaparecem', async () => {
    mockBd.perfil = { id: 'u1', nome: 'Manuel', tipo: 'restaurante' };
    await abrir();
    expect(screen.getByText(/Apaga a conta, o restaurante, todos os menus e as fotografias/)).toBeTruthy();
  });
});
