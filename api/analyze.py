"""
Vercel Python Serverless Function: /api/analyze

Uses xAI Live Search API with search_parameters for real-time web search
and X (Twitter) search to provide accurate, up-to-date market analysis.

POST /api/analyze
{
    "marketData": { ... },  # Market data from /api/market
    "deepMode": true/false   # Whether to use Live Search
}

Returns AI analysis with citations, evidence links, and betting recommendations.
"""

import os
import json
import re
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler
from typing import Dict, Any, List, Optional

import requests as http_requests

# Get API key from environment
XAI_API_KEY = os.environ.get('XAI_API_KEY')
XAI_MODEL_NAME = os.environ.get('XAI_MODEL_NAME', 'grok-4-1-fast')

# Stance options for betting recommendations
STANCE_OPTIONS = [
    'NO_BET',
    'TINY_BET', 
    'SMALL_BET',
    'ONLY_IF_SPECIAL_KNOWLEDGE'
]


def format_currency(value: Optional[float]) -> str:
    """Format a number as currency string."""
    if value is None:
        return 'N/A'
    return f'${value:,.0f}'


def format_percent(value: Optional[float], decimals: int = 1) -> str:
    """Format a number as percentage."""
    if value is None:
        return 'N/A'
    return f'{value * 100:.{decimals}f}%'


def clean_grok_citations(text: Optional[str]) -> str:
    """
    Clean xAI/Grok citation markup from response text.
    
    The API returns citations in XML format like:
    <grok:render type="render_inline_citation"><argument name="citation_id">72</argument></grok:render>
    """
    if not text:
        return ''
    
    cleaned = text
    
    # Remove <grok:render>...</grok:render> citation blocks
    cleaned = re.sub(r'<grok:render[^>]*>.*?</grok:render>', '', cleaned, flags=re.DOTALL)
    
    # Remove any other grok XML tags that might appear
    cleaned = re.sub(r'</?grok:[^>]*>', '', cleaned)
    
    # Clean up any double spaces left behind
    cleaned = re.sub(r'  +', ' ', cleaned)
    
    # Clean up spaces before punctuation
    cleaned = re.sub(r'\s+([.,;:!?])', r'\1', cleaned)
    
    return cleaned.strip()


def implied_probs_from_market(market_data: Dict[str, Any]) -> Dict[str, float]:
    """Extract implied probabilities from market data."""
    outcomes = market_data.get('outcomes', [])
    probs = {}
    
    for o in outcomes:
        if o.get('impliedProbability') is not None:
            probs[o['name']] = o['impliedProbability']
    
    return probs


def extract_momentum_data(outcomes: List[Dict[str, Any]]) -> str:
    """Extract price momentum data for the prompt."""
    lines = []
    
    for o in outcomes:
        name = o.get('name', 'Unknown')
        price = o.get('price')
        
        if price is not None:
            momentum_str = f"- {name}: price={format_percent(price)}"
        else:
            momentum_str = f"- {name}: price=N/A"
        
        if o.get('priceChange1h') is not None:
            change = o['priceChange1h']
            sign = '+' if change >= 0 else ''
            momentum_str += f", 1h={sign}{format_percent(change)}"
        
        if o.get('priceChange1d') is not None:
            change = o['priceChange1d']
            sign = '+' if change >= 0 else ''
            momentum_str += f", 1d={sign}{format_percent(change)}"
        
        if o.get('priceChange1wk') is not None:
            change = o['priceChange1wk']
            sign = '+' if change >= 0 else ''
            momentum_str += f", 1wk={sign}{format_percent(change)}"
        
        if o.get('priceChange1mo') is not None:
            change = o['priceChange1mo']
            sign = '+' if change >= 0 else ''
            momentum_str += f", 1mo={sign}{format_percent(change)}"
        
        if o.get('volume24h'):
            momentum_str += f", vol24h={format_currency(o['volume24h'])}"
        
        lines.append(momentum_str)
    
    return '\n'.join(lines) if lines else 'No momentum data available'


