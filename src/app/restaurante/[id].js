import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bussola } from '@/components/Bussola';
import { CaminhoAPe } from '@/components/CaminhoAPe';
import { CapaQuente } from '@/components/CapaQuente';
import { EtiquetaEsgotado, EtiquetaUltimasDoses } from '@/components/CartaoDePrato';
import { EcraDeErro } from '@/components/EcraDeErro';
import { PaginaFantasma } from '@/components/Esqueleto';
import { PratoNaMesa } from '@/components/PratoNaMesa';
import { FotoDoPrato } from '@/components/FotoDoPrato';
import { Icone } from '@/components/Icone';
import { ImagemDoPrato } from '@/components/ImagemDoPrato';
import { EtiquetaDeLotacao } from '@/components/Lotacao';
import { Botao, Ecra } from '@/components/ui';
import { VouAlmocarAqui } from '@/components/VouAlmocarAqui';
import { useAtualizar } from '@/lib/atualizar';
import { corDoRestaurante } from '@/lib/cores';
import { useFavoritos } from '@/lib/favoritos';
import { eFotoRecortada, pratoDeDestaque } from '@/lib/imagensDosPratos';
import { abrirDirecoes, ligar } from '@/lib/ligacoes';
import { telemovelEmPortugues } from '@/lib/lingua';
import { lerEmVozAlta, pararDeLer, textoDoMenuParaOuvir } from '@/lib/ouvirMenu';
import { partilhar, textoDoConvite } from '@/lib/partilhar';
import { vibrarLeve } from '@/lib/vibrar';
import { CATEGORIAS_EM_INGLES, traduzirPratos } from '@/services/assistente';
import { registarVista } from '@/services/idas';
import { buscarMenuDeHoje, nomeDaCategoria, ouvirLotacao } from '@/services/menus';
import {
  descreverEtiquetas,
  esperarPelosPratos,
  formatarDistancia,
  formatarPreco,
  ouvirAlteracoesPratos,
  ouvirEntradasESaidas,
} from '@/services/pratos';
import { buscarRestaurante, estadoDoHorario, horaParaEcra, telefoneParaEcra } from '@/services/restaurantes';
import { cores, espaco, fontes, raio, texto } from '@/theme';

