import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Icone } from '@/components/Icone';
import { cores, espaco, raio, texto } from '@/theme';

// Uma "folha" que sobe do fundo do ecrã por cima do resto, para uma escolha rápida sem mudar de ecrã
// (por exemplo, o efeito de abanar ou o lembrete, na Conta). Toca-se fora dela, no ×, ou no "voltar" do Android para fechar.
//
// Propriedades: visivel, titulo, aoFechar, children (o conteúdo).
export function FolhaDeBaixo({ visivel, titulo, aoFechar, children }) {
  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={aoFechar}>
      {/* o Modal é uma janela à parte: precisa do seu SafeAreaProvider (como a Bussola) */}
      {visivel ? (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <View style={estilos.fundo}>
            <Pressable style={estilos.fora} onPress={aoFechar} accessibilityRole="button" accessibilityLabel="Fechar" />
            <SafeAreaView edges={['bottom']} style={estilos.folha}>
              <View style={estilos.cabecalho}>
                <Text style={[texto.subtitulo, estilos.ocuparTudo]} accessibilityRole="header">
                  {titulo}
                </Text>
                <Pressable onPress={aoFechar} accessibilityRole="button" accessibilityLabel={`Fechar ${titulo}`} style={estilos.fechar}>
                  <Icone name="close" size={22} color={cores.texto} />
                </Pressable>
              </View>
              {children}
            </SafeAreaView>
          </View>
        </SafeAreaProvider>
      ) : null}
    </Modal>
  );
}

const estilos = StyleSheet.create({
  fundo: { flex: 1, justifyContent: 'flex-end', backgroundColor: cores.veu },
  fora: { flex: 1 },
  ocuparTudo: { flex: 1 },
  folha: {
    gap: espaco.m,
    paddingHorizontal: espaco.xl,
    paddingTop: espaco.m,
    paddingBottom: espaco.xl,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    borderWidth: 1,
    borderColor: cores.linha,
    backgroundColor: cores.fundo,
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center' },
  // 44 x 44: área de toque mínima (RNF06)
  fechar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
