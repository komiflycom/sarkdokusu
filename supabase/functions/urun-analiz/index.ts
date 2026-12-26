// Şark Dokusu — ürün fotoğrafından içerik ve toplu çeviri/SEO üretimi.
// Yalnızca Supabase yöneticisi çağırabilir. ANTHROPIC_API_KEY sadece Edge Function Secret'tır.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", ...extraHeaders },
  });

const objectSchema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const stringSchema = { type: "string" };
const tagsSchema = { type: "array", items: stringSchema };

const languageImageSchema = objectSchema({
  name: stringSchema,
  desc: stringSchema,
  seotitle: stringSchema,
  seodesc: stringSchema,
  seokw: stringSchema,
  imgalt: stringSchema,
});
const socialLanguageSchema = objectSchema({
  name: stringSchema,
  tags: tagsSchema,
});
const socialSchema = objectSchema({
  tr: socialLanguageSchema,
  en: socialLanguageSchema,
  ar: socialLanguageSchema,
  de: socialLanguageSchema,
  fr: socialLanguageSchema,
});
const languageBulkSchema = objectSchema({
  name: stringSchema,
  desc: stringSchema,
  seotitle: stringSchema,
  seodesc: stringSchema,
});

const IMAGE_SCHEMA = objectSchema({
  tr: languageImageSchema,
  en: languageImageSchema,
  ar: languageImageSchema,
  de: languageImageSchema,
  fr: languageImageSchema,
  social: socialSchema,
  category_id: stringSchema,
});
const BULK_SCHEMA = objectSchema({
  tr: languageBulkSchema,
  en: languageBulkSchema,
  ar: languageBulkSchema,
  de: languageBulkSchema,
  fr: languageBulkSchema,
  social: socialSchema,
});

const LANGS = ["tr", "en", "ar", "de", "fr"] as const;
type Lang = typeof LANGS[number];

async function isAdmin(authorization: string): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey || !authorization) return false;

  const response = await fetch(`${url}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (!response.ok) return false;
  return (await response.json()) === true;
}

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value) {
    const tag = String(raw ?? "").replace(/^#+/, "").replace(/[^\p{L}\p{M}\p{N}_]/gu, "");
    const key = tag.toLocaleLowerCase();
    if (tag && !seen.has(key)) {
      seen.add(key);
      tags.push(`#${tag}`);
    }
  }
  return tags;
}

function validateSocial(data: any): boolean {
  return !!data && LANGS.every((lang) =>
    data[lang] &&
    typeof data[lang].name === "string" &&
    data[lang].name.trim().length > 0 &&
    cleanTags(data[lang].tags).length === 5
  );
}

async function callClaude(prompt: string, schema: Record<string, unknown>, image?: { data: string; media_type: string }) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY tanımlı değil. Supabase > Edge Functions > Secrets bölümüne ekleyin.");

  const content: Array<Record<string, unknown>> = [];
  if (image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: image.media_type, data: image.data },
    });
  }
  content.push({ type: "text", text: prompt });

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-6",
      max_tokens: 12000,
      output_config: { format: { type: "json_schema", schema } },
      messages: [{ role: "user", content }],
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result?.error?.message || `Anthropic API hatası (${response.status})`;
    const retryAfter = Number(response.headers.get("retry-after") || 0);
    if (response.status === 429 || response.status >= 500) {
      return { error: message, status: response.status, retry_after: retryAfter };
    }
    throw new Error(message);
  }

  if (result.stop_reason !== "end_turn") {
    throw new Error(`Yapay zekâ yanıtı tamamlanmadı (${result.stop_reason || "bilinmeyen neden"}).`);
  }
  const text = (result.content || [])
    .filter((item: any) => item.type === "text")
    .map((item: any) => item.text)
    .join("");
  if (!text) throw new Error("Yapay zekâ boş yanıt verdi.");
  return JSON.parse(text);
}

function bulkPrompt(input: any): string {
  const name = String(input.name || "").trim().slice(0, 300);
  const desc = String(input.desc || "").trim().slice(0, 5000);
  const avoid = Array.isArray(input.avoid) ? input.avoid.slice(0, 30) : [];
  return `Şark Dokusu adlı el işi tekstil ve ev dekorasyonu mağazası için mevcut ürünü 5 dilde tamamla.
Kaynak ürün adı: ${name}
Kaynak ürün açıklaması: ${desc || "Açıklama verilmedi."}

Her dil için:
- name: doğal ve doğru ürün adı, en fazla 120 karakter.
- desc: 3-5 cümlelik doğal ürün açıklaması. Kaynakta olmayan kumaş, ölçü, yaş, menşe, antika, ipek veya el yapımı iddiaları uydurma.
- seotitle: SEO başlığı, en fazla 60 karakter, mümkünse sonunda " | Şark Dokusu".
- seodesc: SEO açıklaması, en fazla 155 karakter.

Diller: tr Türkçe, en İngilizce, ar Arapça, de Almanca, fr Fransızca.
Sosyal alanında her dil için name alanına o dildeki ürün adını, tags alanına TAM 5 farklı ve ilgili hashtag yaz.
Hashtagler ilgili dilde olsun, # işareti kullanma. Marka etiketi olarak her dilde uygun yazımla Şark Dokusu markasını ekleyebilirsin.
Aşağıdaki mevcut hashtag kümelerini tekrar etme: ${JSON.stringify(avoid).slice(0, 5000)}
Yalnızca fotoğraf/kaynak metnin desteklediği bilgileri kullan.`;
}

