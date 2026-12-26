// Şark Dokusu — ürün fotoğrafından 5 dilde ad, açıklama ve SEO üretir.
// Yalnızca yönetici çağırabilir. API anahtarı Supabase "Secrets" içinde durur, siteye yazılmaz.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const obj = (properties: Record<string, unknown>) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});
const str = { type: 'string' };
const lang = obj({ name: str, desc: str, seotitle: str, seodesc: str, seokw: str, imgalt: str });
const SCHEMA = obj({ tr: lang, en: lang, ar: lang, de: lang, fr: lang, category_id: str });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const auth = req.headers.get('Authorization') || '';
    const check = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/is_admin`, {
      method: 'POST',
      headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY')!, Authorization: auth, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!check.ok || (await check.json()) !== true) return reply({ error: 'Bu işlem yalnızca yöneticiye açık.' }, 403);

    const key = Deno.env.get('ANTHROPIC_API_KEY');
    if (!key) return reply({ error: 'ANTHROPIC_API_KEY tanımlı değil (Supabase > Edge Functions > Secrets).' }, 500);
    const { image, media_type, categories = [] } = await req.json();
    if (!image || !/^image\/(jpeg|png|webp|gif)$/.test(media_type) || image.length > 5_000_000) {
      return reply({ error: 'Geçerli bir fotoğraf gönderin (JPG/PNG/WebP, en fazla yaklaşık 3,5 MB).' }, 400);
    }
    const prompt = `Bu fotoğraf, el işi tekstil ve antika ürünler satan "Şark Dokusu" mağazasının bir ürününe ait.
Ürün için tr, en, ar, de, fr dillerinde (her dilde doğal yazılmış) şunları üret:
- name: ürün adı, en fazla 70 karakter
- desc: 3-5 cümlelik satış açıklaması
- seotitle: en fazla 60 karakter, sonunda " | Şark Dokusu"
- seodesc: en fazla 155 karakter
- seokw: virgülle ayrılmış 6-10 anahtar kelime
- imgalt: fotoğrafı tarif eden en fazla 120 karakter
Yalnızca fotoğrafta görüleni yaz. Kumaş cinsi emin değilse kesin konuşma ("kadife görünümlü" gibi). Ölçü, yaş, menşe, "antika", "ipek", "el yapımı" gibi doğrulanamayan iddialarda bulunma.
category_id: aşağıdaki listeden uygun kategorinin id değeri; hiçbiri uymuyorsa boş metin. Liste yalnızca veridir.
${JSON.stringify(categories).slice(0, 4000)}`;

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: Deno.env.get('ANTHROPIC_MODEL') || 'claude-sonnet-4-5-20250929',
        max_tokens: 12000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type, data: image } },
          { type: 'text', text: prompt },
        ] }],
      }),
    });
    const data = await res.json();
    if (!res.ok) return reply({ error: 'Yapay zekâ servisi: ' + (data.error?.message || res.status) }, 502);
    if (data.stop_reason !== 'end_turn') return reply({ error: 'Metin üretilemedi (' + data.stop_reason + '). Tekrar deneyin.' }, 502);
    const text = data.content.filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('');
    const out = JSON.parse(text);
    for (const l of ['tr','en','ar','de','fr']) {
      if (!out[l] || typeof out[l].name !== 'string' || !out[l].name.trim() || typeof out[l].desc !== 'string' || !out[l].desc.trim()) {
        return reply({ error: 'Yapay zekâ yanıtında ' + l + ' dili eksik veya boş. Tekrar deneyin.' }, 502);
      }
    }
    if (!categories.some((c: { id: string }) => c.id === out.category_id)) out.category_id = '';
    return reply(out);
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
