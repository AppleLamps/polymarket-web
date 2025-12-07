/**
 * Client utilities for fetching Polymarket market data.
 * TypeScript port of polymarket_client.py
 * 
 * Best-effort implementation that targets Polymarket's public Gamma API.
 * Falls back to mock data when the API is unavailable.
 */

import { MarketData, MarketOutcome, PricePoint } from './types';

// API Configuration
const GAMMA_MARKETS_ENDPOINT = 'https://gamma-api.polymarket.com/markets';
const GAMMA_EVENTS_ENDPOINT = 'https://gamma-api.polymarket.com/events';
const REQUEST_TIMEOUT_MS = 12000;

/**
 * Custom error for Polymarket client operations.
 */
export class PolymarketClientError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PolymarketClientError';
    }
}

/**
 * Parse market identifier from a Polymarket URL.
 * 
 * Accepts URLs like:
 * - https://polymarket.com/event/some-market-slug
 * - https://polymarket.com/market/some-market-id
 * - https://polymarket.com/some-market-slug
 * 
 * @returns [slug, tid] where tid is an optional numeric id from query param
 */
export function parseMarketIdentifier(marketUrl: string): [string, string | null] {
    const trimmedUrl = marketUrl.trim();

    let parsed: URL;
    try {
        parsed = new URL(trimmedUrl);
    } catch {
        throw new PolymarketClientError('Please provide a full Polymarket URL.');
    }

    if (!parsed.hostname) {
        throw new PolymarketClientError('Please provide a full Polymarket URL.');
    }

    const pathParts = parsed.pathname.split('/').filter(p => p.length > 0);
    if (pathParts.length === 0) {
        throw new PolymarketClientError('Could not parse a market slug from the URL.');
    }

    // Typical slug is the last non-empty path segment
    let slug = pathParts[pathParts.length - 1];

    // Remove query-like suffixes if present
    slug = slug.replace(/[?#].*$/, '');

    if (!slug) {
        throw new PolymarketClientError('Market slug appears to be empty.');
    }

    const tid = parsed.searchParams.get('tid');
    return [slug, tid];
}

/**
 * Fetch with timeout support.
 */
async function fetchWithTimeout(
    url: string,
    options: RequestInit = {},
    timeout: number = REQUEST_TIMEOUT_MS
): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
        const response = await fetch(url, {
            ...options,
            signal: controller.signal,
        });
        return response;
    } finally {
        clearTimeout(timeoutId);
    }
}

/**
 * Fetch structured market data for a given Polymarket market URL.
 * 
 * Returns a MarketData object with normalized structure.
 */
export async function fetchPolymarketMarket(marketUrl: string): Promise<MarketData> {
    const [slug, tid] = parseMarketIdentifier(marketUrl);

    try {
        // First try fetching as an event (multi-outcome markets)
        const [eventPayload, event] = await tryFetchEventBySlug(slug);
        if (event) {
            const structured = normalizeEventPayload(event);
            structured.sourceUrl = marketUrl;
            structured.raw = eventPayload;
            structured.isMock = false;
            return structured;
        }

        // Fallback to single market endpoints
        let [payload, market] = await tryFetchBySlug(slug);

        if (!market && tid) {
            [payload, market] = await tryFetchById(tid);
        }

        if (!market) {
            [payload, market] = await trySearchForSlug(slug);
        }

        if (!market) {
            throw new PolymarketClientError(
                'No market found for that slug/id. It may be private, delisted, or the slug changed.'
            );
        }

        const structured = normalizeMarketPayload(market);
        structured.sourceUrl = marketUrl;
        structured.raw = payload;
        structured.isMock = false;
        return structured;

    } catch (error) {
        // Fall back to mock so downstream flows remain testable
        const mock = createMockMarket(slug, marketUrl);
        mock.warning = `Live fetch failed (${error instanceof Error ? error.message : 'Unknown error'}). Showing mock data so you can iterate on the UI/LLM flow.`;
        return mock;
    }
}

/**
 * Attempt to fetch from the events endpoint for multi-outcome markets.
 */