// Ecrã 4 · Página do restaurante (RF06) — responsável: André
// Abre-se a partir da lista ou do mapa, com o id do restaurante no endereço e a distância como parâmetro.
//
// Mostra a fotografia, o nome, o tipo de cozinha, o horário e a morada, os botões Ligar e Direções
// e o menu de hoje. Os pratos esgotados aparecem riscados e mudam em tempo real (RF04).
// O botão "English" mostra o menu em inglês para turistas (traduzido pelo assistente de IA); num telemóvel
// noutra língua, a página já abre em inglês (expo-localization).
// Também em tempo real: "Há mesa" / "Cheio agora" e as "Últimas doses". Tocar na fotografia de um
// prato mostra-a em grande. "Ver o caminho a pé" mostra no mapa o percurso até ao restaurante (CaminhoAPe).
// O botão do altifalante lê o menu em voz alta (em português ou, no menu em inglês, em inglês).
// "Seguir a bússola" abre uma seta que aponta para o restaurante enquanto o cliente anda (Bussola).
export default function PaginaRestaurante() {
  // "calhou" = '1' quando o cliente chegou aqui por ter abanado o telemóvel no Início
  const { id, distancia, calhou } = useLocalSearchParams();

  const [estado, setEstado] = useState('aCarregar'); // 'aCarregar' | 'erro' | 'naoExiste' | 'pronto'
  const [erroAoCarregar, setErroAoCarregar] = useState(null);
  const [tentativa, setTentativa] = useState(0); // aumenta quando se carrega em "Tentar outra vez"
  const [restaurante, setRestaurante] = useState(null);
  const [menu, setMenu] = useState(null); // null = hoje ainda não publicou
  const [aviso, setAviso] = useState(null); // quando Ligar, Direções ou os favoritos não resultam
  const { eFavorito, alternarFavorito } = useFavoritos();
  // num telemóvel noutra língua (um turista), o menu começa logo em inglês
  const [emIngles, setEmIngles] = useState(() => !telemovelEmPortugues());
  const [traducoes, setTraducoes] = useState({}); // nome em português → nome em inglês
  const [caminhoAberto, setCaminhoAberto] = useState(false);
  const [aFalar, setAFalar] = useState(false); // o telemóvel está a ler o menu em voz alta
  const [bussolaAberta, setBussolaAberta] = useState(false);
  const [mesaAberta, setMesaAberta] = useState(false); // ideia 48: ver o prato na mesa, com a câmara

  // ao sair da página, a voz cala-se
  useEffect(() => () => pararDeLer(), []);

  // 1) Ler o restaurante e, se existir, o menu de hoje.
  useEffect(() => {
    let ativo = true; // se o ecrã for fechado a meio, a resposta é ignorada

    async function carregar() {
      try {
        const dadosDoRestaurante = await buscarRestaurante(id);
        if (!ativo) return;
        if (!dadosDoRestaurante) {
          setEstado('naoExiste');
          return;
        }
        const menuDeHoje = await buscarMenuDeHoje(dadosDoRestaurante.id);
        if (!ativo) return;
        setRestaurante(dadosDoRestaurante);
        setMenu(menuDeHoje);
        setEstado('pronto');
      } catch (erro) {
        if (!ativo) return;
        setErroAoCarregar(erro.message);
        setEstado('erro');
      }
    }

    carregar();
    return () => {
      ativo = false;
    };
  }, [id, tentativa]);

  // Voltar a pedir só o menu, sem mexer no resto da página. Se falhar, fica o menu que está no ecrã.
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);
  const atualizarMenu = useCallback(async () => {
    try {
      const menuDeHoje = await buscarMenuDeHoje(id);
      if (montado.current) setMenu(menuDeHoje);
    } catch {
      // sem rede: o motivo já ficou na consola e a página continua como está
    }
  }, [id]);

  // Ideia 38: este estudante viu o restaurante hoje (conta uma vez por dia; se falhar, não faz mal).
  const restauranteCarregado = estado === 'pronto' ? restaurante?.id : null;
  useEffect(() => {
    if (restauranteCarregado) registarVista(restauranteCarregado).catch(() => {});
  }, [restauranteCarregado]);

  // Ao voltar à app e quando muda o dia: o menu de ontem sai logo do ecrã (RN01) e pede-se o de hoje.
  useAtualizar(({ mudouDeDia }) => {
    if (mudouDeDia) setMenu(null);
    if (estado === 'pronto') atualizarMenu();
  });

  // 2) RF04: ouvir os pratos deste menu. Quando o restaurante marca um prato como esgotado, muda aqui logo.
  const menuId = menu?.id ?? null;
  useEffect(() => {
    if (!menuId) return;
    return ouvirAlteracoesPratos(
      (alterado) => {
        setMenu((atual) =>
          atual ? { ...atual, pratos: atual.pratos.map((prato) => (prato.id === alterado.id ? { ...prato, ...alterado } : prato)) } : atual
        );
      },
      { menuId }
    );
  }, [menuId]);

  // Tempo real: o restaurante acabou de publicar o menu, ou acrescentou ou tirou pratos. De um prato apagado só se
  // sabe o id, por isso procura-se nos que estão no ecrã ("idsDosPratos" é um texto: só muda quando muda a lista).
  const idsDosPratos = (menu?.pratos ?? []).map((prato) => prato.id).join(',');
  const pronto = estado === 'pronto';
  useEffect(() => {
    if (!pronto) return;
    const espera = esperarPelosPratos(atualizarMenu);
    const pararDeOuvir = ouvirEntradasESaidas(({ menuId: menuDoPrato, pratoId }) => {
      const eDesteMenu = menuDoPrato ? menuId === null || menuDoPrato === menuId : idsDosPratos.split(',').includes(pratoId);
      if (eDesteMenu) espera.avisar();
    });
    return () => {
      espera.parar();
      pararDeOuvir();
    };
  }, [pronto, menuId, idsDosPratos, atualizarMenu]);

  // 3) "Há mesa" / "Cheio agora": quando o restaurante muda a lotação no Painel, muda aqui logo.
  useEffect(() => {
    if (!menuId) return;
    return ouvirLotacao(
      (alterado) => setMenu((atual) => (atual ? { ...atual, lotacao: alterado.lotacao, lotacao_em: alterado.lotacao_em } : atual)),
      { menuId }
    );
  }, [menuId]);

  // 4) Menu em inglês: pede a tradução dos nomes que ainda faltam. Cada nome só é traduzido uma vez
  // (as traduções ficam guardadas enquanto a página está aberta). Se falhar, explica e volta ao português.
  const nomesPorTraduzir = emIngles ? [...new Set((menu?.pratos ?? []).map((prato) => prato.nome))].filter((nome) => !traducoes[nome]) : [];
  const chaveDaTraducao = JSON.stringify(nomesPorTraduzir); // "[]" quando não falta nada
  useEffect(() => {
    const nomes = JSON.parse(chaveDaTraducao);
    if (nomes.length === 0) return;
    let ativo = true;
    traduzirPratos(nomes)
      .then((novas) => {
        if (ativo) setTraducoes((atuais) => ({ ...atuais, ...Object.fromEntries(nomes.map((nome, indice) => [nome, novas[indice]])) }));
      })
      .catch((erro) => {
        if (!ativo) return;
        setAviso(erro.message);
        setEmIngles(false);
      });
    return () => {
      ativo = false;
    };
  }, [chaveDaTraducao]);
  const aTraduzir = nomesPorTraduzir.length > 0;

  function tentarOutraVez() {
    setEstado('aCarregar');
    setTentativa((n) => n + 1);
  }

  // Os botões abrem outra app (telefone, mapas ou a janela de partilha). Se não for possível, explica-se em vez de não acontecer nada.
  async function abrirOutraApp(acao) {
    setAviso(null);
    try {
      await acao();
    } catch (erro) {
      setAviso(erro.message);
    }
  }

  // Coração: guardar ou tirar dos favoritos (ficam só neste telemóvel — src/lib/favoritos.js).
  async function mudarFavorito() {
    setAviso(null);
    vibrarLeve();
    try {
      await alternarFavorito(restaurante.id);
    } catch (erro) {
      setAviso(erro.message);
    }
  }

  // Botão "English" / "Português": só muda de língua; a tradução que faltar é pedida pelo efeito 4.
  function alternarIngles() {
    setAviso(null);
    setEmIngles((atual) => !atual);
  }

  // Ouvir o menu: lê os pratos, os preços e o que está esgotado; tocar outra vez pára.
  function alternarVoz() {
    if (aFalar) {
      pararDeLer();
      setAFalar(false);
      return;
    }
    const texto = textoDoMenuParaOuvir({
      nomeDoRestaurante: restaurante.nome,
      pratos: menu?.pratos ?? [],
      precoMenuCompleto: menu?.preco_menu_completo,
      emIngles,
      traducoes,
    });
    setAFalar(true);
    lerEmVozAlta(texto, { emIngles, aoAcabar: () => setAFalar(false) });
  }

  if (estado === 'aCarregar') {
    return (
      <Ecra bordas={['bottom']}>
        <PaginaFantasma />
      </Ecra>
    );
  }
  if (estado === 'erro') return <EcraDeErro mensagem={erroAoCarregar} aoTentar={tentarOutraVez} />;
  if (estado === 'naoExiste') {
    return (
      <Ecra bordas={['bottom']}>
        <View style={estilos.centro}>
          <Icone name="storefront-outline" size={40} color={cores.textoTerciario} style={estilos.iconeCentro} />
          <Text style={[texto.corpo, estilos.textoCentro]}>Este restaurante já não está disponível.</Text>
        </View>
      </Ecra>
    );
  }

  const horario =
    restaurante.hora_abertura && restaurante.hora_fecho
      ? `${horaParaEcra(restaurante.hora_abertura)} – ${horaParaEcra(restaurante.hora_fecho)}`
      : null;
  // a distância vem do ecrã anterior; se a página for aberta de outra maneira, simplesmente não aparece
  const distanciaKm = Number(distancia);
  const subtitulo = [restaurante.tipo_cozinha, Number.isFinite(distanciaKm) && distancia ? `a ${formatarDistancia(distanciaKm)}` : null]
    .filter(Boolean)
    .join(' · ');
  const pratos = menu?.pratos ?? [];
  const agora = estadoDoHorario(restaurante.hora_abertura, restaurante.hora_fecho);
  const favorito = eFavorito(restaurante.id);
  // ideia 7: a cor que o restaurante escolheu para a sua página (ícones, preços e a luz da capa)
  const { acento } = corDoRestaurante(restaurante.cor);
  // o caminho a pé só se pode mostrar se o restaurante tiver o ponto no mapa
  const temPonto = Number.isFinite(restaurante.latitude) && Number.isFinite(restaurante.longitude);

  return (
    <Ecra bordas={['bottom']}>
      {/* o nome do restaurante passa para a barra do cabeçalho */}
      <Stack.Screen options={{ title: restaurante.nome }} />

      <ScrollView contentContainerStyle={estilos.conteudo}>
        {/* a fotografia do restaurante; sem fotografia, o prato principal de hoje em 3D por cima do "calor" */}
        {restaurante.foto_url ? (
          <View>
            <Image source={{ uri: restaurante.foto_url }} style={estilos.foto} accessibilityLabel={`Fotografia de ${restaurante.nome}`} />
            {calhou === '1' ? (
              <View style={[estilos.calhou, { backgroundColor: acento }]}>
                <Text style={estilos.calhouTexto}>HOJE ALMOÇAS AQUI</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <CapaQuente prato={pratoDeDestaque(pratos, restaurante)} calhou={calhou === '1'} cor={restaurante.cor} />
        )}

        {/* ideia 48: o prato em cima da tua mesa, com a câmara do telemóvel */}
        {pratos.length > 0 ? (
          <>
            <Botao tipo="secundario" icone="cube-outline" titulo="Ver o prato na tua mesa" onPress={() => setMesaAberta(true)} />
            <PratoNaMesa
              visivel={mesaAberta}
              aoFechar={() => setMesaAberta(false)}
              pratos={pratos}
              inicial={pratos.find((prato) => prato.nome === pratoDeDestaque(pratos, restaurante).nome)?.id}
            />
          </>
        ) : null}

        <View style={estilos.linhaDoTitulo}>
          <View style={[estilos.grupo, estilos.ocuparTudo]}>
            <Text style={texto.titulo} accessibilityRole="header">
              {restaurante.nome}
            </Text>
            {subtitulo ? <Text style={texto.pequeno}>{subtitulo}</Text> : null}
            {menu ? <EtiquetaDeLotacao menu={menu} emIngles={emIngles} /> : null}
          </View>
          <Pressable
            onPress={() => abrirOutraApp(() => partilhar(textoDoConvite({ restaurante, menu })))}
            accessibilityRole="button"
            accessibilityLabel="Partilhar este restaurante"
            style={estilos.botaoDeIcone}
          >
            <Icone name="share-social-outline" size={24} color={acento} />
          </Pressable>
          <Pressable
            onPress={mudarFavorito}
            accessibilityRole="button"
            accessibilityLabel={favorito ? 'Tirar dos favoritos' : 'Guardar nos favoritos'}
            accessibilityState={{ selected: favorito }}
            style={estilos.botaoDeIcone}
          >
            <Icone name={favorito ? 'heart' : 'heart-outline'} size={26} color={acento} />
          </Pressable>
        </View>

        {/* ranking dos estudantes: "Vou almoçar aqui" e quantos vão hoje (só com menu hoje) */}
        {menu ? <VouAlmocarAqui restauranteId={restaurante.id} /> : null}

        <View style={estilos.cartao}>
          {horario ? <Linha icone="time-outline" titulo="Horário de almoço" valor={horario} nota={agora?.texto} notaBoa={agora?.aberto} cor={acento} /> : null}
          <Linha icone="location-outline" titulo="Morada" valor={restaurante.morada} cor={acento} />
          {restaurante.telefone ? <Linha icone="call-outline" titulo="Telefone" valor={telefoneParaEcra(restaurante.telefone)} cor={acento} /> : null}
        </View>

        <View style={estilos.botoes}>
          {restaurante.telefone ? (
            <View style={estilos.ocuparTudo}>
              <Botao tipo="secundario" icone="call-outline" titulo="Ligar" onPress={() => abrirOutraApp(() => ligar(restaurante.telefone))} />
            </View>
          ) : null}
          <View style={estilos.ocuparTudo}>
            <Botao icone="navigate-outline" titulo="Direções" onPress={() => abrirOutraApp(() => abrirDirecoes(restaurante))} />
          </View>
        </View>
        {temPonto ? (
          <Botao
            tipo="secundario"
            icone="walk-outline"
            titulo={caminhoAberto ? 'Esconder o caminho a pé' : 'Ver o caminho a pé'}
            onPress={() => setCaminhoAberto((aberto) => !aberto)}
          />
        ) : null}
        {caminhoAberto ? <CaminhoAPe restaurante={restaurante} aoAbrirDirecoes={() => abrirOutraApp(() => abrirDirecoes(restaurante))} /> : null}
        {temPonto ? <Botao tipo="secundario" icone="compass-outline" titulo="Seguir a bússola" onPress={() => setBussolaAberta(true)} /> : null}
        {temPonto ? <Bussola restaurante={restaurante} visivel={bussolaAberta} aoFechar={() => setBussolaAberta(false)} /> : null}
        {aviso ? (
          <Text style={estilos.aviso} accessibilityRole="alert">
            {aviso}
          </Text>
        ) : null}

        <View style={estilos.linhaDoMenu}>
          <Text style={[texto.subtitulo, estilos.ocuparTudo]} accessibilityRole="header">
            {emIngles ? "Today's menu" : 'Menu de hoje'}
          </Text>
          {pratos.length > 0 ? (
            <Pressable
              onPress={alternarVoz}
              accessibilityRole="button"
              accessibilityLabel={aFalar ? (emIngles ? 'Stop reading the menu' : 'Parar de ler o menu') : emIngles ? 'Listen to the menu' : 'Ouvir o menu em voz alta'}
              style={estilos.botaoDeIdioma}
            >
              <Icone name={aFalar ? 'stop-circle-outline' : 'volume-high-outline'} size={24} color={acento} />
            </Pressable>
          ) : null}
          {pratos.length > 0 ? (
            <Pressable
              onPress={alternarIngles}
              disabled={aTraduzir}
              accessibilityRole="button"
              accessibilityLabel={emIngles ? 'Ver o menu em português' : 'Show the menu in English'}
              accessibilityState={{ busy: aTraduzir }}
              style={estilos.botaoDeIdioma}
            >
              {aTraduzir ? (
                <ActivityIndicator color={acento} />
              ) : (
                <View style={estilos.linhaDoIdioma}>
                  <Icone name="globe-outline" size={18} color={acento} />
                  <Text style={[estilos.botaoDeIdiomaTexto, { color: acento }]}>{emIngles ? 'Português' : 'English'}</Text>
                </View>
              )}
            </Pressable>
          ) : null}
        </View>

        {pratos.length === 0 ? (
          <Text style={texto.pequeno}>Este restaurante ainda não publicou o menu de hoje.</Text>
        ) : (
          <View style={estilos.lista}>
            {pratos.map((prato, indice) => (
              <LinhaDoPrato
                key={prato.id}
                prato={prato}
                comLinha={indice > 0}
                emIngles={emIngles}
                nomeEmIngles={emIngles ? traducoes[prato.nome] : null}
              />
            ))}
          </View>
        )}

        {menu?.preco_menu_completo ? (
          <Text style={texto.corpo}>
            {emIngles ? 'Set menu: ' : 'Menu completo: '}
            <Text style={[estilos.destaque, { color: acento }]}>{formatarPreco(menu.preco_menu_completo)}</Text>
          </Text>
        ) : null}
      </ScrollView>
    </Ecra>
  );
}

// Um prato do menu. No menu em inglês: o nome traduzido em cima e o nome português por baixo, em pequeno.
// A fotografia (se houver) é um botão à parte, fora do bloco que o leitor de ecrã lê de uma vez.
function LinhaDoPrato({ prato, comLinha, emIngles, nomeEmIngles }) {
  const categoria = emIngles ? CATEGORIAS_EM_INGLES[prato.categoria] : nomeDaCategoria(prato.categoria);
  const etiquetas = descreverEtiquetas(prato.etiquetas, { emIngles });
  const ultimasDoses = prato.ultimas_doses && !prato.esgotado;
  let estado = formatarPreco(prato.preco);
  if (prato.esgotado) estado = emIngles ? 'sold out' : 'esgotado';
  else if (ultimasDoses) estado = `${emIngles ? 'last portions' : 'últimas doses'}, ${estado}`;
  const rotulo = [nomeEmIngles ?? prato.nome, categoria, etiquetas || null, estado].filter(Boolean).join(', ');
  const linhaDePequeno = [nomeEmIngles ? prato.nome : null, categoria, etiquetas || null].filter(Boolean).join(' · ');

  return (
    <View style={[estilos.prato, comLinha && estilos.pratoComLinha]}>
      {/* a fotografia do prato (toca-se para a ver em grande); recortada ou sem fotografia, o prato a flutuar no calor */}
      {prato.foto_url && !eFotoRecortada(prato.foto_url) ? (
        <FotoDoPrato uri={prato.foto_url} nome={nomeEmIngles ?? prato.nome} />
      ) : (
        <ImagemDoPrato prato={{ nome: prato.nome, categoria: prato.categoria, esgotado: prato.esgotado, foto_url: prato.foto_url }} tamanho={56} />
      )}
      <View style={estilos.pratoTextos} accessible accessibilityLabel={rotulo}>
        <View style={estilos.ocuparTudo}>
          <Text style={[estilos.pratoNome, prato.esgotado && estilos.riscado]}>{nomeEmIngles ?? prato.nome}</Text>
          <Text style={estilos.pratoCategoria}>{linhaDePequeno}</Text>
        </View>
        <View style={estilos.pratoDireita}>
          <Text style={[estilos.pratoPreco, prato.esgotado && estilos.riscado]}>{formatarPreco(prato.preco)}</Text>
          {prato.esgotado ? <EtiquetaEsgotado texto={emIngles ? 'Sold out' : 'Esgotado'} /> : null}
          {ultimasDoses ? <EtiquetaUltimasDoses texto={emIngles ? 'Last portions' : 'Últimas doses'} /> : null}
        </View>
      </View>
    </View>
  );
}

// Uma linha de informação: ícone (na cor do restaurante), título pequeno e valor. "nota" aparece por baixo, a verde se "notaBoa".
function Linha({ icone, titulo, valor, nota, notaBoa = false, cor = cores.acento }) {
  return (
    <View style={estilos.linha}>
      <Icone name={icone} size={20} color={cor} />
      <View style={estilos.ocuparTudo}>
        <Text style={estilos.linhaTitulo}>{titulo}</Text>
        <Text style={texto.corpo}>{valor}</Text>
        {nota ? <Text style={[estilos.nota, notaBoa && estilos.notaBoa]}>{nota}</Text> : null}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  ocuparTudo: { flex: 1 },
  conteudo: { padding: espaco.xl, gap: espaco.l },
  centro: { flex: 1, justifyContent: 'center', padding: espaco.xl, gap: espaco.l },
  iconeCentro: { alignSelf: 'center' },
  textoCentro: { textAlign: 'center' },
  grupo: { gap: espaco.xs },
  foto: { width: '100%', height: 180, borderRadius: raio.xl, backgroundColor: cores.acentoSuave },
  calhou: {
    position: 'absolute',
    top: espaco.m,
    alignSelf: 'center',
    backgroundColor: cores.acento,
    paddingHorizontal: espaco.m,
    paddingVertical: espaco.xs + 2,
    borderRadius: raio.pilula,
  },
  calhouTexto: { fontFamily: fontes.monoForte, fontSize: 11, letterSpacing: 0.8, color: cores.textoInverso },
  cartao: {
    gap: espaco.m,
    padding: espaco.l,
    borderRadius: raio.xl,
    borderWidth: 1,
    borderColor: cores.linha,
    backgroundColor: cores.superficie,
  },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.m },
  linhaTitulo: { fontSize: 12, fontFamily: fontes.normal, color: cores.textoSecundario },
  nota: { ...texto.pequeno, fontFamily: fontes.semi },
  notaBoa: { color: cores.sucesso },
  linhaDoTitulo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.m },
  // 48 x 48: área de toque confortável (RNF06)
  botaoDeIcone: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  botoes: { flexDirection: 'row', gap: espaco.m },
  linhaDoMenu: { flexDirection: 'row', alignItems: 'center', gap: espaco.m },
  // minHeight 44: área de toque mínima (RNF06)
  botaoDeIdioma: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: espaco.s },
  botaoDeIdiomaTexto: { ...texto.pequeno, fontFamily: fontes.negrito, color: cores.acento },
  linhaDoIdioma: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  aviso: { ...texto.pequeno, color: cores.erro },
  lista: { borderRadius: raio.xl, borderWidth: 1, borderColor: cores.linha, backgroundColor: cores.superficie, overflow: 'hidden' },
  prato: { flexDirection: 'row', alignItems: 'center', gap: espaco.m, paddingHorizontal: espaco.l, paddingVertical: espaco.m, minHeight: 56 },
  pratoTextos: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: espaco.m },
  pratoDireita: { alignItems: 'flex-end', gap: espaco.xs },
  pratoComLinha: { borderTopWidth: 1, borderTopColor: cores.linha },
  pratoNome: { ...texto.corpo, fontFamily: fontes.media },
  pratoCategoria: { fontSize: 12, fontFamily: fontes.normal, color: cores.textoSecundario },
  pratoPreco: { ...texto.corpo, fontFamily: fontes.semi },
  riscado: { color: cores.textoTerciario, textDecorationLine: 'line-through' },
  destaque: { fontFamily: fontes.negrito, color: cores.acento },
});
