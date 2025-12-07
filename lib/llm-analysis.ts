/**
 * LLM-based market analysis using xAI.
 * 
 * Uses the xAI Responses API with agentic tool calling for real-time web search.
 */

import {
    MarketData,
    MarketOutcome,
    AnalysisResult,
    StanceOption,
    formatCurrency,
    formatPercent
} from './types';

// Stance options for betting recommendations
const STANCE_OPTIONS: StanceOption[] = [
    'NO_BET',
    'TINY_BET',
    'SMALL_BET',
    'ONLY_IF_SPECIAL_KNOWLEDGE'
];

/**
 * Clean xAI/Grok citation markup from response text.
 * 
 * The API returns citations in XML format like:
 * <grok:render type="render_inline_citation"><argument name="citation_id">72</argument></grok:render>
 */
function cleanGrokCitations(text: string | null | undefined): string {
    if (!text) return '';

    let cleaned = text;

    // Remove <grok:render>...</grok:render> citation blocks
    cleaned = cleaned.replace(/<grok:render[^>]*>.*?<\/grok:render>/gs, '');

    // Remove any other grok XML tags that might appear
    cleaned = cleaned.replace(/<\/?grok:[^>]*>/g, '');

    // Clean up any double spaces left behind
    cleaned = cleaned.replace(/  +/g, ' ');

    // Clean up spaces before punctuation
    cleaned = cleaned.replace(/\s+([.,;:!?])/g, '$1');

    return cleaned.trim();
}

/**
 * Clean grok citations from all string values in an object.
 */
function cleanDictValues(obj: Record<string, string>): Record<string, string> {
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(obj)) {
        cleaned[key] = typeof value === 'string' ? cleanGrokCitations(value) : value;
    }
    return cleaned;
}

/**
 * xAI API Client wrapper using Live Search API.
 * Uses search_parameters in chat completions for real-time web/X/news data.
 */
class XAIClient {
    private apiKey: string;
    public modelName: string;

    constructor(apiKey?: string, modelName?: string) {
        const key = apiKey || process.env.XAI_API_KEY;
        // Use grok-4-1-fast for Live Search (supports search_parameters)
        this.modelName = modelName || process.env.XAI_MODEL_NAME || 'grok-4-1-fast';

        if (!key) {
            throw new Error('XAI_API_KEY is not configured. Set it in your environment.');
        }

        this.apiKey = key;
    }

    /**
     * Generate a response from xAI using Chat Completions with Live Search.
     * When deepMode is true, enables search_parameters for real-time web/X/news data.
     */
    async generate(prompt: string, deepMode: boolean = false): Promise<{
        content: string;
        citations: string[];
        numSourcesUsed: number;
    }> {
        // Build the request body
        interface SearchSource {
            type: string;
        }
        interface RequestBody {
            model: string;
            messages: Array<{ role: string; content: string }>;
            temperature: number;
            max_tokens: number;
            search_parameters?: {
                mode: string;
                return_citations: boolean;
                max_search_results: number;
                from_date?: string;
                sources: SearchSource[];
            };
        }

        const body: RequestBody = {
            model: this.modelName,
            messages: [
                {
                    role: 'user',
                    content: prompt,
                },
            ],
            temperature: 0.7,
            max_tokens: 4096,
        };

        // Add search_parameters for Live Search when in deep mode
        if (deepMode) {
            // Calculate date 30 days ago for from_date filter
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
            const fromDate = thirtyDaysAgo.toISOString().split('T')[0]; // YYYY-MM-DD format

            body.search_parameters = {
                mode: 'on', // Force search to be on
                return_citations: true,
                max_search_results: 30, // Increased for better coverage
                from_date: fromDate, // Focus on recent content
                sources: [
                    { type: 'web' },
                    { type: 'x' },
                    { type: 'news' },
                ],
            };
        }

        // Use the Chat Completions API with Live Search
        const response = await fetch('https://api.x.ai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.apiKey}`,
            },
            body: JSON.stringify(body),
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`xAI API error: ${response.status} - ${errorText}`);
        }

        const result = await response.json();

        // Extract content from the response
        const content = result.choices?.[0]?.message?.content || '';

        // Extract citations from the response
        const citations: string[] = result.citations || [];

        // Get number of sources used (for cost tracking)
        const numSourcesUsed = result.usage?.num_sources_used || 0;

        if (deepMode && numSourcesUsed > 0) {
            console.log(`[xAI Live Search] Used ${numSourcesUsed} sources, found ${citations.length} citations`);
        }

        return {
            content: cleanGrokCitations(content),
            citations,
            numSourcesUsed,
        };
    }
}