async function tryFetchEventBySlug(slug: string): Promise<[unknown, Record<string, unknown> | null]> {
    try {
        // First try direct slug endpoint (most reliable)
        const directResponse = await fetchWithTimeout(
            `${GAMMA_EVENTS_ENDPOINT}/slug/${slug}`
        );

        if (directResponse.ok) {
            const payload = await directResponse.json();
            if (payload && typeof payload === 'object' && 'id' in payload) {
                return [payload, payload as Record<string, unknown>];
            }
        }

        // Fallback to query param search
        const searchResponse = await fetchWithTimeout(
            `${GAMMA_EVENTS_ENDPOINT}?slug=${encodeURIComponent(slug)}`
        );

        if (searchResponse.ok) {
            const payload = await searchResponse.json();
            if (Array.isArray(payload) && payload.length > 0) {
                return [payload, payload[0] as Record<string, unknown>];
            }
            return [payload, null];
        }

        return [null, null];
    } catch {
        return [null, null];
    }
}

/**
 * Normalize an event payload (multi-outcome) into the app's canonical structure.
 */
function normalizeEventPayload(event: Record<string, unknown>): MarketData {
    const outcomes = extractEventOutcomes(event);
    const tags = (event.tags as Array<{ label?: string }> || [])
        .map(t => t.label)
        .filter((label): label is string => Boolean(label));

    return {
        marketId: (event.id as string) || (event.negRiskMarketID as string) || '',
        slug: (event.slug as string) || '',
        question: (event.title as string) || (event.question as string) || '',
        description: (event.description as string) || null,
        resolution: extractEventResolution(event),
        outcomes,
        volume24h: safeNumber(event.volume24hr),
        volume1wk: safeNumber(event.volume1wk),
        volume1mo: safeNumber(event.volume1mo),
        volumeTotal: safeNumber(event.volume),
        liquidity: safeNumber(event.liquidity),
        openInterest: safeNumber(event.openInterest),
        competitiveScore: safeNumber(event.competitive),
        commentCount: safeNumber(event.commentCount),
        endDate: (event.endDate as string) || null,
        tags,
        priceHistory: [],
        isMock: false,
        warning: null,
        sourceUrl: '',
        raw: null,
    };
}

/**
 * Extract resolution rules from event markets.
 */
function extractEventResolution(event: Record<string, unknown>): string | null {
    const markets = event.markets as Array<Record<string, unknown>> | undefined;
    if (markets && markets.length > 0 && typeof markets[0] === 'object') {
        return (markets[0].description as string) || null;
    }
    return null;
}

/**
 * Extract outcomes from an event's sub-markets with comprehensive data.
 */
function extractEventOutcomes(event: Record<string, unknown>): MarketOutcome[] {
    const markets = event.markets as Array<Record<string, unknown>> || [];
    const outcomes: MarketOutcome[] = [];

    for (const mkt of markets) {
        if (typeof mkt !== 'object' || mkt === null) continue;

        // Skip inactive/placeholder markets
        if (mkt.active === false) continue;

        const name = (mkt.groupItemTitle as string) || (mkt.question as string) || 'Unknown';

        // outcomePrices is a JSON string like '["0.39", "0.61"]' where [0] is Yes price
        const outcomePricesStr = (mkt.outcomePrices as string) || '[]';
        let yesPrice: number | null = null;

        try {
            const outcomePrices = JSON.parse(outcomePricesStr);
            if (Array.isArray(outcomePrices) && outcomePrices.length > 0) {
                yesPrice = safeNumber(outcomePrices[0]);
            }
        } catch {
            yesPrice = null;
        }

        outcomes.push({
            name,
            price: yesPrice,
            impliedProbability: yesPrice, // Price = probability for Yes shares
            bid: safeNumber(mkt.bestBid),
            ask: safeNumber(mkt.bestAsk),
            spread: safeNumber(mkt.spread),
            lastTradePrice: safeNumber(mkt.lastTradePrice),
            volume: safeNumber(mkt.volumeNum),
            volume24h: safeNumber(mkt.volume24hr),
            volume1wk: safeNumber(mkt.volume1wk),
            volume1mo: safeNumber(mkt.volume1mo),
            priceChange1h: safeNumber(mkt.oneHourPriceChange),
            priceChange1d: safeNumber(mkt.oneDayPriceChange),
            priceChange1wk: safeNumber(mkt.oneWeekPriceChange),
            priceChange1mo: safeNumber(mkt.oneMonthPriceChange),
            liquidity: safeNumber(mkt.liquidityNum),
            competitiveScore: safeNumber(mkt.competitive),
            marketId: (mkt.id as string) || null,
            conditionId: (mkt.conditionId as string) || null,
        });
    }

    // Normalize probabilities to sum to ~1
    normalizeProbabilities(outcomes);
    return outcomes;
}

