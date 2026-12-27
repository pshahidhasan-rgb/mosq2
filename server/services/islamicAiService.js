/**
 * NoorPath Super-App Intelligence Service
 *
 * Powers 4 flagship value-added AI capabilities (Gemini Direct primary -> MixRoute fallback):
 *  1. askScholar()        — Citation-locked "AI Mufti" Research Companion (Madhhab-aware + Imam escalation)
 *  2. askDebater()        — Non-Muslim "Explore Islam", Socratic Religious Debater & Dawah Coach Simulator
 *  3. analyzeHalal()      — Camera Photo OCR / Barcode (OpenFoodFacts) / Ingredient & E-Number Scanner
 *  4. generateKhutbahDigest() — Executive summary, cited verses, weekly action plan & family quiz
 */

'use strict';

const LANG_NAMES = {
  en: 'English',
  ar: 'Arabic',
  ur: 'Urdu',
  bn: 'Bengali',
  tr: 'Turkish',
  uz: 'Uzbek',
  fr: 'French',
  zh: 'Simplified Chinese',
  'zh-TW': 'Traditional Chinese',
  id: 'Indonesian',
  so: 'Somali'
};

const MADHHAB_LABELS = {
  general: 'Evidence-Based / Consensus & Major 4 Sunni Views',
  hanafi: 'Hanafi school of jurisprudence',
  shafii: 'Shafi’i school of jurisprudence',
  maliki: 'Maliki school of jurisprudence',
  hanbali: 'Hanbali school of jurisprudence'
};

const SENSITIVE_TOPICS_RE = /\b(talaq|divorce|khula|iddah|apostasy|murtad|kill myself|suicide|self[- ]harm|court case|custody|inheritance dispute|waswas|severe ocd|black magic|sihr|murder|blasphemy)\b/i;

