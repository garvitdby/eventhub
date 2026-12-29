"""Listing pages to scrape. Each page must expose schema.org Event JSON-LD."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Page:
    source: str
    city: str  # our city slug
    locality: str | None  # default locality when the address has none
    url: str


# Lower number = preferred when the same event appears on several sources.
# Original organizer platforms win over aggregators.
SOURCE_PRIORITY = {"luma": 0, "meetup": 1, "eventbrite": 2, "allevents": 3}

# Eventbrite is off: it answers HTTP 405 to GitHub Actions (datacenter IPs). We respect the block
# rather than route around it. Its parser path still works if it is re-enabled.
PAGES: list[Page] = [
    # Bengaluru
    Page("luma", "bengaluru", None, "https://luma.com/bengaluru"),
    Page("meetup", "bengaluru", None, "https://www.meetup.com/find/?location=in--Bangalore&source=EVENTS"),
    Page("allevents", "bengaluru", None, "https://allevents.in/bangalore/all"),
    Page("allevents", "bengaluru", None, "https://allevents.in/bangalore/all?page=2"),
    # Delhi NCR
    Page("luma", "delhi-ncr", None, "https://luma.com/new-delhi"),
    Page("meetup", "delhi-ncr", None, "https://www.meetup.com/find/?location=in--New%20Delhi&source=EVENTS"),
    Page("allevents", "delhi-ncr", "Delhi", "https://allevents.in/new%20delhi/all"),
    Page("allevents", "delhi-ncr", "Gurugram", "https://allevents.in/gurgaon/all"),
    Page("allevents", "delhi-ncr", "Noida", "https://allevents.in/noida/all"),
    # Mumbai
    Page("luma", "mumbai", None, "https://luma.com/mumbai"),
    Page("meetup", "mumbai", None, "https://www.meetup.com/find/?location=in--Mumbai&source=EVENTS"),
    Page("allevents", "mumbai", None, "https://allevents.in/mumbai/all"),
    Page("allevents", "mumbai", None, "https://allevents.in/mumbai/all?page=2"),
    # Hyderabad (its Luma page lists no events)
    Page("meetup", "hyderabad", None, "https://www.meetup.com/find/?location=in--Hyderabad&source=EVENTS"),
    Page("allevents", "hyderabad", None, "https://allevents.in/hyderabad/all"),
    Page("allevents", "hyderabad", None, "https://allevents.in/hyderabad/all?page=2"),
]
