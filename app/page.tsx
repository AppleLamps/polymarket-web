'use client';

import { useState, useCallback } from 'react';
import { Disclaimer } from '@/components/disclaimer';
import { MarketForm } from '@/components/market-form';
import { MarketSnapshot } from '@/components/market-snapshot';
import { AnalysisResults } from '@/components/analysis-results';
import type { MarketData, AnalysisResult, AnalysisDepth, LoadingState } from '@/lib/types';

/**
 * Main page for the Polymarket Edge Explorer.
 * Integrates all components and handles the analysis workflow.
 */
export default function HomePage() {
    // State management
    const [marketData, setMarketData] = useState<MarketData | null>(null);
    const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
    const [loadingState, setLoadingState] = useState<LoadingState>({
        isLoading: false,
        stage: 'idle',
    });
    const [error, setError] = useState<string | null>(null);

    /**
     * Handle form submission - fetch market data and run analysis.
     */
    const handleSubmit = useCallback(async (url: string, depth: AnalysisDepth) => {
        // Reset state
        setError(null);
        setMarketData(null);
        setAnalysis(null);
        setLoadingState({ isLoading: true, stage: 'fetching-market', message: 'Fetching market data...' });

        try {
            // Step 1: Fetch market data
            const marketResponse = await fetch(`/api/market?url=${encodeURIComponent(url)}`);
            const marketResult = await marketResponse.json();

            if (!marketResult.success) {
                throw new Error(marketResult.error || 'Failed to fetch market data');
            }

            const fetchedMarketData = marketResult.data as MarketData;
            setMarketData(fetchedMarketData);

            // Step 2: Run LLM analysis
            setLoadingState({
                isLoading: true,
                stage: 'analyzing',
                message: depth === 'deep'
                    ? 'Running deep analysis (searching web & X)...'
                    : 'Running quick analysis...'
            });

            const analyzeResponse = await fetch('/api/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    marketData: fetchedMarketData,
                    deepMode: depth === 'deep',
                }),
            });

            const analyzeResult = await analyzeResponse.json();

            if (!analyzeResult.success) {
                throw new Error(analyzeResult.error || 'Failed to run analysis');
            }

            setAnalysis(analyzeResult.data as AnalysisResult);
            setLoadingState({ isLoading: false, stage: 'complete' });

        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unexpected error occurred';
            setError(errorMessage);
            setLoadingState({ isLoading: false, stage: 'error', message: errorMessage });
        }
    }, []);

    return (
        <div className="space-y-8">
            {/* Header */}
            <header className="text-center">
                <h1 className="text-3xl font-bold text-gray-900 mb-2">
                    Polymarket Edge Explorer
                </h1>
                <p className="text-gray-600">
                    AI-powered analysis of prediction markets
                </p>
                <span className="inline-block mt-2 px-2 py-0.5 bg-amber-100 text-amber-800 text-xs rounded font-medium">
                    Experimental
                </span>
            </header>

            {/* Disclaimer */}
            <Disclaimer />

            {/* Market Form */}
            <section className="bg-white rounded-lg border p-6 shadow-sm">
                <MarketForm onSubmit={handleSubmit} isLoading={loadingState.isLoading} />
            </section>

            {/* Loading States */}
            {loadingState.isLoading && (
                <LoadingIndicator message={loadingState.message || 'Loading...'} />
            )}

            {/* Error Display */}
            {error && (
                <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg">
                    <strong className="font-medium">Error:</strong> {error}
                </div>
            )}

            {/* Market Snapshot */}
            {marketData && !loadingState.isLoading && (
                <section className="bg-white rounded-lg border p-6 shadow-sm">
                    <MarketSnapshot marketData={marketData} />
                </section>
            )}

            {/* Analysis Results */}
            {analysis && !loadingState.isLoading && (
                <section className="bg-white rounded-lg border p-6 shadow-sm">
                    <AnalysisResults analysis={analysis} />
                </section>
            )}

            {/* Footer Disclaimer */}
            {(marketData || analysis) && (
                <>
                    <hr className="border-gray-200" />
                    <Disclaimer variant="warning" />
                </>
            )}

            {/* Footer */}
            <footer className="text-center text-sm text-gray-500 pb-8">
                <p>
                    Data sourced from{' '}
                    <a
                        href="https://polymarket.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-600 hover:underline"
                    >
                        Polymarket
                    </a>
                    . Analysis powered by{' '}
                    <a
                        href="https://x.ai"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-600 hover:underline"
                    >
                        xAI
                    </a>
                    .
                </p>
            </footer>
        </div>
    );
}

/**
 * Loading indicator component with spinner and message.
 */
function LoadingIndicator({ message }: { message: string }) {
    return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
            <div className="spinner h-10 w-10 border-4"></div>
            <p className="text-gray-600 animate-pulse">{message}</p>
        </div>
    );
}