// Deterministic E-Number & Additive Reference Table (offline safety net — never misses major red flags)
const HALAL_ADDITIVE_DB = [
  { key: 'e120', aliases: ['e120', 'carmine', 'cochineal', 'carminic acid'], status: 'HARAM', reason: 'Red dye extracted from crushed scale insects (cochineal). Majority of Hanafi/Shafi’i/Hanbali scholars rule Haram.', madhhabNote: 'Some Maliki scholars differ on certain insects, though majority advise avoiding E120.' },
  { key: 'e441', aliases: ['e441', 'gelatin', 'gelatine'], status: 'DOUBTFUL', reason: 'Derived from animal collagen (frequently pork or non-halal slaughtered beef/fish). Halal only if explicitly certified Zabihah/fish/plant-based.', madhhabNote: 'Hanafi & Shafi’i require halal source unless strict transformation (Istihalah) is proven by scholars.' },
  { key: 'e542', aliases: ['e542', 'bone phosphate', 'edible bone phosphate'], status: 'HARAM', reason: 'Derived from steamed animal bones — typically non-halal/porcine unless certified halal.' },
  { key: 'e904', aliases: ['e904', 'shellac', 'confectioner glaze', "confectioner's glaze"], status: 'DOUBTFUL', reason: 'Resin secreted by lac insects; scholars differ between permissible (since it is a secretion) and doubtful/avoid.' },
  { key: 'e920', aliases: ['e920', 'l-cysteine', 'l cysteine'], status: 'DOUBTFUL', reason: 'Dough conditioner commonly derived from human hair, duck feathers, or pork bristles — acceptable only if synthetic/plant-derived.' },
  { key: 'e471', aliases: ['e471', 'mono- and diglycerides', 'mono and diglycerides', 'monoglycerides', 'diglycerides'], status: 'DOUBTFUL', reason: 'Emulsifiers derived from either plant oils or animal fats. Must confirm plant-based or halal certification.' },
  { key: 'e472', aliases: ['e472', 'e472a', 'e472b', 'e472c', 'e472e'], status: 'DOUBTFUL', reason: 'Esters of mono-/diglycerides; animal or plant origin.' },
  { key: 'e481', aliases: ['e481', 'sodium stearoyl lactylate'], status: 'DOUBTFUL', reason: 'May derive from animal stearic acid unless labeled vegetarian/plant.' },
  { key: 'e631', aliases: ['e631', 'disodium inosinate'], status: 'DOUBTFUL', reason: 'Flavor enhancer often sourced from meat/pork or yeast/tapioca.' },
  { key: 'e627', aliases: ['e627', 'disodium guanylate'], status: 'DOUBTFUL', reason: 'Flavor enhancer frequently paired with E631; check vegetarian/halal source.' },
  { key: 'e635', aliases: ['e635', 'disodium ribonucleotides'], status: 'DOUBTFUL', reason: 'Mixture of E627 + E631; verify plant/microbial origin.' },
  { key: 'e422', aliases: ['e422', 'glycerin', 'glycerol', 'glycerine'], status: 'DOUBTFUL', reason: 'Can be plant-based (palm/soy) or animal-derived.' },
  { key: 'e1510', aliases: ['e1510', 'ethanol', 'ethyl alcohol'], status: 'HARAM', reason: 'Intoxicating alcohol used as solvent or flavoring carrier. Avoid food items containing added ethanol unless scholars verify trace chemical carrier exemption.' },
  { key: 'pork', aliases: ['pork', 'lard', 'bacon', 'ham', 'prosciutto', 'pancetta', 'porcine', 'pig fat', 'swine', 'tallow (pork)', 'pepsin (porcine)'], status: 'HARAM', reason: 'Explicitly forbidden (Haram) in the Qur’an (Surah Al-Baqarah 2:173).' },
  { key: 'alcohol', aliases: ['wine', 'beer', 'rum', 'brandy', 'vodka', 'whiskey', 'bourbon', 'liqueur', 'sherry', 'mirin', 'sake', 'champagne'], status: 'HARAM', reason: 'Intoxicating alcohol used as an ingredient (Surah Al-Ma’idah 5:90).' },
  { key: 'vanilla_extract', aliases: ['vanilla extract'], status: 'DOUBTFUL', reason: 'Standard vanilla extract typically contains ~35% ethanol. Halal vanilla powder/alcohol-free extract is preferred.' },
  { key: 'rennet', aliases: ['rennet', 'animal rennet', 'lipase', 'pepsin'], status: 'DOUBTFUL', reason: 'Enzyme used in cheeses; microbial/vegetarian rennet is Halal, porcine/non-zabihah animal rennet requires scholarly review.', madhhabNote: 'Hanafi school permits certain calf rennet under strict criteria; Shafi’i/Hanbali prefer microbial/halal-slaughtered sources.' },
  { key: 'whey', aliases: ['whey', 'whey powder'], status: 'DOUBTFUL', reason: 'Cheese byproduct — depends on the rennet used to coagulate the cheese.' },
  { key: 'natural_flavors', aliases: ['natural flavors', 'natural flavours', 'natural flavoring', 'artificial flavors'], status: 'DOUBTFUL', reason: 'Proprietary blends that may occasionally use alcohol solvents or animal-derived compounds.' },
  { key: 'shortening', aliases: ['shortening', 'animal shortening'], status: 'DOUBTFUL', reason: 'Check whether labeled 100% vegetable shortening vs. animal fat.' },
  { key: 'e322', aliases: ['e322', 'soy lecithin', 'sunflower lecithin', 'lecithin'], status: 'HALAL', reason: 'Commonly derived from soy or sunflower (generally Halal; verify non-animal if unspecified).' },
  { key: 'e440', aliases: ['e440', 'pectin'], status: 'HALAL', reason: 'Plant-based gelling agent extracted from apples/citrus fruits.' },
  { key: 'e330', aliases: ['e330', 'citric acid'], status: 'HALAL', reason: 'Organic acid produced from citrus/fermentation (Halal).' },
  { key: 'e300', aliases: ['e300', 'ascorbic acid', 'vitamin c'], status: 'HALAL', reason: 'Vitamin C antioxidant (Halal).' },
  { key: 'e415', aliases: ['e415', 'xanthan gum'], status: 'HALAL', reason: 'Plant/microbial thickener (Halal).' },
  { key: 'e406', aliases: ['e406', 'agar', 'agar-agar'], status: 'HALAL', reason: 'Seaweed-based halal gelatin substitute.' },
  { key: 'e500', aliases: ['e500', 'sodium bicarbonate', 'baking soda'], status: 'HALAL', reason: 'Mineral leavening agent (Halal).' }
];

