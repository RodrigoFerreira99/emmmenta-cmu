// RF01 — validação do formulário de login / registo / recuperação, antes de falar com o servidor.
// É uma função simples (sem rede), por isso é fácil de testar: ver tests/validarConta.test.js.

// Formato mínimo de um email: algo@algo.algo, sem espaços.
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Tamanho mínimo das palavras-passe NOVAS (criar conta e recuperar). O Supabase aceita a partir de 6,
// mas recomenda pelo menos 8; a proteção contra palavras-passe já divulgadas na internet só existe
// no plano pago do Supabase, por isso a app pede 8. Ao entrar não se verifica: contas antigas com
// 6 ou 7 caracteres continuam a funcionar.
export const TAMANHO_MINIMO_PALAVRA_PASSE = 8;

/**
 * Devolve um objeto com uma mensagem por cada campo errado (objeto vazio = tudo certo).
 * "modo" diz que campos existem no ecrã:
 *   'entrar'           → email, palavraPasse
 *   'criar'            → nome, email, palavraPasse
 *   'pedirCodigo'      → email
 *   'novaPalavraPasse' → email, codigo, palavraPasse (a nova)
 */
export function validarConta({ modo, nome, email, palavraPasse, codigo }) {
  const erros = {};

  if (modo === 'criar' && !(nome ?? '').trim()) erros.nome = 'Escreve o teu nome.';

  const emailLimpo = (email ?? '').trim();
  if (!emailLimpo) erros.email = 'Escreve o teu email.';
  else if (!EMAIL_VALIDO.test(emailLimpo)) erros.email = 'Este email não parece válido.';

  // O código que chega por email só tem números (6 por omissão).
  if (modo === 'novaPalavraPasse' && !/^\d{6,10}$/.test((codigo ?? '').trim())) {
    erros.codigo = 'Escreve o código que recebeste por email (só números).';
  }

  if (modo !== 'pedirCodigo') {
    if (!palavraPasse) {
      erros.palavraPasse = 'Escreve a palavra-passe.';
    } else if (modo !== 'entrar' && palavraPasse.length < TAMANHO_MINIMO_PALAVRA_PASSE) {
      // Ao entrar não verificamos o tamanho: quem decide se está certa é o servidor.
      erros.palavraPasse = `A palavra-passe tem de ter pelo menos ${TAMANHO_MINIMO_PALAVRA_PASSE} caracteres.`;
    }
  }

  return erros;
}

/** "Conta e privacidade": valida o nome da conta. Devolve a mensagem de erro, ou null se estiver certo. */
export function validarNome(nome) {
  const limpo = (nome ?? '').trim();
  if (!limpo) return 'Escreve o teu nome.';
  if (limpo.length > 60) return 'O nome pode ter no máximo 60 caracteres.';
  return null;
}

/**
 * "Conta e privacidade": valida a mudança de palavra-passe. Devolve um objeto com uma mensagem por cada campo
 * errado (atual, nova, repetida). Objeto vazio = tudo certo. Se a atual está mesmo certa, só o servidor sabe.
 */
export function validarMudancaDePalavraPasse({ atual, nova, repetida }) {
  const erros = {};
  if (!atual) erros.atual = 'Escreve a palavra-passe atual.';
  if (!nova) erros.nova = 'Escreve a palavra-passe nova.';
  else if (nova.length < TAMANHO_MINIMO_PALAVRA_PASSE) erros.nova = `A palavra-passe tem de ter pelo menos ${TAMANHO_MINIMO_PALAVRA_PASSE} caracteres.`;
  else if (nova === atual) erros.nova = 'A palavra-passe nova tem de ser diferente da atual.';
  if (nova && repetida !== nova) erros.repetida = 'As duas palavras-passe novas não são iguais.';
  return erros;
}
