import Matter from 'matter-js';

// Física do "abanar" no Início (design térmico): ao abanar o telemóvel, as peças do ecrã (o título,
// o mapa, os cartões dos pratos…) soltam-se e mexem-se com física a sério: chocam umas com as outras, rodam
// e amontoam-se. Usa o Matter.js, um motor de física em JavaScript (sem código nativo, por isso funciona no
// Expo Go).
//
// Há quatro efeitos à escolha do cliente (separador Conta, guardado em src/lib/preferencias.js):
//   'cair'            tudo cai com a gravidade (o efeito original);
//   'explosao'        tudo salta para os lados a partir do meio do ecrã e depois cai;
//   'gravidade-zero'  sem gravidade: tudo flutua devagar e vai batendo nas paredes;
//   'chuva'           o ecrã fica parado e os pratos de hoje caem do céu e amontoam-se.
//
// Cada peça é { x, y, largura, altura } (a posição no ecrã, em pontos). Na chuva, cada pingo é só um tamanho.
// A função devolve um objeto com:
//   avancar(ms)    → avança a simulação e devolve, para cada peça, { dx, dy, angulo } (quanto se mexeu e rodou)
//   chuvaAgora()   → onde está cada pingo da chuva: { x, y, angulo } (o centro, no ecrã)
//   parar()        → liberta o motor de física
// "aleatorio" é Math.random por omissão; nos testes passa-se uma função fixa para dar sempre o mesmo.

const PASSO_MS = 1000 / 60;

export const EFEITOS_DO_ABANAR = [
  { valor: 'cair', nome: 'Tudo a cair', descricao: 'O ecrã solta-se e cai.' },
  { valor: 'explosao', nome: 'Explosão', descricao: 'Tudo salta para os lados.' },
  { valor: 'gravidade-zero', nome: 'Gravidade zero', descricao: 'Tudo flutua devagar.' },
  { valor: 'chuva', nome: 'Chuva de pratos', descricao: 'Os pratos de hoje caem do céu.' },
];
export const EFEITO_POR_OMISSAO = 'cair';

// Quanto puxa a gravidade em cada efeito (1 é o normal do Matter.js).
const GRAVIDADE = { cair: 1.5, explosao: 1.2, 'gravidade-zero': 0, chuva: 1.3 };

export function criarQueda({ pecas = [], largura, chao, efeito = EFEITO_POR_OMISSAO, chuva = [], aleatorio = Math.random }) {
  const tipo = efeito in GRAVIDADE ? efeito : EFEITO_POR_OMISSAO;
  const motor = Matter.Engine.create();
  motor.gravity.y = GRAVIDADE[tipo];

  const fixo = { isStatic: true, friction: 0.8 };
  const paredes = [
    Matter.Bodies.rectangle(largura / 2, chao + 50, largura * 3, 100, fixo), // o chão (por cima da barra dos separadores)
    Matter.Bodies.rectangle(-50, chao / 2, 100, chao * 4, fixo), // parede da esquerda
    Matter.Bodies.rectangle(largura + 50, chao / 2, 100, chao * 4, fixo), // parede da direita
  ];
  // sem gravidade, as peças podiam sair pelo cimo do ecrã: põe-se um teto
  if (tipo === 'gravidade-zero') paredes.push(Matter.Bodies.rectangle(largura / 2, -50, largura * 3, 100, fixo));

  // as peças do ecrã (na chuva ficam paradas: não entram na simulação)
  const comPecas = tipo === 'chuva' ? [] : pecas;
  const meio = { x: largura / 2, y: chao / 2 };
  const corpos = comPecas.map((peca) => {
    const cantos = Math.max(0, Math.min(18, peca.altura / 2 - 1, peca.largura / 2 - 1));
    const corpo = Matter.Bodies.rectangle(peca.x + peca.largura / 2, peca.y + peca.altura / 2, peca.largura, peca.altura, {
      chamfer: { radius: cantos },
      restitution: tipo === 'gravidade-zero' ? 0.9 : 0.32, // sem gravidade saltam muito nas paredes
      friction: tipo === 'gravidade-zero' ? 0.05 : 0.5,
      frictionAir: tipo === 'gravidade-zero' ? 0.004 : 0.008,
    });
    const acaso = () => aleatorio() - 0.5; // de -0,5 a 0,5
    if (tipo === 'explosao') {
      // cada peça salta para longe do meio do ecrã (e um pouco para cima)
      const dx = corpo.position.x - meio.x;
      const dy = corpo.position.y - meio.y;
      const distancia = Math.hypot(dx, dy) || 1;
      const forca = 14 + aleatorio() * 8;
      Matter.Body.setVelocity(corpo, { x: (dx / distancia) * forca, y: (dy / distancia) * forca - 6 });
      Matter.Body.setAngularVelocity(corpo, acaso() * 0.5);
    } else if (tipo === 'gravidade-zero') {
      Matter.Body.setVelocity(corpo, { x: acaso() * 5, y: acaso() * 5 - 0.8 });
      Matter.Body.setAngularVelocity(corpo, acaso() * 0.06);
    } else {
      // um empurrão inicial ao acaso, como se o abanão as tivesse soltado
      Matter.Body.setVelocity(corpo, { x: acaso() * 5, y: -1.5 - aleatorio() * 3.5 });
      Matter.Body.setAngularVelocity(corpo, acaso() * 0.14);
    }
    return corpo;
  });

  // os pingos da chuva: círculos que começam acima do ecrã, uns atrás dos outros
  const pingos = (tipo === 'chuva' ? chuva : []).map((tamanho, i) => {
    const raio = tamanho / 2;
    const pingo = Matter.Bodies.circle(raio + aleatorio() * Math.max(0, largura - tamanho), -raio - i * 70 - aleatorio() * 50, raio, {
      restitution: 0.3,
      friction: 0.4,
      frictionAir: 0.01,
    });
    Matter.Body.setVelocity(pingo, { x: (aleatorio() - 0.5) * 2, y: 2 });
    Matter.Body.setAngularVelocity(pingo, (aleatorio() - 0.5) * 0.2);
    return pingo;
  });

  Matter.Composite.add(motor.world, [...paredes, ...corpos, ...pingos]);

  let sobra = 0;
  return {
    avancar(ms) {
      sobra += Math.min(ms, 100);
      while (sobra >= PASSO_MS) {
        Matter.Engine.update(motor, PASSO_MS);
        sobra -= PASSO_MS;
      }
      return corpos.map((corpo, i) => ({
        dx: corpo.position.x - (comPecas[i].x + comPecas[i].largura / 2),
        dy: corpo.position.y - (comPecas[i].y + comPecas[i].altura / 2),
        angulo: corpo.angle,
      }));
    },
    chuvaAgora() {
      return pingos.map((pingo) => ({ x: pingo.position.x, y: pingo.position.y, angulo: pingo.angle }));
    },
    parar() {
      Matter.Composite.clear(motor.world, false);
      Matter.Engine.clear(motor);
    },
  };
}
