/**
 * TypeScript type definitions for the Polymarket Edge Explorer app.
 * These types define the structure of data flowing through the application.
 */

// ============================================================================
// Market Data Types (from Polymarket API)
// ============================================================================

/**
 * Represents a single outcome in a prediction market.
 * Contains pricing, probability, volume, and momentum data.
 */
export interface MarketOutcome {
    /** Display name of the outcome (e.g., "Yes", "No", "Trump", "Biden") */
    name: string;
    /** Current price (0-1 scale, where 0.65 = $0.65 per share) */
    price: number | null;
    /** Implied probability based on price (normalized to sum to 1) */
    impliedProbability: number | null;
    /** Best bid price in the order book */
    bid: number | null;
    /** Best ask price in the order book */
    ask: number | null;
    /** Bid-ask spread */
    spread: number | null;
    /** Last trade price */
    lastTradePrice: number | null;

    // Volume metrics
    /** Total trading volume */
    volume: number | null;
    /** 24-hour trading volume in USD */
    volume24h: number | null;
    /** 1-week trading volume in USD */
    volume1wk: number | null;
    /** 1-month trading volume in USD */
    volume1mo: number | null;

    // Price momentum (key for detecting information flow)
    /** Price change in the last hour (e.g., 0.05 = +5%) */
    priceChange1h: number | null;
    /** Price change in the last day */
    priceChange1d: number | null;
    /** Price change in the last week */
    priceChange1wk: number | null;
    /** Price change in the last month */
    priceChange1mo: number | null;

    // Liquidity & competition
    /** Available liquidity for this outcome */
    liquidity: number | null;
    /** Competitive score (higher = more contested) */
    competitiveScore: number | null;

    // Market identifiers
    /** Unique market ID for this outcome */
    marketId: string | null;
    /** Condition ID for the smart contract */
    conditionId: string | null;
}

/**
 * Normalized market data structure.
 * This is the canonical format used throughout the app.
 */
export interface MarketData {
    /** Unique market identifier */
    marketId: string;
    /** URL-friendly slug */
    slug: string;
    /** The market question being predicted */
    question: string;
    /** Detailed description of the market */
    description: string | null;
    /** Rules for how the market resolves */
    resolution: string | null;
    /** List of possible outcomes with their data */
    outcomes: MarketOutcome[];

    // Volume metrics
    /** 24-hour trading volume in USD */
    volume24h: number | null;
    /** 1-week trading volume in USD */
    volume1wk: number | null;
    /** 1-month trading volume in USD */
    volume1mo: number | null;
    /** Total lifetime volume */
    volumeTotal: number | null;

    // Market health indicators
    /** Total available liquidity */
    liquidity: number | null;
    /** Total open interest */
    openInterest: number | null;
    /** Market competitive score */
    competitiveScore: number | null;
    /** Number of comments (social activity indicator) */
    commentCount: number | null;

    // Metadata
    /** When the market closes/resolves */
    endDate: string | null;
    /** Category tags */
    tags: string[];
    /** Historical price data (if available) */
    priceHistory: PricePoint[];

    // Source information
    /** Whether this is mock/fallback data */
    isMock: boolean;
    /** Warning message if there was an issue fetching */
    warning: string | null;
    /** Original URL that was queried */
    sourceUrl: string;
    /** Raw API response for debugging */
    raw: unknown;
}

/**
 * A single point in price history.
 */
export interface PricePoint {
    timestamp: string;
    price: number;
}

// ============================================================================
// Analysis Types (from LLM)
// ============================================================================

/**
 * Betting stance recommendations.
 * Ordered from most conservative to most aggressive.
 */
export type StanceOption =
    | 'NO_BET'                    // Don't bet - too uncertain or no edge
    | 'TINY_BET'                  // Very small position - slight edge detected
    | 'SMALL_BET'                 // Small position - moderate edge
    | 'ONLY_IF_SPECIAL_KNOWLEDGE'; // Only for those with domain expertise

/**
 * Result of LLM market analysis.
 * Contains probabilities, stances, and supporting analysis.
 */