/**
 * Run a multi-step LLM analysis over market data.
 */
export async function analyzeMarketEdge(
    marketData: MarketData,
    deepMode: boolean = false
): Promise<AnalysisResult> {
    let client: XAIClient;

    try {
        client = new XAIClient();
    } catch (error) {
        // Fallback when xAI is not configured so the app still renders
        return fallbackAnalysis(
            marketData,
            `xAI not configured: ${error instanceof Error ? error.message : 'Unknown error'}`,
            deepMode
        );
    }

    const prompt = buildPrompt(marketData, deepMode);

    let rawText: string;
    let apiCitations: string[] = [];
    let numSourcesUsed: number = 0;

    try {
        const response = await client.generate(prompt, deepMode);
        rawText = response.content;
        apiCitations = response.citations;
        numSourcesUsed = response.numSourcesUsed;
    } catch (error) {
        return fallbackAnalysis(
            marketData,
            `xAI call failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
            deepMode
        );
    }

    const parsed = parseJsonLike(rawText);

    if (!parsed) {
        return fallbackAnalysis(
            marketData,
            'Could not parse LLM response; showing raw text.',
            deepMode,
            rawText
        );
    }

    // Clean any remaining citation markup from text fields
    const headline = cleanGrokCitations(
        (parsed.headline as string) || (parsed.summary as string) || 'Analysis result'
    );
    const analysisMarkdown = cleanGrokCitations(
        (parsed.explanation_markdown as string) ||
        (parsed.analysis_markdown as string) ||
        rawText
    );

    // Merge API citations with parsed evidence links
    const evidenceLinks = (parsed.evidence_links as string[]) || [];
    for (const citation of apiCitations) {
        if (!evidenceLinks.includes(citation)) {
            evidenceLinks.push(citation);
        }
    }

    // Log sources used for visibility
    if (numSourcesUsed > 0) {
        console.log(`[xAI Live Search] Used ${numSourcesUsed} sources, ${apiCitations.length} citations`);
    }

    return {
        headline,
        analysisMarkdown,
        estimatedProbabilities: (parsed.estimated_probabilities as Record<string, number>) || {},
        impliedProbabilities: (parsed.implied_probabilities as Record<string, number>) ||
            impliedProbsFromMarket(marketData),
        stancePerOutcome: (parsed.stance_per_outcome as Record<string, StanceOption>) || {},
        stanceReason: cleanDictValues((parsed.stance_reason as Record<string, string>) || {}),
        edgeBasisPoints: (parsed.edge_basis_points as Record<string, number>) || {},
        confidence: parsed.confidence as number | null,
        evidenceLinks,
        watchItems: (parsed.watch_items as string[]) || [],
        waysWrong: ((parsed.ways_wrong as string[]) || (parsed.ways_wrong_list as string[]) || [])
            .map(w => cleanGrokCitations(w)),
        model: client.modelName,
        usedDeepMode: deepMode,
        warnings: (parsed.warnings as string[]) || [],
        rawText,
    };
}

/**
 * Extract search hints from the market question to help with targeted research.
 */
function extractSearchHints(question: string): string {
    const hints: string[] = [];

    // Common entities to look for
    const companyPatterns = [
        /\b(Google|OpenAI|Anthropic|Meta|Microsoft|xAI|DeepMind|Nvidia|Apple|Amazon|Tesla)\b/gi,
        /\b(ChatGPT|GPT-\d+|Claude|Gemini|Grok|Llama|Mistral|Copilot)\b/gi,
    ];

    const politicalPatterns = [
        /\b(Trump|Biden|Harris|Obama|DeSantis|Haley|Newsom|Pence)\b/gi,
        /\b(Republican|Democrat|GOP|Senate|House|Congress|Supreme Court)\b/gi,
        /\b(election|vote|poll|primary|caucus)\b/gi,
    ];

    const sportPatterns = [
        /\b(Super Bowl|World Series|NBA Finals|Stanley Cup|World Cup|Olympics)\b/gi,
        /\b(NFL|NBA|MLB|NHL|UFC|FIFA|Premier League)\b/gi,
    ];

    const cryptoPatterns = [
        /\b(Bitcoin|Ethereum|BTC|ETH|crypto|blockchain|SEC|ETF)\b/gi,
    ];

    // Extract mentioned entities
    const allPatterns = [...companyPatterns, ...politicalPatterns, ...sportPatterns, ...cryptoPatterns];
    const foundEntities = new Set<string>();

    for (const pattern of allPatterns) {
        const matches = question.match(pattern);
        if (matches) {
            matches.forEach(m => foundEntities.add(m));
        }
    }

    if (foundEntities.size > 0) {
        hints.push(`Key entities mentioned: ${Array.from(foundEntities).join(', ')}`);
        hints.push(`Search for recent news about: ${Array.from(foundEntities).slice(0, 3).join(', ')}`);
    }

    // Detect question type and add specific hints
    if (/which|who|what.*best|ranking|top/i.test(question)) {
        hints.push('Look for: official rankings, benchmark results, expert comparisons');
    }

    if (/will|going to|predict|by \d{4}/i.test(question)) {
        hints.push('Look for: announcements, roadmaps, expert predictions, official statements');
    }

    if (/price|value|\$|market cap/i.test(question)) {
        hints.push('Look for: current prices, market data, analyst forecasts');
    }

    if (/win|beat|defeat|vs|versus/i.test(question)) {
        hints.push('Look for: recent performance, head-to-head stats, expert picks');
    }

    if (/release|launch|announce/i.test(question)) {
        hints.push('Look for: press releases, official announcements, insider reports');
    }

    // Add generic hints if nothing specific found
    if (hints.length === 0) {
        hints.push('Search for: latest news, expert analysis, official statements');
        hints.push('Check X/Twitter for: real-time updates, breaking news, expert opinions');
    }

    return hints.join('\n');
}

/**
 * Build the analysis prompt for xAI.
 */
function buildPrompt(marketData: MarketData, deepMode: boolean): string {
    const outcomes = marketData.outcomes || [];
    const impliedProbs = impliedProbsFromMarket(marketData);
    const features = marketFeatureSummary(marketData);
    const momentum = extractMomentumData(outcomes);

    // Current date for context
    const now = new Date();
    const currentDate = now.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    const currentTime = now.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short'
    });

    // Extract key entities from the question for better search hints
    const question = marketData.question || '';
    const searchHints = extractSearchHints(question);

    let deepModeInstructions = '';
    if (deepMode) {
        deepModeInstructions = `
=== DEEP RESEARCH MODE ACTIVE ===
Current Date/Time: ${currentDate} at ${currentTime}

You have access to LIVE web search, X/Twitter search, and news search.
The search results you receive contain REAL, CURRENT information from the internet.

RESEARCH STRATEGY:
1. The search has already been performed based on the market question.
2. Carefully analyze the search results provided to you.
3. Focus on information from the PAST WEEK that is most relevant.
4. Cross-reference multiple sources to verify facts.
5. Pay special attention to:
   - Official announcements, press releases, or statements
   - Expert analysis and credible news sources
   - X/Twitter posts from verified accounts or experts
   - Current rankings, benchmarks, or official data
   - Any breaking news or recent developments

SEARCH HINTS FOR THIS MARKET:
${searchHints}

CRITICAL RULES:
- Base your probability estimates on the LIVE search results, not training data.
- Cite specific sources and dates when making claims.
- If search results are sparse or conflicting, reflect that in your confidence score.
- Include ALL relevant source URLs in evidence_links.
`;
    }

    return `
You are an expert prediction market analyst. Produce rigorous, skeptical analysis.
This is NOT financial advice. Highlight uncertainty and data gaps. Prefer NO_BET when unsure.
${deepModeInstructions}
Return a JSON object with keys:
- headline: short takeaway
- explanation_markdown: structured markdown narrative with quantitative analysis
- estimated_probabilities: dict outcome -> probability (0-1)
- implied_probabilities: dict outcome -> market probability (0-1)
- stance_per_outcome: dict outcome -> one of ${JSON.stringify(STANCE_OPTIONS)}
- warnings: list of short caveats
- ways_wrong: bullet list of how analysis could be wrong
- stance_reason: dict outcome -> brief rationale for stance
- edge_basis_points: dict outcome -> (model_prob - market_prob)*10000
- confidence: single 0-1 reflecting overall confidence
- evidence_links: list of URLs used
- watch_items: list of things to monitor soon

=== MARKET DATA ===
Question: ${marketData.question}
Resolution rules: ${marketData.resolution}
End date: ${marketData.endDate}
Tags: ${marketData.tags?.join(', ')}

=== MARKET METRICS ===
Total volume: ${formatCurrency(marketData.volumeTotal)}
Volume 24h: ${formatCurrency(marketData.volume24h)}
Volume 1wk: ${formatCurrency(marketData.volume1wk)}
Liquidity: ${formatCurrency(marketData.liquidity)}
Competitive score: ${marketData.competitiveScore}
Comment count: ${marketData.commentCount} (social activity indicator)

=== OUTCOME PROBABILITIES ===
${JSON.stringify(impliedProbs, null, 2)}

=== PRICE MOMENTUM (critical for detecting information flow) ===
${momentum}

=== ORDER BOOK & SPREADS ===
${JSON.stringify(features, null, 2)}

=== FULL OUTCOME DATA ===
${JSON.stringify(outcomes, null, 2)}

Instructions:
- Analyze price momentum: large 1d/1wk changes may signal new information
- Check if volume surge correlates with price movement (informed trading?)
- Compare bid-ask spreads: tight spreads = liquid, wide = thin markets
- Consider competitive_score: higher = more contested, uncertain outcome
- Keep answers concise and skeptical; default to NO_BET when uncertain.
- If deep mode, search for real information before making probability estimates.

IMPORTANT: Return ONLY valid JSON. No markdown code blocks. No explanation before or after.
`;
}

/**
 * Extract price momentum data for the prompt.
 */
function extractMomentumData(outcomes: MarketOutcome[]): string {
    const lines: string[] = [];

    for (const o of outcomes) {
        const name = o.name || 'Unknown';
        let momentumStr = o.price !== null
            ? `- ${name}: price=${formatPercent(o.price)}`
            : `- ${name}: price=N/A`;

        if (o.priceChange1h !== null) {
            momentumStr += `, 1h=${o.priceChange1h >= 0 ? '+' : ''}${formatPercent(o.priceChange1h)}`;
        }
        if (o.priceChange1d !== null) {
            momentumStr += `, 1d=${o.priceChange1d >= 0 ? '+' : ''}${formatPercent(o.priceChange1d)}`;
        }
        if (o.priceChange1wk !== null) {
            momentumStr += `, 1wk=${o.priceChange1wk >= 0 ? '+' : ''}${formatPercent(o.priceChange1wk)}`;
        }
        if (o.priceChange1mo !== null) {
            momentumStr += `, 1mo=${o.priceChange1mo >= 0 ? '+' : ''}${formatPercent(o.priceChange1mo)}`;
        }
        if (o.volume24h) {
            momentumStr += `, vol24h=${formatCurrency(o.volume24h)}`;
        }

        lines.push(momentumStr);
    }

    return lines.length > 0 ? lines.join('\n') : 'No momentum data available';
}

/**
 * Attempt to parse JSON content from the model response.
 */
function parseJsonLike(text: string): Record<string, unknown> | null {
    let cleaned = text.trim();

    // If the model returned markdown fences, try to isolate the JSON portion
    if (cleaned.includes('```')) {
        const parts = cleaned.split('```');
        for (const part of parts) {
            const trimmed = part.trim();
            // Remove language identifier if present
            const lines = trimmed.split('\n');
            const firstLine = lines[0].toLowerCase();
            const content = (firstLine === 'json' || firstLine === 'javascript' || firstLine === '')
                ? lines.slice(1).join('\n').trim()
                : trimmed;

            if (content.startsWith('{') && content.endsWith('}')) {
                try {
                    return JSON.parse(content);
                } catch {
                    continue;
                }
            }
        }
    }

    // Try parsing the whole thing
    try {
        return JSON.parse(cleaned);
    } catch {
        // Try to find JSON object in the text
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            try {
                return JSON.parse(jsonMatch[0]);
            } catch {
                return null;
            }
        }
        return null;
    }
}

