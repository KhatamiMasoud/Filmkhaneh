Filmkhaneh Persian v2.3

Changes:
- Library list is the first screen.
- Add movie/series form opens in a separate dialog from the bottom navigation.
- Settings, cloud sync, backup import/export and M3U import are in a separate dialog.
- Optional metadata lookup uses Wikipedia public API (no API key): title, thumbnail image and an approximate media type. Results may be missing or inaccurate; review before saving.
- Keeps the existing Cloudflare Worker + Turso API connection.

Deploy the contents of this folder to the root of the GitHub Pages repository.
The worker/worker.js file is included for reference; the existing Worker API is compatible with the current fields.
