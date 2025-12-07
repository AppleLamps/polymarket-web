'use client';

import type { MarketOutcome } from '@/lib/types';
import { formatPercent, formatCurrency } from '@/lib/types';

interface OutcomeTableProps {
    outcomes: MarketOutcome[];
}

/**
 * Table component displaying market outcomes with probabilities and pricing data.
 */
export function OutcomeTable({ outcomes }: OutcomeTableProps) {
    if (!outcomes || outcomes.length === 0) {
        return (
            <div className="text-gray-500 text-sm italic">
                No outcome data available.
            </div>
        );
    }

    return (
        <div className="overflow-x-auto">
            <table className="data-table">
                <thead>
                    <tr>
                        <th>Outcome</th>
                        <th className="text-right">Price</th>
                        <th className="text-right">Implied Prob</th>
                        <th className="text-right">Bid</th>
                        <th className="text-right">Ask</th>
                        <th className="text-right">24h Vol</th>
                    </tr>
                </thead>
                <tbody>
                    {outcomes.map((outcome, index) => (
                        <tr key={outcome.marketId || outcome.name || index}>
                            <td className="font-medium">{outcome.name}</td>
                            <td className="text-right font-mono">
                                {outcome.price !== null ? `$${outcome.price.toFixed(2)}` : '-'}
                            </td>
                            <td className="text-right font-mono">
                                {formatPercent(outcome.impliedProbability)}
                            </td>
                            <td className="text-right font-mono text-gray-600">
                                {outcome.bid !== null ? `$${outcome.bid.toFixed(2)}` : '-'}
                            </td>
                            <td className="text-right font-mono text-gray-600">
                                {outcome.ask !== null ? `$${outcome.ask.toFixed(2)}` : '-'}
                            </td>
                            <td className="text-right font-mono text-gray-600">
                                {outcome.volume24h !== null ? formatCurrency(outcome.volume24h) : '-'}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/**
 * Mini momentum indicator showing price changes.
 */
interface MomentumBadgeProps {
    change: number | null;
    label: string;
}

export function MomentumBadge({ change, label }: MomentumBadgeProps) {
    if (change === null) return null;

    const isPositive = change >= 0;
    const colorClass = isPositive ? 'text-green-600 bg-green-50' : 'text-red-600 bg-red-50';
    const sign = isPositive ? '+' : '';

    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${colorClass}`}>
            {label}: {sign}{(change * 100).toFixed(1)}%
        </span>
    );
}