function imagePrompt(input: any): string {
  const categories = Array.isArray(input.categories) ? input.categories.slice(0, 80) : [];
  const sellerNotes = String(input.seller_notes || "").trim().slice(0, 1500);
  const otherNames = Array.isArray(input.other_names) ? input.other_names.slice(0, 20) : [];
  return `Bu fotoğraf, el işi tekstil ve ev dekorasyonu ürünleri satan "Şark Dokusu" mağazasının bir ürününe ait.
Ürün için tr, en, ar, de, fr dillerinde doğal ve doğru içerik üret:
- name: ürün adı, en fazla 120 karakter.
- desc: 3-5 cümlelik satış açıklaması.
- seotitle: en fazla 60 karakter, sonunda " | Şark Dokusu".
- seodesc: en fazla 155 karakter.
- seokw: virgülle ayrılmış 6-10 anahtar kelime.
- imgalt: fotoğrafı tarif eden en fazla 120 karakter.
Ayrıca social alanında her dil için name alanına o dildeki ürün adını, tags alanına TAM 5 farklı hashtag yaz. Hashtagleri ilgili dilde üret ve # işareti koyma.
category_id: aşağıdaki listeden uygun kategorinin id değeri; hiçbiri uymuyorsa boş metin.
Yalnızca fotoğrafta görüleni yaz. Kumaş cinsi emin değilse kesin konuşma ("kadife görünümlü" gibi). Ölçü, yaş, menşe, "antika", "ipek", "el yapımı" gibi doğrulanamayan iddialarda bulunma.
Satıcı notları: ${sellerNotes || "Yok"}
Benzer ürün adları (aynısını üretme): ${JSON.stringify(otherNames).slice(0, 2000)}
Kategori listesi (yalnızca veri): ${JSON.stringify(categories).slice(0, 4000)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "Yalnızca POST isteği kabul edilir." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!(await isAdmin(authorization))) {
      return reply({ error: "Bu işlem yalnızca yöneticiye açık." }, 403);
    }

    const input = await req.json();
    if (!input || typeof input !== "object") {
      return reply({ error: "Geçersiz istek." }, 400);
    }

    if (input.mode === "bulk") {
      if (!String(input.name || "").trim()) {
        return reply({ error: "Türkçe ürün adı boş." }, 400);
      }
      const result = await callClaude(bulkPrompt(input), BULK_SCHEMA);
      if (result && result.error) {
        return reply(result, result.status || 502, result.retry_after ? { "Retry-After": String(result.retry_after) } : {});
      }
      if (!validateSocial(result.social) || !LANGS.every((lang) =>
        result[lang] &&
        typeof result[lang].name === "string" && result[lang].name.trim() &&
        typeof result[lang].desc === "string" && result[lang].desc.trim() &&
        typeof result[lang].seotitle === "string" && result[lang].seotitle.trim() &&
        typeof result[lang].seodesc === "string" && result[lang].seodesc.trim()
      )) {
        return reply({ error: "Yapay zekâ eksik veya geçersiz içerik üretti. Tekrar deneyin." }, 502);
      }
      LANGS.forEach((lang) => {
        result.social[lang].tags = cleanTags(result.social[lang].tags);
        result.social[lang].name = result[lang].name;
      });
      return reply(result);
    }

    const image = String(input.image || "");
    const mediaType = String(input.media_type || "");
    if (!image || !/^image\/(jpeg|png|webp|gif)$/.test(mediaType) || image.length > 5_000_000) {
      return reply({ error: "Geçerli bir fotoğraf gönderin (JPG/PNG/WebP, yaklaşık en fazla 3,5 MB)." }, 400);
    }

    const result = await callClaude(imagePrompt(input), IMAGE_SCHEMA, {
      data: image,
      media_type: mediaType,
    });
    if (result && result.error) {
      return reply(result, result.status || 502, result.retry_after ? { "Retry-After": String(result.retry_after) } : {});
    }
    if (!validateSocial(result.social) || !LANGS.every((lang) =>
      result[lang] &&
      typeof result[lang].name === "string" && result[lang].name.trim() &&
      typeof result[lang].desc === "string" && result[lang].desc.trim()
    )) {
      return reply({ error: "Yapay zekâ eksik veya geçersiz içerik üretti. Tekrar deneyin." }, 502);
    }

    const categoryIds = new Set(
      (Array.isArray(input.categories) ? input.categories : [])
        .map((category: any) => String(category?.id ?? ""))
    );
    if (!categoryIds.has(String(result.category_id || ""))) result.category_id = "";
    LANGS.forEach((lang) => {
      result.social[lang].tags = cleanTags(result.social[lang].tags);
      result.social[lang].name = result[lang].name;
    });
    return reply(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = /ANTHROPIC_API_KEY/.test(message) ? 500 : 502;
    return reply({ error: message }, status);
  }
});
