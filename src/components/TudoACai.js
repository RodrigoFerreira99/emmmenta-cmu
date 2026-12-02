import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Modal, StyleSheet, View } from 'react-native';
import { Circle, Defs, RadialGradient, Stop, Svg } from 'react-native-svg';

import { corDoCalor } from '@/lib/cores';
import { criarQueda, EFEITO_POR_OMISSAO } from '@/lib/queda';
import { vibrarSucesso } from '@/lib/vibrar';

// O "abanar" do design térmico, em três tempos:
//  1. o ecrã mexe-se com física a sério (src/lib/queda.js), com o efeito que o cliente escolheu na Conta:
//     tudo a cair, explosão, gravidade zero, ou chuva de pratos (os pratos de hoje caem do céu);
//  2. passado pouco mais de um segundo, o prato que calhou "aquece" até o calor encher o ecrã;
//  3. abre-se a página do restaurante ("Hoje almoças aqui") e as peças voltam ao sítio, escondidas por trás.
// Com "reduzir movimento" ligado no telemóvel não há física nem calor: abre logo o restaurante.
//
// Uso no ecrã:
//   const { registar, cair, camada } = useTudoACair();
//   <PecaQueCai id="titulo" registar={registar}>…</PecaQueCai>      (cada peça que se pode mexer)
//   cair({ idEscolhido, aoAcabar, efeito, chuva });                (ao abanar; chuva = { imagens, escolhida })
//   {camada}                                                       (a chuva e o calor, por cima de tudo)

const ESPERA_ATE_AO_CALOR_MS = { cair: 1200, explosao: 1100, 'gravidade-zero': 1500, chuva: 1900 };
const DURACAO_DO_CALOR_MS = 700;
const ALTURA_DA_BARRA_DE_BAIXO = 90; // o chão fica por cima da barra dos separadores
const TAMANHO_DO_PINGO = 88; // cada prato da chuva, em pontos

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

// Mede onde está uma peça no ecrã. Devolve null se não der (por exemplo, nos testes, onde não há ecrã)
// ou se a resposta não chegar a tempo: nesse caso a peça simplesmente não se mexe.
function medir(vista) {
  return new Promise((resolver) => {
    const elemento = vista.current;
    if (!elemento || typeof elemento.measureInWindow !== 'function') return resolver(null);
    const desistir = setTimeout(() => resolver(null), 300);
    elemento.measureInWindow((x, y, largura, altura) => {
      clearTimeout(desistir);
      resolver(largura > 0 && altura > 0 ? { x, y, largura, altura } : null);
    });
  });
}

export function PecaQueCai({ id, registar, style, children }) {
  const vista = useRef(null);
  const [posicao] = useState(() => new Animated.ValueXY());
  const [rotacao] = useState(() => new Animated.Value(0));
  useEffect(() => registar?.(id, { vista, posicao, rotacao }), [id, registar, posicao, rotacao]);
  const rodar = rotacao.interpolate({ inputRange: [-20, 20], outputRange: ['-20rad', '20rad'] });
  return (
    <Animated.View
      ref={vista}
      collapsable={false}
      style={[style, { transform: [{ translateX: posicao.x }, { translateY: posicao.y }, { rotate: rodar }] }]}
    >
      {children}
    </Animated.View>
  );
}

