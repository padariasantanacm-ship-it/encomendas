// ENCOMENDAS DA PADARIA — envia o aviso (push) para os celulares quando um pedido é criado, alterado ou cancelado.
// O app chama esta função logo depois de salvar. Só funciona para quem está logado na conta da padaria.
//
// Segredos necessários (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ex.: mailto:email-da-padaria@gmail.com)
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function quando(data: string, hora: string | null) {
  const d = new Date(data + "T12:00:00Z");
  return `${DIAS[d.getUTCDay()]} ${data.slice(8, 10)}/${data.slice(5, 7)}${hora ? " às " + hora.slice(0, 5) : ""}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  // Confere se quem chamou está logado na conta da padaria
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quem } = await sb.auth.getUser(token);
  if (!quem?.user) return resposta({ erro: "não autorizado" }, 401);

  const { pedido_id, tipo = "novo", endpoint_origem = null } = await req.json().catch(() => ({}));
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

  let titulo = "🔔 Teste", corpo = "Os avisos de pedido estão funcionando neste celular.", tag = "teste";
  if (tipo !== "teste") {
    const { data: p, error } = await sb.from("pedidos")
      .select("*, itens:itens_pedido(descricao, quantidade, categoria:categorias(emoji))").eq("id", pedido_id).single();
    if (error || !p) return resposta({ erro: "pedido não encontrado" }, 404);
    const itens = (p.itens ?? []).map((i: any) => `${i.categoria?.emoji ?? ""} ${i.quantidade ? i.quantidade + " " : ""}${i.descricao}`.trim()).join(" · ");
    titulo = tipo === "cancelado" ? `❌ Pedido #${p.id} CANCELADO — ${p.cliente}`
      : tipo === "alterado" ? `✏️ Pedido #${p.id} alterado — ${p.cliente}`
      : `🆕 Novo pedido #${p.id} — ${p.cliente}`;
    corpo = `${itens}\n📅 ${quando(p.entrega_data, p.entrega_hora)} · ${p.tipo_entrega === "entrega" ? "entrega" : "retirada"}`;
    tag = `pedido-${p.id}`;
  }

  const { data: aparelhos } = await sb.from("push_aparelhos").select("*");
  // Teste vai só para o próprio celular; pedido vai para todos, menos o celular que anotou
  const alvos = (aparelhos ?? []).filter((a) => tipo === "teste" ? a.endpoint === endpoint_origem : a.endpoint !== endpoint_origem);

  let enviados = 0;
  await Promise.all(alvos.map(async (a) => {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        JSON.stringify({ titulo, corpo, tag }), { TTL: 60 * 60 * 24, urgency: "high" });
      enviados++;
    } catch (err: any) {
      if (err?.statusCode === 404 || err?.statusCode === 410) await sb.from("push_aparelhos").delete().eq("id", a.id); // app desinstalado
      else console.error("push falhou", err?.statusCode, err?.body);
    }
  }));
  return resposta({ enviados, aparelhos: alvos.length });
});
