import { CameraView } from 'expo-camera';
import { DeviceMotion } from 'expo-sensors';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/Chip';
import { Icone } from '@/components/Icone';
import { Botao } from '@/components/ui';
import { pedirAcessoACamara } from '@/lib/fotografias';
import { eFotoRecortada, imagemDoPrato } from '@/lib/imagensDosPratos';
import { desvioDoPrato, distanciaEntreDedos, inclinacaoDoPrato, novoTamanho } from '@/lib/mesa';
import { formatarPreco } from '@/services/pratos';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// "Ver o prato na tua mesa" (ideia 48), na página do restaurante: a câmara da app mostra a mesa e o prato aparece
// por cima, como se lá estivesse. Arrasta-se com um dedo, aumenta-se ou diminui-se com dois, e inclina-se com o
// telemóvel (as contas estão em src/lib/mesa.js). Em baixo escolhe-se outro prato do menu.
// Com "reduzir movimento" ligado, o prato não se inclina. A câmara só é usada com esta janela aberta.
//
// Propriedades: visivel, aoFechar, pratos (os do menu de hoje: { id, nome, categoria, preco, foto_url }), inicial (id).
export function PratoNaMesa({ visivel, aoFechar, pratos, inicial }) {
  return (
    <Modal visible={visivel} animationType="slide" onRequestClose={aoFechar} statusBarTranslucent>
      {/* o Modal é uma janela à parte: precisa do seu SafeAreaProvider (como a CameraNaApp) */}
      {visivel ? (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <Mesa pratos={pratos} inicial={inicial} aoFechar={aoFechar} />
        </SafeAreaProvider>
      ) : null}
    </Modal>
  );
}

const TAMANHO_INICIAL = 220;

