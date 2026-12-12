---
name: Nominatim discovery
description: Usage requirements for OpenStreetMap's public reverse-geocoding service
---

Use Nominatim only after a visitor chooses “Near me.” Identify OMN with a product-specific `User-Agent`, queue requests to stay within one request per second, cache country results, and do not persist coordinates in a profile.

**Why:** The public Nominatim service limits combined website and app traffic to one request per second and requires requests to identify the application. Precise location is sensitive.

**How to apply:** Preserve the shared request queue and cache in any country-aware discovery changes, disclose the OpenStreetMap lookup, and keep coordinates out of persistent user records.
