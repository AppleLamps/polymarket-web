'use client';

import { AlertCircle } from 'lucide-react';

interface DisclaimerProps {
    variant?: 'info' | 'warning';
}

/**
 * Disclaimer banner component.
 * Displays an experimental/not-financial-advice warning.
 */
export function Disclaimer({ variant = 'info' }: DisclaimerProps) {
    const baseClasses = 'px-4 py-3 rounded-lg flex items-start gap-3';
    const variantClasses = variant === 'warning'
        ? 'bg-amber-50 border border-amber-200 text-amber-800'
        : 'bg-blue-50 border border-blue-200 text-blue-800';

    return (
        <div className={`${baseClasses} ${variantClasses}`}>
            <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" />
            <p className="text-sm">
                This app is <strong>experimental</strong> and for research/education only.
                It is <strong>NOT financial advice</strong> and may be wrong, incomplete, or outdated.
            </p>
        </div>
    );
}