"""
Vercel Python Serverless Function: /api/market
Fetches market data from Polymarket's Gamma API.

GET /api/market?url=<polymarket_url>

Returns structured market data with outcomes, pricing, and volume metrics.
"""

import os
import json
import re
from urllib.parse import urlparse, parse_qs
from http.server import BaseHTTPRequestHandler
from typing import Tuple, Optional, Dict, Any, List

import requests

# API Configuration
GAMMA_MARKETS_ENDPOINT = 'https://gamma-api.polymarket.com/markets'
GAMMA_EVENTS_ENDPOINT = 'https://gamma-api.polymarket.com/events'
REQUEST_TIMEOUT = 12


class PolymarketClientError(Exception):
    """Custom error for Polymarket client operations."""
    pass


def parse_market_identifier(market_url: str) -> Tuple[str, Optional[str]]:
    """
    Parse market identifier from a Polymarket URL.
    
    Accepts URLs like:
    - https://polymarket.com/event/some-market-slug
    - https://polymarket.com/market/some-market-id
    - https://polymarket.com/some-market-slug
    
    Returns (slug, tid) where tid is an optional numeric id from query param
    """
    trimmed_url = market_url.strip()
    
    try:
        parsed = urlparse(trimmed_url)
    except Exception:
        raise PolymarketClientError('Please provide a full Polymarket URL.')
    
    if not parsed.netloc:
        raise PolymarketClientError('Please provide a full Polymarket URL.')
    
    path_parts = [p for p in parsed.path.split('/') if p]
    if not path_parts:
        raise PolymarketClientError('Could not parse a market slug from the URL.')
    
    # Typical slug is the last non-empty path segment
    slug = path_parts[-1]
    
    # Remove query-like suffixes if present
    slug = re.sub(r'[?#].*$', '', slug)
    
    if not slug:
        raise PolymarketClientError('Market slug appears to be empty.')
    
    # Get tid from query params
    query_params = parse_qs(parsed.query)
    tid = query_params.get('tid', [None])[0]
    
    return slug, tid


def safe_number(val: Any) -> Optional[float]:
    """Safely convert a value to a number."""
    if val is None:
        return None
    try:
        num = float(val)
        return num if not (num != num) else None  # Check for NaN
    except (ValueError, TypeError):
        return None


def try_fetch_event_by_slug(slug: str) -> Tuple[Optional[Any], Optional[Dict[str, Any]]]:
    """Attempt to fetch from the events endpoint for multi-outcome markets."""
    try:
        # First try direct slug endpoint (most reliable)
        response = requests.get(
            f'{GAMMA_EVENTS_ENDPOINT}/slug/{slug}',
            timeout=REQUEST_TIMEOUT
        )
        
        if response.ok:
            payload = response.json()
            if payload and isinstance(payload, dict) and 'id' in payload:
                return payload, payload
        
        # Fallback to query param search
        response = requests.get(
            f'{GAMMA_EVENTS_ENDPOINT}?slug={slug}',
            timeout=REQUEST_TIMEOUT
        )
        
        if response.ok:
            payload = response.json()
            if isinstance(payload, list) and len(payload) > 0:
                return payload, payload[0]
            return payload, None
        
        return None, None
    except Exception:
        return None, None


def try_fetch_by_slug(slug: str) -> Tuple[Optional[Any], Optional[Dict[str, Any]]]:
    """Try to fetch market by slug."""
    response = requests.get(
        f'{GAMMA_MARKETS_ENDPOINT}?slug={slug}',
        timeout=REQUEST_TIMEOUT
    )
    
    if not response.ok:
        raise Exception(f'HTTP {response.status_code}')
    
    payload = response.json()
    return payload, select_market_from_payload(payload, slug)


def try_fetch_by_id(market_id: str) -> Tuple[Optional[Any], Optional[Dict[str, Any]]]:
    """Try to fetch market by ID."""
    response = requests.get(
        f'{GAMMA_MARKETS_ENDPOINT}/{market_id}',
        timeout=REQUEST_TIMEOUT
    )
    
    if not response.ok:
        raise Exception(f'HTTP {response.status_code}')
    
    payload = response.json()
    
    if payload and isinstance(payload, dict) and 'id' in payload:
        return payload, payload
    if isinstance(payload, list) and len(payload) > 0:
        return payload, payload[0]
    
    return payload, None


def try_search_for_slug(slug: str) -> Tuple[Optional[Any], Optional[Dict[str, Any]]]:
    """Best-effort search when direct slug/id lookups fail."""
    search_param_keys = ['search', 'term', 'text', 'ticker', 'slug']
    
    for key in search_param_keys:
        try:
            response = requests.get(
                f'{GAMMA_MARKETS_ENDPOINT}?{key}={slug}',
                timeout=REQUEST_TIMEOUT
            )
            
            if not response.ok:
                continue
            
            payload = response.json()
            market = select_market_from_payload(payload, slug)
            
            if market:
                return payload, market
        except Exception:
            continue
    
    return None, None


