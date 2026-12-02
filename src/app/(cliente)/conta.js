import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { EfeitoDoAbanar } from '@/components/EfeitoDoAbanar';
import { LinhasFantasma } from '@/components/Esqueleto';
import { FolhaDeBaixo } from '@/components/FolhaDeBaixo';
import { Icone } from '@/components/Icone';
import { LembreteDiario } from '@/components/LembreteDiario';
import { Ecra } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useAtualizar } from '@/lib/atualizar';
import { mesEAno } from '@/lib/datas';
import { useFavoritos } from '@/lib/favoritos';
import { horaParaTexto, lerLembrete } from '@/lib/lembretes';
import { usePreferencias } from '@/lib/preferencias';
import { EFEITOS_DO_ABANAR } from '@/lib/queda';
import { buscarMinhasIdas, resumoDasIdas } from '@/services/idas';
import { buscarRestaurantesPorIds } from '@/services/restaurantes';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// Conta do cliente, como um perfil (RF01): em cima quem és (a inicial, o nome, desde quando tens conta) e três
// números; depois os restaurantes favoritos, em cartões pequenos; no fim uma lista curta de opções, cada uma com o
// seu ecrã ou a sua "folha": o efeito de abanar, o lembrete do almoço, a conta e privacidade e terminar sessão.
//
// Os favoritos estão guardados no telemóvel (src/lib/favoritos.js): aqui só se vão buscar os nomes e se cada um já
// publicou o menu de hoje. Os almoços marcados vêm da tabela idas ("Vou almoçar aqui"; cada um só lê as suas).
export default function Conta() {
  const { sessao, perfil, sair } = useAuth();
  const { favoritos } = useFavoritos();
  const { preferencias } = usePreferencias();

  const ids = [...favoritos].sort().join(','); // os favoritos num texto, por exemplo "id1,id2"
  const [tentativa, setTentativa] = useState(0); // aumenta em "Tentar outra vez" e ao voltar à app
  // "pedido" identifica a leitura que queremos agora: muda com os favoritos e com "Tentar outra vez".
  // O resultado guarda o pedido que o produziu; se forem diferentes, a resposta ainda não chegou.
  const pedido = `${tentativa}|${ids}`;
  const [resultado, setResultado] = useState({ pedido: null, restaurantes: [], erro: null });
  const [numeros, setNumeros] = useState(null); // { almocos, restaurantes } dos últimos 30 dias
  const [lembrete, setLembrete] = useState(null); // { hora, minuto } ou null (desligado)
  const [folha, setFolha] = useState(null); // 'abanar' | 'lembrete' | null

  // Sempre que o separador fica à frente: os favoritos (o menu de hoje pode ter sido publicado entretanto),
  // os almoços marcados e o lembrete.
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      buscarRestaurantesPorIds(ids ? ids.split(',') : [])
        .then((restaurantes) => {
          if (ativo) setResultado({ pedido, restaurantes, erro: null });
        })
        .catch((erro) => {
          if (ativo) setResultado({ pedido, restaurantes: [], erro: erro.message });
        });
      buscarMinhasIdas()
        .then((idas) => ativo && setNumeros(resumoDasIdas(idas)))
        .catch(() => {}); // sem rede: os números ficam com um traço
      lerLembrete('almoco').then((agendado) => ativo && setLembrete(agendado));
      return () => {
        ativo = false;
      };
    }, [ids, pedido])
  );
  // ao voltar à app (ou num dia novo), os favoritos podem já ter menu, ou ter deixado de ter
  useAtualizar(() => setTentativa((n) => n + 1));

  const aCarregar = resultado.pedido !== pedido;
  const nome = perfil?.nome?.trim() || 'Sem nome';
  const efeito = EFEITOS_DO_ABANAR.find((opcao) => opcao.valor === preferencias.efeitoDoAbanar);

  function fecharFolha() {
    setFolha(null);
    lerLembrete('almoco').then(setLembrete); // o lembrete pode ter mudado na folha
  }

  return (
    <Ecra>
      <ScrollView contentContainerStyle={estilos.conteudo}>
        {/* quem és */}
        <View style={estilos.perfil}>
          <View style={estilos.avatar} accessible={false}>
            <Text style={estilos.inicial}>{nome.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={estilos.ocuparTudo}>
            <Text style={texto.titulo} numberOfLines={1} accessibilityRole="header">
              {nome}
            </Text>
            <Text style={texto.pequeno} numberOfLines={1}>
              {sessao?.user?.email}
            </Text>
            {sessao?.user?.created_at ? <Text style={estilos.desde}>Na Emmmenta desde {mesEAno(sessao.user.created_at)}</Text> : null}
          </View>
        </View>

        {/* três números */}
        <View style={estilos.numeros}>
          <Numero valor={numeros?.almocos} rotulo="almoços marcados" />
          <Numero valor={numeros?.restaurantes} rotulo="restaurantes" />
          <Numero valor={favoritos.size} rotulo="favoritos" />
        </View>
        <Text style={estilos.nota}>Almoços e restaurantes dos últimos 30 dias, marcados com «Vou almoçar aqui».</Text>

        {/* os favoritos */}
        <Text style={texto.rotulo} accessibilityRole="header">
          OS MEUS FAVORITOS
        </Text>
        {favoritos.size === 0 ? (
          <Text style={texto.pequeno}>Toca no coração de um restaurante para o guardares aqui.</Text>
        ) : aCarregar ? (
          <LinhasFantasma quantas={1} />
        ) : resultado.erro ? (
          <View style={estilos.linhaDoErro}>
            <Text style={[estilos.erro, estilos.ocuparTudo]} accessibilityRole="alert">
              {resultado.erro}
            </Text>
            <Pressable onPress={() => setTentativa((n) => n + 1)} accessibilityRole="button" style={estilos.ligacao}>
              <Text style={estilos.ligacaoTexto}>Tentar outra vez</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.favoritos}>
            {resultado.restaurantes.map((restaurante) => (
              <Pressable
                key={restaurante.id}
                onPress={() => router.push({ pathname: '/restaurante/[id]', params: { id: restaurante.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${restaurante.nome}, ${restaurante.temMenuHoje ? 'com menu hoje' : 'sem menu hoje'}`}
                style={({ pressed }) => [estilos.favorito, pressed && estilos.premido]}
              >
                <Icone name="heart" size={14} color={cores.acento} />
                <Text style={estilos.nomeDoFavorito} numberOfLines={2}>
                  {restaurante.nome}
                </Text>
                {restaurante.tipoCozinha ? (
                  <Text style={texto.pequeno} numberOfLines={1}>
                    {restaurante.tipoCozinha}
                  </Text>
                ) : null}
                <Text style={[estilos.estadoDoMenu, restaurante.temMenuHoje && estilos.comMenu]}>
                  {restaurante.temMenuHoje ? 'Menu de hoje' : 'Ainda sem menu'}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* as opções: uma linha cada */}
        <View style={estilos.lista}>
          <Linha icone="vibrar" titulo="Ao abanar o telemóvel" valor={efeito?.nome} onPress={() => setFolha('abanar')} />
          <Linha
            icone="notifications-outline"
            titulo="Lembrete do almoço"
            valor={lembrete ? horaParaTexto(lembrete) : 'Desligado'}
            onPress={() => setFolha('lembrete')}
            comLinha
          />
          <Linha icone="person-outline" titulo="Conta e privacidade" onPress={() => router.push('/definicoes')} comLinha />
          <Linha icone="log-out-outline" titulo="Terminar sessão" onPress={sair} comLinha perigo />
        </View>
      </ScrollView>

      <FolhaDeBaixo visivel={folha === 'abanar'} titulo="Ao abanar o telemóvel" aoFechar={fecharFolha}>
        <EfeitoDoAbanar simples />
      </FolhaDeBaixo>
      <FolhaDeBaixo visivel={folha === 'lembrete'} titulo="Lembrete do almoço" aoFechar={fecharFolha}>
        <LembreteDiario
          tipo="almoco"
          titulo="Lembrete do almoço"
          descricao="Um aviso todos os dias à hora de almoço, para veres os pratos do dia perto de ti."
        />
      </FolhaDeBaixo>
    </Ecra>
  );
}

function Numero({ valor, rotulo }) {
  return (
    <View style={estilos.numero} accessible accessibilityLabel={`${valor ?? 'sem dados de'} ${rotulo}`}>
      <Text style={estilos.valor}>{valor ?? '–'}</Text>
      <Text style={estilos.rotuloDoNumero}>{rotulo}</Text>
    </View>
  );
}

// Uma opção da lista: ícone, nome, o valor atual (se houver) e a seta.
function Linha({ icone, titulo, valor, onPress, comLinha = false, perigo = false }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={valor ? `${titulo}: ${valor}` : titulo}
      style={({ pressed }) => [estilos.linha, comLinha && estilos.comLinha, pressed && estilos.premido]}
    >
      <Icone name={icone} size={20} color={perigo ? cores.erro : cores.acento} />
      <Text style={[estilos.tituloDaLinha, perigo && estilos.perigo]}>{titulo}</Text>
      {valor ? <Text style={texto.pequeno}>{valor}</Text> : null}
      {perigo ? null : <Icone name="chevron-forward" size={16} color={cores.textoTerciario} />}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  ocuparTudo: { flex: 1 },
  conteudo: { padding: espaco.xl, gap: espaco.l },
  perfil: { flexDirection: 'row', alignItems: 'center', gap: espaco.l, marginTop: espaco.s },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: raio.pilula,
    borderWidth: 2,
    borderColor: cores.acento,
    backgroundColor: cores.acentoSuave,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inicial: { fontFamily: fontes.grossa, fontSize: 28, color: cores.texto },
  desde: { ...texto.pequeno, fontSize: 12, marginTop: 2 },
  numeros: { flexDirection: 'row', gap: espaco.s },
  numero: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: espaco.m,
    borderRadius: raio.l,
    borderWidth: 1,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  valor: { fontFamily: fontes.monoForte, fontSize: 22, color: cores.texto },
  rotuloDoNumero: { fontFamily: fontes.normal, fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
  nota: { fontFamily: fontes.normal, fontSize: 12, color: cores.textoTerciario, marginTop: -espaco.s },
  favoritos: { gap: espaco.s },
  // minHeight 96: o cartão inteiro é a área de toque
  favorito: {
    width: 150,
    minHeight: 96,
    gap: 2,
    padding: espaco.m,
    borderRadius: raio.l,
    borderWidth: 1,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  nomeDoFavorito: { fontFamily: fontes.semi, fontSize: 15, color: cores.texto },
  estadoDoMenu: { fontFamily: fontes.media, fontSize: 12, color: cores.textoSecundario, marginTop: 'auto' },
  comMenu: { color: cores.sucesso },
  linhaDoErro: { flexDirection: 'row', alignItems: 'center', gap: espaco.s },
  erro: { ...texto.pequeno, color: cores.erro },
  // minHeight 44: área de toque mínima (RNF06)
  ligacao: { minHeight: 44, justifyContent: 'center' },
  ligacaoTexto: { ...texto.pequeno, color: cores.acento, fontFamily: fontes.semi },
  lista: { borderRadius: raio.xl, borderWidth: 1, borderColor: cores.linha, backgroundColor: cores.superficie, overflow: 'hidden' },
  // minHeight 56: área de toque confortável (RNF06)
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.m, minHeight: 56, paddingHorizontal: espaco.l },
  comLinha: { borderTopWidth: 1, borderTopColor: cores.linha },
  premido: { backgroundColor: cores.acentoSuave },
  tituloDaLinha: { ...texto.corpo, fontFamily: fontes.media, flex: 1 },
  perigo: { color: cores.erro },
});