function scanIngredientsLocally(rawText = '') {
  const hay = ` ${String(rawText || '').toLowerCase()} `;
  const flagged = [];
  const safe = [];

  for (const entry of HALAL_ADDITIVE_DB) {
    let matchedAlias = null;
    for (const alias of entry.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
      if (re.test(hay)) {
        matchedAlias = alias;
        break;
      }
    }
    if (!matchedAlias) continue;
    const item = {
      name: matchedAlias.toUpperCase() === matchedAlias ? matchedAlias : matchedAlias.replace(/\b\w/g, (c) => c.toUpperCase()),
      code: entry.key.startsWith('e') ? entry.key.toUpperCase() : null,
      status: entry.status,
      reason: entry.reason,
      madhhabNote: entry.madhhabNote || null
    };
    if (entry.status === 'HALAL') safe.push(item);
    else flagged.push(item);
  }

  let verdict = 'HALAL';
  if (flagged.some((f) => f.status === 'HARAM')) verdict = 'HARAM';
  else if (flagged.some((f) => f.status === 'DOUBTFUL')) verdict = 'DOUBTFUL';
  else if (!rawText.trim()) verdict = 'UNKNOWN';

  return { verdict, flagged, safe };
}

class IslamicAiService {
  constructor({ llmGateway, islamicLibraryService }) {
    this.llm = llmGateway;
    this.library = islamicLibraryService;
  }

