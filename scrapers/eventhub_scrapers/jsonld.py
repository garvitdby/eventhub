"""Extract schema.org Event objects from JSON-LD script tags (stdlib only)."""
import json
from html.parser import HTMLParser


class _LdParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.blocks: list[str] = []
        self._buf: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("type", "").lower() == "application/ld+json":
            self._buf = []

    def handle_data(self, data):
        if self._buf is not None:
            self._buf.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self._buf is not None:
            self.blocks.append("".join(self._buf))
            self._buf = None


def _is_event(obj: dict) -> bool:
    t = obj.get("@type")
    types = t if isinstance(t, list) else [t]
    return any(isinstance(x, str) and x.endswith("Event") for x in types)


def _walk(node, out: list[dict]) -> None:
    if isinstance(node, list):
        for item in node:
            _walk(item, out)
    elif isinstance(node, dict):
        if _is_event(node):
            out.append(node)
            return
        for v in node.values():
            _walk(v, out)


def extract_events(html: str) -> list[dict]:
    p = _LdParser()
    p.feed(html)
    events: list[dict] = []
    for raw in p.blocks:
        try:
            data = json.loads(raw.strip())
        except json.JSONDecodeError:
            continue
        _walk(data, events)
    return events
