/**
 * API Route: POST /api/analyze
 * 
 * Runs AI analysis on market data using xAI/Grok.
 * In production, Vercel routes to Python serverless function (api/analyze.py)
 * which provides real web search and X search via xAI agentic tool calling.
 * This TypeScript route serves as fallback for local development.
 * 
 * Request Body:
 * - marketData: MarketData object
 * - deepMode: boolean (whether to use agentic tool calling with web search)
 * 
 * Response:
 * - 200: AnalysisResult object with real-time data
 * - 400: Invalid request body
 * - 500: Server error
 */

import { NextRequest, NextResponse } from 'next/server';
import { analyzeMarketEdge } from '@/lib/llm-analysis';
import type { AnalyzeRequest, AnalyzeResponse } from '@/lib/types';

export async function POST(request: NextRequest): Promise<NextResponse<AnalyzeResponse>> {
    try {
        const body = await request.json() as AnalyzeRequest;

        // Validate request body
        if (!body.marketData) {
            return NextResponse.json(
                { success: false, error: 'marketData is required' },
                { status: 400 }
            );
        }

        const { marketData, deepMode } = body;

        // Validate market data has required fields
        if (!marketData.question) {
            return NextResponse.json(
                { success: false, error: 'marketData.question is required' },
                { status: 400 }
            );
        }

        // Run analysis using the TypeScript LLM client
        // Note: In production, Vercel routes to Python function with full agentic capabilities
        const analysisResult = await analyzeMarketEdge(marketData, deepMode === true);

        return NextResponse.json({
            success: true,
            data: analysisResult
        });

    } catch (error) {
        console.error('Error running market analysis:', error);

        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to run analysis'
            },
            { status: 500 }
        );
    }
}

// Use Node.js runtime for fetch compatibility
export const runtime = 'nodejs';

// Configure extended timeout for agentic analysis (can take 30-60 seconds)
export const maxDuration = 90; // 90 seconds max for agentic analysis with web search