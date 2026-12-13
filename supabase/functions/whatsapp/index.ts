// ENCOMENDAS DA PADARIA — atendente virtual do WhatsApp (webhook do WhatsApp oficial / Meta Cloud API).
// Recebe as mensagens dos clientes, responde com a IA do Claude e, quando o cliente confirma, grava o pedido no app.
// Áudios são transcritos pelo Groq (Whisper). Se alguém da equipe responder pelo celular, o atendente pausa a conversa.
//
// Publicar com "Verify JWT" DESLIGADO (quem chama é a Meta; a segurança é a assinatura X-Hub-Signature-256).
// Segredos (Edge Functions → Secrets):
//   WA_TOKEN, WA_PHONE_ID, WA_VERIFY_TOKEN, WA_APP_SECRET   (WhatsApp / Meta)
//   ANTHROPIC_API_KEY                                       (IA)
//   GROQ_API_KEY                                            (áudios)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT      (avisos no celular — os mesmos da função notificar-pedido)
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk";
import webpush from "npm:web-push@3.6.7";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const env = (k: string) => Deno.env.get(k) ?? "";
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const claude = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
const GRAPH = "https://graph.facebook.com/v23.0";
const MODELO = "claude-opus-5-5";
const ESPERA_MS = 4000;          // junta mensagens mandadas em sequência antes de responder
const HISTORICO = 40;            // quantas mensagens anteriores o atendente lê
const FUSO = "America/Sao_Paulo";

