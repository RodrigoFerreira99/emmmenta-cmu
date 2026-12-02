import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Defs, Ellipse, RadialGradient, Stop, Svg } from 'react-native-svg';

import { ImagemDoPrato } from '@/components/ImagemDoPrato';
import { corDoCalor } from '@/lib/cores';
import { aplicarGolpe, danoDoGolpe, nomeDaRonda, TEMPERATURA_INICIAL } from '@/lib/duelo';
import { vibrarLeve, vibrarSucesso } from '@/lib/vibrar';
import { formatarPreco } from '@/services/pratos';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// A luta de cada jogo do duelo de pratos: os dois pratos frente a frente numa arena quente. Tocar num prato faz
// esse prato atacar o outro: o outro abana e arrefece uns graus (as contas estão em src/lib/duelo.js). O primeiro a
// chegar a 0 graus "arrefeceu" e cai; o que ganhou passa à ronda seguinte. Assim, o prato de que o estudante gosta
// mais é o que ele faz atacar.
// Com "reduzir movimento" ligado não há luta: um toque chega e não há animações.
//
// Propriedades: estado (do torneio, src/lib/duelo.js), aoVencer(prato) — chamada depois de a luta acabar.
const ESPERA_DEPOIS_DA_LUTA_MS = 1100;

function criarAnimacoes() {
  return { investida: new Animated.Value(0), abanao: new Animated.Value(0), queda: new Animated.Value(0) };
}

