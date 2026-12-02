import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Icone } from '@/components/Icone';
import { ImagemDoPrato } from '@/components/ImagemDoPrato';
import { Botao } from '@/components/ui';
import { corDoCalor } from '@/lib/cores';
import { escolherVencedor, maisDesejados, nivelDoProvador, nomeDaRonda, prepararTorneio, pratosDoTorneio } from '@/lib/duelo';
import { contarTorneio } from '@/lib/preferencias';
import { vibrarLeve, vibrarSucesso } from '@/lib/vibrar';
import { buscarVitorias, registarDuelo } from '@/services/duelos';
import { formatarDistancia, formatarPreco } from '@/services/pratos';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// Duelo de pratos (ideia 23): um torneio entre os pratos de hoje perto do estudante (as contas estão em
// src/lib/duelo.js). Em cada jogo, dois pratos frente a frente: toca-se no que apetece mais. No fim aparece o
// campeão (o almoço de hoje), o ranking "Os mais desejados hoje" (com as escolhas de todos os estudantes) e o
// nível do estudante, que sobe com os torneios que acaba.
//
// Propriedades: visivel, aoFechar, pratos (os da lista do Início), aoAbrir(prato) (abre o restaurante do prato).
export function DueloDePratos({ visivel, aoFechar, pratos, aoAbrir }) {
  return (
    <Modal visible={visivel} animationType="slide" onRequestClose={aoFechar}>
      {/* o Modal é uma janela à parte: precisa do seu SafeAreaProvider (como a Bussola) */}
      {visivel ? (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <Torneio pratos={pratos} aoFechar={aoFechar} aoAbrir={aoAbrir} />
        </SafeAreaProvider>
      ) : null}
    </Modal>
  );
}

function Torneio({ pratos, aoFechar, aoAbrir }) {
  const [inicio, setInicio] = useState(() => prepararTorneio(pratos));
  const [estado, setEstado] = useState(inicio);
  const [fim, setFim] = useState(null); // { torneios, ranking } depois da final
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  // depois da final: conta o torneio (nível) e pede as vitórias de hoje dos pratos que jogaram
  const campeao = estado?.campeao ?? null;
  useEffect(() => {
    if (!campeao) return;
    vibrarSucesso();
    AccessibilityInfo.announceForAccessibility(`O teu campeão de hoje: ${campeao.prato}, no ${campeao.restaurante}`);
    const jogaram = pratosDoTorneio(inicio);
    Promise.all([contarTorneio(), buscarVitorias(jogaram.map((prato) => prato.prato_id)).catch(() => new Map())]).then(([torneios, vitorias]) => {
      if (montado.current) setFim({ torneios, ranking: maisDesejados(jogaram, vitorias) });
    });
  }, [campeao, inicio]);

  function escolher(vencedor) {
    vibrarLeve();
    const { estado: seguinte, perdedor } = escolherVencedor(estado, vencedor);
    // conta para o ranking de todos (se falhar, o jogo continua igual)
    registarDuelo(vencedor.prato_id, perdedor.prato_id).catch(() => {});
    setEstado(seguinte);
  }

  function jogarOutraVez() {
    const novo = prepararTorneio(pratos);
    setInicio(novo);
    setEstado(novo);
    setFim(null);
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={estilos.ecra}>
      <View style={estilos.cabecalho}>
        <Icone name="duelo" size={22} color={cores.acento} />
        <Text style={[texto.subtitulo, estilos.ocuparTudo]} accessibilityRole="header">
          Duelo de pratos
        </Text>
        <Pressable onPress={aoFechar} accessibilityRole="button" accessibilityLabel="Fechar o duelo" style={estilos.fechar}>
          <Icone name="close" size={22} color={cores.texto} />
        </Pressable>
      </View>

      {!estado ? (
        <View style={estilos.centro}>
          <Text style={[texto.corpo, estilos.textoCentro]}>Para um duelo são precisos pelo menos dois pratos disponíveis perto de ti.</Text>
          <Botao titulo="Fechar" onPress={aoFechar} />
        </View>
      ) : campeao ? (
        <Campeao campeao={campeao} fim={fim} aoAbrir={aoAbrir} aoJogar={jogarOutraVez} />
      ) : (
        <Jogo estado={estado} aoEscolher={escolher} />
      )}
    </SafeAreaView>
  );
}

// Um jogo: dois pratos, um por cima do outro, com "VS" no meio.
function Jogo({ estado, aoEscolher }) {
  const [a, b] = estado.ronda[estado.jogo];
  const jogos = estado.ronda.length;
  return (
    <View style={estilos.jogo}>
      <Text style={estilos.ronda}>
        {nomeDaRonda(jogos).toUpperCase()}
        {jogos > 1 ? ` · JOGO ${estado.jogo + 1} DE ${jogos}` : ''}
      </Text>
      <Text style={texto.pequeno}>Qual te apetece mais?</Text>
      <CartaoDoDuelo key={a.prato_id} prato={a} aoEscolher={aoEscolher} />
      <View style={estilos.versus}>
        <View style={estilos.linhaDoVersus} />
        <Text style={estilos.versusTexto}>VS</Text>
        <View style={estilos.linhaDoVersus} />
      </View>
      <CartaoDoDuelo key={b.prato_id} prato={b} aoEscolher={aoEscolher} />
    </View>
  );
}

