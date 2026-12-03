"""Fetch study material from a web page or a YouTube video.

Because the server fetches URLs that users type in, this module guards against
SSRF (tricking the server into calling internal addresses): only http/https,
every hop of every redirect is checked, and hosts that resolve to private,
loopback, link-local or otherwise non-public IPs are refused.
"""
import ipaddress
import logging
import re
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlparse, parse_qs

import requests

from services.parser import ExtractionError

log = logging.getLogger(__name__)

MAX_PAGE_BYTES = 5 * 1024 * 1024
REQUEST_TIMEOUT = 10
MAX_REDIRECTS = 5
MIN_TEXT_CHARS = 200
USER_AGENT = 'Mozilla/5.0 (compatible; BrainrotStudyBot/1.0)'
PREFERRED_CAPTION_LANGS = ['en', 'en-US', 'en-GB', 'en-IN', 'hi']

YOUTUBE_HOSTS = {'youtube.com', 'm.youtube.com', 'music.youtube.com',
                 'youtube-nocookie.com', 'youtu.be'}
_VIDEO_ID = re.compile(r'^[A-Za-z0-9_-]{11}$')


@dataclass
class SourceResult:
    title: str
    text: str
    source_type: str   # 'web' | 'youtube'
    url: str


# ── URL safety ────────────────────────────────────────────────────────────────
def _assert_public_url(url):
    parsed = urlparse(url)
    if parsed.scheme not in ('http', 'https'):
        raise ExtractionError("Please enter a link that starts with http:// or https://")
    if not parsed.hostname:
        raise ExtractionError("That doesn't look like a valid link.")
    if parsed.username or parsed.password:
        raise ExtractionError("Links containing a username or password aren't supported.")

    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == 'https' else 80))
    except socket.gaierror:
        raise ExtractionError("Couldn't find that website. Check the link and try again.")

    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split('%')[0])
        if ip.version == 6 and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if not ip.is_global:
            raise ExtractionError("That link points to a private or internal address, which isn't allowed.")
    # Note: a determined attacker could still race DNS between this check and the
    # request (DNS rebinding). For a public deployment, also block egress to
    # private ranges at the network/firewall level.


def _fetch_html(url):
    session = requests.Session()
    current = url
    response = None
    try:
        for _ in range(MAX_REDIRECTS + 1):
            _assert_public_url(current)
            response = session.get(
                current, headers={'User-Agent': USER_AGENT}, timeout=REQUEST_TIMEOUT,
                stream=True, allow_redirects=False,
            )
            if response.status_code in (301, 302, 303, 307, 308) and response.headers.get('Location'):
                current = urljoin(current, response.headers['Location'])
                response.close()
                continue
            break
        else:
            raise ExtractionError("That link redirects too many times.")

        if response.status_code >= 400:
            raise ExtractionError(f"The website returned an error ({response.status_code}).")

        content_type = response.headers.get('Content-Type', '').lower()
        if 'html' not in content_type and not content_type.startswith('text/'):
            raise ExtractionError(
                "That link isn't a web page. If it's a file, download it and upload it instead.")

        raw = b''
        for piece in response.iter_content(chunk_size=65536):
            raw += piece
            if len(raw) > MAX_PAGE_BYTES:
                raise ExtractionError("That page is too large to import.")
        return raw.decode(response.encoding or 'utf-8', errors='replace'), current
    except requests.RequestException:
        raise ExtractionError("Couldn't reach that link. Check it and try again.")
    finally:
        if response is not None:
            response.close()


# ── web pages ─────────────────────────────────────────────────────────────────
def extract_article(html, url):
    """Pull the main readable text (no menus/ads/footers) and a title out of raw HTML."""
    import trafilatura

    text = trafilatura.extract(html, url=url, include_tables=True,
                               include_comments=False, favor_recall=True)
    if not text or len(text.strip()) < MIN_TEXT_CHARS:
        raise ExtractionError(
            "Couldn't find enough readable text on that page. It may need JavaScript to load, "
            "be behind a login, or be paywalled.")

    title = None
    try:
        meta = trafilatura.extract_metadata(html)
        title = meta.title if meta else None
    except Exception:
        pass
    return (title or urlparse(url).hostname or 'Web page').strip(), text