/**
 * Extract implied probabilities from market data.
 */
function impliedProbsFromMarket(marketData: MarketData): Record<string, number> {
    const outcomes = marketData.outcomes || [];
    const probs: Record<string, number> = {};

    for (const o of outcomes) {
        if (o.impliedProbability !== null) {
            probs[o.name] = o.impliedProbability;
        }
    }

    return probs;
}

/**
 * Provide a deterministic fallback when LLM is unavailable.
 */
function fallbackAnalysis(
    marketData: MarketData,
    reason: string,
    deepMode: boolean,
    rawText: string = ''
): AnalysisResult {
    const implied = impliedProbsFromMarket(marketData);

    return {
        headline: 'Cautious placeholder analysis',
        analysisMarkdown: `LLM unavailable: ${reason}\n\n` +
            '- This is placeholder content.\n' +
            '- Configure XAI_API_KEY to enable live analysis.\n' +
            '- Outcome probabilities shown are market-implied only.',
        estimatedProbabilities: implied,
        impliedProbabilities: implied,
        stancePerOutcome: Object.fromEntries(
            Object.keys(implied).map(k => [k, 'NO_BET' as StanceOption])
        ),
        stanceReason: Object.fromEntries(
            Object.keys(implied).map(k => [k, 'LLM unavailable; placeholder'])
        ),
        edgeBasisPoints: Object.fromEntries(
            Object.keys(implied).map(k => [k, 0.0])
        ),
        confidence: 0.1,
        evidenceLinks: [],
        watchItems: [],
        waysWrong: [],
        model: 'unconfigured',
        usedDeepMode: deepMode,
        warnings: [reason],
        rawText: rawText || reason,
    };
}

