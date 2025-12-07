'use client';

import { useState } from 'react';
import { Search, Loader2 } from 'lucide-react';
import type { AnalysisDepth } from '@/lib/types';

interface MarketFormProps {
    onSubmit: (url: string, depth: AnalysisDepth) => void;
    isLoading: boolean;
}

/**
 * Form component for entering a Polymarket URL and selecting analysis depth.
 */
export function MarketForm({ onSubmit, isLoading }: MarketFormProps) {
    const [marketUrl, setMarketUrl] = useState('');
    const [analysisDepth, setAnalysisDepth] = useState<AnalysisDepth>('quick');

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (marketUrl.trim() && !isLoading) {
            onSubmit(marketUrl.trim(), analysisDepth);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {/* URL Input */}
            <div>
                <label htmlFor="market-url" className="block text-sm font-medium text-gray-700 mb-1">
                    Polymarket market URL
                </label>
                <div className="relative">
                    <input
                        id="market-url"
                        type="url"
                        value={marketUrl}
                        onChange={(e) => setMarketUrl(e.target.value)}
                        placeholder="https://polymarket.com/event/..."
                        className="input pr-10"
                        disabled={isLoading}
                        required
                    />
                    <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                </div>
            </div>

            {/* Analysis Depth Select */}
            <div>
                <label htmlFor="analysis-depth" className="block text-sm font-medium text-gray-700 mb-1">
                    Analysis depth
                </label>
                <select
                    id="analysis-depth"
                    value={analysisDepth}
                    onChange={(e) => setAnalysisDepth(e.target.value as AnalysisDepth)}
                    className="select"
                    disabled={isLoading}
                >
                    <option value="quick">Quick analysis</option>
                    <option value="deep">Deep analysis (with web search)</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                    {analysisDepth === 'deep'
                        ? 'Deep mode searches the web and X/Twitter for recent information. Takes longer.'
                        : 'Quick mode uses only the provided market data. Faster but less comprehensive.'}
                </p>
            </div>

            {/* Submit Button */}
            <button
                type="submit"
                disabled={isLoading || !marketUrl.trim()}
                className="btn-primary w-full flex items-center justify-center gap-2"
            >
                {isLoading ? (
                    <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Analyzing...
                    </>
                ) : (
                    <>
                        <Search className="h-5 w-5" />
                        Analyze Market
                    </>
                )}
            </button>
        </form>
    );
}