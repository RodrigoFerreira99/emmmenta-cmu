import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Botao } from '@/components/ui';
import { PRIVACIDADE } from '@/lib/privacidade';
import { cores, espaco, texto } from '@/theme';

// RNF04 (RGPD) — janela "Como tratamos os teus dados". O texto está em src/lib/privacidade.js.
// Abre-se antes de criar a conta (src/app/login.js) e em "Conta e privacidade" (src/app/definicoes.js).
//
// Propriedades: visivel, aoFechar.
export function Privacidade({ visivel, aoFechar }) {
  return (
    <Modal visible={visivel} animationType="slide" onRequestClose={aoFechar}>
      {/* o Modal é uma janela à parte: precisa do seu SafeAreaProvider (como a Bussola) */}
      {visivel ? (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <SafeAreaView edges={['top', 'bottom']} style={estilos.ecra}>
            <ScrollView contentContainerStyle={estilos.conteudo}>
              <Text style={texto.titulo} accessibilityRole="header">
                Como tratamos os teus dados
              </Text>
              {PRIVACIDADE.map((seccao) => (
                <View key={seccao.titulo} style={estilos.grupo}>
                  <Text style={texto.subtitulo} accessibilityRole="header">
                    {seccao.titulo}
                  </Text>
                  {seccao.pontos.map((ponto) => (
                    <View key={ponto} style={estilos.ponto}>
                      <View style={estilos.marca} />
                      <Text style={[texto.corpo, estilos.ocuparTudo]}>{ponto}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </ScrollView>
            <View style={estilos.rodape}>
              <Botao titulo="Fechar" onPress={aoFechar} />
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      ) : null}
    </Modal>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  ocuparTudo: { flex: 1 },
  conteudo: { padding: espaco.xl, gap: espaco.xl },
  grupo: { gap: espaco.m },
  ponto: { flexDirection: 'row', gap: espaco.m },
  marca: { width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: cores.acento },
  rodape: { paddingHorizontal: espaco.xl, paddingVertical: espaco.m, borderTopWidth: 1, borderTopColor: cores.linha },
});
