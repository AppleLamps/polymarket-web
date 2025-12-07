import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
    title: 'Polymarket Edge Explorer',
    description: 'AI-powered analysis of Polymarket prediction markets. Experimental tool for research and education.',
    keywords: ['polymarket', 'prediction markets', 'ai analysis', 'betting', 'edge analysis'],
    authors: [{ name: 'Polymarket Edge Explorer' }],
    openGraph: {
        title: 'Polymarket Edge Explorer',
        description: 'AI-powered analysis of Polymarket prediction markets',
        type: 'website',
    },
}

export default function RootLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <html lang="en">
            <body className="min-h-screen bg-gray-50">
                <main className="container mx-auto px-4 py-8 max-w-6xl">
                    {children}
                </main>
            </body>
        </html>
    )
}