def select_market_from_payload(payload: Any, slug: str) -> Optional[Dict[str, Any]]:
    """Best-effort selection of a market object from an API response."""
    markets: List[Dict[str, Any]] = []
    
    if payload and isinstance(payload, dict):
        if 'markets' in payload and isinstance(payload['markets'], list):
            markets = payload['markets']
        elif 'data' in payload and isinstance(payload['data'], list):
            markets = payload['data']
    elif isinstance(payload, list):
        markets = payload
    
    for mkt in markets:
        if not isinstance(mkt, dict):
            continue
        if mkt.get('slug') == slug or mkt.get('id') == slug:
            return mkt
    
    return markets[0] if markets else None


def normalize_probabilities(outcomes: List[Dict[str, Any]]) -> None:
    """Scale probabilities to sum to ~1 when possible."""
    probs = [o['impliedProbability'] for o in outcomes if o.get('impliedProbability') is not None]
    total = sum(probs)
    
    if not probs or total <= 0:
        return
    
    for o in outcomes:
        if o.get('impliedProbability') is not None:
            o['impliedProbability'] = o['impliedProbability'] / total


def extract_event_outcomes(event: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Extract outcomes from an event's sub-markets with comprehensive data."""
    markets = event.get('markets', [])
    outcomes: List[Dict[str, Any]] = []
    
    for mkt in markets:
        if not isinstance(mkt, dict):
            continue
        
        # Skip inactive/placeholder markets
        if mkt.get('active') is False:
            continue
        
        name = mkt.get('groupItemTitle') or mkt.get('question') or 'Unknown'
        
        # outcomePrices is a JSON string like '["0.39", "0.61"]' where [0] is Yes price
        outcome_prices_str = mkt.get('outcomePrices', '[]')
        yes_price = None
        
        try:
            outcome_prices = json.loads(outcome_prices_str)
            if isinstance(outcome_prices, list) and len(outcome_prices) > 0:
                yes_price = safe_number(outcome_prices[0])
        except (json.JSONDecodeError, TypeError):
            yes_price = None
        
        outcomes.append({
            'name': name,
            'price': yes_price,
            'impliedProbability': yes_price,  # Price = probability for Yes shares
            'bid': safe_number(mkt.get('bestBid')),
            'ask': safe_number(mkt.get('bestAsk')),
            'spread': safe_number(mkt.get('spread')),
            'lastTradePrice': safe_number(mkt.get('lastTradePrice')),
            'volume': safe_number(mkt.get('volumeNum')),
            'volume24h': safe_number(mkt.get('volume24hr')),
            'volume1wk': safe_number(mkt.get('volume1wk')),
            'volume1mo': safe_number(mkt.get('volume1mo')),
            'priceChange1h': safe_number(mkt.get('oneHourPriceChange')),
            'priceChange1d': safe_number(mkt.get('oneDayPriceChange')),
            'priceChange1wk': safe_number(mkt.get('oneWeekPriceChange')),
            'priceChange1mo': safe_number(mkt.get('oneMonthPriceChange')),
            'liquidity': safe_number(mkt.get('liquidityNum')),
            'competitiveScore': safe_number(mkt.get('competitive')),
            'marketId': mkt.get('id'),
            'conditionId': mkt.get('conditionId'),
        })
    
    normalize_probabilities(outcomes)
    return outcomes


def normalize_event_payload(event: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize an event payload (multi-outcome) into the app's canonical structure."""
    outcomes = extract_event_outcomes(event)
    tags = [t.get('label') for t in event.get('tags', []) if t.get('label')]
    
    # Extract resolution rules from first market
    resolution = None
    markets = event.get('markets', [])
    if markets and isinstance(markets[0], dict):
        resolution = markets[0].get('description')
    
    return {
        'marketId': event.get('id') or event.get('negRiskMarketID') or '',
        'slug': event.get('slug', ''),
        'question': event.get('title') or event.get('question') or '',
        'description': event.get('description'),
        'resolution': resolution,
        'outcomes': outcomes,
        'volume24h': safe_number(event.get('volume24hr')),
        'volume1wk': safe_number(event.get('volume1wk')),
        'volume1mo': safe_number(event.get('volume1mo')),
        'volumeTotal': safe_number(event.get('volume')),
        'liquidity': safe_number(event.get('liquidity')),
        'openInterest': safe_number(event.get('openInterest')),
        'competitiveScore': safe_number(event.get('competitive')),
        'commentCount': safe_number(event.get('commentCount')),
        'endDate': event.get('endDate'),
        'tags': tags,
        'priceHistory': [],
        'isMock': False,
        'warning': None,
        'sourceUrl': '',
        'raw': None,
    }


def create_mock_market(slug: str, market_url: str) -> Dict[str, Any]:
    """Create a mock market structure for fallback when API fails."""
    outcomes = [
        {
            'name': 'YES',
            'price': 0.62,
            'impliedProbability': 0.62,
            'bid': 0.61,
            'ask': 0.63,
            'spread': 0.02,
            'lastTradePrice': 0.62,
            'volume': None,
            'volume24h': None,
            'volume1wk': None,
            'volume1mo': None,
            'priceChange1h': None,
            'priceChange1d': None,
            'priceChange1wk': None,
            'priceChange1mo': None,
            'liquidity': None,
            'competitiveScore': None,
            'marketId': None,
            'conditionId': None,
        },
        {
            'name': 'NO',
            'price': 0.38,
            'impliedProbability': 0.38,
            'bid': 0.37,
            'ask': 0.39,
            'spread': 0.02,
            'lastTradePrice': 0.38,
            'volume': None,
            'volume24h': None,
            'volume1wk': None,
            'volume1mo': None,
            'priceChange1h': None,
            'priceChange1d': None,
            'priceChange1wk': None,
            'priceChange1mo': None,
            'liquidity': None,
            'competitiveScore': None,
            'marketId': None,
            'conditionId': None,
        },
    ]
    
    normalize_probabilities(outcomes)
    
    return {
        'marketId': f'mock-{slug}',
        'slug': slug,
        'question': 'Mock market: Will a major event occur by December 2025?',
        'description': 'This is mock data used when the live API fetch fails.',
        'resolution': 'Resolves to YES if the event occurs by the stated date.',
        'outcomes': outcomes,
        'volume24h': 12345.0,
        'volume1wk': None,
        'volume1mo': None,
        'volumeTotal': None,
        'liquidity': 250000.0,
        'openInterest': 75000.0,
        'competitiveScore': None,
        'commentCount': None,
        'endDate': None,
        'tags': [],
        'priceHistory': [],
        'isMock': True,
        'warning': None,
        'sourceUrl': market_url,
        'raw': {'mock': True},
    }


def fetch_polymarket_market(market_url: str) -> Dict[str, Any]:
    """
    Fetch structured market data for a given Polymarket market URL.
    Returns a MarketData object with normalized structure.
    """
    slug, tid = parse_market_identifier(market_url)
    
    try:
        # First try fetching as an event (multi-outcome markets)
        event_payload, event = try_fetch_event_by_slug(slug)
        if event:
            structured = normalize_event_payload(event)
            structured['sourceUrl'] = market_url
            structured['raw'] = event_payload
            structured['isMock'] = False
            return structured
        
        # Fallback to single market endpoints
        payload, market = try_fetch_by_slug(slug)
        
        if not market and tid:
            payload, market = try_fetch_by_id(tid)
        
        if not market:
            payload, market = try_search_for_slug(slug)
        
        if not market:
            raise PolymarketClientError(
                'No market found for that slug/id. It may be private, delisted, or the slug changed.'
            )
        
        # Normalize single market payload (simplified version)
        outcomes_list = market.get('outcomes', [])
        prices = market.get('prices', [])
        
        outcomes = []
        for idx, name in enumerate(outcomes_list):
            price = safe_number(prices[idx]) if idx < len(prices) else None
            outcomes.append({
                'name': name,
                'price': price,
                'impliedProbability': price,
                'bid': None,
                'ask': None,
                'spread': None,
                'lastTradePrice': None,
                'volume': None,
                'volume24h': None,
                'volume1wk': None,
                'volume1mo': None,
                'priceChange1h': None,
                'priceChange1d': None,
                'priceChange1wk': None,
                'priceChange1mo': None,
                'liquidity': None,
                'competitiveScore': None,
                'marketId': None,
                'conditionId': None,
            })
        
        normalize_probabilities(outcomes)
        
        structured = {
            'marketId': market.get('id') or market.get('market_id') or '',
            'slug': market.get('slug', ''),
            'question': market.get('question') or market.get('title') or '',
            'description': market.get('description'),
            'resolution': market.get('resolution') or market.get('resolutionRules'),
            'outcomes': outcomes,
            'volume24h': safe_number(market.get('volume24h') or market.get('volume_24h')),
            'volume1wk': None,
            'volume1mo': None,
            'volumeTotal': None,
            'liquidity': safe_number(market.get('liquidity')),
            'openInterest': safe_number(market.get('openInterest') or market.get('open_interest')),
            'competitiveScore': None,
            'commentCount': None,
            'endDate': None,
            'tags': [],
            'priceHistory': [],
            'isMock': False,
            'warning': None,
            'sourceUrl': market_url,
            'raw': payload,
        }
        
        return structured
        
    except Exception as e:
        # Fall back to mock so downstream flows remain testable
        mock = create_mock_market(slug, market_url)
        mock['warning'] = f'Live fetch failed ({str(e)}). Showing mock data so you can iterate on the UI/LLM flow.'
        return mock


class handler(BaseHTTPRequestHandler):
    """Vercel serverless function handler."""
    
    def do_GET(self):
        """Handle GET request for market data."""
        try:
            # Parse query parameters
            parsed_url = urlparse(self.path)
            query_params = parse_qs(parsed_url.query)
            
            market_url = query_params.get('url', [None])[0]
            
            if not market_url:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({
                    'success': False,
                    'error': 'URL parameter is required'
                }).encode())
                return
            
            # Fetch market data
            market_data = fetch_polymarket_market(market_url)
            
            # Send response
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({
                'success': True,
                'data': market_data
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
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
