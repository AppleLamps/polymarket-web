# Polymarket Edge Explorer - Web App

AI-powered analysis of Polymarket prediction markets using **real-time web search**. Built with Next.js 14, TypeScript, and xAI's Python SDK with agentic tool calling.

## Features

- 📊 **Market Data Fetching**: Real-time data from Polymarket's Gamma API
- 🤖 **AI Analysis**: Edge detection using xAI's Grok-4 model
- 🌐 **Real Web Search**: Agentic tool calling for live news and X/Twitter search
- 📈 **Visual Charts**: Interactive probability charts with Recharts
- 🔍 **Deep Mode**: Autonomous multi-step research with citations
- 🐍 **Python Backend**: Serverless functions with xAI Python SDK
- 🚀 **Vercel Ready**: Optimized for hybrid Next.js + Python deployment

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    VERCEL PYTHON STACK                      │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│   ┌─────────────────────────────────────────────────────┐   │
│   │              Next.js Frontend (TypeScript)          │   │
│   │                                                      │   │
│   │  ┌──────────┐  ┌─────────────┐  ┌─────────────────┐ │   │
│   │  │  Market  │  │   Market    │  │   Analysis      │ │   │
│   │  │   Form   │  │  Snapshot   │  │   Results       │ │   │
│   │  └─────┬────┘  └──────┬──────┘  └────────┬────────┘ │   │
│   │       │               │                   │          │   │
│   └───────────────────────┼──────────────────────────────┘   │
│                           │                                  │
│   ┌───────────────────────▼────────────────────────────────┐ │
│   │            Python Serverless Functions                  │ │
│   │                                                          │ │
│   │  ┌─────────────────┐       ┌─────────────────────────┐ │ │
│   │  │  /api/market    │       │  /api/analyze           │ │ │
│   │  │                 │       │                         │ │ │
│   │  │ GET ?url=...    │       │ POST {marketData, deep} │ │ │
│   │  │ Returns market  │       │ Returns AI analysis     │ │ │
│   │  │ data from       │       │ with REAL web search    │ │ │
│   │  │ Polymarket API  │       │ via xAI SDK             │ │ │
│   │  └────────┬────────┘       └───────────┬─────────────┘ │ │
│   └───────────┼────────────────────────────┼───────────────┘ │
│               │                            │                   │
│               ▼                            ▼                   │
│       ┌────────────────┐        ┌────────────────┐           │
│       │   Polymarket   │        │  xAI Python    │           │
│       │   Gamma API    │        │      SDK       │           │
│       └────────────────┘        └────────────────┘           │
└─────────────────────────────────────────────────────────────┘
```

## Quick Start

### Prerequisites

- Node.js 18+
- Python 3.11+ (for local testing of Python functions)
- npm or yarn
- xAI API key (get one at [x.ai](https://x.ai))

### Installation

```bash
# Navigate to the web app directory
cd polymarket-web

# Install Node.js dependencies
npm install

# Copy environment variables
cp .env.example .env.local

# Edit .env.local and add your xAI API key
# XAI_API_KEY=your-api-key-here

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `XAI_API_KEY` | Yes | Your xAI API key for Grok access |
| `XAI_MODEL_NAME` | No | Model to use (default: `grok-4-fast`) |

**Supported Models for Agentic Tool Calling:**
- `grok-4` - Full reasoning model
- `grok-4-fast` - Recommended for speed/cost balance
- `grok-4-fast-non-reasoning` - Fastest option

## Project Structure

```
polymarket-web/
├── api/                        # Python Serverless Functions
│   ├── requirements.txt       # Python dependencies (xai-sdk)
│   ├── market.py              # /api/market endpoint
│   └── analyze.py             # /api/analyze endpoint (agentic)
├── app/
│   ├── layout.tsx             # Root layout
│   ├── page.tsx               # Main page
│   ├── globals.css            # Global styles
│   └── api/                   # TypeScript fallback routes
│       ├── market/route.ts    # Dev fallback for market
│       └── analyze/route.ts   # Dev fallback for analysis
├── components/
│   ├── disclaimer.tsx         # Warning banner
│   ├── market-form.tsx        # URL input form
│   ├── market-snapshot.tsx    # Market data display
│   ├── outcome-table.tsx      # Outcomes table
│   └── analysis-results.tsx   # AI analysis display
├── lib/
│   ├── types.ts               # TypeScript types
│   ├── polymarket-client.ts   # Polymarket API client
│   └── llm-analysis.ts        # TypeScript xAI integration
├── vercel.json                # Vercel config for Python runtime
└── ...config files
```