def market_feature_summary(market_data: Dict[str, Any]) -> Dict[str, Any]:
    """Compute a compact feature summary for prompting."""
    outcomes = market_data.get('outcomes', [])
    
    spreads = []
    for o in outcomes:
        bid = o.get('bid')
        ask = o.get('ask')
        mid = None
        spread = None
        
        if bid is not None and ask is not None:
            mid = (bid + ask) / 2.0
            spread = ask - bid
        
        spreads.append({
            'name': o.get('name'),
            'bid': bid,
            'ask': ask,
            'mid': mid,
            'spread': spread,
        })
    
    return {
        'spreads': spreads,
        'volume24h': market_data.get('volume24h'),
        'liquidity': market_data.get('liquidity'),
        'openInterest': market_data.get('openInterest'),
    }

def extract_search_hints(question: str) -> str:
    """Extract search hints from the market question to help with targeted research."""
    hints = []
    
    # Common entity patterns
    company_patterns = [
        r'\b(Google|OpenAI|Anthropic|Meta|Microsoft|xAI|DeepMind|Nvidia|Apple|Amazon|Tesla)\b',
        r'\b(ChatGPT|GPT-\d+|Claude|Gemini|Grok|Llama|Mistral|Copilot)\b',
    ]
    
    political_patterns = [
        r'\b(Trump|Biden|Harris|Obama|DeSantis|Haley|Newsom|Pence)\b',
        r'\b(Republican|Democrat|GOP|Senate|House|Congress|Supreme Court)\b',
        r'\b(election|vote|poll|primary|caucus)\b',
    ]
    
    sport_patterns = [
        r'\b(Super Bowl|World Series|NBA Finals|Stanley Cup|World Cup|Olympics)\b',
        r'\b(NFL|NBA|MLB|NHL|UFC|FIFA|Premier League)\b',
    ]
    
    crypto_patterns = [
        r'\b(Bitcoin|Ethereum|BTC|ETH|crypto|blockchain|SEC|ETF)\b',
    ]
    
    # Extract mentioned entities
    all_patterns = company_patterns + political_patterns + sport_patterns + crypto_patterns
    found_entities = set()
    
    for pattern in all_patterns:
        matches = re.findall(pattern, question, re.IGNORECASE)
        found_entities.update(matches)
    
    if found_entities:
        hints.append(f"Key entities mentioned: {', '.join(found_entities)}")
        hints.append(f"Search for recent news about: {', '.join(list(found_entities)[:3])}")
    
    # Detect question type and add specific hints
    if re.search(r'which|who|what.*best|ranking|top', question, re.IGNORECASE):
        hints.append('Look for: official rankings, benchmark results, expert comparisons')
    
    if re.search(r'will|going to|predict|by \d{4}', question, re.IGNORECASE):
        hints.append('Look for: announcements, roadmaps, expert predictions, official statements')
    
    if re.search(r'price|value|\$|market cap', question, re.IGNORECASE):
        hints.append('Look for: current prices, market data, analyst forecasts')
    
    if re.search(r'win|beat|defeat|vs|versus', question, re.IGNORECASE):
        hints.append('Look for: recent performance, head-to-head stats, expert picks')
    
    if re.search(r'release|launch|announce', question, re.IGNORECASE):
        hints.append('Look for: press releases, official announcements, insider reports')
    
    # Add generic hints if nothing specific found
    if not hints:
        hints.append('Search for: latest news, expert analysis, official statements')
        hints.append('Check X/Twitter for: real-time updates, breaking news, expert opinions')
    
    return '\n'.join(hints)


