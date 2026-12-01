import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CampoComErro } from '@/components/CampoComErro';
import { Icone } from '@/components/Icone';
import { Privacidade } from '@/components/Privacidade';
import { Botao, Ecra } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { confirmar } from '@/lib/confirmar';
import { TAMANHO_MINIMO_PALAVRA_PASSE, validarMudancaDePalavraPasse, validarNome } from '@/lib/validarConta';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// "Conta e privacidade" (RF01, RNF04) — para os dois tipos de conta. Abre-se no separador Conta (cliente)
// e no Perfil (restaurante). Quatro cartões, cada um independente dos outros:
//   1. o nome da conta;
//   2. mudar a palavra-passe (pede a atual, para ninguém a mudar num telemóvel deixado desbloqueado);
//   3. como tratamos os teus dados;
//   4. apagar a conta (pede a palavra-passe e ainda confirma).
// As operações estão no AuthContext (mudarNome, mudarPalavraPasse, apagarConta).
export default function Definicoes() {
  const alturaDoCabecalho = useHeaderHeight();
  return (
    <Ecra bordas={['bottom']}>
      <KeyboardAvoidingView style={estilos.ocuparTudo} behavior="padding" keyboardVerticalOffset={alturaDoCabecalho}>
        <ScrollView contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled">
          <Nome />
          <PalavraPasse />
          <OsTeusDados />
          <ApagarConta />
        </ScrollView>
      </KeyboardAvoidingView>
    </Ecra>
  );
}

// Corre uma operação do AuthContext (que devolve null ou uma mensagem de erro) e guarda o que mostrar.
// Se o ecrã fechar a meio (por exemplo, a conta foi apagada), a resposta é ignorada.
function useOperacao() {
  const [aFazer, setAFazer] = useState(false);
  const [mensagem, setMensagem] = useState(null); // { tipo: 'sucesso' | 'erro', texto }
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  async function fazer(operacao, textoDeSucesso) {
    if (aFazer) return false;
    Keyboard.dismiss();
    setMensagem(null);
    setAFazer(true);
    const erro = await operacao();
    if (!montado.current) return !erro;
    setAFazer(false);
    setMensagem(erro ? { tipo: 'erro', texto: erro } : { tipo: 'sucesso', texto: textoDeSucesso });
    return !erro;
  }
  return { aFazer, mensagem, limparMensagem: () => setMensagem(null), fazer };
}

function Mensagem({ mensagem }) {
  if (!mensagem?.texto) return null;
  return (
    <Text style={mensagem.tipo === 'erro' ? estilos.erro : estilos.sucesso} accessibilityRole="alert">
      {mensagem.texto}
    </Text>
  );
}

function Cartao({ titulo, children }) {
  return (
    <View style={estilos.cartao}>
      <Text style={texto.subtitulo} accessibilityRole="header">
        {titulo}
      </Text>
      {children}
    </View>
  );
}

// 1) Nome
function Nome() {
  const { sessao, perfil, mudarNome } = useAuth();
  const [nome, setNome] = useState(perfil?.nome ?? '');
  const [erro, setErro] = useState(null);
  const { aFazer, mensagem, limparMensagem, fazer } = useOperacao();
  const mudou = nome.trim() !== (perfil?.nome ?? '').trim();

  async function guardar() {
    const erroDoNome = validarNome(nome);
    setErro(erroDoNome);
    if (!erroDoNome) await fazer(() => mudarNome(nome), 'Nome guardado.');
  }

  return (
    <Cartao titulo="A tua conta">
      <Text style={texto.pequeno}>{sessao?.user?.email}</Text>
      <CampoComErro
        etiqueta="Nome"
        value={nome}
        onChangeText={(valor) => {
          setNome(valor);
          setErro(null);
          limparMensagem();
        }}
        erro={erro}
        maxLength={60}
        autoComplete="name"
        returnKeyType="done"
        onSubmitEditing={mudou ? guardar : undefined}
      />
      <Mensagem mensagem={mensagem} />
      <Botao titulo="Guardar nome" onPress={guardar} aCarregar={aFazer} desativado={!mudou} />
    </Cartao>
  );
}

// 2) Palavra-passe (fechado até se carregar no botão)
const PALAVRAS_PASSE_VAZIAS = { atual: '', nova: '', repetida: '' };