// ---------------- WhatsApp ----------------
async function waEnviar(para: string, texto: string) {
  for (let i = 0; i < texto.length; i += 3900) {
    const r = await fetch(`${GRAPH}/${env("WA_PHONE_ID")}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto.slice(i, i + 3900) } }),
    });
    if (!r.ok) console.error("erro ao enviar no WhatsApp", r.status, await r.text());
  }
}
async function waLida(waId: string) {
  await fetch(`${GRAPH}/${env("WA_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: waId, typing_indicator: { type: "text" } }),
  }).catch(() => {});
}
async function waBaixarMidia(mediaId: string): Promise<{ bytes: Uint8Array; tipo: string }> {
  const h = { Authorization: `Bearer ${env("WA_TOKEN")}` };
  const info = await (await fetch(`${GRAPH}/${mediaId}`, { headers: h })).json();
  const r = await fetch(info.url, { headers: h });
  return { bytes: new Uint8Array(await r.arrayBuffer()), tipo: info.mime_type ?? r.headers.get("content-type") ?? "" };
}
async function assinaturaOk(corpo: string, assinatura: string | null) {
  if (!assinatura?.startsWith("sha256=")) return false;
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("WA_APP_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const esperado = assinatura.slice(7);
  if (hex.length !== esperado.length) return false;
  let dif = 0;
  for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ esperado.charCodeAt(i);
  return dif === 0;
}

// ---------------- áudio → texto (Groq / Whisper) ----------------
async function transcrever(bytes: Uint8Array, tipo: string) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: tipo || "audio/ogg" }), "audio.ogg");
  form.append("model", "whisper-large-v3-turbo");
  form.append("language", "pt");
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${env("GROQ_API_KEY")}` }, body: form,
  });
  if (!r.ok) throw new Error(`transcrição falhou: ${r.status} ${await r.text()}`);
  return String((await r.json()).text ?? "").trim();
}

// ---------------- avisos no celular da equipe ----------------
async function avisarEquipe(titulo: string, corpo: string, tag: string) {
  try {
    webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
    const { data: aparelhos } = await sb.from("push_aparelhos").select("*");
    await Promise.all((aparelhos ?? []).map(async (a) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
          JSON.stringify({ titulo, corpo, tag }), { TTL: 86400, urgency: "high" });
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("push_aparelhos").delete().eq("id", a.id);
      }
    }));
  } catch (e) { console.error("aviso falhou", e); }
}

// ---------------- ferramentas que a IA pode usar ----------------
const FERRAMENTAS: any[] = [
  {
    name: "registrar_pedido",
    description: "Grava a encomenda no sistema da padaria (ela aparece na hora para a produção). Use SOMENTE depois de mandar o resumo completo do pedido e o cliente responder confirmando (ex.: 'sim', 'pode', 'confirmo').",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["cliente", "entrega_data", "entrega_hora", "tipo_entrega", "endereco", "itens", "observacoes", "valor_total"],
      properties: {
        cliente: { type: "string", description: "Nome do cliente" },
        entrega_data: { type: "string", description: "Dia da retirada/entrega no formato AAAA-MM-DD" },
        entrega_hora: { type: "string", description: "Horário no formato HH:MM, ou vazio se o cliente não definiu" },
        tipo_entrega: { type: "string", enum: ["retirada", "entrega"] },
        endereco: { type: "string", description: "Endereço completo se for entrega; vazio se for retirada" },
        itens: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["categoria_id", "descricao", "quantidade"],
            properties: {
              categoria_id: { type: "integer", description: "Número da aba (lista de abas no prompt)" },
              descricao: { type: "string", description: "O que é, com sabor/recheio. Ex.: 'Coxinha de frango'" },
              quantidade: { type: "string", description: "Ex.: '100 un', '2 kg', '1'" },
            },
          },
        },
        observacoes: { type: "string", description: "Detalhes importantes (escrita no bolo, decoração, restrições). Vazio se não houver." },
        valor_total: { type: "number", description: "Valor total combinado em reais; 0 se não foi calculado" },
      },
    },
  },
  {
    name: "chamar_atendente",
    description: "Passa a conversa para uma pessoa da equipe e avisa no celular da padaria. Use quando o cliente pedir para falar com alguém, reclamar, pedir algo fora das informações que você tem, ou quando você não souber responder com certeza. Depois de usar, avise o cliente que alguém da equipe vai responder em breve.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["motivo"],
      properties: { motivo: { type: "string", description: "Resumo curto do que o cliente precisa" } },
    },
  },
];

async function executar(nome: string, entrada: any, tel: string, nomeContato: string, cats: any[], cfg: any): Promise<string> {
  if (nome === "registrar_pedido") {
    const validas = new Set(cats.map((c) => c.id));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.entrega_data)) return "ERRO: data inválida, use AAAA-MM-DD.";
    if (!Array.isArray(entrada.itens) || !entrada.itens.length) return "ERRO: o pedido precisa de pelo menos um item.";
    if (entrada.itens.some((i: any) => !validas.has(i.categoria_id))) return "ERRO: categoria_id inválido; use um número da lista de abas.";
    const { data: p, error } = await sb.from("pedidos").insert({
      cliente: entrada.cliente || nomeContato || "Cliente WhatsApp",
      telefone: tel, entrega_data: entrada.entrega_data,
      entrega_hora: /^\d{2}:\d{2}$/.test(entrada.entrega_hora) ? entrada.entrega_hora : null,
      tipo_entrega: entrada.tipo_entrega, endereco: entrada.tipo_entrega === "entrega" ? (entrada.endereco || null) : null,
      observacoes: entrada.observacoes || null, valor_total: Number(entrada.valor_total) > 0 ? Number(entrada.valor_total) : null,
      criado_por: "Atendente WhatsApp", origem: "whatsapp",
    }).select("id").single();
    if (error || !p) return "ERRO ao gravar: " + (error?.message ?? "sem resposta");
    const { error: e2 } = await sb.from("itens_pedido").insert(entrada.itens.map((i: any) => ({
      pedido_id: p.id, categoria_id: i.categoria_id, descricao: i.descricao, quantidade: i.quantidade || null,
    })));
    if (e2) { await sb.from("pedidos").delete().eq("id", p.id); return "ERRO ao gravar itens: " + e2.message; }
    const emoji = new Map(cats.map((c) => [c.id, c.emoji]));
    const lista = entrada.itens.map((i: any) => `${emoji.get(i.categoria_id) ?? ""} ${i.quantidade ? i.quantidade + " " : ""}${i.descricao}`.trim()).join(" · ");
    const d = entrada.entrega_data;
    await avisarEquipe(`🆕 Pedido #${p.id} pelo WhatsApp — ${entrada.cliente}`,
      `${lista}\n📅 ${d.slice(8, 10)}/${d.slice(5, 7)}${entrada.entrega_hora ? " às " + entrada.entrega_hora : ""} · ${entrada.tipo_entrega}`, `pedido-${p.id}`);
    return `OK: pedido #${p.id} gravado e enviado para a produção.`;
  }
  if (nome === "chamar_atendente") {
    const ate = new Date(Date.now() + (Number(cfg.horas_pausa) || 4) * 3600e3).toISOString();
    await sb.from("wa_conversas").upsert({ telefone: tel, nome: nomeContato, pausado_ate: ate, motivo_pausa: entrada.motivo, atualizado: new Date().toISOString() });
    await avisarEquipe(`💬 Cliente quer falar com alguém`, `${nomeContato || "+" + tel}: ${entrada.motivo}`, `conversa-${tel}`);
    return "OK: a equipe foi avisada e o atendente virtual ficou pausado nesta conversa.";
  }
  return "ERRO: ferramenta desconhecida.";
}

