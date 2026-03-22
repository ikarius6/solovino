import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import type { SearchResult } from '../types/index.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CRAWL_SCRIPT_PATH = path.resolve(__dirname, '../../crawl.py');

const TAVILY_API_URL = 'https://api.tavily.com/search';
const SERPER_API_URL = 'https://google.serper.dev/search';
const MAX_RESULTS = 5;

export class WebSearchService {
  private tavilyApiKey: string;
  private serperApiKey: string;

  constructor() {
    this.tavilyApiKey = config.tavilyApiKey;
    this.serperApiKey = config.serperApiKey;
  }

  get isAvailable(): boolean {
    return this.tavilyApiKey.length > 0 || this.serperApiKey.length > 0;
  }

  /**
   * Searches the web using Serper API (primary) or Tavily API (fallback) and returns structured results.
   * Returns an empty array if no API keys are configured or all requests fail.
   */
  async search(query: string): Promise<SearchResult[]> {
    if (!this.isAvailable) {
      console.warn('[WebSearch] No API keys configured, skipping search');
      return [];
    }

    // Try Serper First
    if (this.serperApiKey) {
      try {
        console.log(`[WebSearch] Searching with Serper: "${query}"`);
        
        const response = await fetch(SERPER_API_URL, {
          method: 'POST',
          headers: {
            'X-API-KEY': this.serperApiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            q: query,
            gl: 'mx',
            hl: 'es-419',
            autocorrect: false
          })
        });

        if (response.ok) {
          const data = await response.json() as any;
          if (data.organic && data.organic.length > 0) {
            const rawResults = data.organic.slice(0, MAX_RESULTS);
            console.log(`[WebSearch] Got ${rawResults.length} initial results from Serper. Fetching full content with crawl4ai...`);
            
            const results: SearchResult[] = await Promise.all(
              rawResults.map(async (r: any) => {
                let snippet = r.snippet;
                try {
                  const { stdout } = await execFileAsync(config.pythonPath, [CRAWL_SCRIPT_PATH, r.link], {
                    timeout: 15000,
                    maxBuffer: 5 * 1024 * 1024, // 5MB limit
                    env: { 
                      ...process.env, 
                      PYTHONIOENCODING: 'utf-8',
                      PYTHONWARNINGS: 'ignore'
                    }
                  });
                  if (stdout && stdout.trim()) {
                    snippet = stdout.trim();
                    // Truncate to avoid context window limits (2500 chars * 5 results = ~12.5k chars max)
                    if (snippet.length > 2500) {
                      snippet = snippet.substring(0, 2500) + '...\n[Content Truncated]';
                    }
                  }
                } catch (execError: any) {
                  const pythonPath = await execFileAsync(config.pythonPath, ['-c', 'import sys; print(sys.executable)']).then(r => r.stdout.trim()).catch(() => 'unknown');
                  console.warn(`[WebSearch] crawl4ai failed for ${r.link} using python at ${pythonPath}. Error: ${execError.message}. Using fallback snippet.`);
                }
                
                return {
                  title: r.title,
                  url: r.link,
                  snippet
                };
              })
            );
            
            console.log(`[WebSearch] Finished processing ${results.length} results with crawl4ai`);
            return results;
          } else {
             console.log(`[WebSearch] No organic results from Serper for query: "${query}"`);
             return [];
          }
        } else {
          const errorText = await response.text();
          console.error(`[WebSearch] Serper API error ${response.status}: ${errorText}`);
          console.log('[WebSearch] Falling back to Tavily...');
        }
      } catch (error: any) {
        console.error('[WebSearch] Serper search failed:', error.message);
        console.log('[WebSearch] Falling back to Tavily...');
      }
    }

    // Fallback to Tavily
    if (this.tavilyApiKey) {
      try {
        console.log(`[WebSearch] Searching with Tavily: "${query}"`);

        const response = await fetch(TAVILY_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: this.tavilyApiKey,
            query,
            max_results: MAX_RESULTS,
            search_depth: 'basic',
            include_answer: false,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(`[WebSearch] Tavily API error ${response.status}: ${errorText}`);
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

        console.log(`[WebSearch] Got ${results.length} results from Tavily`);
        return results;
      } catch (error: any) {
        console.error('[WebSearch] Tavily search failed:', error.message);
        return [];
      }
    }

    return [];
  }
}
