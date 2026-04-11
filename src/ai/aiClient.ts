export interface AIClient {
  /** Single-turn completion with no system prompt. */
  complete(prompt: string): Promise<string>;
  /** Single-turn completion with a separate system prompt. */
  completeWithSystem(systemPrompt: string, userPrompt: string): Promise<string>;
}

export type ApiProvider =
  // ── Native adapters ──────────────────────────────────────────────────────────
  | 'claude'       // Anthropic Claude
  | 'gemini'       // Google Gemini
  | 'openai'       // OpenAI GPT
  // ── OpenAI-compatible: Western commercial ────────────────────────────────────
  | 'grok'         // xAI Grok
  | 'mistral'      // Mistral AI
  | 'groq'         // Groq (ultra-fast inference)
  | 'together'     // Together AI
  | 'perplexity'   // Perplexity AI
  | 'cohere'       // Cohere Command-R
  // ── OpenAI-compatible: Chinese AI ────────────────────────────────────────────
  | 'deepseek'     // DeepSeek (무료 티어)
  | 'qwen'         // Alibaba Qwen (통의천문)
  | 'zhipu'        // Zhipu AI ChatGLM (智谱清言)
  | 'moonshot'     // Moonshot Kimi (月之暗面)
  | 'yi'           // 01.AI Yi (零一万物)
  // ── Local / self-hosted ──────────────────────────────────────────────────────
  | 'ollama'       // Ollama (로컬 모델)
  | 'lmstudio';    // LM Studio (로컬 모델)