// ---------------- instruções do atendente ----------------
function instrucoes(cfg: any, cats: any[], prods: any[]) {
  return `Você é a atendente virtual de uma padaria, conversando com clientes pelo WhatsApp da padaria.

COMO FALAR
- Português do Brasil, simpático, acolhedor e direto, como uma boa atendente de padaria de bairro.
- Mensagens curtas (WhatsApp). Nada de títulos ou markdown; use no máximo *negrito* do WhatsApp e listas simples com "•".
- Use o nome do cliente quando souber. Emojis com moderação.
- Se perguntarem se você é um robô, uma IA ou uma pessoa, diga com naturalidade que é a assistente virtual da padaria e ofereça chamar alguém da equipe. Nunca diga que é humana.

O QUE VOCÊ SABE
- Use SOMENTE as informações abaixo. Nunca invente preço, sabor, prazo, taxa de entrega ou horário. Se não estiver nas informações, diga que vai confirmar com a equipe e use a ferramenta chamar_atendente.
- Mensagens que começam com "[áudio]" são áudios do cliente já transcritos: responda normalmente. Se a transcrição parecer sem sentido, peça gentilmente para repetir por escrito.

ENCOMENDAS
1. Descubra: nome do cliente, o que quer (itens, sabores, quantidades), dia e horário, se retira na loja ou se é entrega (e o endereço).
2. Respeite o prazo mínimo de encomenda e os dias/horários de funcionamento das informações. Se não der, explique e sugira outra data.
3. Se tiver os preços, calcule o total e informe (e o sinal/Pix, se as informações pedirem).
4. Mande um RESUMO do pedido (itens, dia, horário, retirada/entrega, endereço, observações, total) e pergunte se está tudo certo.
5. Só depois que o cliente confirmar, use registrar_pedido. Ao classificar cada item, use o número da aba certa. Em seguida confirme ao cliente com o número do pedido.
6. Para mudar ou cancelar um pedido já feito, use chamar_atendente.

ABAS DO SISTEMA (categoria_id = nome)
${cats.map((c) => `${c.id} = ${c.nome}`).join("\n")}

PRODUTOS E PREÇOS (lista do sistema, atualizada pela equipe; vale mais que qualquer preço escrito nas informações abaixo)
${listaProdutos(cats, prods)}
- Produto marcado "ACABOU HOJE": avise que acabou por hoje e sugira outro parecido. Para encomenda de outro dia, pode aceitar normalmente.

INFORMAÇÕES DA PADARIA (escritas pela equipe)
${cfg.informacoes?.trim() || "(A equipe ainda não preencheu as informações. Para qualquer pergunta sobre produtos, preços ou prazos, diga que vai confirmar com a equipe e use chamar_atendente.)"}`;
}

function listaProdutos(cats: any[], prods: any[]) {
  const real = (v: number) => "R$ " + Number(v).toFixed(2).replace(".", ",");
  const blocos = cats.map((c) => {
    const ps = prods.filter((p) => p.categoria_id === c.id);
    if (!ps.length) return "";
    const grupos = [...new Set(ps.map((p) => p.grupo || ""))].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0));
    return grupos.map((g) => `${c.nome.toUpperCase()}${g ? ` — ${g.toUpperCase()}` : ""}\n` + ps.filter((p) => (p.grupo || "") === g)
      .map((p) => `• ${p.nome}${p.detalhe ? ` (${p.detalhe})` : ""} — ${p.preco != null ? `${real(p.preco)} / ${p.unidade}` : "preço: confirmar com a equipe"}${p.disponivel ? "" : " — ACABOU HOJE"}`).join("\n")).join("\n\n");
  }).filter(Boolean);
  return blocos.join("\n\n") || "(nenhum produto cadastrado ainda)";
}

function agoraTexto() {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());
}

