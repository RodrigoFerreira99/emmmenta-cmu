import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { usePreferencias } from '@/lib/preferencias';
import { EFEITOS_DO_ABANAR } from '@/lib/queda';
import { vibrarLeve } from '@/lib/vibrar';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// "Ao abanar o telemóvel" (separador Conta): o cliente escolhe o que acontece no Início quando abana o telemóvel para
// a app escolher o almoço. Fica guardado só neste telemóvel (src/lib/preferencias.js).
// Com "simples" (dentro de uma FolhaDeBaixo, que já tem título) aparece sem o cartão e sem o título.
export function EfeitoDoAbanar({ simples = false }) {
  const { preferencias, mudarPreferencia } = usePreferencias();
  const [erro, setErro] = useState(null);
  const escolhido = EFEITOS_DO_ABANAR.find((efeito) => efeito.valor === preferencias.efeitoDoAbanar);

  async function escolher(valor) {
    setErro(null);
    vibrarLeve();
    try {
      await mudarPreferencia('efeitoDoAbanar', valor);
    } catch (falha) {
      setErro(falha.message);
    }
  }

  return (
    <View style={simples ? estilos.grupo : estilos.cartao}>
      {simples ? null : (
        <Text style={estilos.titulo} accessibilityRole="header">
          Quando abanas o telemóvel
        </Text>
      )}
      <Text style={texto.pequeno}>No Início, abana o telemóvel e a app escolhe o almoço por ti. {escolhido?.descricao}</Text>
      <View style={estilos.chips} accessibilityRole="radiogroup">
        {EFEITOS_DO_ABANAR.map((efeito) => (
          <Chip key={efeito.valor} titulo={efeito.nome} ativo={preferencias.efeitoDoAbanar === efeito.valor} onPress={() => escolher(efeito.valor)} />
        ))}
      </View>
      {erro ? (
        <Text style={estilos.erro} accessibilityRole="alert">
          {erro}
        </Text>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  grupo: { gap: espaco.m },
  cartao: { gap: espaco.m, padding: espaco.l, borderRadius: raio.xl, borderWidth: 1, borderColor: cores.linha, backgroundColor: cores.superficie },
  titulo: { ...texto.corpo, fontFamily: fontes.semi },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.s },
  erro: { ...texto.pequeno, color: cores.erro },
});
