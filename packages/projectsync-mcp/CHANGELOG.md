# @microfox/projectsync-mcp

## 0.6.0

### Minor Changes

- 76a2823: A brand kit keeps a `config/` folder: the files a brand's work reads (voices.json, colors.css, script-writing guides). `upload_brand_kit` sends every file in it as it is, whatever its type, and `get_brand_kit` lists them as config files. A field's file in `config/` fills no field, and a config file that holds what looks like a key or a password is left out and named.

### Patch Changes

- 2664963: Changes from PR #757: brand-kit-config-folder

## 0.5.0

### Minor Changes

- 8a03469: The Cloud Library's collections have a config: what is true of every entry, kept once (a songs collection's artist, the artist's description and photo, store and social links, the usual label, language and genres). `get_library_config` reads it, in mm-use and MediaMake Spaces. `save_library_config` (MediaMake Spaces) changes it, uploading a file for a media field, and saves nothing until the person agreed to the sentence it gives; only the space's owner and its admins may.

### Patch Changes

- 1f10ee9: Changes from PR #726: project-thread-q486ms

## 0.4.0

### Minor Changes

- 0297e94: MediaMake Spaces reads and fills the Cloud Library. `list_library` shows the spaces you can open, their collections, and one collection's fields, file slots and guide. `search_library` answers with cards, `get_library_entry` and `read_library_entry` give fields and text with no download, and `fetch_library_files` brings files into a folder, each checked against its SHA-256. `library_made_from` says what was already made from an exact file (its transcript, its stems) before it is paid for again. `save_library_entry` saves nothing until the person agreed to the sentence it gives, and stops on private details found in a file.

### Patch Changes

- 868d8ba: Changes from PR #639: project-thread-llnbbo
- 8d4f3d3: mm-use reads the Cloud Library: `list_library`, `search_library`, `get_library_entry`, `read_library_entry` and `library_made_from` (by SHA-256), the same read-only tools as in MediaMake Spaces. `search_library` takes `byMeaning`, which matches the words by what an entry is about and gives the piece of its lyrics or transcript that fits. Nothing is saved or downloaded from the hosted connector.

## 0.3.1

### Patch Changes

- 4b41a89: Changes from PR #607: project-thread-h4ywa4

## 0.3.0

### Minor Changes

- 6dd9aba: MediaMake Spaces reads and works a project's to-do queue. `list_todos`, `post_todo`, `claim_todo` and `finish_todo` post a step one place cannot do (an upload that needs a signed-in browser) for a place that can, pick it up once and record what came of it. `where_it_runs` reads the project's register: which cloud environment and which opened computer can do what.

### Patch Changes

- dc4cf18: Changes from PR #595: project-thread-09qca0

## 0.2.0

### Minor Changes

- ee1f67f: ProjectSync is now MediaMake Spaces: one feature for a space's skills (`mm space`) and its files (this MCP). Its id and tool names stay. `list_projects` also lists your personal space, marked `personal`: only yours, with its own brand kits, productions, releases and media.

### Patch Changes

- 14d95e1: Changes from PR #578: project-thread-3ghceh

## 0.1.6

### Patch Changes

- 8c9ac73: Changes from PR #565: project-thread-ouw5d4
- 5b91083: Cloud projects are described as needing a Plus membership or above (the tier that replaced community access).

## 0.1.5

### Patch Changes

- c0815ad: Changes from PR #531: project-thread-9lumba
- 3a1ceab: Changes from PR #539: project-thread-42czmp

## 0.1.4

### Patch Changes

- 5fb8f09: Changes from PR #506: shared-project-assets

## 0.4.0

ProjectSync is now MediaMake Spaces: one feature for a space's skills (its private GitHub repo, `mm space`) and its files (this MCP). Its id, `mcp/projectsync`, and every tool name stay, so nothing installed changes. `list_projects` also lists your personal space (marked `personal`): a space only you can open, which keeps brand kits, productions, releases and media like a project's and can be neither shared, renamed nor deleted.

## 0.3.0

A project's shared assets: the library files a team shares (overlays, footage, art, pictures, references), each with what the media library knows about it (kind, subject, title, tags), so everyone on the project can download them. `list_shared_assets` lists them with the project's sharing limit; `download_shared_assets` saves them into a folder, checked against their sha256, with a `.source.json` beside each that the media library's `media ingest` reads (save into the library's inbox to have them filed); `share_assets` uploads files from this computer with their kind, subject and tags (owners and editors, under the limit, 100 MB in all by default); `unshare_assets` stops sharing; `set_shared_limit` changes the limit (owner only). Any project can hold shared assets, a channel's or one made just to share files with a team; they are the same files `media share --project=<id>` and `media sync --project=<id>` move in the media CLI.

## 0.2.0

Choose a brand kit's main logo, the picture shown for its project: `update_brand_kit` takes `logo`, the path (or URL) of an image already in the kit, and `null` goes back to the automatic pick. `upload_brand_kit` reads `logo` from the kit's `brand.json` when that image goes up in the same upload, and says so when it doesn't. `get_brand_kit` and the upload summary show which image it is. If the logo's own file fails to upload, the rest of the kit is still saved, without the logo.

## 0.1.3

### Patch Changes

- 5e33c7f: Changes from PR #499: brand-kit-main-logo

## 0.1.2

### Patch Changes

- 80b4618: Changes from PR #490: projectsync-live

## 0.1.1

### Patch Changes

- ae8cc8f: Changes from PR #488: projectsync-mcp

## 0.1.0

First release. Keep MediaMake projects in the cloud from Claude: brand kits, projects, productions (a video's code and outputs, inputs up to 200 MB), release kits (YouTube, DistroKid) and media (never analysed), each tied to a project and governed by its permissions: viewers read, owners and editors upload, only the owner deletes (to the project's trash). Versions upload only changed files and keep earlier ones; get_production and get_release download a version to a folder.
