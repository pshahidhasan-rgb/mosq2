/**
 * Unified Multi-Provider LLM, Vision & Audio Transcription Gateway
 *
 * Strict Provider Priority Order:
 *  1. Google Gemini Direct (GEMINI_API_KEY) — gemini-3.5-flash-lite -> gemini-3.1-flash-lite -> gemini-flash-lite-latest -> gemini-3.8-flash
 *     Supports multi-turn chat, multimodal Vision OCR, and native Audio transcription.
 *  2. MixRoute Gateway (MIXROUTE_API_KEY) — gemini-3.5-flash-lite -> qwen3.6-flash -> deepseek-v4-flash
 *  3. Groq Direct (GROQ_API_KEY) — llama-3.3-70b-versatile
 *  4. OpenAI Direct (OPENAI_API_KEY) — gpt-4o-mini
 *  5. OpenRouter (OPENROUTER_API_KEY) — configured model
 */

'use strict';

function cleanKey(k) {
  if (!k || typeof k !== 'string') return '';
  const trimmed = k.trim();
  if (!trimmed || trimmed.includes('your_') || trimmed.includes('placeholder')) return '';
  return trimmed;
}

async function fetchJsonTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  // Try direct parse
  try {
    return JSON.parse(trimmed);
  } catch (_) {}
  // Try fenced ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch (_) {}
  }
  // Try outermost { ... } or [ ... ]
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch (_) {}
  }
  return null;
}

