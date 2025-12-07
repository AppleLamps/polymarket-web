/**
 * API Route: GET /api/market
 * 
 * Fetches market data from Polymarket's Gamma API.
 * In production, Vercel routes to Python serverless function (api/market.py).
 * This TypeScript route serves as fallback for local development.
 * 
 * Query Parameters:
 * - url: The Polymarket market URL to fetch data for
 * 
 * Response:
 * - 200: MarketData object
 * - 400: Missing URL parameter
 * - 500: Server error
 */

import { NextRequest, NextResponse } from 'next/server';
import { fetchPolymarketMarket } from '@/lib/polymarket-client';
import type { MarketResponse } from '@/lib/types';

export async function GET(request: NextRequest): Promise<NextResponse<MarketResponse>> {
    try {
        const { searchParams } = new URL(request.url);
        const marketUrl = searchParams.get('url');

        if (!marketUrl) {
            return NextResponse.json(
                { success: false, error: 'URL parameter is required' },
                { status: 400 }
            );
        }

        // Validate URL format
        try {
            new URL(marketUrl);
        } catch {
            return NextResponse.json(
                { success: false, error: 'Invalid URL format' },
                { status: 400 }
            );
        }

        // Fetch market data using the TypeScript client
        const marketData = await fetchPolymarketMarket(marketUrl);

        return NextResponse.json({
            success: true,
            data: marketData
        });

    } catch (error) {
        console.error('Error fetching market data:', error);

        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to fetch market data'
            },
            { status: 500 }
        );
    }
}

// Use Node.js runtime for fetch compatibility
export const runtime = 'nodejs';