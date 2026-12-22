"""Keyword rules for event categories. Whole-word matching; first match wins, so order matters."""
import re

RULES: list[tuple[str, list[str]]] = [
    ("comedy", ["comedy", "comedian", "stand-?up", "standing up", "open mic", "improv", "roast"]),
    ("spiritual", ["meditation", "spiritual", "bhajans?", "kirtan", "satsang", "sound bath", "mantra"]),
    ("tech", ["ai", "agi", "llms?", "genai", "developers?", "devops", "cloud", "hackathon", "python",
              "javascript", "react", "data science", "machine learning", "web3", "blockchain",
              "kubernetes", "startups?", "product management", "cybersecurity", "coding", "tech",
              "software", "robotics?", "bots?", "build jam", "hardware", "semiconductors?", "chips",
              "pitch", "founders?", "saas"]),
    ("sports", ["t20i?", "odi", "ipl", "india vs", "match screening", "football", "cricket", "pickleball",
                "badminton", "marathon", "run(ning)? club", "\\d+k run", "cycling", "sports"]),
    ("fitness", ["yoga", "fitness", "zumba", "trek", "hike", "hiking", "pilates", "workout", "wellness"]),
    ("music", ["concert", "live music", "gigs?", "dj", "band", "acoustic", "karaoke", "edm", "sufi",
               "qawwali", "jam session", "music", "tour \\d{4}", "orchestra", "symphony", "techno"]),
    ("film", ["cinema", "film", "movie", "screening"]),
    ("theatre", ["theatre", "theater", "play", "drama", "musical", "storytelling", "poetry"]),
    ("nightlife", ["party", "new years?", "nye", "club", "clubbing", "pub crawl", "rave", "brunch",
                   "countdown", "masquerade", "disco", "carnival", "gala", "christmas", "santa",
                   "brewery", "brewing", "\\d{4} unlocked"]),
    ("workshop", ["workshop", "masterclass", "bootcamp", "class", "course", "training", "journaling"]),
    ("art", ["art", "painting", "pottery", "exhibition", "exhibit", "gallery", "sketch", "craft",
             "photography", "design", "curator"]),
    ("food", ["food", "wine", "beer", "tasting", "cooking", "baking", "coffee", "dinner"]),
    ("business", ["networking", "entrepreneurs?", "business", "investors?", "marketing", "career",
                  "summit", "conference", "expo", "fair", "real estate", "education", "leadership"]),
    ("social", ["meetup", "board ?games?", "book club", "community", "social", "mixer", "friends",
                "quiz", "trivia", "mystery game", "picnic"]),
    ("kids", ["kids", "children", "family"]),
]

_COMPILED = [(cat, re.compile(r"\b(?:" + "|".join(words) + r")\b")) for cat, words in RULES]


def categorize(title: str, description: str | None = None) -> str:
    title_l = title.lower()
    for cat, rx in _COMPILED:  # the title is the strongest signal
        if rx.search(title_l):
            return cat
    desc_l = (description or "")[:300].lower()
    for cat, rx in _COMPILED:
        if rx.search(desc_l):
            return cat
    return "other"
