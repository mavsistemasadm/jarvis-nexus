/* ══════════════════════════════════════════════════════
   PUBLICAR NOS GRUPOS DE WHATSAPP (08/12/2026)

   "Manda no grupo da Mentoria que a aula de quinta mudou para as 20h."
   Texto livre, num ou mais grupos onde o número que publica é ADMIN.
   O convite de live continua pela Academy (academy_grupos_anunciar); isto é
   para o resto: aviso, recado, link, lembrete.

   Quem publica é o "Suporte Nexus" (final 5528), admin da Mentoria Viver de
   Perícia, dos Membros Fundadores e de A Última Chamada #3 em 08/12/2026. A
   instância foi recriada como _r3 (a antiga "opera_b52f881e38bc_suporte" não
   existe mais na Evolution). WHATSAPP_GRUPOS_INSTANCIA troca sem deploy.

   ⚠️ Mensagem em grupo não tem desfazer: PROPÕE e espera o sim (lib/acoes.js).
   O jid vem da lista que a Evolution devolve agora, nunca do modelo: um grupo
   que o número não administra é recusado antes de propor.
   ══════════════════════════════════════════════════════ */
const acoes = require('./acoes');

const INSTANCIA = () => (process.env.WHATSAPP_GRUPOS_INSTANCIA || '').trim() || 'opera_b52f881e38bc_suporte_r3';
const BASE = () => String(process.env.EVOLUTION_API_URL || '').replace(/\/+$/, '');

function disponivel() { return !!(BASE() && process.env.EVOLUTION_API_KEY); }

async function evolution(caminho, opcoes = {}) {
  const r = await fetch(`${BASE()}${caminho}`, {
    ...opcoes,
    headers: { 'Content-Type': 'application/json', apikey: process.env.EVOLUTION_API_KEY, ...(opcoes.headers || {}) },
  });
  const texto = await r.text();
  let corpo; try { corpo = JSON.parse(texto); } catch (_) { corpo = texto; }
  if (!r.ok) throw new Error(`Evolution ${r.status}: ${String(texto).slice(0, 200)}`);
  return corpo;
}

/* Os grupos em que o número é admin. O participante pode vir como número
   (@s.whatsapp.net) ou como lid; por isso a conferência é pelo ownerJid e,
   sem ele, pelo próprio campo phoneNumber. */
async function gruposAdmin() {
  const inst = INSTANCIA();
  const info = await evolution(`/instance/fetchInstances?instanceName=${encodeURIComponent(inst)}`);
  const dono = info && info[0];
  if (!dono) throw new Error(`a instância ${inst} não existe na Evolution`);
  if (dono.connectionStatus !== 'open') throw new Error(`a instância ${inst} está desconectada (${dono.connectionStatus})`);
  const eu = String(dono.ownerJid || '').split('@')[0];
  const grupos = await evolution(`/group/fetchAllGroups/${encodeURIComponent(inst)}?getParticipants=true`);
  return (Array.isArray(grupos) ? grupos : []).map((g) => {
    const p = (g.participants || []).find((x) => [x.id, x.jid, x.phoneNumber].some((v) => String(v || '').split('@')[0] === eu));
    return { jid: g.id, nome: g.subject, membros: g.size || (g.participants || []).length, so_admins_falam: !!g.announce, admin: !!(p && p.admin) };
  });
}

acoes.registrar('whatsapp_grupo_publicar', async (e) => {
  const inst = INSTANCIA();
  const feitos = [], falhas = [];
  for (const g of e.grupos) {
    try {
      await evolution(`/message/sendText/${encodeURIComponent(inst)}`, { method: 'POST', body: JSON.stringify({ number: g.jid, text: e.texto }) });
      feitos.push(g.nome);
    } catch (err) { falhas.push(`${g.nome}: ${err.message}`); }
  }
  return { publicado_em: feitos, falhas };
});

const FERRAMENTAS = [
  {
    def: {
      name: 'whatsapp_grupos_publicaveis',
      description: 'Os grupos de WhatsApp onde o número que publica (Suporte Nexus, final 5528) é ADMIN e pode mandar mensagem: nome, jid, membros e se só admins falam. Use antes de whatsapp_grupo_publicar e quando ele perguntar "em quais grupos você publica?".',
      input_schema: { type: 'object', properties: {} },
    },
    run: async () => {
      try {
        const todos = await gruposAdmin();
        return { numero: 'Suporte Nexus (final 5528)', grupos: todos.filter((g) => g.admin), sem_admin: todos.filter((g) => !g.admin).map((g) => g.nome) };
      } catch (e) { return { erro: e.message }; }
    },
  },
  {
    def: {
      name: 'whatsapp_grupo_publicar',
      description: 'PROPÕE publicar um texto em um ou mais grupos de WhatsApp (os de whatsapp_grupos_publicaveis), pelo número Suporte Nexus. Se o Marlos não disse o grupo, PERGUNTE qual, dizendo os nomes; não escolha por ele. Escreva o texto final, pronto para o grupo, sem markdown pesado (negrito do WhatsApp é *assim*); se ele ditou o texto, use as palavras dele. O resumo mostra o texto e os grupos. Mensagem em grupo não tem desfazer. Para convite de live use academy_grupos_anunciar.',
      input_schema: {
        type: 'object',
        properties: {
          grupos: { type: 'array', items: { type: 'string' }, description: 'Nomes dos grupos, como em whatsapp_grupos_publicaveis.' },
          texto: { type: 'string', description: 'A mensagem inteira, como vai sair.' },
        },
        required: ['grupos', 'texto'],
      },
    },
    run: async (i, ctx) => {
      const texto = String(i.texto || '').trim();
      if (!texto) return { erro: 'texto vazio' };
      if (!Array.isArray(i.grupos) || !i.grupos.length) return { erro: 'diga em qual grupo' };
      let todos;
      try { todos = await gruposAdmin(); } catch (e) { return { erro: e.message }; }
      const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
      const escolhidos = [], problemas = [];
      for (const pedido of i.grupos) {
        const achados = todos.filter((g) => norm(g.nome) === norm(pedido));
        const g = achados[0] || (todos.filter((x) => norm(x.nome).includes(norm(pedido))).length === 1 ? todos.find((x) => norm(x.nome).includes(norm(pedido))) : null);
        if (!g) { problemas.push(`não achei um grupo só chamado "${pedido}"`); continue; }
        if (!g.admin) { problemas.push(`o número não é admin em "${g.nome}"`); continue; }
        if (!escolhidos.some((x) => x.jid === g.jid)) escolhidos.push({ jid: g.jid, nome: g.nome });
      }
      if (problemas.length) return { erro: problemas.join('; '), grupos_disponiveis: todos.filter((g) => g.admin).map((g) => g.nome) };
      return acoes.propor('whatsapp_grupo_publicar', { grupos: escolhidos, texto: texto.slice(0, 4000) },
        `Publicar em ${escolhidos.map((g) => g.nome).join(', ')}:\n\n${texto.slice(0, 4000)}\n\nNão tem desfazer.`, ctx);
    },
  },
];

module.exports = { FERRAMENTAS, disponivel, gruposAdmin };