def build_prompt(market_data: Dict[str, Any], deep_mode: bool) -> str:
    """Build the analysis prompt for xAI."""
    outcomes = market_data.get('outcomes', [])
    implied_probs = implied_probs_from_market(market_data)
    features = market_feature_summary(market_data)
    momentum = extract_momentum_data(outcomes)
    
    # Current date for context
    now = datetime.now()
    current_date = now.strftime('%A, %B %d, %Y')  # e.g., "Saturday, December 07, 2024"
    current_time = now.strftime('%I:%M %p %Z')  # e.g., "02:30 AM EST"
    
    # Extract key entities from the question for better search hints
    question = market_data.get('question', '')
    search_hints = extract_search_hints(question)
    
    deep_mode_instructions = ''
    if deep_mode:
        deep_mode_instructions = f"""
=== DEEP RESEARCH MODE ACTIVE ===
Current Date/Time: {current_date} at {current_time}

You have access to LIVE web search, X/Twitter search, and news search.
The search results you receive contain REAL, CURRENT information from the internet.

RESEARCH STRATEGY:
1. The search has already been performed based on the market question.
2. Carefully analyze the search results provided to you.
3. Focus on information from the PAST WEEK that is most relevant.
4. Cross-reference multiple sources to verify facts.
5. Pay special attention to:
   - Official announcements, press releases, or statements
   - Expert analysis and credible news sources
   - X/Twitter posts from verified accounts or experts
   - Current rankings, benchmarks, or official data
   - Any breaking news or recent developments

SEARCH HINTS FOR THIS MARKET:
{search_hints}

CRITICAL RULES:
- Base your probability estimates on the LIVE search results, not training data.
- Cite specific sources and dates when making claims.
- If search results are sparse or conflicting, reflect that in your confidence score.
- Include ALL relevant source URLs in evidence_links.
"""
    
    return f"""
You are an expert prediction market analyst. Produce rigorous, skeptical analysis.
This is NOT financial advice. Highlight uncertainty and data gaps. Prefer NO_BET when unsure.
{deep_mode_instructions}
Return a JSON object with keys:
- headline: short takeaway
- explanation_markdown: structured markdown narrative with quantitative analysis
- estimated_probabilities: dict outcome -> probability (0-1)
- implied_probabilities: dict outcome -> market probability (0-1)
- stance_per_outcome: dict outcome -> one of {json.dumps(STANCE_OPTIONS)}
- warnings: list of short caveats
- ways_wrong: bullet list of how analysis could be wrong
- stance_reason: dict outcome -> brief rationale for stance
- edge_basis_points: dict outcome -> (model_prob - market_prob)*10000
- confidence: single 0-1 reflecting overall confidence
- evidence_links: list of URLs used
- watch_items: list of things to monitor soon

=== MARKET DATA ===
Question: {market_data.get('question', 'Unknown')}
Resolution rules: {market_data.get('resolution', 'Not specified')}
End date: {market_data.get('endDate', 'Not specified')}
Tags: {', '.join(market_data.get('tags', []))}

=== MARKET METRICS ===
Total volume: {format_currency(market_data.get('volumeTotal'))}
Volume 24h: {format_currency(market_data.get('volume24h'))}
Volume 1wk: {format_currency(market_data.get('volume1wk'))}
Liquidity: {format_currency(market_data.get('liquidity'))}
Competitive score: {market_data.get('competitiveScore')}
Comment count: {market_data.get('commentCount')} (social activity indicator)

=== OUTCOME PROBABILITIES ===
{json.dumps(implied_probs, indent=2)}

=== PRICE MOMENTUM (critical for detecting information flow) ===
{momentum}

=== ORDER BOOK & SPREADS ===
{json.dumps(features, indent=2)}

=== FULL OUTCOME DATA ===
{json.dumps(outcomes, indent=2)}

Instructions:
- Analyze price momentum: large 1d/1wk changes may signal new information
- Check if volume surge correlates with price movement (informed trading?)
- Compare bid-ask spreads: tight spreads = liquid, wide = thin markets
- Consider competitive_score: higher = more contested, uncertain outcome
- Keep answers concise and skeptical; default to NO_BET when uncertain.
- Base your analysis on the live search results, not training data.

IMPORTANT: Return ONLY valid JSON. No markdown code blocks. No explanation before or after.
"""


