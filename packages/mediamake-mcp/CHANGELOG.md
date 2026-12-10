# @microfox/mediamake-mcp

## 0.14.0

### Minor Changes

- 8a03469: The Cloud Library's collections have a config: what is true of every entry, kept once (a songs collection's artist, the artist's description and photo, store and social links, the usual label, language and genres). `get_library_config` reads it, in mm-use and MediaMake Spaces. `save_library_config` (MediaMake Spaces) changes it, uploading a file for a media field, and saves nothing until the person agreed to the sentence it gives; only the space's owner and its admins may.

### Patch Changes

- 1f10ee9: Changes from PR #726: project-thread-q486ms

## 0.13.0

### Minor Changes

- 5525406: mm-use: an item's authors set its description too. `set_item_pictures` is now `set_item_listing`, which takes `description` beside `headshot` and `icon`; `upload_item_picture` is unchanged. The rest of a listing stays in mm-release's `catalog_set_listing`.

## 0.12.0

### Minor Changes

- 70dcece: mm-use sets an item's headshot and icon, for the item's authors and for admins, so a listing's pictures no longer need the admins' connector. `upload_item_picture` gives a signed link to upload one picture from the user's computer, the `curl` line that sends it and the picture's public link; `set_item_pictures` puts it on the listing, live at once. The rest of a listing stays in mm-release's `catalog_set_listing`.

### Patch Changes

- a544965: Changes from PR #679: listing-for-authors

## 0.11.0

### Minor Changes

- 5921a56: mm-release uploads a listing's pictures, so a new headshot, icon or screenshot needs no pull request and no deploy. `catalog_upload_picture` gives a signed link to upload one picture from the user's computer, the `curl` line that sends it and the picture's public link for `catalog_set_listing` or `catalog_set_video`; on the local server `catalog_set_listing` takes `headshotFile` and `iconFile` and uploads them itself.

### Patch Changes

- c6ca097: Changes from PR #657: listing-picture-upload

## 0.10.0

### Minor Changes

- 8d4f3d3: mm-use reads the Cloud Library: `list_library`, `search_library`, `get_library_entry`, `read_library_entry` and `library_made_from` (by SHA-256), the same read-only tools as in MediaMake Spaces. `search_library` takes `byMeaning`, which matches the words by what an entry is about and gives the piece of its lyrics or transcript that fits. Nothing is saved or downloaded from the hosted connector.

### Patch Changes

- 868d8ba: Changes from PR #639: project-thread-llnbbo
- 3bf8341: Changes from PR #630: project-thread-cuke7r
- 9c88af3: Changes from PR #636: mcp-config-per-machine
- bc1effd: mm-release: `catalog_set_readiness` takes an item to Production with or without a production named. The productions made with it are asked for, not required; without `proof` the ones already on record stay.

## 0.9.1

### Patch Changes

- c8dddd0: Changes from PR #621: store-listing-editor

## 0.9.0

### Minor Changes

- 8deb2e5: mm-release speaks the store's new levels and advice. `catalog_set_readiness` sets an item's level: alpha, beta or production (ready is the same), and alpha and beta keep its proof for later. `catalog_set_listing` also sets editorsPick and advice (recommended, not-recommended or deprecated, with adviceNote and insteadOf). `catalog_items` filters by level, alpha included.

## 0.8.1

### Patch Changes

- 4b41a89: Changes from PR #607: project-thread-h4ywa4
- 4882983: A tutorial's link (`plays`, mm-use's `page`) is now `/tutorials/<slug>`: the site's `/access` page is gone, so no tool answers with an `/access?item=` link any more.

## 0.8.0

### Minor Changes

- fc4e556: mm-release sets an item's store listing. `catalog_set_listing` gives a skill, MCP or app its tags and its screenshots (pictures and videos by https link, a YouTube link or an MP4 for a video), shown on the item's own page.

### Patch Changes

- 79dc6c1: Changes from PR #589: project-thread-eizux4

## 0.7.0

### Minor Changes

- cd4ea57: mm-use submits to the store. `submit_item` sends a skill, MCP or app the member built, privately, for an admin to review, with the finished production that was made with it; `my_submissions` shows where each stands (waiting, changes asked, accepted with the membership it earned, live, declined) and `withdraw_submission` takes one back before a decision.

### Patch Changes

- a1e3ec2: Changes from PR #582: project-thread-7pokh9
- c74868a: Changes from PR #584: project-thread-qfq3z8
- 9ecb559: Item links now point at each item's own page (`/skills/<slug>`, `/mcps/<slug>`, `/apps/<slug>`) instead of `/access?item=<id>`: mm-use's `page`, and mm-release's `plays` and `catalog_add_third_party`'s `itemPage` (was `installPage`).

  Invite codes are retired: `catalog_invite` is gone, `catalog_people` no longer lists invite links, and `catalog_set_tier` takes `admin`, `contribution` or `paid` as the source. A membership is applied for (a contribution, reviewed) or given by an admin.