function Mesa({ pratos, inicial, aoFechar }) {
  const [estado, setEstado] = useState('aVerificar'); // 'aVerificar' | 'pronta' | 'semPermissao'
  const [escolhidoId, setEscolhidoId] = useState(inicial ?? pratos?.[0]?.id ?? null);
  const [posicao, setPosicao] = useState({ x: 0, y: 0 }); // desvio do centro, arrastado com o dedo
  const [tamanho, setTamanho] = useState(TAMANHO_INICIAL);
  const [inclinacao, setInclinacao] = useState({ graus: 35, desvio: 0 });
  const prato = pratos?.find((p) => p.id === escolhidoId) ?? pratos?.[0] ?? null;

  // 1) a permissão da câmara (a mesma das fotografias)
  useEffect(() => {
    let ativo = true;
    pedirAcessoACamara()
      .then(() => ativo && setEstado('pronta'))
      .catch(() => ativo && setEstado('semPermissao'));
    return () => {
      ativo = false;
    };
  }, []);

  // 2) a inclinação do telemóvel (só com a câmara a funcionar e sem "reduzir movimento")
  useEffect(() => {
    if (estado !== 'pronta') return;
    let subscricao = null;
    let parado = false;
    Promise.all([AccessibilityInfo.isReduceMotionEnabled().catch(() => false), DeviceMotion.isAvailableAsync().catch(() => false)]).then(
      ([reduzir, existe]) => {
        if (parado || reduzir || !existe) return;
        DeviceMotion.setUpdateInterval(60);
        subscricao = DeviceMotion.addListener(({ rotation }) => {
          if (rotation) setInclinacao({ graus: inclinacaoDoPrato(rotation.beta), desvio: desvioDoPrato(rotation.gamma) });
        });
      }
    );
    return () => {
      parado = true;
      subscricao?.remove();
    };
  }, [estado]);

  // 3) os dedos: um arrasta, dois mudam o tamanho. "gesto" guarda onde estava o prato quando os dedos tocaram
  // (é criado uma vez e vai sendo atualizado pelo próprio gesto).
  const [gesto] = useState(() => ({ posicao: { x: 0, y: 0 }, tamanho: TAMANHO_INICIAL, inicio: { x: 0, y: 0 }, tamanhoNoInicio: TAMANHO_INICIAL, dedos: 0 }));
  const [dedos] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        gesto.inicio = gesto.posicao;
        gesto.tamanhoNoInicio = gesto.tamanho;
        gesto.dedos = 0;
      },
      onPanResponderMove: (evento, movimento) => {
        const toques = evento.nativeEvent.touches;
        if (toques.length >= 2) {
          const distancia = distanciaEntreDedos(toques);
          if (!gesto.dedos) {
            gesto.dedos = distancia;
            gesto.tamanhoNoInicio = gesto.tamanho;
          }
          gesto.tamanho = novoTamanho(gesto.tamanhoNoInicio, gesto.dedos, distancia);
          setTamanho(gesto.tamanho);
        } else if (!gesto.dedos) {
          gesto.posicao = { x: gesto.inicio.x + movimento.dx, y: gesto.inicio.y + movimento.dy };
          setPosicao(gesto.posicao);
        }
      },
    })
  );

  if (estado === 'semPermissao') {
    return (
      <SafeAreaView style={[estilos.ecra, estilos.centro]}>
        <Text style={[texto.corpo, estilos.textoCentro]}>Sem acesso à câmara não dá para ver o prato na tua mesa.</Text>
        <Botao titulo="Fechar" onPress={aoFechar} />
      </SafeAreaView>
    );
  }

  const fonte = prato ? (eFotoRecortada(prato.foto_url) ? { uri: prato.foto_url } : imagemDoPrato(prato)) : null;
  return (
    <View style={estilos.ecra}>
      {estado === 'pronta' ? <CameraView style={StyleSheet.absoluteFill} facing="back" /> : null}

      {/* o prato, com a sombra por baixo, onde o dedo o deixar */}
      {fonte ? (
        <View style={StyleSheet.absoluteFill} {...dedos.panHandlers} accessible accessibilityLabel={`${prato.nome} pousado na tua mesa. Arrasta para mudar de sítio`}>
          <View
            style={[
              estilos.sitioDoPrato,
              { transform: [{ translateX: posicao.x + inclinacao.desvio }, { translateY: posicao.y }] },
            ]}
            pointerEvents="none"
          >
            <View style={[estilos.sombra, { width: tamanho * 0.8, height: tamanho * 0.22, marginTop: tamanho * 0.62 }]} />
            <Image
              testID="prato-na-mesa"
              source={fonte}
              resizeMode="contain"
              style={{
                width: tamanho,
                height: tamanho,
                transform: [{ perspective: 800 }, { rotateX: `${inclinacao.graus}deg` }],
              }}
            />
          </View>
        </View>
      ) : null}

      <SafeAreaView edges={['top']} style={estilos.topo} pointerEvents="box-none">
        <View style={estilos.dica}>
          <Text style={estilos.dicaTexto}>Aponta para a mesa. Arrasta o prato com um dedo e muda o tamanho com dois.</Text>
        </View>
        <Pressable onPress={aoFechar} accessibilityRole="button" accessibilityLabel="Fechar" style={estilos.fechar}>
          <Icone name="close" size={24} color={cores.textoSobreImagem} />
        </Pressable>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={estilos.fundo} pointerEvents="box-none">
        {prato ? (
          <Text style={estilos.nome}>
            {prato.nome} · {formatarPreco(prato.preco)}
          </Text>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.chips} accessibilityRole="radiogroup">
          {(pratos ?? []).map((p) => (
            <Chip key={p.id} titulo={p.nome} ativo={p.id === prato?.id} onPress={() => setEscolhidoId(p.id)} />
          ))}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.sombra },
  centro: { justifyContent: 'center', padding: espaco.xl, gap: espaco.l, backgroundColor: cores.fundo },
  textoCentro: { textAlign: 'center' },
  sitioDoPrato: { position: 'absolute', left: 0, right: 0, top: '30%', alignItems: 'center' },
  sombra: { position: 'absolute', borderRadius: raio.pilula, backgroundColor: cores.sombra, opacity: 0.35 },
  topo: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', gap: espaco.s, padding: espaco.l },
  dica: { flex: 1, padding: espaco.m, borderRadius: raio.m, backgroundColor: cores.veu },
  dicaTexto: { fontFamily: fontes.media, fontSize: 13, color: cores.textoSobreImagem },
  // 48 x 48: área de toque confortável (RNF06)
  fechar: { width: 48, height: 48, borderRadius: raio.pilula, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.veu },
  fundo: { position: 'absolute', bottom: 0, left: 0, right: 0, gap: espaco.s, paddingHorizontal: espaco.l, paddingBottom: espaco.l, paddingTop: espaco.m, backgroundColor: cores.veu },
  nome: { fontFamily: fontes.negrito, fontSize: 17, color: cores.textoSobreImagem },
  chips: { gap: espaco.s, paddingVertical: 4 },
});