def parse_json_like(text: str) -> Optional[Dict[str, Any]]:
    """Attempt to parse JSON content from the model response."""
    cleaned = text.strip()
    
    # If the model returned markdown fences, try to isolate the JSON portion
    if '```' in cleaned:
        parts = cleaned.split('```')
        for part in parts:
            trimmed = part.strip()
            lines = trimmed.split('\n')
            first_line = lines[0].lower() if lines else ''
            
            if first_line in ('json', 'javascript', ''):
                content = '\n'.join(lines[1:]).strip()
            else:
                content = trimmed
            
            if content.startswith('{') and content.endswith('}'):
                try:
                    return json.loads(content)
                except json.JSONDecodeError:
                    continue
    
    # Try parsing the whole thing
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        # Try to find JSON object in the text
        match = re.search(r'\{[\s\S]*\}', cleaned)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                return None
        return None


def fallback_analysis(
    market_data: Dict[str, Any],
    reason: str,
    deep_mode: bool,
    raw_text: str = ''
) -> Dict[str, Any]:
    """Provide a deterministic fallback when LLM is unavailable."""
    implied = implied_probs_from_market(market_data)
    
    return {
        'headline': 'Cautious placeholder analysis',
        'analysisMarkdown': (
            f'LLM unavailable: {reason}\n\n'
            '- This is placeholder content.\n'
            '- Configure XAI_API_KEY to enable live analysis.\n'
            '- Outcome probabilities shown are market-implied only.'
        ),
        'estimatedProbabilities': implied,
        'impliedProbabilities': implied,
        'stancePerOutcome': {k: 'NO_BET' for k in implied.keys()},
        'stanceReason': {k: 'LLM unavailable; placeholder' for k in implied.keys()},
        'edgeBasisPoints': {k: 0.0 for k in implied.keys()},
        'confidence': 0.1,
        'evidenceLinks': [],
        'watchItems': [],
        'waysWrong': [],
        'model': 'unconfigured',
        'usedDeepMode': deep_mode,
        'warnings': [reason],
        'rawText': raw_text or reason,
    }


