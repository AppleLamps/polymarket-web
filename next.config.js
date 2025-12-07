/** @type {import('next').NextConfig} */
const nextConfig = {
    // Enable React strict mode for better development experience
    reactStrictMode: true,

    // Configure for Vercel deployment
    output: 'standalone',

    // Environment variables that are safe to expose to the client
    // (none needed for now - API keys stay server-side only)
    env: {},
}

module.exports = nextConfig