function CartaoDoDuelo({ prato, aoEscolher }) {
  // cada cartão entra a deslizar (o jogo seguinte nota-se)
  const [entrada] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(entrada, { toValue: 1, friction: 7, tension: 60, useNativeDriver: true }).start();
  }, [entrada]);
  const escala = entrada.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  return (
    <Animated.View style={[estilos.ocuparTudo, { opacity: entrada, transform: [{ scale: escala }] }]}>
      <Pressable
        onPress={() => aoEscolher(prato)}
        accessibilityRole="button"
        accessibilityLabel={`Escolher ${prato.prato}, do ${prato.restaurante}, a ${formatarDistancia(prato.distancia_km)}, ${formatarPreco(prato.preco)}`}
        style={({ pressed }) => [estilos.cartao, pressed && estilos.premido]}
      >
        <ImagemDoPrato prato={{ nome: prato.prato, categoria: prato.categoria, foto_url: prato.foto_url, distancia_km: prato.distancia_km }} tamanho={112} />
        <View style={estilos.ocuparTudo}>
          <Text style={estilos.nome} numberOfLines={3}>
            {prato.prato}
          </Text>
          <Text style={texto.pequeno} numberOfLines={1}>
            {prato.restaurante} · {formatarDistancia(prato.distancia_km)}
          </Text>
          <Text style={estilos.preco}>{formatarPreco(prato.preco)}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

// O fim: o campeão, o ranking de todos os estudantes e o nível de quem jogou.
function Campeao({ campeao, fim, aoAbrir, aoJogar }) {
  const nivel = fim ? nivelDoProvador(fim.torneios) : null;
  return (
    <ScrollView contentContainerStyle={estilos.fim}>
      <Text style={estilos.ronda}>O TEU CAMPEÃO DE HOJE</Text>
      <View style={estilos.trofeu}>
        <ImagemDoPrato prato={{ nome: campeao.prato, categoria: campeao.categoria, foto_url: campeao.foto_url, distancia_km: 0 }} tamanho={150} />
      </View>
      <Text style={[texto.titulo, estilos.textoCentro]}>{campeao.prato}</Text>
      <Text style={[texto.pequeno, estilos.textoCentro]}>
        {campeao.restaurante} · {formatarDistancia(campeao.distancia_km)} · {formatarPreco(campeao.preco)}
      </Text>
      <Botao titulo="Ver o menu do restaurante" icone="restaurant-outline" onPress={() => aoAbrir(campeao)} />
      <Botao tipo="secundario" titulo="Jogar outra vez" icone="repeat-outline" onPress={aoJogar} />

      {nivel ? (
        <View style={estilos.caixa} accessible>
          <View style={estilos.linha}>
            <Icone name="trophy-outline" size={20} color={cores.acento} />
            <Text style={estilos.nivel}>{nivel.nome}</Text>
          </View>
          <Text style={texto.pequeno}>
            {fim.torneios === 1 ? 'Acabaste o teu primeiro torneio.' : `Já acabaste ${fim.torneios} torneios.`}
            {nivel.seguinte ? ` Mais ${nivel.faltam} para chegares a ${nivel.seguinte}.` : ' Chegaste ao nível mais alto.'}
          </Text>
        </View>
      ) : null}

      {fim?.ranking.length ? (
        <View style={estilos.caixa}>
          <Text style={texto.rotulo}>OS MAIS DESEJADOS HOJE (TODOS OS ESTUDANTES)</Text>
          {fim.ranking.map((linha, i) => (
            <View key={linha.prato.prato_id} style={estilos.linha} accessible accessibilityLabel={`${i + 1}.º ${linha.prato.prato}, ganhou ${linha.vitorias} de ${linha.duelos} duelos hoje`}>
              <Text style={[estilos.lugar, { color: corDoCalor(0.9 - i * 0.14) }]}>{i + 1}</Text>
              <View style={estilos.ocuparTudo}>
                <Text style={estilos.nomePequeno} numberOfLines={1}>
                  {linha.prato.prato}
                </Text>
                <Text style={texto.pequeno}>
                  ganhou {linha.vitorias} de {linha.duelos} {linha.duelos === 1 ? 'duelo' : 'duelos'} hoje
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  ocuparTudo: { flex: 1 },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.s, paddingHorizontal: espaco.xl, paddingVertical: espaco.s },
  // 44 x 44: área de toque mínima (RNF06)
  fechar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  centro: { flex: 1, justifyContent: 'center', padding: espaco.xl, gap: espaco.l },
  textoCentro: { textAlign: 'center' },
  jogo: { flex: 1, paddingHorizontal: espaco.xl, paddingBottom: espaco.xl, gap: espaco.s },
  ronda: { ...texto.rotulo, color: cores.acentoTexto, textAlign: 'center' },
  cartao: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.l,
    padding: espaco.l,
    borderRadius: raio.xl,
    borderWidth: 1.5,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  premido: { borderColor: cores.acento, backgroundColor: cores.acentoSuave },
  nome: { fontFamily: fontes.negrito, fontSize: 20, color: cores.texto },
  preco: { fontFamily: fontes.monoForte, fontSize: 16, color: cores.acento, marginTop: espaco.xs },
  versus: { flexDirection: 'row', alignItems: 'center', gap: espaco.m },
  linhaDoVersus: { flex: 1, height: 1, backgroundColor: cores.linha },
  versusTexto: { fontFamily: fontes.grossa, fontSize: 22, color: cores.acento, letterSpacing: 1 },
  fim: { padding: espaco.xl, gap: espaco.l },
  trofeu: { alignSelf: 'center' },
  caixa: { gap: espaco.s, padding: espaco.l, borderRadius: raio.xl, borderWidth: 1, borderColor: cores.linha, backgroundColor: cores.superficie },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.m },
  nivel: { fontFamily: fontes.negrito, fontSize: 17, color: cores.texto },
  lugar: { fontFamily: fontes.grossa, fontSize: 26, width: 24, textAlign: 'center' },
  nomePequeno: { fontFamily: fontes.semi, fontSize: 15, color: cores.texto },
});