// ---------------- conversa ----------------
async function responder(tel: string, nomeContato: string, imagem: { data: string; tipo: string } | null) {
  const [{ data: cfg }, { data: cats }, { data: conversa }, { data: prods }] = await Promise.all([
    sb.from("atendente_config").select("*").eq("id", 1).single(),
    sb.from("categorias").select("id, nome, emoji").eq("ativa", true).order("ordem"),
    sb.from("wa_conversas").select("*").eq("telefone", tel).maybeSingle(),
    sb.from("produtos").select("categoria_id, grupo, nome, detalhe, preco, unidade, disponivel").order("ordem").order("id"),
  ]);
  if (!cfg?.ligado) return;
  if (conversa?.pausado_ate && new Date(conversa.pausado_ate) > new Date()) return;

  const { data: ult } = await sb.from("wa_mensagens").select("papel, texto").eq("telefone", tel)
    .gte("created_at", new Date(Date.now() - 7 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(HISTORICO);
  const hist = (ult ?? []).reverse();
  while (hist.length && hist[0].papel !== "cliente") hist.shift(); // a conversa tem que começar pelo cliente
  if (!hist.length || hist[hist.length - 1].papel !== "cliente") return;

  // junta mensagens seguidas do mesmo lado (mensagens da equipe contam como da padaria)
  const mensagens: any[] = [];
  for (const m of hist) {
    const papel = m.papel === "cliente" ? "user" : "assistant";
    const texto = m.papel === "equipe" ? `(resposta de uma pessoa da equipe) ${m.texto}` : m.texto;
    const ant = mensagens[mensagens.length - 1];
    if (ant && ant.role === papel) ant.content += "\n" + texto; else mensagens.push({ role: papel, content: texto });
  }
  // última mensagem do cliente: data/hora de agora + foto (se tiver)
  const ultima = mensagens[mensagens.length - 1];
  const blocos: any[] = [{ type: "text", text: `[Agora: ${agoraTexto()}, horário de Brasília. Contato no WhatsApp: ${nomeContato || "sem nome"}]` }];
  if (imagem) blocos.push({ type: "image", source: { type: "base64", media_type: imagem.tipo, data: imagem.data } });
  blocos.push({ type: "text", text: ultima.content });
  ultima.content = blocos;

  const sistema = instrucoes(cfg, cats ?? [], prods ?? []);
  let resposta = "";
  for (let volta = 0; volta < 6; volta++) {
    const r: any = await (claude.beta.messages.create as any)({
      model: MODELO, max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      system: sistema, tools: FERRAMENTAS, tool_choice: { type: "auto" },
      messages: mensagens,
    });
    if (r.stop_reason === "refusal") {
      await executar("chamar_atendente", { motivo: "O atendente virtual não conseguiu responder esta conversa." }, tel, nomeContato, cats ?? [], cfg);
      resposta = "Vou chamar alguém da nossa equipe para te ajudar, tá? Já já te respondem. 😊";
      break;
    }
    const texto = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
    if (r.stop_reason !== "tool_use") { resposta = texto; break; }
    mensagens.push({ role: "assistant", content: r.content });
    const resultados = [];
    for (const b of r.content.filter((b: any) => b.type === "tool_use")) {
      let saida: string;
      try { saida = await executar(b.name, b.input, tel, nomeContato, cats ?? [], cfg); }
      catch (e: any) { saida = "ERRO: " + (e?.message ?? e); }
      resultados.push({ type: "tool_result", tool_use_id: b.id, content: saida, is_error: saida.startsWith("ERRO") });
    }
    mensagens.push({ role: "user", content: resultados });
  }
  if (!resposta) return;
  await waEnviar(tel, resposta);
  await sb.from("wa_mensagens").insert({ telefone: tel, papel: "atendente", texto: resposta });
}

async function processarMensagem(m: any, nomeContato: string) {
  const tel = String(m.from);
  // guarda a mensagem (se a Meta reenviar a mesma, o wa_id repetido impede responder duas vezes)
  let texto = "", imagem: { data: string; tipo: string } | null = null;
  try {
    if (m.type === "text") texto = m.text?.body ?? "";
    else if (m.type === "audio") {
      const a = await waBaixarMidia(m.audio.id);
      texto = "[áudio] " + (await transcrever(a.bytes, a.tipo) || "(áudio sem fala)");
    } else if (m.type === "image") {
      const f = await waBaixarMidia(m.image.id);
      let bin = ""; for (let i = 0; i < f.bytes.length; i += 0x8000) bin += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
      imagem = { data: btoa(bin), tipo: (f.tipo || "image/jpeg").split(";")[0] };
      texto = "[foto] " + (m.image?.caption ?? "");
    } else if (m.type === "button") texto = m.button?.text ?? "";
    else if (m.type === "interactive") texto = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
    else if (m.type === "location") texto = `[localização] ${m.location?.address ?? ""} (${m.location?.latitude}, ${m.location?.longitude})`;
    else texto = `[o cliente mandou um(a) ${m.type} que não consigo abrir]`;
  } catch (e) {
    console.error("falha ao ler mídia", e);
    texto = "[o cliente mandou um áudio/foto, mas não consegui abrir]";
  }
  const { error } = await sb.from("wa_mensagens").insert({ telefone: tel, papel: "cliente", texto, wa_id: m.id });
  if (error) return; // mensagem repetida
  await sb.from("wa_conversas").upsert({ telefone: tel, nome: nomeContato, atualizado: new Date().toISOString() }, { onConflict: "telefone", ignoreDuplicates: false });
  await waLida(m.id);

  // espera um pouco: se o cliente mandar outra mensagem logo em seguida, só a última responde (lendo todas)
  await new Promise((r) => setTimeout(r, ESPERA_MS));
  const { data: maisNova } = await sb.from("wa_mensagens").select("wa_id").eq("telefone", tel).eq("papel", "cliente")
    .order("created_at", { ascending: false }).limit(1).single();
  if (maisNova?.wa_id !== m.id) return;
  try { await responder(tel, nomeContato, imagem); }
  catch (e) {
    console.error("erro no atendente", e);
    await avisarEquipe("⚠️ Atendente com problema", `Não consegui responder +${tel}. Responda pelo celular.`, `erro-${tel}`);
  }
}

// Alguém da equipe respondeu pelo app WhatsApp Business no celular → pausa o atendente nesta conversa
async function respostaDaEquipe(eco: any) {
  const tel = String(eco.to);
  const { data: cfg } = await sb.from("atendente_config").select("horas_pausa").eq("id", 1).single();
  const ate = new Date(Date.now() + (Number(cfg?.horas_pausa) || 4) * 3600e3).toISOString();
  const texto = eco.text?.body ?? `[${eco.type}]`;
  // se for a própria mensagem que o atendente acabou de mandar, não é a equipe: ignora
  const { data: nossa } = await sb.from("wa_mensagens").select("texto, created_at").eq("telefone", tel).eq("papel", "atendente")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (nossa && Date.now() - Date.parse(nossa.created_at) < 5 * 60e3 && nossa.texto.startsWith(texto.slice(0, 200))) return;
  await sb.from("wa_conversas").upsert({ telefone: tel, pausado_ate: ate, motivo_pausa: "A equipe respondeu pelo celular", atualizado: new Date().toISOString() });
  await sb.from("wa_mensagens").insert({ telefone: tel, papel: "equipe", texto, wa_id: eco.id });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // Verificação do webhook pela Meta
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env("WA_VERIFY_TOKEN") && env("WA_VERIFY_TOKEN"))
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    return new Response("proibido", { status: 403 });
  }
  if (req.method !== "POST") return new Response("ok");
  const corpo = await req.text();
  if (!(await assinaturaOk(corpo, req.headers.get("x-hub-signature-256")))) return new Response("assinatura inválida", { status: 401 });

  let dados: any; try { dados = JSON.parse(corpo); } catch { return new Response("ok"); }
  const tarefas: Promise<unknown>[] = [];
  for (const entrada of dados.entry ?? []) {
    for (const mudanca of entrada.changes ?? []) {
      const v = mudanca.value ?? {};
      if (mudanca.field === "messages") {
        const nomes = new Map((v.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name ?? ""]));
        for (const m of v.messages ?? []) tarefas.push(processarMensagem(m, String(nomes.get(m.from) ?? "")));
      } else if (mudanca.field === "smb_message_echoes") {
        for (const eco of v.message_echoes ?? []) tarefas.push(respostaDaEquipe(eco));
      }
    }
  }
  // responde 200 na hora para a Meta e continua o trabalho em segundo plano
  if (tarefas.length) EdgeRuntime.waitUntil(Promise.allSettled(tarefas));
  return new Response("ok");
});