## Deployment to Vercel

The project uses Vercel's hybrid Python + Next.js deployment. Python functions are automatically detected and deployed.

### Option 1: Vercel CLI

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel

# Set environment variables
vercel env add XAI_API_KEY
```

### Option 2: GitHub Integration

1. Push to GitHub
2. Import project at [vercel.com/new](https://vercel.com/new)
3. Add `XAI_API_KEY` in Settings → Environment Variables
4. Deploy!

### Option 3: One-Click Deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/YOUR_USERNAME/polymarket-edge-explorer&env=XAI_API_KEY)

## API Endpoints

### GET /api/market

Fetch market data from Polymarket.

```
GET /api/market?url=https://polymarket.com/event/example-market
```

**Response:**

```json
{
  "success": true,
  "data": {
    "marketId": "...",
    "question": "...",
    "outcomes": [...],
    ...
  }
}
```

### POST /api/analyze

Run AI analysis on market data with optional agentic web search.

```
POST /api/analyze
Content-Type: application/json

{
  "marketData": { ... },
  "deepMode": true
}
```

**Response (with Deep Mode):**

```json
{
  "success": true,
  "data": {
    "headline": "...",
    "analysisMarkdown": "## Analysis with real-time data...",
    "estimatedProbabilities": { "YES": 0.65, "NO": 0.35 },
    "stancePerOutcome": { "YES": "SMALL_BET" },
    "evidenceLinks": [
      "https://x.com/...",
      "https://news.example.com/..."
    ],
    "toolCallsMade": [
      { "name": "web_search", "arguments": "{\"query\": \"...\"}" },
      { "name": "x_keyword_search", "arguments": "{...}" }
    ],
    "citationsFromApi": ["https://...", "..."],
    ...
  }
}
```

## Deep Mode: Agentic Tool Calling

When `deepMode: true` is enabled, the xAI model autonomously:

1. **Analyzes the market question** and determines what information is needed
2. **Searches the web** using `web_search` for news and data
3. **Searches X/Twitter** using `x_search` for real-time sentiment
4. **Browses pages** to gather detailed information
5. **Synthesizes findings** into a comprehensive analysis with citations

This provides significantly better analysis than static prompts because the AI has access to **real current information**.

## Development

```bash
# Run development server
npm run dev

# Build for production
npm run build

# Start production server
npm start

# Lint code
npm run lint
```

### Local Python Testing

```bash
# Create a virtual environment (recommended)
python -m venv venv

# Activate virtual environment
# On Windows:
venv\Scripts\activate
# On macOS/Linux:
source venv/bin/activate

# Install Python dependencies
pip install -r api/requirements.txt

# Test the Python functions locally with Vercel CLI
vercel dev
```

**Note:** When using a virtual environment, make sure it's activated before running `vercel dev`. The virtual environment directory (`venv/`) is already included in `.gitignore`.

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript + Python 3.11
- **Styling**: Tailwind CSS
- **Charts**: Recharts
- **Icons**: Lucide React
- **AI**: xAI Grok-4 with Agentic Tool Calling
- **Python SDK**: xai-sdk>=1.3.1
- **Deployment**: Vercel (Hybrid Python + Node.js)

## xAI Agentic Features Used

| Tool | Purpose |
|------|---------|
| `web_search` | Search the internet for news and data |
| `x_search` | Search X/Twitter for posts and sentiment |
| `browse_page` | Read full content from web pages |
| Citations | Automatic source tracking |

## Pricing

Agentic requests are priced based on:
- **Token usage**: Input + output tokens
- **Tool invocations**: Per successful tool call

See [xAI pricing](https://docs.x.ai/docs/models#tools-pricing) for details.

## License

MIT - This is for educational and research purposes only. Not financial advice.

## Troubleshooting

### Python Functions Not Working Locally

- Ensure Python 3.11+ is installed: `python --version`
- Activate your virtual environment before running `vercel dev`
- Check that dependencies are installed: `pip list | grep requests`
- Verify environment variables are set in `.env.local`

### Build Errors

- Clear Next.js cache: `rm -rf .next`
- Reinstall dependencies: `rm -rf node_modules && npm install`
- Check Node.js version: `node --version` (should be 18+)

### API Key Issues

- Ensure `XAI_API_KEY` is set in `.env.local` for local development
- For Vercel deployment, add the key in project settings → Environment Variables
- Verify the API key is valid at [x.ai](https://x.ai)

## Disclaimer

⚠️ This application is **experimental** and for **research/education only**. It is **NOT financial advice** and may be wrong, incomplete, or outdated. Always do your own research before making any trading decisions.
