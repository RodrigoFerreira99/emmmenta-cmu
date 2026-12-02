import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icone } from '@/components/Icone';
import { vibrarLeve } from '@/lib/vibrar';
import { cores, espaco, fontes, raio } from '@/theme';

// Botão do microfone (ideias 26 e 40): toca para começar a falar e outra vez para acabar (pára sozinho ao fim de
// "maximoSegundos"). A gravação é feita pelo expo-audio (incluído no Expo Go) e só começa depois de o cliente
// tocar, com a permissão do microfone. Depois chama aoGravar(uri) e mostra "A perceber…" enquanto o ecrã trabalha.
//
// Propriedades:
//   aoGravar(uri)   função async que recebe o ficheiro da gravação (o ecrã envia-o e mostra o resultado)
//   titulo          texto do botão parado, por exemplo "Falar"
//   maximoSegundos  quanto pode durar (30 por omissão)
//   aoErro(texto)   mostra uma mensagem (sem permissão, gravação falhou…)
export function BotaoDeFalar({ aoGravar, titulo = 'Falar', maximoSegundos = 30, aoErro }) {
  const gravador = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const { isRecording: aGravar, durationMillis } = useAudioRecorderState(gravador, 250);
  const [aPerceber, setAPerceber] = useState(false);
  const montado = useRef(true);
  const limite = useRef(null); // o temporizador que pára a gravação ao fim de maximoSegundos
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      clearTimeout(limite.current);
    };
  }, []);

  async function comecar() {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        aoErro?.('Sem a permissão do microfone não te consigo ouvir. Podes ligá-la nas definições do telemóvel, ou escrever.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await gravador.prepareToRecordAsync();
      gravador.record();
      vibrarLeve();
      // pára sozinho ao chegar ao máximo
      limite.current = setTimeout(() => acabar(), maximoSegundos * 1000);
    } catch (erro) {
      console.warn('Erro técnico (começar a gravar):', erro?.message ?? erro);
      aoErro?.('Não foi possível usar o microfone. Tenta outra vez, ou escreve.');
    }
  }

  async function acabar() {
    clearTimeout(limite.current);
    try {
      await gravador.stop();
      await setAudioModeAsync({ allowsRecording: false });
      vibrarLeve();
      if (!gravador.uri) throw new Error('gravação vazia');
      setAPerceber(true);
      await aoGravar(gravador.uri);
    } catch (erro) {
      console.warn('Erro técnico (acabar de gravar):', erro?.message ?? erro);
      aoErro?.('A gravação falhou. Tenta outra vez, ou escreve.');
    } finally {
      if (montado.current) setAPerceber(false);
    }
  }

  const segundos = Math.floor((durationMillis ?? 0) / 1000);

  if (aPerceber) {
    return (
      <View style={[estilos.botao, estilos.ocupado]} accessible accessibilityLabel="A perceber o que disseste" accessibilityState={{ busy: true }}>
        <ActivityIndicator color={cores.acento} />
        <Text style={estilos.texto}>A perceber…</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={aGravar ? acabar : comecar}
      accessibilityRole="button"
      accessibilityLabel={aGravar ? 'A ouvir. Tocar para acabar' : titulo}
      style={({ pressed }) => [estilos.botao, aGravar && estilos.aGravar, pressed && estilos.premido]}
    >
      <Icone name={aGravar ? 'stop-circle-outline' : 'mic-outline'} size={20} color={aGravar ? cores.textoInverso : cores.acento} />
      <Text style={[estilos.texto, aGravar && estilos.textoAGravar]}>
        {aGravar ? `A ouvir… 0:${String(segundos).padStart(2, '0')} · tocar para acabar` : titulo}
      </Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  // minHeight 48: área de toque confortável (RNF06)
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.s,
    minHeight: 48,
    paddingHorizontal: espaco.l,
    borderRadius: raio.l,
    borderWidth: 1.5,
    borderColor: cores.acento,
    backgroundColor: cores.acentoSuave,
  },
  aGravar: { backgroundColor: cores.acento },
  ocupado: { borderColor: cores.linha, backgroundColor: cores.superficie },
  premido: { opacity: 0.8 },
  texto: { fontFamily: fontes.semi, fontSize: 15, color: cores.texto },
  textoAGravar: { color: cores.textoInverso },
});