def fetch_web_page(url):
    html, final_url = _fetch_html(url)
    title, text = extract_article(html, final_url)
    return SourceResult(title=title, text=text, source_type='web', url=url)


# ── YouTube ───────────────────────────────────────────────────────────────────
def parse_youtube_id(url):
    parsed = urlparse(url)
    host = (parsed.hostname or '').lower()
    if host.startswith('www.'):
        host = host[4:]
    if host not in YOUTUBE_HOSTS:
        return None

    video_id = None
    if host == 'youtu.be':
        video_id = parsed.path.lstrip('/').split('/')[0]
    elif parsed.path == '/watch':
        video_id = (parse_qs(parsed.query).get('v') or [None])[0]
    else:
        parts = parsed.path.strip('/').split('/')
        if len(parts) >= 2 and parts[0] in ('shorts', 'embed', 'live', 'v'):
            video_id = parts[1]

    return video_id if video_id and _VIDEO_ID.match(video_id) else None


def _youtube_title(video_id):
    try:
        resp = requests.get(
            'https://www.youtube.com/oembed',
            params={'url': f'https://www.youtube.com/watch?v={video_id}', 'format': 'json'},
            headers={'User-Agent': USER_AGENT}, timeout=8,
        )
        if resp.ok:
            return resp.json().get('title') or f'YouTube video {video_id}'
    except (requests.RequestException, ValueError):
        pass
    return f'YouTube video {video_id}'


def _fetch_transcript_text(video_id):
    from youtube_transcript_api import YouTubeTranscriptApi

    api = YouTubeTranscriptApi()
    try:
        try:
            fetched = api.fetch(video_id, languages=PREFERRED_CAPTION_LANGS)
        except Exception as exc:
            # No captions in a preferred language -> take whatever language exists.
            if type(exc).__name__ != 'NoTranscriptFound':
                raise
            fetched = next(iter(api.list(video_id))).fetch()
    except Exception as exc:
        name = type(exc).__name__
        if name == 'TranscriptsDisabled':
            raise ExtractionError("This video has captions turned off, so there's no transcript to read.")
        if name in ('NoTranscriptFound', 'StopIteration'):
            raise ExtractionError("This video doesn't have a transcript available.")
        if name in ('VideoUnavailable', 'VideoUnplayable', 'InvalidVideoId'):
            raise ExtractionError("That video is unavailable.")
        if name in ('RequestBlocked', 'IpBlocked'):
            raise ExtractionError(
                "YouTube is blocking transcript requests from this server right now. "
                "Try again later, or run Brainrot locally.")
        if name in ('AgeRestricted',):
            raise ExtractionError("Age-restricted videos can't be imported.")
        log.exception("YouTube transcript fetch failed for %s", video_id)
        raise ExtractionError("Couldn't get the transcript for that video.")

    pieces = [getattr(s, 'text', None) or (s.get('text') if isinstance(s, dict) else '') for s in fetched]
    text = ' '.join(p.replace('\n', ' ').strip() for p in pieces if p)
    text = re.sub(r'\[(?:Music|Applause|Laughter)\]', ' ', text, flags=re.IGNORECASE)
    return re.sub(r'\s+', ' ', text).strip()


def fetch_youtube(url, video_id):
    text = _fetch_transcript_text(video_id)
    if len(text) < 50:
        raise ExtractionError("That video's transcript is empty.")
    return SourceResult(title=_youtube_title(video_id), text=text, source_type='youtube', url=url)


# ── entry point ───────────────────────────────────────────────────────────────
def fetch_source(url):
    """YouTube links become transcripts; everything else is treated as a web page."""
    url = (url or '').strip()
    if '://' not in url and url:
        url = 'https://' + url
    video_id = parse_youtube_id(url)
    if video_id:
        return fetch_youtube(url, video_id)
    return fetch_web_page(url)
