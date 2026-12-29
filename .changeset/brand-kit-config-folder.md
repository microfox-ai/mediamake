---
"@microfox/projectsync-mcp": minor
---

A brand kit keeps a `config/` folder: the files a brand's work reads (voices.json, colors.css, script-writing guides). `upload_brand_kit` sends every file in it as it is, whatever its type, and `get_brand_kit` lists them as config files. A field's file in `config/` fills no field, and a config file that holds what looks like a key or a password is left out and named.
