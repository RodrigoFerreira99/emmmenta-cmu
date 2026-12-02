// RNF04 (RGPD) — o que a app faz com os dados, em linguagem simples. Mostrado em src/components/Privacidade.js
// (ao criar a conta e em "Conta e privacidade"). Se a app passar a guardar ou a enviar outra coisa, muda-se aqui.

export const PRIVACIDADE = [
  {
    titulo: 'O que guardamos',
    pontos: [
      'Da tua conta: nome, email e tipo de conta. A palavra-passe é guardada cifrada: ninguém a consegue ler.',
      'Se és restaurante: os dados do perfil, os menus e as fotografias que publicas. São públicos, porque é para isso que servem.',
      'Se és cliente: em que restaurante disseste "Vou almoçar aqui" e em que dia. Na app só tu o vês; os outros veem apenas quantas pessoas vão. É apagado ao fim de 30 dias.',
      'Se és cliente: que restaurantes abriste hoje, para contar quantos estudantes viram cada um (os outros só veem o número). Apaga-se no dia seguinte.',
      'Se és cliente: as escolhas do duelo de pratos ("este prato ganhou àquele"), para o ranking dos mais desejados. Os outros só veem números. Apagam-se ao fim de 30 dias.',
    ],
  },
  {
    titulo: 'O que não guardamos',
    pontos: [
      'A tua localização: só é lida se deixares, com a app aberta, para procurar perto de ti. Nunca fica guardada.',
      'Os teus favoritos e os lembretes ficam só neste telemóvel.',
    ],
  },
  {
    titulo: 'Quem mais recebe alguma coisa',
    pontos: [
      'Supabase (servidores em Frankfurt): guarda os dados da app.',
      'Groq (inteligência artificial): a frase que escreves ou dizes na pesquisa, os nomes dos pratos a traduzir, a fotografia do menu e o menu ditado pelo restaurante. As gravações não ficam guardadas.',
      'remove.bg: a fotografia de um prato, para lhe tirar o fundo.',
      'OpenStreetMap: a morada que o restaurante procura no mapa e, se pedires o caminho a pé, a tua posição arredondada a cerca de 100 metros.',
      'Os mapas (Google, Apple e OpenFreeMap) sabem que zona do mapa estás a ver.',
    ],
  },
  {
    titulo: 'Os teus direitos',
    pontos: [
      'Podes ver e mudar os teus dados em "Conta e privacidade", e apagar a conta quando quiseres: apaga-se tudo o que é teu.',
      'A Emmmenta é um projeto académico da ESMAD. Os dados não são vendidos nem usados para publicidade.',
    ],
  },
];
