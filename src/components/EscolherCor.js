import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Circle, Defs, RadialGradient, Stop, Svg } from 'react-native-svg';

import { CapaQuente } from '@/components/CapaQuente';
import { corDoRestaurante } from '@/lib/cores';
import { cores, CORES_DOS_RESTAURANTES, espaco, fontes, raio, texto } from '@/theme';

// "A cor da tua página" (ideia 7), no Perfil do restaurante: o dono escolhe a cor com que os clientes veem a
// página do restaurante (o foco de luz da capa, os ícones, os preços). Mostra logo como fica.
//
// Propriedades: cor (a escolhida, ou null = a cor normal da app), aoEscolher(cor), nome (do restaurante, para a pré-visualização).
const OPCOES = [null, ...Object.keys(CORES_DOS_RESTAURANTES)];

export function EscolherCor({ cor, aoEscolher, nome }) {
  return (
    <View style={estilos.grupo}>
      <Text style={texto.etiqueta}>A cor da tua página</Text>
      <View style={estilos.opcoes} accessibilityRole="radiogroup">
        {OPCOES.map((opcao) => {
          const { nome: nomeDaCor, paleta } = corDoRestaurante(opcao);
          const escolhida = opcao === cor;
          return (
            <Pressable
              key={opcao ?? 'calor'}
              onPress={() => aoEscolher(opcao)}
              accessibilityRole="radio"
              accessibilityState={{ selected: escolhida }}
              accessibilityLabel={`Cor ${nomeDaCor}`}
              style={estilos.opcao}
            >
              <View style={[estilos.anel, escolhida && estilos.anelEscolhido]}>
                <Svg width={36} height={36}>
                  <Defs>
                    <RadialGradient id={`amostra-${opcao ?? 'calor'}`} cx="50%" cy="50%" r="50%">
                      <Stop offset="0" stopColor={paleta[0]} />
                      <Stop offset="0.55" stopColor={paleta[1]} />
                      <Stop offset="1" stopColor={paleta[2]} />
                    </RadialGradient>
                  </Defs>
                  <Circle cx={18} cy={18} r={18} fill={`url(#amostra-${opcao ?? 'calor'})`} />
                </Svg>
              </View>
              <Text style={[estilos.nome, escolhida && estilos.nomeEscolhido]}>{nomeDaCor}</Text>
            </Pressable>
          );
        })}
      </View>
      {/* assim fica a capa da página para quem ainda não tem fotografia */}
      <View style={estilos.previsao} accessible accessibilityLabel={`Pré-visualização da página com a cor ${corDoRestaurante(cor).nome}`}>
        <CapaQuente prato={{ nome: nome || 'O teu prato do dia', categoria: 'carne' }} cor={cor} altura={140} />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  grupo: { gap: espaco.s },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.s },
  // 48 de largura e mais de 44 de altura: área de toque confortável (RNF06)
  opcao: { alignItems: 'center', gap: 2, width: 52, minHeight: 64 },
  anel: { padding: 3, borderRadius: raio.pilula, borderWidth: 2, borderColor: 'transparent' },
  anelEscolhido: { borderColor: cores.texto },
  nome: { fontFamily: fontes.normal, fontSize: 11, color: cores.textoSecundario },
  nomeEscolhido: { fontFamily: fontes.semi, color: cores.texto },
  previsao: { borderRadius: raio.xl, borderWidth: 1, borderColor: cores.linha, backgroundColor: cores.fundo, overflow: 'hidden' },
});
