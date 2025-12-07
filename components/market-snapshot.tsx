'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import type { MarketData } from '@/lib/types';
import { formatCurrency, formatPercent } from '@/lib/types';
import { OutcomeTable } from './outcome-table';

interface MarketSnapshotProps {
    marketData: MarketData;
}

// Colors for the bar chart
const CHART_COLORS = [
    '#3b82f6', // blue
    '#10b981', // green
    '#f59e0b', // amber
    '#ef4444', // red
    '#8b5cf6', // violet
    '#ec4899', // pink
    '#06b6d4', // cyan
    '#84cc16', // lime
];

/**
 * Market snapshot component displaying market data with charts and metrics.
 */
export function MarketSnapshot({ marketData }: MarketSnapshotProps) {
    const [showRawData, setShowRawData] = useState(false);

    // Prepare chart data
    const chartData = marketData.outcomes
        .filter(o => o.impliedProbability !== null)
        .map((o, index) => ({
            name: o.name.length > 20 ? o.name.substring(0, 17) + '...' : o.name,
            fullName: o.name,
            probability: (o.impliedProbability || 0) * 100,
            color: CHART_COLORS[index % CHART_COLORS.length],
        }));

    return (
        <div className="space-y-6">
            <h2 className="text-xl font-semibold text-gray-900">Market Snapshot</h2>

            {/* Question and Resolution */}
            <div className="space-y-3">
                <div>
                    <span className="font-medium text-gray-700">Question: </span>
                    <span className="text-gray-900">{marketData.question}</span>
                </div>

                {marketData.resolution && (
                    <div>
                        <span className="font-medium text-gray-700">Resolution rules: </span>
                        <span className="text-gray-600">{marketData.resolution}</span>
                    </div>
                )}

                {marketData.description && (
                    <details className="mt-2">
                        <summary className="cursor-pointer text-sm text-primary-600 hover:text-primary-700">
                            Show description
                        </summary>
                        <p className="mt-2 text-sm text-gray-600 bg-gray-50 p-3 rounded-lg">
                            {marketData.description}
                        </p>
                    </details>
                )}
            </div>

            {/* Outcome Table */}
            <div>
                <h3 className="text-lg font-medium text-gray-900 mb-3">Outcomes</h3>
                <OutcomeTable outcomes={marketData.outcomes} />
            </div>

            {/* Probability Chart */}
            {chartData.length > 0 && (
                <div>
                    <h3 className="text-lg font-medium text-gray-900 mb-3">Implied Probabilities</h3>
                    <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} layout="vertical" margin={{ left: 20, right: 20 }}>
                                <XAxis
                                    type="number"
                                    domain={[0, 100]}
                                    tickFormatter={(value) => `${value}%`}
                                />
                                <YAxis
                                    type="category"
                                    dataKey="name"
                                    width={100}
                                    tick={{ fontSize: 12 }}
                                />
                                <Tooltip
                                    formatter={(value: number) => [`${value.toFixed(1)}%`, 'Probability']}
                                    labelFormatter={(label) => {
                                        const item = chartData.find(d => d.name === label);
                                        return item?.fullName || label;
                                    }}
                                />
                                <Bar dataKey="probability" radius={[0, 4, 4, 0]}>
                                    {chartData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            )}

            {/* Metrics */}
            <div className="grid grid-cols-3 gap-4">
                <MetricCard label="24h Volume" value={formatCurrency(marketData.volume24h)} />
                <MetricCard label="Liquidity" value={formatCurrency(marketData.liquidity)} />
                <MetricCard label="Open Interest" value={formatCurrency(marketData.openInterest)} />
            </div>

            {/* Additional Info */}
            {(marketData.endDate || marketData.tags?.length > 0 || marketData.commentCount) && (
                <div className="flex flex-wrap gap-4 text-sm text-gray-600">
                    {marketData.endDate && (
                        <div>
                            <span className="font-medium">End date:</span> {new Date(marketData.endDate).toLocaleDateString()}
                        </div>
                    )}
                    {marketData.tags && marketData.tags.length > 0 && (
                        <div>
                            <span className="font-medium">Tags:</span> {marketData.tags.join(', ')}
                        </div>
                    )}
                    {marketData.commentCount !== null && (
                        <div>
                            <span className="font-medium">Comments:</span> {marketData.commentCount}
                        </div>
                    )}
                </div>
            )}

            {/* Warning Banner */}
            {marketData.warning && (
                <div className="warning-banner">
                    <strong>Warning:</strong> {marketData.warning}
                </div>
            )}

            {/* Mock Data Indicator */}
            {marketData.isMock && (
                <div className="bg-purple-50 border border-purple-200 text-purple-800 px-4 py-2 rounded-lg text-sm">
                    📊 This is mock/demo data for testing purposes.
                </div>
            )}

            {/* Raw Data Expander */}
            <div>
                <button
                    onClick={() => setShowRawData(!showRawData)}
                    className="expander-trigger"
                >
                    <span className="text-sm font-medium">Raw market data</span>
                    {showRawData ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                </button>
                {showRawData && (
                    <div className="json-viewer mt-2">
                        <pre>{JSON.stringify(marketData.raw, null, 2)}</pre>
                    </div>
                )}
            </div>

            {/* Source Link */}
            {marketData.sourceUrl && (
                <a
                    href={marketData.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700"
                >
                    View on Polymarket <ExternalLink className="h-4 w-4" />
                </a>
            )}
        </div>
    );
}

/**
 * Metric card component for displaying key statistics.
 */
interface MetricCardProps {
    label: string;
    value: string;
}

function MetricCard({ label, value }: MetricCardProps) {
    return (
        <div className="metric-card">
            <div className="metric-value">{value}</div>
            <div className="metric-label">{label}</div>
        </div>
    );
}