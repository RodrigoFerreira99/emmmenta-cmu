// Função "apagar-conta" — corre nos servidores do Supabase (Edge Function, em Deno), NÃO dentro da app.
//
// RGPD (RNF04): apaga a conta de quem faz o pedido e tudo o que é dela. Chamada por apagarContaNoServidor()
// (src/services/conta.js), a partir de "Conta e privacidade".
//
//   { confirmacao: "APAGAR" } → { apagada: true }
//
// Porque é preciso uma função: apagar uma conta exige a chave de administrador do projeto, que nunca pode estar
// na app nem no repositório. Aqui é o próprio Supabase que a dá à função (variável de ambiente).
//
// Regras (a função tem muito poder, por isso é apertada):
//   - só apaga a conta da sessão que faz o pedido: o id vem da sessão confirmada pelo servidor, nunca do pedido;
//   - a palavra-passe tem de ter sido escrita há menos de 10 minutos (a app pede-a antes de chamar a função);
//   - as contas de demonstração (demo-…@emmmenta-demo.pt) não se podem apagar.
//
// Ordem: primeiro as fotografias (o Supabase não deixa apagar uma conta que tenha ficheiros) e só depois a conta.
// Com a conta vão, em cascata, o perfil, o restaurante, os menus, os pratos e as idas. Se as fotografias falharem,
// não se apaga mais nada e pode tentar-se outra vez.

const BUCKET = 'fotos';
const CONFIRMADA_HA_NO_MAXIMO_S = 10 * 60;
const CONTA_DE_DEMONSTRACAO = /^demo-[^@]*@emmmenta-demo\.pt$/i;

const CABECALHOS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function responder(estado, corpo) {
  return new Response(JSON.stringify(corpo), { status: estado, headers: CABECALHOS });
}

// Os cabeçalhos com a chave de administrador (dada pelo Supabase à função). As chaves novas ("sb_secret_…") vão só
// no cabeçalho "apikey"; a antiga (service_role, que deixa de existir no fim de 2026) vai também em "Authorization".
function cabecalhosDeAdministrador() {
  let chave = null;
  try {
    chave = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? null;
  } catch {
    // não é JSON: usa-se a antiga
  }
  chave = chave ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null;
  if (!chave) return null;
  return chave.startsWith('sb_') ? { apikey: chave } : { apikey: chave, Authorization: `Bearer ${chave}` };
}

// A conta da sessão que fez o pedido ({ id, email }), confirmada pelo servidor; null se a sessão não for válida.
async function quemPede(pedido, base) {
  const resposta = await fetch(`${base}/auth/v1/user`, {
    headers: {
      apikey: pedido.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      Authorization: pedido.headers.get('Authorization') ?? '',
    },
  });
  if (!resposta.ok) return null;
  const { id, email } = await resposta.json();
  return id ? { id, email: email ?? '' } : null;
}

// Há quantos segundos foi escrita a palavra-passe desta sessão. O token (já confirmado em quemPede) diz como e
// quando se entrou: amr = [{ method: "password", timestamp: … }]. Devolve Infinity se não disser.
function segundosDesdeAPalavraPasse(pedido) {
  try {
    const token = (pedido.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const meio = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { amr } = JSON.parse(atob(meio));
    const quando = Math.max(...amr.filter((passo) => passo.method === 'password').map((passo) => Number(passo.timestamp)));
    return Number.isFinite(quando) ? Date.now() / 1000 - quando : Infinity;
  } catch {
    return Infinity;
  }
}

// Os caminhos de todos os ficheiros de uma pasta e das pastas que tiver dentro (por exemplo <conta>/pratos/…).
async function listarFotografias(base, administrador, pasta) {
  const caminhos = [];
  for (let offset = 0; ; offset += 100) {
    const resposta = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { ...administrador, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: pasta, limit: 100, offset }),
    });
    if (!resposta.ok) throw new Error(`Storage (listar) respondeu ${resposta.status}`);
    const itens = await resposta.json();
    for (const item of itens) {
      const caminho = `${pasta}/${item.name}`;
      // uma pasta vem sem id
      if (item.id) caminhos.push(caminho);
      else caminhos.push(...(await listarFotografias(base, administrador, caminho)));
    }
    if (itens.length < 100) return caminhos;
  }
}

async function apagarFotografias(base, administrador, caminhos) {
  for (let inicio = 0; inicio < caminhos.length; inicio += 100) {
    const resposta = await fetch(`${base}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { ...administrador, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: caminhos.slice(inicio, inicio + 100) }),
    });
    if (!resposta.ok) throw new Error(`Storage (apagar) respondeu ${resposta.status}`);
  }
}

Deno.serve(async (pedido) => {
  if (pedido.method === 'OPTIONS') return new Response('ok', { headers: CABECALHOS });
  if (pedido.method !== 'POST') return responder(405, { erro: 'Pedido inválido.' });

  let corpo = null;
  try {
    corpo = await pedido.json();
  } catch {
    // tratado em baixo como pedido inválido
  }
  if (corpo?.confirmacao !== 'APAGAR') return responder(400, { erro: 'Pedido inválido.' });

  const base = Deno.env.get('SUPABASE_URL');
  const administrador = cabecalhosDeAdministrador();
  if (!administrador) return responder(503, { erro: 'Apagar a conta ainda não está disponível.' });

  try {
    const conta = await quemPede(pedido, base);
    if (!conta) return responder(401, { erro: 'A tua sessão expirou. Termina a sessão e entra outra vez.' });
    if (CONTA_DE_DEMONSTRACAO.test(conta.email)) return responder(403, { erro: 'As contas de demonstração não se podem apagar.' });
    if (segundosDesdeAPalavraPasse(pedido) > CONFIRMADA_HA_NO_MAXIMO_S) {
      return responder(403, { erro: 'Escreve outra vez a palavra-passe para confirmar.' });
    }

    const fotografias = await listarFotografias(base, administrador, conta.id);
    await apagarFotografias(base, administrador, fotografias);

    const resposta = await fetch(`${base}/auth/v1/admin/users/${encodeURIComponent(conta.id)}`, { method: 'DELETE', headers: administrador });
    if (!resposta.ok) throw new Error(`Auth (apagar) respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 200)}`);

    return responder(200, { apagada: true });
  } catch (erro) {
    // o motivo técnico fica nos registos da função (painel do Supabase), não vai para a app
    console.error('Erro ao apagar a conta:', erro?.message ?? erro);
    return responder(502, { erro: 'Não foi possível apagar a conta agora. Tenta outra vez daqui a pouco.' });
  }
});