/**
 * Compute a compact feature summary for prompting.
 */
function marketFeatureSummary(marketData: MarketData): Record<string, unknown> {
    const outcomes = marketData.outcomes || [];

    const spreads = outcomes.map(o => {
        const bid = o.bid;
        const ask = o.ask;
        let mid: number | null = null;
        let spread: number | null = null;

        if (bid !== null && ask !== null) {
            mid = (bid + ask) / 2.0;
            spread = ask - bid;
        }

        return {
            name: o.name,
            bid,
            ask,
            mid,
            spread,
        };
    });

    const trend = priceTrend(marketData);

    return {
        spreads,
        trend,
        volume24h: marketData.volume24h,
        liquidity: marketData.liquidity,
        openInterest: marketData.openInterest,
    };
}

/**
 * Best-effort trend from price_history if available.
 */
function priceTrend(marketData: MarketData): Record<string, unknown> {
    const history = marketData.priceHistory || [];

    const prices: number[] = [];
    for (const item of history) {
        if (typeof item.price === 'number') {
            prices.push(item.price);
        }
    }

    if (prices.length < 2) {
        return { samples: prices.length };
    }

    const first = prices[0];
    const last = prices[prices.length - 1];
    const pctChange = first !== 0 ? (last - first) / first : null;

    return {
        samples: prices.length,
        first,
        last,
        pctChange,
    };
}