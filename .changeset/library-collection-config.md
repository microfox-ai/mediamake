---
"@microfox/mediamake-mcp": minor
"@microfox/projectsync-mcp": minor
---

The Cloud Library's collections have a config: what is true of every entry, kept once (a songs collection's artist, the artist's description and photo, store and social links, the usual label, language and genres). `get_library_config` reads it, in mm-use and MediaMake Spaces. `save_library_config` (MediaMake Spaces) changes it, uploading a file for a media field, and saves nothing until the person agreed to the sentence it gives; only the space's owner and its admins may.
