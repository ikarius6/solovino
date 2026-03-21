import { config } from '../config.js';
import type { SearchResult } from '../types/index.js';

const TAVILY_API_URL = 'https://api.tavily.com/search';
const MAX_RESULTS = 5;

export class WebSearchService {
  private apiKey: string;

  constructor() {
    this.apiKey = config.tavilyApiKey;
  }

  get isAvailable(): boolean {
    return this.apiKey.length > 0;
  }

  /**
   * Searches the web using Tavily API and returns structured results.
   * Returns an empty array if the API key is missing or the request fails.
   */
  async search(query: string): Promise<SearchResult[]> {
    if (!this.isAvailable) {
      console.warn('[WebSearch] No TAVILY_API_KEY configured, skipping search');
      return [];
    }

    try {
      console.log(`[WebSearch] Searching: "${query}"`);

      const response = await fetch(TAVILY_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: this.apiKey,
          query,
          max_results: MAX_RESULTS,
          search_depth: 'basic',
          include_answer: false,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[WebSearch] API error ${response.status}: ${errorText}`);
        return [];
      }

      const data = await response.json() as {
        results: Array<{ title: string; url: string; content: string }>;
      };

      const results: SearchResult[] = (data.results || []).map(r => ({
        title: r.title,
        url: r.url,
        snippet: r.content,
      }));

      console.log(`[WebSearch] Got ${results.length} results`);
      return results;
    } catch (error: any) {
      console.error('[WebSearch] Search failed:', error.message);
      return [];
    }
  }
}