/**
 * Try to fetch market by slug.
 */
async function tryFetchBySlug(slug: string): Promise<[unknown, Record<string, unknown> | null]> {
    const response = await fetchWithTimeout(
        `${GAMMA_MARKETS_ENDPOINT}?slug=${encodeURIComponent(slug)}`
    );

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const payload = await response.json();
    return [payload, selectMarketFromPayload(payload, slug)];
}

/**
 * Try to fetch market by ID.
 */
async function tryFetchById(marketId: string): Promise<[unknown, Record<string, unknown> | null]> {
    const response = await fetchWithTimeout(`${GAMMA_MARKETS_ENDPOINT}/${marketId}`);

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const payload = await response.json();

    // Some endpoints might return a single dict or wrapped list
    if (payload && typeof payload === 'object' && 'id' in payload) {
        return [payload, payload as Record<string, unknown>];
    }
    if (Array.isArray(payload) && payload.length > 0) {
        return [payload, payload[0] as Record<string, unknown>];
    }

    return [payload, null];
}

/**
 * Best-effort search when direct slug/id lookups fail.
 */
async function trySearchForSlug(slug: string): Promise<[unknown, Record<string, unknown> | null]> {
    const searchParamKeys = ['search', 'term', 'text', 'ticker', 'slug'];

    for (const key of searchParamKeys) {
        try {
            const queryString = new URLSearchParams({ [key]: slug }).toString();
            const response = await fetchWithTimeout(`${GAMMA_MARKETS_ENDPOINT}?${queryString}`);

            if (!response.ok) continue;

            const payload = await response.json();
            const market = selectMarketFromPayload(payload, slug);

            if (market) {
                return [payload, market];
            }
        } catch {
            continue;
        }
    }

    return [null, null];
}

/**
 * Best-effort selection of a market object from an API response.
 */
function selectMarketFromPayload(
    payload: unknown,
    slug: string
): Record<string, unknown> | null {
    let markets: Array<Record<string, unknown>> = [];

    if (payload && typeof payload === 'object') {
        if ('markets' in payload && Array.isArray((payload as Record<string, unknown>).markets)) {
            markets = (payload as Record<string, unknown>).markets as Array<Record<string, unknown>>;
        } else if ('data' in payload && Array.isArray((payload as Record<string, unknown>).data)) {
            markets = (payload as Record<string, unknown>).data as Array<Record<string, unknown>>;
        } else if (Array.isArray(payload)) {
            markets = payload as Array<Record<string, unknown>>;
        }
    }

    for (const mkt of markets) {
        if (typeof mkt !== 'object' || mkt === null) continue;
        if (mkt.slug === slug || mkt.id === slug) {
            return mkt;
        }
    }

    return markets.length > 0 ? markets[0] : null;
}

/**
 * Transform a Polymarket market payload into the app's canonical structure.
 */
function normalizeMarketPayload(market: Record<string, unknown>): MarketData {
    const outcomes = extractOutcomes(market);

    return {
        marketId: (market.id as string) || (market.market_id as string) || '',
        slug: (market.slug as string) || '',
        question: (market.question as string) || (market.title as string) || '',
        description: (market.description as string) || null,
        resolution: (market.resolution as string) || (market.resolutionRules as string) || null,
        outcomes,
        volume24h: safeNumber(market.volume24h) || safeNumber(market.volume_24h),
        volume1wk: null,
        volume1mo: null,
        volumeTotal: null,
        liquidity: safeNumber(market.liquidity),
        openInterest: safeNumber(market.openInterest) || safeNumber(market.open_interest),
        competitiveScore: null,
        commentCount: null,
        endDate: null,
        tags: [],
        priceHistory: extractPriceHistory(market),
        isMock: false,
        warning: null,
        sourceUrl: '',
        raw: null,
    };
}

/**
 * Normalize outcome price data from a single market.
 */