export function LutaDePratos({ estado, aoVencer }) {
  const [a, b] = estado.ronda[estado.jogo];
  const jogos = estado.ronda.length;
  const [temperaturas, setTemperaturas] = useState({ a: TEMPERATURA_INICIAL, b: TEMPERATURA_INICIAL });
  const [vencedor, setVencedor] = useState(null); // 'a' | 'b'
  const [golpes, setGolpes] = useState([]); // os graus que saltam do prato atingido: { id, lado, dano, subir }
  const [reduzir, setReduzir] = useState(false);
  const [animacoes] = useState(() => ({ a: criarAnimacoes(), b: criarAnimacoes() }));

  const montado = useRef(true);
  const fim = useRef(null); // o temporizador que passa ao jogo seguinte
  useEffect(() => {
    montado.current = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((ligado) => montado.current && setReduzir(ligado))
      .catch(() => {});
    return () => {
      montado.current = false;
      clearTimeout(fim.current);
    };
  }, []);

  function atacar(lado) {
    if (vencedor) return; // a luta já acabou
    const alvo = lado === 'a' ? 'b' : 'a';
    const dano = reduzir ? TEMPERATURA_INICIAL : danoDoGolpe();
    const resultado = aplicarGolpe(temperaturas, lado, dano);
    setTemperaturas(resultado.temperaturas);
    vibrarLeve();

    if (!reduzir) {
      // o atacante salta para o outro e volta; o atingido abana
      const { investida } = animacoes[lado];
      const { abanao } = animacoes[alvo];
      Animated.sequence([
        Animated.timing(investida, { toValue: 1, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(investida, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start();
      Animated.sequence(
        [1, -1, 0.6, -0.4, 0].map((toValue) => Animated.timing(abanao, { toValue, duration: 45, useNativeDriver: true }))
      ).start();
      // os graus perdidos sobem e desaparecem
      const subir = new Animated.Value(0);
      const id = `${Date.now()}-${Math.random()}`;
      setGolpes((atuais) => [...atuais, { id, lado: alvo, dano, subir }]);
      Animated.timing(subir, { toValue: 1, duration: 700, useNativeDriver: true }).start(() => {
        if (montado.current) setGolpes((atuais) => atuais.filter((golpe) => golpe.id !== id));
      });
    }

    if (resultado.vencedor) {
      const ganhou = resultado.vencedor === 'a' ? a : b;
      const perdeu = resultado.vencedor === 'a' ? b : a;
      setVencedor(resultado.vencedor);
      vibrarSucesso();
      AccessibilityInfo.announceForAccessibility(`${perdeu.prato} arrefeceu. Ganhou ${ganhou.prato}`);
      if (!reduzir) Animated.timing(animacoes[alvo].queda, { toValue: 1, duration: 500, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
      fim.current = setTimeout(() => {
        if (montado.current) aoVencer(ganhou);
      }, reduzir ? 300 : ESPERA_DEPOIS_DA_LUTA_MS);
    }
  }

  return (
    <View style={estilos.arena}>
      <Text style={estilos.ronda}>
        {nomeDaRonda(jogos).toUpperCase()}
        {jogos > 1 ? ` · JOGO ${estado.jogo + 1} DE ${jogos}` : ''}
      </Text>
      <Text style={[texto.pequeno, estilos.centrado]}>Toca no teu prato para ele atacar. O que arrefecer primeiro perde.</Text>

      <View style={estilos.ringue}>
        {/* o chão da arena: um foco de calor por baixo dos dois pratos */}
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="chao-da-arena" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={corDoCalor(0.74)} stopOpacity={0.45} />
              <Stop offset="0.5" stopColor={corDoCalor(0.46)} stopOpacity={0.2} />
              <Stop offset="1" stopColor={corDoCalor(0.14)} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx="50%" cy="62%" rx="50%" ry="26%" fill="url(#chao-da-arena)" />
        </Svg>

        <Lutador
          prato={a}
          lado="a"
          temperatura={temperaturas.a}
          animacoes={animacoes.a}
          golpes={golpes.filter((golpe) => golpe.lado === 'a')}
          aoAtacar={() => atacar('a')}
          bloqueado={vencedor !== null}
        />
        <Text style={estilos.versus}>VS</Text>
        <Lutador
          prato={b}
          lado="b"
          temperatura={temperaturas.b}
          animacoes={animacoes.b}
          golpes={golpes.filter((golpe) => golpe.lado === 'b')}
          aoAtacar={() => atacar('b')}
          bloqueado={vencedor !== null}
        />
      </View>

      {vencedor ? (
        <View style={estilos.resultado} accessibilityLiveRegion="polite">
          <Text style={estilos.arrefeceu}>ARREFECEU!</Text>
          <Text style={[texto.corpo, estilos.centrado]}>Ganhou {(vencedor === 'a' ? a : b).prato}</Text>
        </View>
      ) : null}
    </View>
  );
}

// Um dos pratos da luta: o termómetro (a "vida"), o prato (toca-se para atacar) e o nome.
function Lutador({ prato, lado, temperatura, animacoes, golpes, aoAtacar, bloqueado }) {
  const { investida, abanao, queda } = animacoes;
  const paraOOutro = lado === 'a' ? 1 : -1; // o "a" está à esquerda e ataca para a direita
  const translateX = Animated.add(
    investida.interpolate({ inputRange: [0, 1], outputRange: [0, 40 * paraOOutro] }),
    abanao.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] })
  );
  const translateY = queda.interpolate({ inputRange: [0, 1], outputRange: [0, 70] });
  const rotate = queda.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${-85 * paraOOutro}deg`] });
  const opacity = queda.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] });

  return (
    <View style={estilos.lutador}>
      <Termometro temperatura={temperatura} />
      <Pressable
        onPress={aoAtacar}
        disabled={bloqueado}
        accessibilityRole="button"
        accessibilityLabel={`Atacar com ${prato.prato}. Está a ${temperatura} graus`}
        style={estilos.toque}
      >
        <Animated.View style={{ opacity, transform: [{ translateX }, { translateY }, { rotate }] }}>
          <ImagemDoPrato prato={{ nome: prato.prato, categoria: prato.categoria, foto_url: prato.foto_url, distancia_km: 0 }} tamanho={128} />
        </Animated.View>
        {golpes.map((golpe) => (
          <Animated.Text
            key={golpe.id}
            style={[
              estilos.golpe,
              {
                opacity: golpe.subir.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                transform: [{ translateY: golpe.subir.interpolate({ inputRange: [0, 1], outputRange: [0, -56] }) }],
              },
            ]}
          >
            -{golpe.dano}°
          </Animated.Text>
        ))}
      </Pressable>
      <Text style={estilos.nome} numberOfLines={2}>
        {prato.prato}
      </Text>
      <Text style={[texto.pequeno, estilos.centrado]} numberOfLines={1}>
        {prato.restaurante} · {formatarPreco(prato.preco)}
      </Text>
    </View>
  );
}

// A "vida" do prato é a temperatura: cheia é quente (amarelo), quase a acabar é fria (roxo).
function Termometro({ temperatura }) {
  const fracao = temperatura / TEMPERATURA_INICIAL;
  return (
    <View style={estilos.termometro} accessible={false}>
      <View style={estilos.barra}>
        <View style={[estilos.enchimento, { width: `${Math.max(0, fracao * 100)}%`, backgroundColor: corDoCalor(0.3 + 0.7 * fracao) }]} />
      </View>
      <Text style={estilos.graus}>{temperatura}°</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  arena: { flex: 1, paddingHorizontal: espaco.xl, paddingBottom: espaco.xl, gap: espaco.s },
  centrado: { textAlign: 'center' },
  ronda: { ...texto.rotulo, color: cores.acentoTexto, textAlign: 'center' },
  ringue: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  versus: { fontFamily: fontes.grossa, fontSize: 24, color: cores.acento, letterSpacing: 1 },
  lutador: { flex: 1, alignItems: 'center', gap: espaco.s },
  // o prato inteiro é a área de toque (muito mais do que os 44 px do RNF06)
  toque: { alignItems: 'center', justifyContent: 'center', minWidth: 132, minHeight: 132 },
  golpe: { position: 'absolute', top: 0, fontFamily: fontes.grossa, fontSize: 22, color: cores.acentoTexto },
  nome: { fontFamily: fontes.negrito, fontSize: 16, color: cores.texto, textAlign: 'center' },
  termometro: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  barra: { flex: 1, height: 10, borderRadius: raio.pilula, backgroundColor: cores.linha, overflow: 'hidden' },
  enchimento: { height: '100%', borderRadius: raio.pilula },
  graus: { fontFamily: fontes.monoForte, fontSize: 12, color: cores.texto, minWidth: 36, textAlign: 'right' },
  resultado: { alignItems: 'center', gap: espaco.xs },
  arrefeceu: {
    fontFamily: fontes.grossa,
    fontSize: 30,
    letterSpacing: 1,
    color: cores.texto,
    backgroundColor: corDoCalor(0.3),
    paddingHorizontal: espaco.l,
    borderRadius: raio.m,
    overflow: 'hidden',
  },
});
