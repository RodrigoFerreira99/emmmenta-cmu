import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { animarProximaMudanca } from '@/lib/animacoes';
import { useAtualizar } from '@/lib/atualizar';
import { useFavoritos } from '@/lib/favoritos';
import { pratosComPressa } from '@/lib/pressa';
import { useAgora } from '@/lib/relogio';
import { buscarPopularidade, ordenarPorPopularidade } from '@/services/idas';
import { estadoDaPermissao, lerLocalizacao, pedirPermissao } from '@/services/localizacao';
import { ouvirLotacao } from '@/services/menus';
import {
  aplicarAlteracaoDeMenu,
  aplicarAlteracaoDePrato,
  buscarPratosPerto,
  esperarPelosPratos,
  ordenarPorPreco,
  ouvirAlteracoesPratos,
  ouvirEntradasESaidas,
  RAIO_POR_OMISSAO_KM,
} from '@/services/pratos';
import { buscarHorarios } from '@/services/restaurantes';

// RF05 / RF06 / RF07 — "pratos perto de mim", partilhado pelos separadores Início e Mapa.
//
// Os dois separadores mostram a mesma coisa de maneiras diferentes (lista e mapa). Por isso o sítio
// onde se procura, os filtros e os pratos encontrados vivem aqui, num só sítio: quem muda um filtro
// na lista vê o mesmo no mapa, e a pesquisa à base de dados é feita uma só vez (RNF05).
//
// Uso num ecrã:  const { local, pratos, filtros, mudarFiltros } = usePerto();
//
// Privacidade (RNF04): a localização fica só neste estado, na memória do telemóvel. Quando a app
// fecha, desaparece. Nunca é guardada na base de dados nem em ficheiros.

const PertoContext = createContext(null);

// soFavoritos: mostrar só os pratos dos restaurantes favoritos (guardados no telemóvel, src/lib/favoritos.js)
// ordem: 'distancia' (por omissão, RF05), 'preco' (mais barato primeiro) ou 'popular' (mais estudantes na última semana)
// etiqueta: um valor de ETIQUETAS (por exemplo 'vegano') ou null
// comPressa: só o que dá para almoçar já (a 5 min a pé, aberto, com mesa — src/lib/pressa.js)
const FILTROS_INICIAIS = {
  raioKm: RAIO_POR_OMISSAO_KM,
  precoMax: null,
  categoria: null,
  etiqueta: null,
  pesquisa: '',
  soFavoritos: false,
  ordem: 'distancia',
  comPressa: false,
};
// Ainda não há resposta nenhuma (ou a que havia era de ontem).
const RESULTADO_VAZIO = { chave: null, base: null, pratos: [], erro: null };
// Espera-se um pouco depois da última letra antes de procurar, para não fazer um pedido por cada tecla.
const ESPERA_DA_PESQUISA_MS = 400;