class LlmGateway {
  constructor() {
    this.geminiKey = cleanKey(process.env.GEMINI_API_KEY);
    this.geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    this.geminiModels = Array.from(new Set([
      this.geminiModel,
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-flash-lite-latest',
      'gemini-3.8-flash'
    ]));

    this.mixrouteKey = cleanKey(process.env.MIXROUTE_API_KEY);
    this.mixrouteBaseUrl = (process.env.MIXROUTE_BASE_URL || 'https://api.mixroute.ai/v1').replace(/\/+$/, '');
    this.mixrouteModel = (process.env.MIXROUTE_MODEL || 'gemini-3.5-flash-lite').trim();
    this.mixrouteModels = Array.from(new Set([
      this.mixrouteModel,
      'qwen3.6-flash',
      'deepseek-v4-flash'
    ]));

    this.groqKey = cleanKey(process.env.GROQ_API_KEY);
    this.groqModel = (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim();

    this.openaiKey = cleanKey(process.env.OPENAI_API_KEY);
    this.openaiModel = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();

    this.openrouterKey = cleanKey(process.env.OPENROUTER_API_KEY);
    this.openrouterModel = (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct').trim();

    this.deepgramKey = cleanKey(process.env.DEEPGRAM_API_KEY);
    const rawGladia = (process.env.GLADIA_API_KEYS || process.env.GLADIA_API_KEY || '').split(',')[0];
    this.gladiaKey = cleanKey(rawGladia);
  }

  getActiveProviders() {
    const list = [];
    if (this.geminiKey) list.push(`gemini:${this.geminiModel}`);
    if (this.mixrouteKey) list.push(`mixroute:${this.mixrouteModel}`);
    if (this.groqKey) list.push(`groq:${this.groqModel}`);
    if (this.openaiKey) list.push(`openai:${this.openaiModel}`);
    if (this.openrouterKey) list.push(`openrouter:${this.openrouterModel}`);
    return list;
  }

  isConfigured() {
    return this.getActiveProviders().length > 0;
  }

  _normalizeMessages(messages = []) {
    return messages
      .filter((m) => m && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({
        role: m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user',
        content: m.content.trim()
      }));
  }

  async _callGeminiChat({ systemPrompt, messages, temperature, maxTokens, timeoutMs, jsonMode = false }) {
    if (!this.geminiKey) return null;
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));
    const generationConfig = {
      temperature,
      maxOutputTokens: maxTokens
    };
    if (jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }

    for (const model of this.geminiModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`;
      const body = {
        contents,
        generationConfig
      };
      if (systemPrompt) {
        body.systemInstruction = { parts: [{ text: systemPrompt }] };
      }
      const data = await fetchJsonTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        },
        timeoutMs
      );
      const parts =
        data &&
        data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        Array.isArray(data.candidates[0].content.parts)
          ? data.candidates[0].content.parts
          : [];
      const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('').trim();
      if (text) {
        return { text, provider: 'gemini', model };
      }
    }
    return null;
  }

  async _callOpenAiCompat({ baseUrl, apiKey, model, provider, systemPrompt, messages, temperature, maxTokens, timeoutMs, extraHeaders = {} }) {
    if (!apiKey) return null;
    const apiMessages = [];
    if (systemPrompt) apiMessages.push({ role: 'system', content: systemPrompt });
    for (const m of messages) {
      apiMessages.push({ role: m.role, content: m.content });
    }
    const data = await fetchJsonTimeout(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...extraHeaders
        },
        body: JSON.stringify({
          model,
          messages: apiMessages,
          temperature,
          max_tokens: maxTokens
        })
      },
      timeoutMs
    );
    const content =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      typeof data.choices[0].message.content === 'string'
        ? data.choices[0].message.content.trim()
        : '';
    if (content) return { text: content, provider, model };
    return null;
  }

  async chat({ systemPrompt = '', messages = [], temperature = 0.35, maxTokens = 900, timeoutMs = 15000, jsonMode = false } = {}) {
    const normalized = this._normalizeMessages(messages);
    if (normalized.length === 0) return null;

    // 1. Google Gemini Direct (Primary when GEMINI_API_KEY is configured)
    if (this.geminiKey) {
      const res = await this._callGeminiChat({
        systemPrompt,
        messages: normalized,
        temperature,
        maxTokens,
        timeoutMs,
        jsonMode
      });
      if (res) return res;
    }

    // 2. MixRoute Gateway (Primary fallback — already active!)
    if (this.mixrouteKey) {
      for (let i = 0; i < this.mixrouteModels.length; i++) {
        const model = this.mixrouteModels[i];
        const effectiveMax = i === 0 ? maxTokens : Math.max(maxTokens, 1100);
        const res = await this._callOpenAiCompat({
          baseUrl: this.mixrouteBaseUrl,
          apiKey: this.mixrouteKey,
          model,
          provider: 'mixroute',
          systemPrompt,
          messages: normalized,
          temperature,
          maxTokens: effectiveMax,
          timeoutMs
        });
        if (res) return res;
      }
    }

    // 3. Groq Direct
    if (this.groqKey) {
      const res = await this._callOpenAiCompat({
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: this.groqKey,
        model: this.groqModel,
        provider: 'groq',
        systemPrompt,
        messages: normalized,
        temperature,
        maxTokens,
        timeoutMs
      });
      if (res) return res;
    }

    // 4. OpenAI Direct
    if (this.openaiKey) {
      const res = await this._callOpenAiCompat({
        baseUrl: 'https://api.openai.com/v1',
        apiKey: this.openaiKey,
        model: this.openaiModel,
        provider: 'openai',
        systemPrompt,
        messages: normalized,
        temperature,
        maxTokens,
        timeoutMs
      });
      if (res) return res;
    }

    // 5. OpenRouter
    if (this.openrouterKey) {
      const res = await this._callOpenAiCompat({
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: this.openrouterKey,
        model: this.openrouterModel,
        provider: 'openrouter',
        systemPrompt,
        messages: normalized,
        temperature,
        maxTokens,
        timeoutMs,
        extraHeaders: {
          'HTTP-Referer': 'https://noorpath.ai',
          'X-Title': 'NoorPath Super-App'
        }
      });
      if (res) return res;
    }

    return null;
  }

  async chatJson({ systemPrompt = '', messages = [], temperature = 0.2, maxTokens = 1000, timeoutMs = 16000 } = {}) {
    const strictSystem = `${systemPrompt}\nRespond with ONLY valid JSON (no markdown fences, no commentary outside JSON).`.trim();
    const res = await this.chat({
      systemPrompt: strictSystem,
      messages,
      temperature,
      maxTokens,
      timeoutMs,
      jsonMode: true
    });
    if (!res) return null;
    const json = extractJsonObject(res.text);
    return {
      json,
      raw: res.text,
      provider: res.provider,
      model: res.model
    };
  }

  async visionJson({ systemPrompt = '', userPrompt = '', imageBase64 = '', mimeType = 'image/jpeg', maxTokens = 900, timeoutMs = 20000 } = {}) {
    const cleanB64 = String(imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanB64) return null;

    const strictSystem = `${systemPrompt}\nRespond with ONLY valid JSON.`.trim();

    // 1. Gemini Direct Multimodal (Best accuracy & lowest cost for OCR + ingredient labels)
    if (this.geminiKey) {
      for (const model of this.geminiModels) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`;
        const data = await fetchJsonTimeout(
          url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: strictSystem }] },
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: userPrompt || 'Analyze this image and return JSON.' },
                    { inlineData: { mimeType: mimeType || 'image/jpeg', data: cleanB64 } }
                  ]
                }
              ],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: maxTokens,
                responseMimeType: 'application/json'
              }
            })
          },
          timeoutMs
        );
        const text =
          data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts.map((p) => p.text || '').join('').trim();
        if (text) {
          return {
            json: extractJsonObject(text),
            raw: text,
            provider: 'gemini-vision',
            model
          };
        }
      }
    }

    // 2. MixRoute OpenAI-compatible Vision Fallback
    const compatTargets = [];
    if (this.mixrouteKey) {
      compatTargets.push({ baseUrl: this.mixrouteBaseUrl, apiKey: this.mixrouteKey, model: this.mixrouteModel, provider: 'mixroute-vision' });
    }
    if (this.openaiKey) {
      compatTargets.push({ baseUrl: 'https://api.openai.com/v1', apiKey: this.openaiKey, model: this.openaiModel, provider: 'openai-vision' });
    }
    if (this.openrouterKey) {
      compatTargets.push({ baseUrl: 'https://openrouter.ai/api/v1', apiKey: this.openrouterKey, model: this.openrouterModel, provider: 'openrouter-vision' });
    }

    for (const target of compatTargets) {
      const data = await fetchJsonTimeout(
        `${target.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${target.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: target.model,
            messages: [
              { role: 'system', content: strictSystem },
              {
                role: 'user',
                content: [
                  { type: 'text', text: userPrompt || 'Analyze this ingredient label image and return JSON.' },
                  { type: 'image_url', image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${cleanB64}` } }
                ]
              }
            ],
            temperature: 0.1,
            max_tokens: maxTokens
          })
        },
        timeoutMs
      );
      const content =
        data &&
        data.choices &&
        data.choices[0] &&
        data.choices[0].message &&
        typeof data.choices[0].message.content === 'string'
          ? data.choices[0].message.content.trim()
          : '';
      if (content) {
        return {
          json: extractJsonObject(content),
          raw: content,
          provider: target.provider,
          model: target.model
        };
      }
    }

    return null;
  }

  async chatWithWebSearch({ systemPrompt = '', messages = [], temperature = 0.25, maxTokens = 1000, timeoutMs = 18000, jsonMode = false } = {}) {
    const normalized = this._normalizeMessages(messages);
    if (normalized.length === 0) return null;
    if (this.geminiKey) {
      const contents = normalized.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      }));
      const generationConfig = { temperature, maxOutputTokens: maxTokens };
      if (jsonMode) generationConfig.responseMimeType = 'application/json';
      for (const model of this.geminiModels) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`;
        const body = { contents, tools: [{ google_search: {} }], generationConfig };
        if (systemPrompt) body.systemInstruction = { parts: [{ text: systemPrompt }] };
        const data = await fetchJsonTimeout(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('').trim();
        if (text) return { text, provider: 'gemini-web', model, grounded: Boolean(data?.candidates?.[0]?.groundingMetadata) };
      }
    }
    return this.chat({ systemPrompt, messages: normalized, temperature, maxTokens, timeoutMs, jsonMode });
  }

  async transcribeAudio({ audioBase64 = '', mimeType = 'audio/m4a', sourceLang = 'auto' } = {}) {
    const cleanB64 = String(audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanB64) return null;

    const LANG_LABELS = {
      en: 'English',
      ar: 'Arabic',
      ur: 'Urdu',
      bn: 'Bengali',
      tr: 'Turkish',
      uz: 'Uzbek',
      fr: 'French',
      zh: 'Simplified Chinese (Mandarin)',
      'zh-TW': 'Traditional Chinese',
      id: 'Indonesian',
      so: 'Somali'
    };

    // 1. Gemini Direct Native Audio Transcription (handles Arabic, Chinese, Urdu, Turkish, Bengali, English, etc.)
    if (this.geminiKey) {
      const langHint =
        sourceLang && sourceLang !== 'auto'
          ? `The speaker is speaking ${LANG_LABELS[sourceLang] || sourceLang}. Transcribe strictly in ${LANG_LABELS[sourceLang] || sourceLang}.`
          : 'Auto-detect the spoken language accurately (could be English, Chinese, Arabic, Urdu, Turkish, Bengali, French, Uzbek, Indonesian, Somali, etc.).';
      for (const model of this.geminiModels) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`;
        const data = await fetchJsonTimeout(
          url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Transcribe the spoken speech verbatim in its original script (do NOT translate, do NOT add commentary). If there is only silence or noise, return an empty string. ${langHint}`
                    },
                    { inlineData: { mimeType: mimeType || 'audio/m4a', data: cleanB64 } }
                  ]
                }
              ],
              generationConfig: { temperature: 0.0, maxOutputTokens: 400 }
            })
          },
          22000
        );
        const text =
          data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts.map((p) => p.text || '').join('').trim();
        if (typeof text === 'string' && text.length > 0) {
          return { transcript: text, provider: 'gemini-audio', model };
        }
      }
    }

    // 2. Deepgram REST fallback if configured
    if (this.deepgramKey) {
      try {
        const audioBuf = Buffer.from(cleanB64, 'base64');
        const langQuery = sourceLang && sourceLang !== 'auto' ? `&language=${encodeURIComponent(sourceLang)}` : '&detect_language=true';
        const data = await fetchJsonTimeout(
          `https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true${langQuery}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Token ${this.deepgramKey}`,
              'Content-Type': mimeType || 'audio/m4a'
            },
            body: audioBuf
          },
          18000
        );
        const transcript =
          data &&
          data.results &&
          data.results.channels &&
          data.results.channels[0] &&
          data.results.channels[0].alternatives &&
          data.results.channels[0].alternatives[0] &&
          data.results.channels[0].alternatives[0].transcript;
        if (transcript && transcript.trim()) {
          return { transcript: transcript.trim(), provider: 'deepgram', model: 'nova-2' };
        }
      } catch (_) {}
    }

    return null;
  }
}

module.exports = { LlmGateway, extractJsonObject };