function PalavraPasse() {
  const { mudarPalavraPasse } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [campos, setCampos] = useState(PALAVRAS_PASSE_VAZIAS);
  const [erros, setErros] = useState({});
  const [ver, setVer] = useState(false);
  const { aFazer, mensagem, limparMensagem, fazer } = useOperacao();

  function alterar(campo, valor) {
    setCampos((atuais) => ({ ...atuais, [campo]: valor }));
    setErros((atuais) => ({ ...atuais, [campo]: undefined }));
    limparMensagem();
  }

  async function guardar() {
    const encontrados = validarMudancaDePalavraPasse(campos);
    setErros(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    const resultou = await fazer(() => mudarPalavraPasse(campos), 'Palavra-passe mudada.');
    if (resultou) {
      setCampos(PALAVRAS_PASSE_VAZIAS);
      setAberto(false);
    }
  }

  const campoDePalavraPasse = (campo, etiqueta, autoComplete, dica) => (
    <CampoComErro
      etiqueta={etiqueta}
      value={campos[campo]}
      onChangeText={(valor) => alterar(campo, valor)}
      erro={erros[campo]}
      placeholder={dica}
      secureTextEntry={!ver}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={autoComplete}
    />
  );

  return (
    <Cartao titulo="Palavra-passe">
      {aberto ? (
        <>
          {campoDePalavraPasse('atual', 'Palavra-passe atual', 'current-password')}
          {campoDePalavraPasse('nova', 'Palavra-passe nova', 'new-password', `Pelo menos ${TAMANHO_MINIMO_PALAVRA_PASSE} caracteres`)}
          {campoDePalavraPasse('repetida', 'Repete a palavra-passe nova', 'new-password')}
          <Pressable
            onPress={() => setVer((atual) => !atual)}
            accessibilityRole="switch"
            accessibilityState={{ checked: ver }}
            accessibilityLabel="Mostrar as palavras-passe"
            style={estilos.ligacao}
          >
            <Icone name={ver ? 'eye-off-outline' : 'eye-outline'} size={18} color={cores.textoSecundario} />
            <Text style={texto.pequeno}>{ver ? 'Esconder' : 'Mostrar'}</Text>
          </Pressable>
          <Mensagem mensagem={mensagem} />
          <Botao titulo="Guardar palavra-passe nova" onPress={guardar} aCarregar={aFazer} />
        </>
      ) : (
        <>
          <Mensagem mensagem={mensagem} />
          <Botao
            tipo="secundario"
            icone="create-outline"
            titulo="Mudar a palavra-passe"
            onPress={() => {
              limparMensagem();
              setAberto(true);
            }}
          />
        </>
      )}
    </Cartao>
  );
}

// 3) Privacidade
function OsTeusDados() {
  const [aberta, setAberta] = useState(false);
  return (
    <Cartao titulo="Privacidade">
      <Text style={texto.pequeno}>O que a app guarda, o que não guarda e quem mais recebe alguma coisa.</Text>
      <Botao tipo="secundario" icone="document-outline" titulo="Como tratamos os teus dados" onPress={() => setAberta(true)} />
      <Privacidade visivel={aberta} aoFechar={() => setAberta(false)} />
    </Cartao>
  );
}

// 4) Apagar a conta: carregar no botão, escrever a palavra-passe e ainda confirmar.
function ApagarConta() {
  const { perfil, apagarConta } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [palavraPasse, setPalavraPasse] = useState('');
  const [erro, setErro] = useState(null);
  const { aFazer, mensagem, limparMensagem, fazer } = useOperacao();
  const eRestaurante = perfil?.tipo === 'restaurante';

  function pedirConfirmacao() {
    if (!palavraPasse) {
      setErro('Escreve a palavra-passe.');
      return;
    }
    confirmar({
      titulo: 'Apagar a conta?',
      mensagem: 'Isto não se pode desfazer.',
      textoConfirmar: 'Apagar a conta',
      // se correr bem, a sessão termina e a navegação volta sozinha ao login (ver src/app/_layout.js)
      aoConfirmar: () => fazer(() => apagarConta(palavraPasse), null),
    });
  }

  return (
    <Cartao titulo="Apagar a conta">
      <Text style={texto.pequeno}>
        {eRestaurante
          ? 'Apaga a conta, o restaurante, todos os menus e as fotografias. Os clientes deixam de o ver.'
          : 'Apaga a conta e tudo o que é teu, incluindo os favoritos e os lembretes deste telemóvel.'}
      </Text>
      {aberto ? (
        <>
          <CampoComErro
            etiqueta="Escreve a palavra-passe para confirmar"
            value={palavraPasse}
            onChangeText={(valor) => {
              setPalavraPasse(valor);
              setErro(null);
              limparMensagem();
            }}
            erro={erro}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
          />
          <Mensagem mensagem={mensagem} />
          <Botao icone="trash-outline" titulo="Apagar a conta para sempre" onPress={pedirConfirmacao} aCarregar={aFazer} />
          <Pressable
            onPress={() => {
              setAberto(false);
              setPalavraPasse('');
              setErro(null);
              limparMensagem();
            }}
            disabled={aFazer}
            accessibilityRole="button"
            style={estilos.ligacaoCentro}
          >
            <Text style={estilos.ligacaoTexto}>Cancelar</Text>
          </Pressable>
        </>
      ) : (
        <Botao tipo="secundario" icone="trash-outline" titulo="Quero apagar a conta" onPress={() => setAberto(true)} />
      )}
    </Cartao>
  );
}

const estilos = StyleSheet.create({
  ocuparTudo: { flex: 1 },
  conteudo: { padding: espaco.xl, gap: espaco.l },
  cartao: {
    gap: espaco.m,
    padding: espaco.l,
    borderRadius: raio.xl,
    borderWidth: 1,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  erro: { ...texto.pequeno, color: cores.erro },
  sucesso: { ...texto.pequeno, color: cores.sucesso, fontFamily: fontes.semi },
  // minHeight 44: área de toque mínima (RNF06)
  ligacao: { flexDirection: 'row', alignItems: 'center', gap: espaco.s, minHeight: 44, alignSelf: 'flex-start' },
  ligacaoCentro: { alignSelf: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: espaco.s },
  ligacaoTexto: { ...texto.pequeno, color: cores.acento, fontFamily: fontes.semi },
});