export function PertoProvider({ children }) {
  // --- Onde procurar -------------------------------------------------------
  // local: { latitude, longitude, nome, origem } — origem é 'gps' (localização do telemóvel) ou 'zona' (escolhida à mão)
  const [local, setLocal] = useState(null);
  // 'aVerificar' (a ver se já há permissão) | 'porEscolher' | 'aLocalizar' | 'pronto'
  const [estadoDoLocal, setEstadoDoLocal] = useState('aVerificar');
  const [avisoDoLocal, setAvisoDoLocal] = useState(null);

  // Para saber, depois de um "await", se o cliente entretanto já escolheu um sítio.
  const localAtual = useRef(null);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const guardarLocal = useCallback((novoLocal) => {
    localAtual.current = novoLocal;
    setLocal(novoLocal);
    setAvisoDoLocal(null);
    setEstadoDoLocal('pronto');
  }, []);

  // Quando a leitura da localização não resulta: explica porquê e volta ao que havia antes
  // (o sítio já escolhido, ou o ecrã de escolher a zona — RNF08).
  const desistirDeLocalizar = useCallback((aviso) => {
    setAvisoDoLocal(aviso);
    setEstadoDoLocal(localAtual.current ? 'pronto' : 'porEscolher');
  }, []);

  // Lê a localização do telemóvel (a permissão já tem de estar dada). Devolve true se resultou.
  const localizar = useCallback(async () => {
    try {
      const ponto = await lerLocalizacao();
      if (montado.current) guardarLocal({ ...ponto, nome: 'A minha localização', origem: 'gps' });
      return true;
    } catch (erro) {
      if (montado.current) desistirDeLocalizar(erro.message);
      return false;
    }
  }, [desistirDeLocalizar, guardarLocal]);

  /**
   * Botão "Usar a minha localização": pede a permissão ao sistema (se ainda não foi dada) e lê a localização.
   * O ecrã só chama isto depois de explicar ao utilizador porque se pede (RNF04).
   * Devolve true se ficou a saber onde o cliente está.
   */
  const usarLocalizacao = useCallback(async () => {
    setAvisoDoLocal(null);
    setEstadoDoLocal('aLocalizar');

    const antes = await estadoDaPermissao();
    const aceite = antes === 'concedida' || (antes === 'porPedir' && (await pedirPermissao()));
    if (!montado.current) return false;

    if (!aceite) {
      // Sem permissão a app continua a funcionar: o cliente escolhe a zona à mão (RNF08).
      desistirDeLocalizar(
        antes === 'negada'
          ? 'A permissão de localização está desligada. Podes ligá-la nas definições do telemóvel ou escolher a zona à mão.'
          : 'Sem a permissão de localização, escolhe a zona onde queres procurar.'
      );
      return false;
    }
    return localizar();
  }, [desistirDeLocalizar, localizar]);

  /** Escolher à mão uma zona de src/lib/zonas.js (sem GPS ou sem permissão — RNF08). */
  const escolherZona = useCallback(
    (zona) => guardarLocal({ latitude: zona.latitude, longitude: zona.longitude, nome: zona.nome, origem: 'zona' }),
    [guardarLocal]
  );

  // Ao abrir: se a permissão já tinha sido dada noutra altura, usa logo a localização, sem perguntar nada.
  // Se não, fica à espera de que o cliente escolha no ecrã: usar a localização ou uma zona.
  useEffect(() => {
    async function aoAbrir() {
      const permissao = await estadoDaPermissao();
      if (!montado.current) return;
      if (permissao === 'concedida') await localizar();
      else setEstadoDoLocal('porEscolher');
    }
    aoAbrir();
  }, [localizar]);

  // --- Filtros (RF07) ------------------------------------------------------
  const [filtros, setFiltros] = useState(FILTROS_INICIAIS);
  const mudarFiltros = useCallback((alteracoes) => {
    // a ordem e o "só favoritos" mudam a lista logo, no telemóvel: os cartões deslizam para o novo lugar
    if ('ordem' in alteracoes || 'soFavoritos' in alteracoes || 'comPressa' in alteracoes) animarProximaMudanca();
    setFiltros((atuais) => ({ ...atuais, ...alteracoes }));
  }, []);
  const limparFiltros = useCallback(() => setFiltros(FILTROS_INICIAIS), []);
  // Pesquisa por frase (assistente): os filtros percebidos substituem os que lá estavam.
  const aplicarFiltros = useCallback(
    ({ categoria = null, precoMax = null, raioKm = null, pesquisa = null, etiqueta = null }) =>
      setFiltros({ ...FILTROS_INICIAIS, categoria, etiqueta, precoMax, raioKm: raioKm ?? RAIO_POR_OMISSAO_KM, pesquisa: pesquisa ?? '' }),
    []
  );

  // O texto da pesquisa só é "aplicado" quando o cliente pára de escrever.
  const [pesquisaAplicada, setPesquisaAplicada] = useState('');
  useEffect(() => {
    const relogio = setTimeout(() => setPesquisaAplicada(filtros.pesquisa.trim()), ESPERA_DA_PESQUISA_MS);
    return () => clearTimeout(relogio);
  }, [filtros.pesquisa]);

  // Quantos filtros estão a mudar o resultado (para o botão "Filtros" e para "Limpar filtros").
  const filtrosAtivos =
    (filtros.raioKm !== RAIO_POR_OMISSAO_KM ? 1 : 0) +
    (filtros.precoMax !== null ? 1 : 0) +
    (filtros.categoria !== null ? 1 : 0) +
    (filtros.etiqueta !== null ? 1 : 0) +
    (filtros.pesquisa.trim() !== '' ? 1 : 0) +
    (filtros.soFavoritos ? 1 : 0) +
    (filtros.ordem !== 'distancia' ? 1 : 0) +
    (filtros.comPressa ? 1 : 0);

  // --- Pratos perto (RF05) -------------------------------------------------
  // Cada pedido novo aumenta o "numero". "silencioso" = pedido pela própria app (ao voltar, ou quando um restaurante
  // publica): a lista continua no ecrã, sem indicador de carregamento, e se falhar fica a que estava.
  const [pedido, setPedido] = useState({ numero: 0, silencioso: false });
  const pedirOutraVez = useCallback((silencioso) => setPedido((atual) => ({ numero: atual.numero + 1, silencioso })), []);

  // Voltar a procurar. Quem está a usar a localização do telemóvel pode ter andado entretanto,
  // por isso a localização também é lida outra vez (continua só em memória — RNF04).
  const recarregar = useCallback(() => {
    pedirOutraVez(false);
    if (localAtual.current?.origem === 'gps') localizar();
  }, [localizar, pedirOutraVez]);

  // "chave" identifica a pesquisa que queremos neste momento. O resultado guarda a chave da pesquisa
  // que o produziu: se forem diferentes, é porque a resposta da pesquisa atual ainda não chegou.
  const latitude = local?.latitude ?? null;
  const longitude = local?.longitude ?? null;
  const { raioKm, precoMax, categoria, etiqueta } = filtros;
  // "base": o que o cliente está a procurar (o mesmo sítio e os mesmos filtros). Com a localização do telemóvel,
  // o sítio é "gps": andar uns metros não é procurar outra coisa.
  const sitio = local?.origem === 'gps' ? 'gps' : local?.nome;
  const base = [sitio, raioKm, precoMax, categoria, etiqueta, pesquisaAplicada].join('|');
  const chave = local ? [base, latitude, longitude, pedido.numero].join('|') : null;
  const [resultado, setResultado] = useState(RESULTADO_VAZIO);
  // um pedido silencioso só o é se no ecrã já estiver uma lista do mesmo sítio e com os mesmos filtros
  const silencioso = pedido.silencioso && resultado.base === base && !resultado.erro;

  // Corre sempre que a chave muda, ou seja, quando muda o sítio, um filtro ou se pede para recarregar.
  useEffect(() => {
    if (chave === null) return;
    let ativo = true; // se os filtros mudarem a meio, a resposta antiga é ignorada

    buscarPratosPerto({ latitude, longitude, raioKm, precoMax, categoria, etiqueta, pesquisa: pesquisaAplicada })
      .then((pratos) => {
        if (!ativo) return;
        if (silencioso) animarProximaMudanca(); // os pratos novos entram a deslizar, em vez de aparecerem de repente
        setResultado({ chave, base, pratos, erro: null });
      })
      .catch((erro) => {
        // num pedido silencioso que falha (por exemplo, a rede ainda a ligar ao voltar à app) fica a lista que estava
        if (ativo) setResultado((atual) => (silencioso ? { ...atual, chave } : { chave, base, pratos: [], erro: erro.message }));
      });

    return () => {
      ativo = false;
    };
    // "silencioso" não entra na lista: só diz o que fazer com a resposta, não é motivo para pedir outra vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, base, latitude, longitude, raioKm, precoMax, categoria, etiqueta, pesquisaAplicada]);

  // Ao voltar à app, e quando muda o dia em Lisboa: a lista volta a ser pedida (ver src/lib/atualizar.js).
  // Se mudou o dia, os pratos que estavam no ecrã são de ontem e saem logo (RN01).
  useAtualizar(({ mudouDeDia }) => {
    if (mudouDeDia) setResultado(RESULTADO_VAZIO);
    pedirOutraVez(true);
    if (localAtual.current?.origem === 'gps') localizar();
  });

  // Tempo real: quando um restaurante publica o menu, acrescenta ou tira pratos, a lista volta a ser pedida.
  // Só a base de dados sabe se o restaurante está dentro do raio e dos filtros, por isso pergunta-se a ela.
  const haLocal = local !== null;
  useEffect(() => {
    if (!haLocal) return;
    const espera = esperarPelosPratos(() => pedirOutraVez(true));
    const pararDeOuvir = ouvirEntradasESaidas(espera.avisar);
    return () => {
      espera.parar();
      pararDeOuvir();
    };
  }, [haLocal, pedirOutraVez]);

  // Tempo real: só se ouvem os menus que estão na lista, e não as mudanças de todos os restaurantes.
  // "idsDosMenus" é um texto ("m1,m2"): só muda quando entram ou saem menus da lista, e não quando
  // um prato muda (assim não se volta a ligar o tempo real a cada esgotado).
  const idsDosMenus = useMemo(
    () => [...new Set(resultado.pratos.map((prato) => prato.menu_id).filter(Boolean))].sort().join(','),
    [resultado.pratos]
  );
  useEffect(() => {
    if (!idsDosMenus) return;
    const menuIds = idsDosMenus.split(',');

    // RF04 visto pelo cliente: quando um restaurante marca um prato como esgotado, a lista muda logo.
    const pararPratos = ouvirAlteracoesPratos(
      (alterado) =>
        setResultado((atual) => {
          const pratos = aplicarAlteracaoDePrato(atual.pratos, alterado);
          if (pratos === atual.pratos) return atual;
          animarProximaMudanca(); // o prato que esgotou desce para o fim a deslizar, em vez de saltar
          return { ...atual, pratos };
        }),
      { menuIds }
    );

    // "Há mesa" / "Cheio agora": quando um restaurante muda a lotação, os cartões dele mudam logo.
    const pararLotacao = ouvirLotacao(
      (alterado) =>
        setResultado((atual) => {
          const pratos = aplicarAlteracaoDeMenu(atual.pratos, alterado);
          return pratos === atual.pratos ? atual : { ...atual, pratos };
        }),
      { menuIds }
    );

    return () => {
      pararPratos();
      pararLotacao();
    };
  }, [idsDosMenus]);

  const aCarregar = chave !== null && resultado.chave !== chave && !silencioso;

  // Ranking dos estudantes: quantos vão hoje e quantos foram na última semana a cada restaurante da lista
  // (src/services/idas.js). Pede-se de novo quando entram ou saem restaurantes da lista, ou com
  // atualizarPopularidade() (por exemplo, quando o Início volta a ficar à frente). Se falhar, a lista
  // continua igual, só sem os números.
  const idsDosRestaurantes = useMemo(
    () => [...new Set(resultado.pratos.map((prato) => prato.restaurante_id).filter(Boolean))].sort().join(','),
    [resultado.pratos]
  );
  const [pedidosDePopularidade, setPedidosDePopularidade] = useState(0);
  const atualizarPopularidade = useCallback(() => setPedidosDePopularidade((n) => n + 1), []);
  const [popularidadeGuardada, setPopularidadeGuardada] = useState({ ids: null, mapa: new Map() });
  useEffect(() => {
    if (!idsDosRestaurantes) return;
    let ativo = true;
    buscarPopularidade(idsDosRestaurantes.split(','))
      .then((mapa) => {
        if (ativo) setPopularidadeGuardada({ ids: idsDosRestaurantes, mapa });
      })
      .catch(() => {
        // sem os números, a app funciona na mesma (o motivo já ficou na consola)
      });
    return () => {
      ativo = false;
    };
  }, [idsDosRestaurantes, pedidosDePopularidade]);
  const popularidade = useMemo(
    () => (popularidadeGuardada.ids === idsDosRestaurantes ? popularidadeGuardada.mapa : new Map()),
    [popularidadeGuardada, idsDosRestaurantes]
  );

  // "Com pressa" precisa do horário de cada restaurante da lista (só se pede com o modo ligado). Se falhar,
  // os restaurantes contam como abertos: o resto do modo (distância, esgotados, "Cheio agora") continua a valer.
  const { comPressa } = filtros;
  const [horariosGuardados, setHorariosGuardados] = useState({ ids: null, mapa: new Map() });
  useEffect(() => {
    if (!comPressa || !idsDosRestaurantes) return;
    let ativo = true;
    buscarHorarios(idsDosRestaurantes.split(','))
      .then((mapa) => {
        if (ativo) setHorariosGuardados({ ids: idsDosRestaurantes, mapa });
      })
      .catch(() => {
        // sem horários, ninguém fica de fora por estar fechado (o motivo já ficou na consola)
      });
    return () => {
      ativo = false;
    };
  }, [comPressa, idsDosRestaurantes]);
  // a hora muda a cada minuto: um restaurante que fecha sai da lista sozinho. Sem o modo ligado, a hora não conta
  // (senão a lista era refeita todos os minutos sem razão).
  const minuto = useAgora().getTime();
  const minutoParaPressa = comPressa ? minuto : 0;

  // "Só favoritos", "Com pressa", "Mais barato primeiro" e "Mais populares" não precisam de ir à base de dados:
  // os favoritos estão no telemóvel e a ordem muda-se aqui, na lista que já chegou (o ecrã muda logo).
  const { favoritos } = useFavoritos();
  const { soFavoritos, ordem } = filtros;
  const pratos = useMemo(() => {
    let lista = soFavoritos ? resultado.pratos.filter((prato) => favoritos.has(prato.restaurante_id)) : resultado.pratos;
    if (comPressa) lista = pratosComPressa(lista, horariosGuardados.mapa, new Date(minutoParaPressa));
    if (ordem === 'preco') return ordenarPorPreco(lista);
    if (ordem === 'popular') return ordenarPorPopularidade(lista, popularidade);
    return lista;
  }, [soFavoritos, comPressa, ordem, favoritos, resultado.pratos, popularidade, horariosGuardados, minutoParaPressa]);

  const valor = useMemo(
    () => ({
      local,
      estadoDoLocal,
      avisoDoLocal,
      usarLocalizacao,
      escolherZona,
      filtros,
      filtrosAtivos,
      mudarFiltros,
      limparFiltros,
      aplicarFiltros,
      pratos,
      favoritos,
      popularidade,
      atualizarPopularidade,
      // enquanto chega a resposta nova continua a ver-se a lista anterior, mas não um erro antigo
      erro: aCarregar ? null : resultado.erro,
      aCarregar,
      recarregar,
    }),
    [
      local,
      estadoDoLocal,
      avisoDoLocal,
      usarLocalizacao,
      escolherZona,
      filtros,
      filtrosAtivos,
      mudarFiltros,
      limparFiltros,
      aplicarFiltros,
      resultado,
      pratos,
      favoritos,
      popularidade,
      atualizarPopularidade,
      aCarregar,
      recarregar,
    ]
  );

  return <PertoContext.Provider value={valor}>{children}</PertoContext.Provider>;
}

export function usePerto() {
  const contexto = useContext(PertoContext);
  if (!contexto) throw new Error('usePerto() só pode ser usado dentro dos separadores do cliente (PertoProvider).');
  return contexto;
}