export interface AnalysisResult {
    /** One-line summary of the analysis */
    headline: string;
    /** Detailed analysis in markdown format */
    analysisMarkdown: string;

    // Probability estimates
    /** Model's estimated probabilities (outcome name -> probability) */
    estimatedProbabilities: Record<string, number>;
    /** Market's implied probabilities (outcome name -> probability) */
    impliedProbabilities: Record<string, number>;

    // Betting recommendations
    /** Recommended stance per outcome */
    stancePerOutcome: Record<string, StanceOption>;
    /** Brief reason for each stance */
    stanceReason: Record<string, string>;
    /** Edge in basis points: (model_prob - market_prob) * 10000 */
    edgeBasisPoints: Record<string, number>;

    // Confidence & caveats
    /** Overall confidence in the analysis (0-1) */
    confidence: number | null;
    /** Warning messages about the analysis */
    warnings: string[];
    /** Ways the analysis could be wrong */
    waysWrong: string[];
    /** Things to watch/monitor */
    watchItems: string[];
    /** Source URLs used in research */
    evidenceLinks: string[];

    // Metadata
    /** Model used for analysis */
    model: string;
    /** Whether deep mode (with search) was used */
    usedDeepMode: boolean;
    /** Raw LLM response text */
    rawText: string;
}

// ============================================================================
// API Request/Response Types
// ============================================================================

/**
 * Request body for the /api/analyze endpoint.
 */
export interface AnalyzeRequest {
    /** Market data to analyze */
    marketData: MarketData;
    /** Whether to use deep analysis mode (web/X search) */
    deepMode: boolean;
}

/**
 * Response from the /api/market endpoint.
 */
export interface MarketResponse {
    success: boolean;
    data?: MarketData;
    error?: string;
}

/**
 * Response from the /api/analyze endpoint.
 */
export interface AnalyzeResponse {
    success: boolean;
    data?: AnalysisResult;
    error?: string;
}

// ============================================================================
// UI State Types
// ============================================================================

/**
 * Analysis depth options.
 */
export type AnalysisDepth = 'quick' | 'deep';

/**
 * Loading state for async operations.
 */
export interface LoadingState {
    isLoading: boolean;
    stage: 'idle' | 'fetching-market' | 'analyzing' | 'complete' | 'error';
    message?: string;
}

/**
 * Error state with user-friendly message.
 */
export interface ErrorState {
    hasError: boolean;
    message: string;
    details?: string;
}

// ============================================================================
// Utility Types
// ============================================================================

/**
 * Helper type for nullable values.
 */
export type Nullable<T> = T | null;

/**
 * Format a number as currency string.
 */
export function formatCurrency(value: number | null | undefined): string {
    if (value === null || value === undefined) return 'N/A';
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(value);
}

/**
 * Format a number as percentage.
 */
export function formatPercent(value: number | null | undefined, decimals: number = 1): string {
    if (value === null || value === undefined) return 'N/A';
    return `${(value * 100).toFixed(decimals)}%`;
}

/**
 * Format basis points.
 */
export function formatBasisPoints(value: number | null | undefined): string {
    if (value === null || value === undefined) return 'N/A';
    const sign = value >= 0 ? '+' : '';
    return `${sign}${value.toFixed(0)} bps`;
}

/**
 * Get CSS class for stance badge.
 */
export function getStanceClass(stance: StanceOption): string {
    switch (stance) {
        case 'NO_BET':
            return 'stance-no-bet';
        case 'TINY_BET':
            return 'stance-tiny-bet';
        case 'SMALL_BET':
            return 'stance-small-bet';
        case 'ONLY_IF_SPECIAL_KNOWLEDGE':
            return 'stance-special';
        default:
            return 'stance-no-bet';
    }
}

/**
 * Get human-readable stance label.
 */
export function getStanceLabel(stance: StanceOption): string {
    switch (stance) {
        case 'NO_BET':
            return 'No Bet';
        case 'TINY_BET':
            return 'Tiny Bet';
        case 'SMALL_BET':
            return 'Small Bet';
        case 'ONLY_IF_SPECIAL_KNOWLEDGE':
            return 'Special Knowledge Only';
        default:
            return stance;
    }
}