## 0.6.0

### Minor Changes

- 5c36ae1: mm-use reads feedback back. `my_feedback` lists what the account sent with what came of each (received, answered, a fix being made, fixed with its version, closed), and `known_issues` gives an item's known issues, the list admins keep. `send_feedback` now tells Claude to offer it once when a MediaMake item went wrong in a run, and that the writer is mailed when the fix ships.

### Patch Changes

- 8383cfd: Changes from PR #579: project-thread-gqqevx

## 0.5.0

### Minor Changes

- b400e57: The MediaMake MCP is split in two. **mm-release** (admins, hosted at `/mcp/release`) has the catalog and release tools (`catalog_*`). **mm-use** (every member, hosted at `/mcp/use`) explores and installs items (`explore`, `get_item`, `item_versions`, `install_item`), reports usage as a skill's name and time only (`report_skill_run`, `my_usage`), reports the names and versions of local skills (`report_local_skills`) and sends feedback (`send_feedback`). The old server at `/mcp` and in the `.mcpb` keeps the timeline, preset, transcription, worker, agent and render tools, deprecated and for admins only, and no longer has `catalog_*`. The package exports `createReleaseServer`, `createUseServer`, `createLegacyServer` and `createServer(kind, …)`; the stdio entry takes the server as its first argument (`release`, `use` or `legacy`).
- 5b91083: The catalog tools speak the membership ladder (Public, Plus, Pro, Cohort, Admin; each tier opens everything below it). `catalog_set_stage` sets the lowest membership that opens an item (public, plus, pro, cohort or vault) and `catalog_items` filters by it and by readiness. `catalog_set_health` works for every kind and has `failed`, which needs its reason. New `catalog_set_readiness` marks items Ready with the finished productions that prove it, or back to Beta. `catalog_people` shows who holds each membership, how they got it and how long it lasts; `catalog_set_tier` gives Plus, Pro or Cohort with a source, a reference, a length or permanence; new `catalog_membership` makes one permanent, renews it for a new contribution or ends it. `catalog_invite` takes `tier` instead of `group`.

### Patch Changes

- 8c9ac73: Changes from PR #565: project-thread-ouw5d4
- b74b94d: Changes from PR #569: project-thread-0f7sz5
- 89fffed: Changes from PR #570: project-thread-vr8lp0
- 4001471: catalog_set_readiness takes a picture and a clip for each production (https links), shown in the item's "Made with this" gallery.

## 0.4.1

### Patch Changes

- c0815ad: Changes from PR #531: project-thread-9lumba

## 0.4.0

### Minor Changes

- ae85558: The MediaMake MCP is for admins now (its catalog card is in the vault): it runs the catalog and the video pipeline. Projects (`list_projects`, `get_project`, `create_project`), brand kits (`get_brand_kit`, `upload_brand_kit`, `finish_brand_kit_upload`, `update_brand_kit`) and media (`list_media`, `search_media`, `get_media`, `upload_media`) moved to ProjectSync (`packages/projectsync-mcp`); the project-scoped timeline tools take project ids from ProjectSync's `list_projects`.

### Patch Changes

- 556b8e8: Changes from PR #487: shorts-elevenlabs-transcription
- ae8cc8f: Changes from PR #488: projectsync-mcp

## 0.3.0

### Minor Changes

- f7cb3dc: `catalog_set_video` and `catalog_add_video_item`: set a catalog item's YouTube video (a skill's intro, a tutorial's video, a course's lessons; fields left out keep their value, a thumbnail can be uploaded from a local file) and add tutorials and courses, from Claude.

### Patch Changes

- 8426264: Changes from PR #483: catalog-videos-and-courses

## 0.2.1

### Patch Changes

- 4f1c262: Changes from PR #480: project-thread-h9hvnz
- 02c532c: Changes from PR #477: catalog-archive-and-mcp-tools

## 0.2.0

### Minor Changes

- 6abf982: `list_generations` and `rate_generation`: read a channel's Suno song takes (styles, lyrics, model, settings, audio, parent take) and rate them keeper, maybe or reject, with notes and the productions they were used in.

### Patch Changes

- 1d05e02: Changes from PR #472: suno-generations

## 0.1.4

### Patch Changes

- 36e8e89: Changes from PR #470: catalog-updates

## 0.1.3

### Patch Changes

- be81b9a: Changes from PR #443: project-thread-mbswnf
- 8dc15b3: Changes from PR #449: make-lyrics-shorts-summerstyle-boldwords

## 0.1.2

### Patch Changes

- e6d03ad: Changes from PR #439: project-thread-jkksvn

## 0.1.1

### Patch Changes

- 745ba5b: Changes from PR #427: project-thread-jxhzh2
- f23ca8d: Changes from PR #424: project-thread-jxhzh2