export function useTudoACair() {
  const pecas = useRef(new Map());
  const [calor, setCalor] = useState(null); // { x, y }: de onde nasce o calor (o prato escolhido)
  const [chuva, setChuva] = useState(null); // os pratos que estão a cair do céu: [{ fonte, posicao, rotacao }]

  const registar = useCallback((id, peca) => {
    pecas.current.set(id, peca);
    return () => pecas.current.delete(id);
  }, []);

  const cair = useCallback(async ({ idEscolhido, aoAcabar, efeito = EFEITO_POR_OMISSAO, chuva: pedidoDeChuva = null }) => {
    const reduzir = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    if (reduzir) {
      aoAcabar();
      return;
    }
    const { width: largura, height: altura } = Dimensions.get('window');
    const chao = altura - ALTURA_DA_BARRA_DE_BAIXO;
    const comChuva = efeito === 'chuva' && pedidoDeChuva?.imagens?.length > 0;
    const tipo = efeito === 'chuva' && !comChuva ? EFEITO_POR_OMISSAO : efeito; // chuva sem pratos: cai como sempre

    // só se mexem as peças que se veem inteiras acima do chão (as outras ficam onde estão, tapadas pelo calor);
    // na chuva o ecrã fica parado
    const medidas =
      tipo === 'chuva' ? [] : await Promise.all([...pecas.current.entries()].map(async ([id, peca]) => ({ id, peca, medida: await medir(peca.vista) })));
    const soltas = medidas.filter(({ medida }) => medida && medida.y + medida.altura > 0 && medida.y + medida.altura <= chao);
    const imagens = comChuva ? pedidoDeChuva.imagens : [];
    const queda = criarQueda({
      pecas: soltas.map(({ medida }) => medida),
      largura,
      chao,
      efeito: tipo,
      chuva: imagens.map(() => TAMANHO_DO_PINGO),
    });
    const pingos = imagens.map((fonte) => ({ fonte, posicao: new Animated.ValueXY({ x: -999, y: -999 }), rotacao: new Animated.Value(0) }));
    if (pingos.length > 0) setChuva(pingos);

    let estado = soltas.map(() => ({ dx: 0, dy: 0, angulo: 0 }));
    let ativa = true;
    let anterior = Date.now();
    const passo = () => {
      if (!ativa) return;
      const agora = Date.now();
      estado = queda.avancar(agora - anterior);
      anterior = agora;
      estado.forEach(({ dx, dy, angulo }, i) => {
        soltas[i].peca.posicao.setValue({ x: dx, y: dy });
        soltas[i].peca.rotacao.setValue(angulo);
      });
      queda.chuvaAgora().forEach(({ x, y, angulo }, i) => {
        pingos[i].posicao.setValue({ x: x - TAMANHO_DO_PINGO / 2, y: y - TAMANHO_DO_PINGO / 2 });
        pingos[i].rotacao.setValue(angulo);
      });
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);

    // 2. o calor nasce do prato escolhido (onde ele estiver agora, a meio do movimento)
    await esperar(ESPERA_ATE_AO_CALOR_MS[tipo] ?? ESPERA_ATE_AO_CALOR_MS.cair);
    let origem = { x: largura / 2, y: altura / 2 };
    if (pingos.length > 0) {
      const pingo = queda.chuvaAgora()[Math.min(pedidoDeChuva.escolhida ?? 0, pingos.length - 1)];
      if (pingo && pingo.y > 0) origem = { x: pingo.x, y: Math.min(pingo.y, chao) };
    } else {
      const i = soltas.findIndex((s) => s.id === idEscolhido);
      if (i >= 0) {
        origem = { x: soltas[i].medida.x + soltas[i].medida.largura / 2 + estado[i].dx, y: soltas[i].medida.y + soltas[i].medida.altura / 2 + estado[i].dy };
      }
    }
    vibrarSucesso();
    setCalor(origem);

    // 3. com o ecrã cheio de calor, abre o restaurante e arruma as peças por trás
    await esperar(DURACAO_DO_CALOR_MS + 50);
    aoAcabar();
    await esperar(250);
    ativa = false;
    queda.parar();
    pecas.current.forEach(({ posicao, rotacao }) => {
      posicao.setValue({ x: 0, y: 0 });
      rotacao.setValue(0);
    });
    setChuva(null);
    setCalor(null);
  }, []);

  return { registar, cair, camada: <CamadaDoAbanar chuva={chuva} origem={calor} /> };
}

// Por cima de tudo (numa janela à parte): os pratos da chuva e o calor que enche o ecrã.
function CamadaDoAbanar({ chuva, origem }) {
  if (!chuva && !origem) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => {}}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityLabel="A escolher o teu almoço">
        {(chuva ?? []).map((pingo, i) => (
          <Animated.Image
            key={i}
            source={pingo.fonte}
            resizeMode="contain"
            style={[
              estilos.pingo,
              {
                transform: [
                  { translateX: pingo.posicao.x },
                  { translateY: pingo.posicao.y },
                  { rotate: pingo.rotacao.interpolate({ inputRange: [-20, 20], outputRange: ['-20rad', '20rad'] }) },
                ],
              },
            ]}
          />
        ))}
        <FlorDeCalor origem={origem} />
      </View>
    </Modal>
  );
}

const CirculoAnimado = Animated.createAnimatedComponent(Circle);

// O calor que enche o ecrã: um círculo com as cores da câmara térmica (branco no centro, depois
// amarelo, laranja, vermelho, magenta e roxo na ponta), a crescer a partir do prato escolhido.
function FlorDeCalor({ origem }) {
  const [crescer] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!origem) return;
    crescer.setValue(0);
    Animated.timing(crescer, { toValue: 1, duration: DURACAO_DO_CALOR_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [origem, crescer]);

  if (!origem) return null;
  const { width: largura, height: altura } = Dimensions.get('window');
  const maximo = Math.hypot(Math.max(origem.x, largura - origem.x), Math.max(origem.y, altura - origem.y)) / 0.78;
  const raio = crescer.interpolate({ inputRange: [0, 1], outputRange: [1, maximo] });
  const paragens = [
    [0, 1],
    [0.22, 0.9],
    [0.4, 0.78],
    [0.56, 0.64],
    [0.7, 0.5],
    [0.84, 0.34],
    [0.95, 0.16],
  ];
  return (
    <Svg width={largura} height={altura} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="calor-que-enche" cx="50%" cy="50%" r="50%">
          {paragens.map(([onde, temperatura]) => (
            <Stop key={onde} offset={onde} stopColor={corDoCalor(temperatura)} />
          ))}
          <Stop offset={1} stopColor={corDoCalor(0.16)} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <CirculoAnimado cx={origem.x} cy={origem.y} r={raio} fill="url(#calor-que-enche)" />
    </Svg>
  );
}

const estilos = StyleSheet.create({
  pingo: { position: 'absolute', left: 0, top: 0, width: TAMANHO_DO_PINGO, height: TAMANHO_DO_PINGO },
});
