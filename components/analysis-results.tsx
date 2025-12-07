'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, AlertTriangle, Eye, AlertCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { AnalysisResult, StanceOption } from '@/lib/types';
import {
    formatPercent,
    formatBasisPoints,
    getStanceClass,
    getStanceLabel
} from '@/lib/types';

interface AnalysisResultsProps {
    analysis: AnalysisResult;
}

/**
 * Analysis results component displaying AI edge assessment.
 */
export function AnalysisResults({ analysis }: AnalysisResultsProps) {
    const [showRawOutput, setShowRawOutput] = useState(false);

    // Build comparison table data
    const outcomeNames = Array.from(new Set([
        ...Object.keys(analysis.impliedProbabilities),
        ...Object.keys(analysis.estimatedProbabilities),
    ])).sort();

    return (
        <div className="space-y-6">
            <h2 className="text-xl font-semibold text-gray-900">AI Edge Assessment</h2>

            {/* Model Info */}
            <div className="flex items-center gap-3 text-sm text-gray-600">
                <span><strong>Model:</strong> {analysis.model}</span>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${analysis.usedDeepMode
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-gray-100 text-gray-700'
                    }`}>
                    {analysis.usedDeepMode ? 'Deep Mode' : 'Quick Mode'}
                </span>
            </div>

            {/* Headline */}
            <div className="success-banner">
                <strong>{analysis.headline}</strong>
            </div>

            {/* Probability Comparison Table */}
            {outcomeNames.length > 0 && (
                <div>
                    <h3 className="text-lg font-medium text-gray-900 mb-3">Probability Analysis</h3>
                    <div className="overflow-x-auto">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Outcome</th>
                                    <th className="text-right">Market Implied</th>
                                    <th className="text-right">Model Est.</th>
                                    <th>Stance</th>
                                    <th className="text-right">Edge</th>
                                    <th>Reason</th>
                                </tr>
                            </thead>
                            <tbody>
                                {outcomeNames.map((outcome) => {
                                    const implied = analysis.impliedProbabilities[outcome];
                                    const estimated = analysis.estimatedProbabilities[outcome];
                                    const stance = analysis.stancePerOutcome[outcome] || 'NO_BET';
                                    const edge = analysis.edgeBasisPoints[outcome];
                                    const reason = analysis.stanceReason[outcome];

                                    return (
                                        <tr key={outcome}>
                                            <td className="font-medium">{outcome}</td>
                                            <td className="text-right font-mono">
                                                {formatPercent(implied)}
                                            </td>
                                            <td className="text-right font-mono">
                                                {formatPercent(estimated)}
                                            </td>
                                            <td>
                                                <span className={getStanceClass(stance)}>
                                                    {getStanceLabel(stance)}
                                                </span>
                                            </td>
                                            <td className={`text-right font-mono ${edge && edge > 0 ? 'text-green-600' :
                                                    edge && edge < 0 ? 'text-red-600' : ''
                                                }`}>
                                                {formatBasisPoints(edge)}
                                            </td>
                                            <td className="text-sm text-gray-600 max-w-xs truncate" title={reason}>
                                                {reason || '-'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Confidence */}
            {analysis.confidence !== null && (
                <div className="info-banner">
                    <AlertCircle className="h-5 w-5 flex-shrink-0" />
                    <span>Model-reported confidence: <strong>{formatPercent(analysis.confidence)}</strong></span>
                </div>
            )}

            {/* Analysis Markdown */}
            <div className="markdown-content bg-white border rounded-lg p-6">
                <ReactMarkdown>{analysis.analysisMarkdown}</ReactMarkdown>
            </div>

            {/* Warnings */}
            {analysis.warnings && analysis.warnings.length > 0 && (
                <div className="warning-banner">
                    <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5" />
                    <div>
                        <strong className="block mb-1">Warnings</strong>
                        <ul className="list-disc list-inside text-sm space-y-1">
                            {analysis.warnings.map((warning, index) => (
                                <li key={index}>{warning}</li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}

            {/* Ways Wrong */}
            {analysis.waysWrong && analysis.waysWrong.length > 0 && (
                <div>
                    <h3 className="text-lg font-medium text-gray-900 mb-2 flex items-center gap-2">
                        <AlertTriangle className="h-5 w-5 text-amber-500" />
                        Ways this analysis could be wrong
                    </h3>
                    <ul className="list-disc list-inside text-gray-700 space-y-1 bg-amber-50 p-4 rounded-lg">
                        {analysis.waysWrong.map((item, index) => (
                            <li key={index}>{item}</li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Watch Items */}
            {analysis.watchItems && analysis.watchItems.length > 0 && (
                <div>
                    <h3 className="text-lg font-medium text-gray-900 mb-2 flex items-center gap-2">
                        <Eye className="h-5 w-5 text-blue-500" />
                        What to watch next
                    </h3>
                    <ul className="list-disc list-inside text-gray-700 space-y-1 bg-blue-50 p-4 rounded-lg">
                        {analysis.watchItems.map((item, index) => (
                            <li key={index}>{item}</li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Evidence Links */}
            {analysis.evidenceLinks && analysis.evidenceLinks.length > 0 && (
                <div>
                    <h3 className="text-lg font-medium text-gray-900 mb-2">Evidence Links</h3>
                    <ul className="space-y-2">
                        {analysis.evidenceLinks.map((link, index) => (
                            <li key={index}>
                                <a
                                    href={link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-primary-600 hover:text-primary-700 text-sm"
                                >
                                    {link.length > 60 ? link.substring(0, 57) + '...' : link}
                                    <ExternalLink className="h-3 w-3" />
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Raw LLM Output Expander */}
            <div>
                <button
                    onClick={() => setShowRawOutput(!showRawOutput)}
                    className="expander-trigger"
                >
                    <span className="text-sm font-medium">Raw LLM output</span>
                    {showRawOutput ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                </button>
                {showRawOutput && (
                    <div className="json-viewer mt-2">
                        <pre className="whitespace-pre-wrap">{analysis.rawText}</pre>
                    </div>
                )}
            </div>
        </div>
    );
}