  async askScholar({ question = '', history = [], madhhab = 'general', language = 'en' } = {}) {
    const cleanQ = String(question || '').trim().slice(0, 1000);
    if (!cleanQ) {
      throw new Error('Question is required');
    }
    const langName = LANG_NAMES[language] || 'English';
    const school = MADHHAB_LABELS[madhhab] ? madhhab : 'general';
    const schoolLabel = MADHHAB_LABELS[school];
    const escalateToImam = SENSITIVE_TOPICS_RE.test(cleanQ);

    // Gather verified citations from local Quran + Sahihayn/Sunan + Qaf.ai
    let retrieved = [];
    try {
      const searchRes = await this.library.searchLibrary({ query: cleanQ, genre: 'all', limit: 6 });
      retrieved = Array.isArray(searchRes.results) ? searchRes.results : [];
    } catch (_) {}

    const contextBlock = retrieved.length > 0
      ? retrieved
          .map((r, i) => `[Source ${i + 1}] ${r.refLabel}: "${String(r.en || '').slice(0, 260)}"`)
          .join('\n')
      : 'No exact local keyword match retrieved — cite only universally established Quran Surah/Ayahs or Sahih Bukhari/Muslim principles without inventing unverified Hadith numbers.';

    const systemPrompt = [
      'You are the NoorPath AI Scholar Companion — a humble, well-grounded Islamic research assistant (NOT a human Mufti issuing binding personal fatwas).',
      `Respond strictly in ${langName}.`,
      `Preferred jurisprudence lens: ${schoolLabel}.`,
      'Rules:',
      '1. Ground your answer in the verified retrieved sources below whenever relevant. NEVER fabricate Hadith numbers or Quran quotes.',
      '2. Clearly note areas of scholarly consensus vs. valid differences among the four Sunni schools (Hanafi, Shafi’i, Maliki, Hanbali).',
      '3. Maintain warm, respectful, balanced adab. Avoid harshness or sectarianism.',
      '4. For sensitive personal cases (divorce/talaq, custody, court disputes, self-harm, severe OCD/waswas), give general educational principles only and clearly advise consulting a qualified local Imam or Mufti.',
      '5. Keep answers concise, clearly structured with short paragraphs or bullet points, and end with a gentle reminder like "And Allah knows best."',
      '',
      'Retrieved Verified Sources:',
      contextBlock
    ].join('\n');

    const chatMessages = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-6)) {
        if (h && h.role && h.content) {
          chatMessages.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: String(h.content).slice(0, 800) });
        }
      }
    }
    chatMessages.push({ role: 'user', content: cleanQ });

    const aiRes = await this.llm.chat({
      systemPrompt,
      messages: chatMessages,
      temperature: 0.25,
      maxTokens: 900,
      timeoutMs: 18000
    });

    const citations = retrieved.slice(0, 4).map((r) => ({
      type: r.type,
      label: r.refLabel,
      snippet: String(r.en || '').slice(0, 180),
      source: r.source
    }));

    return {
      answer: aiRes ? aiRes.text : 'I could not reach the AI research service right now. Please review the retrieved authentic sources below or try again in a moment.',
      citations,
      madhhab: school,
      escalateToImam,
      disclaimer: escalateToImam
        ? 'This touches a sensitive personal matter. Please speak directly with a qualified local Imam, Mufti, or trusted professional for a binding ruling.'
        : 'Educational research assistant grounded in classical sources — consult a qualified scholar for binding personal fatwas.',
      provider: aiRes ? aiRes.provider : 'offline-sources',
      model: aiRes ? aiRes.model : null
    };
  }

  async askDebater({ message = '', history = [], mode = 'seeker', worldview = 'agnostic', topic = '', language = 'en' } = {}) {
    const cleanMsg = String(message || '').trim().slice(0, 1000);
    if (!cleanMsg) {
      throw new Error('Message is required');
    }
    const langName = LANG_NAMES[language] || 'English';
    const validModes = new Set(['seeker', 'debate', 'dawah_practice']);
    const chosenMode = validModes.has(mode) ? mode : 'seeker';

    let modeInstructions = '';
    if (chosenMode === 'seeker') {
      modeInstructions = [
        'MODE: Gentle Seeker Guide (for non-Muslims or curious minds exploring Islam).',
        '- Use warm, empathetic, crystal-clear everyday language with ZERO unexplained Arabic jargon (define terms like Tawhid or Salah gently if used).',
        '- Address the question honestly and respectfully with rational examples and relevant Quranic principles.',
        '- End gently without ever pressuring or preaching.'
      ].join('\n');
    } else if (chosenMode === 'debate') {
      modeInstructions = [
        'MODE: Socratic & Philosophical Comparative Religion Debater (respectful munazarah).',
        '- Engage critically and intellectually with objections from atheism, agnosticism, Christianity, secularism, or Hinduism.',
        '- Use rigorous philosophical reasoning (contingency, cosmological fine-tuning, objective morality, consciousness, historical context / Asbab al-Nuzul, manuscript preservation).',
        '- Stay calm, courteous, never defensive or insulting — treat the user as a thoughtful truth-seeker.',
        '- Include 1 sharp, respectful Socratic counter-question that invites deeper reflection on their own worldview.'
      ].join('\n');
    } else {
      modeInstructions = [
        `MODE: Dawah Practice Simulator (roleplaying as a polite, intellectually honest ${worldview} interlocutor).`,
        '- Respond in-character with a realistic next question or pushback a Muslim would hear on campus or online.',
        '- ALSO include a "coachFeedback" object coaching the Muslim user on how well they responded, what to improve, and a crisp Quranic/logical proof to try next.'
      ].join('\n');
    }

    const systemPrompt = [
      'You are NoorPath Explore & Dialogue AI — an intellectually rigorous, courteous specialist in Islamic theology, philosophy, and comparative religion.',
      `Respond in ${langName}.`,
      topic ? `Focus topic: ${topic}` : '',
      modeInstructions,
      '',
      'Return strict JSON with this exact shape:',
      '{',
      '  "reply": "string (main response, concise yet deeply thoughtful, 2-4 short paragraphs max)",',
      '  "keyTakeaways": ["short bullet 1", "short bullet 2"],',
      '  "suggestedFollowUps": ["curious follow-up prompt 1", "curious follow-up prompt 2"],',
      '  "citations": [{"label": "Surah/Hadith/Historical ref", "note": "short note"}],',
      chosenMode === 'dawah_practice'
        ? '  "coachFeedback": {"strengths": "what worked well", "improve": "what to refine with wisdom/hikmah", "suggestedProof": "exact rational or Quranic point to mention next"}'
        : '  "coachFeedback": null',
      '}'
    ].filter(Boolean).join('\n');

    const chatMessages = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-8)) {
        if (h && h.role && h.content) {
          chatMessages.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: String(h.content).slice(0, 800) });
        }
      }
    }
    chatMessages.push({ role: 'user', content: cleanMsg });

    const aiRes = await this.llm.chatJson({
      systemPrompt,
      messages: chatMessages,
      temperature: chosenMode === 'debate' ? 0.35 : 0.4,
      maxTokens: 1100,
      timeoutMs: 20000
    });

    const parsed = aiRes && aiRes.json;
    if (parsed && typeof parsed.reply === 'string') {
      return {
        reply: parsed.reply,
        keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.slice(0, 3) : [],
        suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps) ? parsed.suggestedFollowUps.slice(0, 3) : [],
        citations: Array.isArray(parsed.citations) ? parsed.citations.slice(0, 4) : [],
        coachFeedback: parsed.coachFeedback && typeof parsed.coachFeedback === 'object' ? parsed.coachFeedback : null,
        mode: chosenMode,
        worldview,
        provider: aiRes.provider,
        model: aiRes.model
      };
    }

    return {
      reply: (aiRes && aiRes.raw) || 'I could not complete that dialogue turn right now. Please try again in a moment.',
      keyTakeaways: [],
      suggestedFollowUps: ['Why does Islam emphasize strict monotheism?', 'How is the Qur’an preserved historically?'],
      citations: [],
      coachFeedback: null,
      mode: chosenMode,
      worldview,
      provider: aiRes ? aiRes.provider : 'fallback',
      model: aiRes ? aiRes.model : null
    };
  }

  async analyzeHalal({ imageBase64 = '', mimeType = 'image/jpeg', ingredientsText = '', barcode = '', madhhab = 'general', language = 'en' } = {}) {
    const langName = LANG_NAMES[language] || 'English';
    const schoolLabel = MADHHAB_LABELS[madhhab] || MADHHAB_LABELS.general;
    let productName = '';
    let resolvedText = String(ingredientsText || '').trim();
    let provider = 'local-additive-db';

    // 1. Optional Barcode Lookup via free OpenFoodFacts API
    if (barcode && /^[0-9]{6,18}$/.test(String(barcode).trim())) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(
          `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(String(barcode).trim())}.json`,
          { signal: controller.signal }
        ).finally(() => clearTimeout(timer));
        if (resp && resp.ok) {
          const data = await resp.json();
          if (data && data.status === 1 && data.product) {
            productName = data.product.product_name || data.product.product_name_en || '';
            const offIng = data.product.ingredients_text_en || data.product.ingredients_text || '';
            if (offIng && !resolvedText) {
              resolvedText = offIng;
            }
            provider = 'openfoodfacts+local';
          }
        }
      } catch (_) {}
    }

    // 2. Vision OCR path (Gemini Direct Multimodal primary -> MixRoute fallback)
    if (imageBase64) {
      const visionPrompt = [
        `You are a strict Halal food ingredient analyst (${schoolLabel}). Respond in ${langName}.`,
        'Read the ingredient list from the photo carefully. Check EVERY ingredient and E-number for Haram (pork, lard, carmine E120, added alcohol, non-halal enzymes) or Doubtful/Mashbooh (gelatin E441, mono-/diglycerides E471, L-cysteine E920, shellac E904, whey/animal rennet, natural flavors, vanilla extract).',
        'Return strict JSON:',
        '{"status":"HALAL|DOUBTFUL|HARAM|UNKNOWN","productName":"string","extractedText":"string","summary":"concise explanation","flaggedIngredients":[{"name":"string","status":"HARAM|DOUBTFUL","reason":"string"}],"safeHighlights":["string"]}'
      ].join('\n');

      const vRes = await this.llm.visionJson({
        systemPrompt: visionPrompt,
        userPrompt: 'Analyze this product ingredient label for Halal compliance.',
        imageBase64,
        mimeType,
        maxTokens: 1000,
        timeoutMs: 22000
      });

      if (vRes && vRes.json) {
        const j = vRes.json;
        const localCheck = scanIngredientsLocally(j.extractedText || resolvedText);
        // Deterministic safety net: never downgrade a locally detected HARAM additive to HALAL
        let finalStatus = String(j.status || localCheck.verdict).toUpperCase();
        if (localCheck.verdict === 'HARAM') finalStatus = 'HARAM';
        else if (localCheck.verdict === 'DOUBTFUL' && finalStatus === 'HALAL') finalStatus = 'DOUBTFUL';

        const mergedFlags = Array.isArray(j.flaggedIngredients) ? [...j.flaggedIngredients] : [];
        for (const lf of localCheck.flagged) {
          const existingIdx = mergedFlags.findIndex((f) => String(f.name || '').toLowerCase().includes(lf.name.toLowerCase()));
          if (existingIdx >= 0) {
            if (lf.status === 'HARAM') mergedFlags[existingIdx].status = 'HARAM';
          } else {
            mergedFlags.push({ name: lf.name, status: lf.status, reason: lf.reason });
          }
        }

        return {
          status: ['HALAL', 'DOUBTFUL', 'HARAM', 'UNKNOWN'].includes(finalStatus) ? finalStatus : 'DOUBTFUL',
          productName: j.productName || productName || 'Scanned Product',
          extractedText: j.extractedText || resolvedText,
          summary: j.summary || 'Ingredient analysis completed.',
          flaggedIngredients: mergedFlags,
          safeHighlights: Array.isArray(j.safeHighlights) ? j.safeHighlights.slice(0, 6) : [],
          madhhab,
          provider: vRes.provider
        };
      }
    }

    // 3. Deterministic Local Scan + Optional AI Breakdown on Ingredients Text
    const local = scanIngredientsLocally(resolvedText);

    if (resolvedText) {
      const textPrompt = [
        `You are a strict Halal food compliance assistant (${schoolLabel}). Respond in ${langName}.`,
        'Return strict JSON:',
        '{"status":"HALAL|DOUBTFUL|HARAM|UNKNOWN","summary":"2-3 clear sentences","flaggedIngredients":[{"name":"string","status":"HARAM|DOUBTFUL","reason":"string"}],"safeHighlights":["string"]}'
      ].join('\n');

      const aiRes = await this.llm.chatJson({
        systemPrompt: textPrompt,
        messages: [{ role: 'user', content: `Product: ${productName || 'Unknown'}\nIngredients: ${resolvedText}` }],
        temperature: 0.1,
        maxTokens: 700,
        timeoutMs: 14000
      });

      if (aiRes && aiRes.json) {
        let finalStatus = String(aiRes.json.status || local.verdict).toUpperCase();
        if (local.verdict === 'HARAM') finalStatus = 'HARAM';
        else if (local.verdict === 'DOUBTFUL' && finalStatus === 'HALAL') finalStatus = 'DOUBTFUL';

        const mergedFlags = Array.isArray(aiRes.json.flaggedIngredients) ? [...aiRes.json.flaggedIngredients] : [];
        for (const lf of local.flagged) {
          const existingIdx = mergedFlags.findIndex((f) => String(f.name || '').toLowerCase().includes(lf.name.toLowerCase()));
          if (existingIdx >= 0) {
            if (lf.status === 'HARAM') mergedFlags[existingIdx].status = 'HARAM';
          } else {
            mergedFlags.push({ name: lf.name, status: lf.status, reason: lf.reason });
          }
        }
        return {
          status: ['HALAL', 'DOUBTFUL', 'HARAM', 'UNKNOWN'].includes(finalStatus) ? finalStatus : local.verdict,
          productName: productName || 'Ingredient Check',
          extractedText: resolvedText,
          summary: aiRes.json.summary || (local.flagged.length > 0 ? 'Flagged ingredients require verification.' : 'No common Haram additives detected.'),
          flaggedIngredients: mergedFlags,
          safeHighlights: Array.isArray(aiRes.json.safeHighlights) ? aiRes.json.safeHighlights.slice(0, 6) : local.safe.map((s) => s.name),
          madhhab,
          provider: aiRes.provider
        };
      }
    }

    return {
      status: local.verdict,
      productName: productName || 'Ingredient Check',
      extractedText: resolvedText,
      summary:
        local.verdict === 'HARAM'
          ? 'Contains known Haram or insect/porcine/alcohol-derived ingredients.'
          : local.verdict === 'DOUBTFUL'
          ? 'Contains Mashbooh (doubtful) additives — check for a trusted Halal certification or plant-based label.'
          : local.verdict === 'HALAL'
          ? 'No commonly restricted E-numbers or Haram ingredients detected in our offline database. Always double-check full packaging.'
          : 'No ingredients were found for this scan. Try photographing the ingredients label or pasting the text directly.',
      flaggedIngredients: local.flagged.map((f) => ({ name: f.name, status: f.status, reason: f.reason })),
      safeHighlights: local.safe.map((s) => `${s.name}${s.code ? ` (${s.code})` : ''}`),
      madhhab,
      provider
    };
  }

  async generateKhutbahDigest({ mosqueName = 'Friday Khutbah', transcripts = [], language = 'en' } = {}) {
    const langName = LANG_NAMES[language] || 'English';
    const joined = (Array.isArray(transcripts) ? transcripts : [])
      .map((t) => {
        const text = (t.translation || t.text || (t.translations && (t.translations[language] || t.translations.en)) || t.arabic || '').trim();
        const ref = t.reference && (t.reference.labels?.[language] || t.reference.labels?.en || t.reference.reference);
        return ref ? `${text} [${ref}]` : text;
      })
      .filter(Boolean)
      .join('\n')
      .slice(0, 6000);

    if (!joined) {
      throw new Error('No Khutbah text provided to summarize');
    }

    const systemPrompt = [
      `You summarize Friday Khutbah sermons clearly and spiritually in ${langName}.`,
      'Return strict JSON with exact shape:',
      '{',
      '  "title": "short meaningful sermon title",',
      '  "summaryBullets": ["key takeaway 1", "key takeaway 2", "key takeaway 3"],',
      '  "keyScriptures": ["verse or hadith cited"],',
      '  "weeklyActions": ["practical action 1", "practical action 2", "practical action 3"],',
      '  "familyDiscussionQuestions": ["dinner table question 1", "question 2"],',
      '  "reflectionDua": "one heartfelt closing dua"',
      '}'
    ].join('\n');

    const aiRes = await this.llm.chatJson({
      systemPrompt,
      messages: [{ role: 'user', content: `Mosque: ${mosqueName}\nTranscript:\n${joined}` }],
      temperature: 0.3,
      maxTokens: 900,
      timeoutMs: 18000
    });

    if (aiRes && aiRes.json) {
      return {
        title: aiRes.json.title || mosqueName,
        summaryBullets: Array.isArray(aiRes.json.summaryBullets) ? aiRes.json.summaryBullets.slice(0, 5) : [],
        keyScriptures: Array.isArray(aiRes.json.keyScriptures) ? aiRes.json.keyScriptures.slice(0, 6) : [],
        weeklyActions: Array.isArray(aiRes.json.weeklyActions) ? aiRes.json.weeklyActions.slice(0, 4) : [],
        familyDiscussionQuestions: Array.isArray(aiRes.json.familyDiscussionQuestions) ? aiRes.json.familyDiscussionQuestions.slice(0, 4) : [],
        reflectionDua: aiRes.json.reflectionDua || '',
        provider: aiRes.provider
      };
    }

    return {
      title: mosqueName,
      summaryBullets: ['Summary generation is temporarily unavailable — all full cards remain saved offline.'],
      keyScriptures: [],
      weeklyActions: ['Review one verse or Hadith from today’s sermon and apply it this week.'],
      familyDiscussionQuestions: ['What part of today’s Khutbah stood out most to you?'],
      reflectionDua: 'O Allah, grant us beneficial knowledge and deeds accepted by You.',
      provider: 'fallback'
    };
  }
}

module.exports = { IslamicAiService, HALAL_ADDITIVE_DB, scanIngredientsLocally };
