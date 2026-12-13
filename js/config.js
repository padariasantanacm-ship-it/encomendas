// CONFIGURAÇÃO DO APP DE ENCOMENDAS
// A chave "anon" do Supabase é pública: pode ficar aqui. Quem protege os dados é o login + RLS no banco.
// NUNCA coloque aqui a chave service_role nem a chave PRIVADA de push.
// Com URL e chave vazias, o app funciona em "modo de teste" (dados só neste navegador).
window.PADARIA_CONFIG = {
  NOME: "Encomendas",          // nome que aparece no topo do app
  SUPABASE_URL: "https://rsvsobgoqcwvoysgvnaa.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJzdnNvYmdvcWN3dm95c2d2bmFhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNzIwMzUsImV4cCI6MjExMjc0ODAzNX0.sVn6qwc1cO286kw5QJthK6kIEQMsmjrxfyxiWqZnV9E",
  VAPID_PUBLIC_KEY: "BF-7mr-lntjowuUbEiq8E0X5qyg9H36ucz-OPyRJkd6vxqj1alflBV2V4NAfmtqBjnbY4Cafy0Qv8WV6yKOi134"         // chave PÚBLICA de push (a privada fica só nos Secrets do Supabase)
};