def analyze_market_with_xai(market_data: Dict[str, Any], deep_mode: bool) -> Dict[str, Any]:
    """
    Run analysis using xAI Live Search API.
    
    When deep_mode is True, enables search_parameters for real-time
    web, X, and news search.
    """
    if not XAI_API_KEY:
        return fallback_analysis(
            market_data,
            'XAI_API_KEY is not configured. Set it in your environment.',
            deep_mode
        )
    
    try:
        # Build the prompt
        prompt = build_prompt(market_data, deep_mode)
        
        # Build request body
        body = {
            'model': XAI_MODEL_NAME,
            'messages': [
                {
                    'role': 'user',
                    'content': prompt,
                },
            ],
            'temperature': 0.7,
            'max_tokens': 4096,
        }
        
        # Add search_parameters for Live Search when in deep mode
        if deep_mode:
            # Calculate date 30 days ago for from_date filter
            thirty_days_ago = datetime.now() - timedelta(days=30)
            from_date = thirty_days_ago.strftime('%Y-%m-%d')  # YYYY-MM-DD format
            
            body['search_parameters'] = {
                'mode': 'on',  # Force search to be on
                'return_citations': True,
                'max_search_results': 30,  # Increased for better coverage
                'from_date': from_date,  # Focus on recent content
                'sources': [
                    {'type': 'web'},
                    {'type': 'x'},
                    {'type': 'news'},
                ],
            }
        
        # Make API request
        response = http_requests.post(
            'https://api.x.ai/v1/chat/completions',
            headers={
                'Content-Type': 'application/json',
                'Authorization': f'Bearer {XAI_API_KEY}',
            },
            json=body,
            timeout=90,  # 90 second timeout for deep search
        )
        
        if not response.ok:
            return fallback_analysis(
                market_data,
                f'xAI API error: {response.status_code} - {response.text}',
                deep_mode
            )
        
        result = response.json()
        
        # Extract content
        raw_text = result.get('choices', [{}])[0].get('message', {}).get('content', '')
        
        # Get citations from the response
        all_citations = result.get('citations', [])
        
        # Get number of sources used
        num_sources_used = result.get('usage', {}).get('num_sources_used', 0)
        
        if deep_mode and num_sources_used > 0:
            print(f'[xAI Live Search] Used {num_sources_used} sources, {len(all_citations)} citations')
        
        # Clean any grok citation markup
        raw_text = clean_grok_citations(raw_text)
        
        # Parse JSON from response
        parsed = parse_json_like(raw_text)
        
        if not parsed:
            return fallback_analysis(
                market_data,
                'Could not parse LLM response; showing raw text.',
                deep_mode,
                raw_text
            )
        
        # Clean text fields from any remaining citation markup
        headline = clean_grok_citations(
            parsed.get('headline') or parsed.get('summary') or 'Analysis result'
        )
        analysis_markdown = clean_grok_citations(
            parsed.get('explanation_markdown') or 
            parsed.get('analysis_markdown') or 
            raw_text
        )
        
        # Merge API citations with any parsed evidence links
        evidence_links = parsed.get('evidence_links', [])
        for citation in all_citations:
            if citation not in evidence_links:
                evidence_links.append(citation)
        
        # Clean ways_wrong list
        ways_wrong = parsed.get('ways_wrong', []) or parsed.get('ways_wrong_list', []) or []
        ways_wrong = [clean_grok_citations(w) for w in ways_wrong]
        
        # Clean stance_reason dict
        stance_reason = parsed.get('stance_reason', {}) or {}
        stance_reason = {k: clean_grok_citations(v) for k, v in stance_reason.items()}
        
        return {
            'headline': headline,
            'analysisMarkdown': analysis_markdown,
            'estimatedProbabilities': parsed.get('estimated_probabilities', {}),
            'impliedProbabilities': (
                parsed.get('implied_probabilities', {}) or 
                implied_probs_from_market(market_data)
            ),
            'stancePerOutcome': parsed.get('stance_per_outcome', {}),
            'stanceReason': stance_reason,
            'edgeBasisPoints': parsed.get('edge_basis_points', {}),
            'confidence': parsed.get('confidence'),
            'evidenceLinks': evidence_links,
            'watchItems': parsed.get('watch_items', []),
            'waysWrong': ways_wrong,
            'model': XAI_MODEL_NAME,
            'usedDeepMode': deep_mode,
            'warnings': parsed.get('warnings', []),
            'rawText': raw_text,
            'numSourcesUsed': num_sources_used,
            'citationsFromApi': all_citations,
        }
        
    except Exception as e:
        return fallback_analysis(
            market_data,
            f'xAI call failed: {str(e)}',
            deep_mode
        )


class handler(BaseHTTPRequestHandler):
    """Vercel serverless function handler."""
    
    def do_POST(self):
        """Handle POST request for market analysis."""
        try:
            # Read request body
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))
            
            market_data = data.get('marketData')
            deep_mode = data.get('deepMode', False)
            
            if not market_data:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({
                    'success': False,
                    'error': 'marketData is required'
                }).encode())
                return
            
            if not market_data.get('question'):
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({
                    'success': False,
                    'error': 'marketData.question is required'
                }).encode())
                return
            
            # Run analysis with xAI agentic tool calling
            analysis_result = analyze_market_with_xai(market_data, deep_mode)
            
            # Send response
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({
                'success': True,
                'data': analysis_result
            }).encode())
            
        except json.JSONDecodeError:
            self.send_response(400)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({
                'success': False,
                'error': 'Invalid JSON in request body'
            }).encode())
            
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({
                'success': False,
                'error': str(e)
            }).encode())
    
    def do_OPTIONS(self):
        """Handle CORS preflight."""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