function extractOutcomes(market: Record<string, unknown>): MarketOutcome[] {
    const names = (market.outcomes as string[]) || [];
    const prices = (market.prices as (string | number)[]) || [];

    const outcomes: MarketOutcome[] = [];

    for (let idx = 0; idx < names.length; idx++) {
        const name = names[idx];
        const price = idx < prices.length ? safeNumber(prices[idx]) : null;

        const bidArray = market.bestBid as (string | number)[] | undefined;
        const askArray = market.bestAsk as (string | number)[] | undefined;

        const bid = bidArray && idx < bidArray.length ? safeNumber(bidArray[idx]) : null;
        const ask = askArray && idx < askArray.length ? safeNumber(askArray[idx]) : null;

        outcomes.push({
            name,
            price,
            impliedProbability: impliedProbability(price),
            bid,
            ask,
            spread: null,
            lastTradePrice: null,
            volume: null,
            volume24h: null,
            volume1wk: null,
            volume1mo: null,
            priceChange1h: null,
            priceChange1d: null,
            priceChange1wk: null,
            priceChange1mo: null,
            liquidity: null,
            competitiveScore: null,
            marketId: null,
            conditionId: null,
        });
    }

    // Normalize probabilities if multiple outcomes exist
    normalizeProbabilities(outcomes);
    return outcomes;
}

/**
 * Extract price history from market data.
 */
function extractPriceHistory(market: Record<string, unknown>): PricePoint[] {
    const history = (market.priceHistory as unknown[]) || (market.price_history as unknown[]) || [];
    const points: PricePoint[] = [];

    for (const item of history) {
        if (typeof item === 'object' && item !== null) {
            const obj = item as Record<string, unknown>;
            const price = safeNumber(obj.price) || safeNumber(obj.value);
            const timestamp = (obj.timestamp as string) || (obj.time as string) || '';
            if (price !== null) {
                points.push({ timestamp, price });
            }
        } else if (typeof item === 'number') {
            points.push({ timestamp: '', price: item });
        }
    }

    return points;
}

/**
 * Calculate implied probability from price.
 */
function impliedProbability(price: number | null): number | null {
    if (price === null) return null;

    // Sometimes prices are in cents
    let p = price;
    if (p > 1) {
        p = p / 100.0;
    }

    return Math.max(0.0, Math.min(p, 1.0));
}

/**
 * Scale probabilities to sum to ~1 when possible.
 */
function normalizeProbabilities(outcomes: MarketOutcome[]): void {
    const probs = outcomes
        .map(o => o.impliedProbability)
        .filter((p): p is number => p !== null);

    const total = probs.reduce((sum, p) => sum + p, 0);

    if (probs.length === 0 || total <= 0) return;

    for (const o of outcomes) {
        if (o.impliedProbability !== null) {
            o.impliedProbability = o.impliedProbability / total;
        }
    }
}

/**
 * Safely convert a value to a number.
 */
function safeNumber(val: unknown): number | null {
    if (val === null || val === undefined) return null;
    const num = Number(val);
    return isNaN(num) ? null : num;
}

/**
 * Create a mock market structure for fallback when API fails.
 */
function createMockMarket(slug: string, marketUrl: string): MarketData {
    const outcomes: MarketOutcome[] = [
        {
            name: 'YES',
            price: 0.62,
            impliedProbability: 0.62,
            bid: 0.61,
            ask: 0.63,
            spread: 0.02,
            lastTradePrice: 0.62,
            volume: null,
            volume24h: null,
            volume1wk: null,
            volume1mo: null,
            priceChange1h: null,
            priceChange1d: null,
            priceChange1wk: null,
            priceChange1mo: null,
            liquidity: null,
            competitiveScore: null,
            marketId: null,
            conditionId: null,
        },
        {
            name: 'NO',
            price: 0.38,
            impliedProbability: 0.38,
            bid: 0.37,
            ask: 0.39,
            spread: 0.02,
            lastTradePrice: 0.38,
            volume: null,
            volume24h: null,
            volume1wk: null,
            volume1mo: null,
            priceChange1h: null,
            priceChange1d: null,
            priceChange1wk: null,
            priceChange1mo: null,
            liquidity: null,
            competitiveScore: null,
            marketId: null,
            conditionId: null,
        },
    ];

    normalizeProbabilities(outcomes);

    return {
        marketId: `mock-${slug}`,
        slug,
        question: 'Mock market: Will a major event occur by December 2025?',
        description: 'This is mock data used when the live API fetch fails.',
        resolution: 'Resolves to YES if the event occurs by the stated date.',
        outcomes,
        volume24h: 12345.0,
        volume1wk: null,
        volume1mo: null,
        volumeTotal: null,
        liquidity: 250000.0,
        openInterest: 75000.0,
        competitiveScore: null,
        commentCount: null,
        endDate: null,
        tags: [],
        priceHistory: [],
        isMock: true,
        warning: null,
        sourceUrl: marketUrl,
        raw: { mock: true },
    };
}