# Audio: gain, fades, ducking, loudness

FilmCraft's sound is a video editor's: clip gain and fades, track faders and inserts, Essential Sound
(clip types, ducking, loudness matching, repair) and loudness set at export. A mix that needs real
mixing (stems, buses, EQ and compression on each part, a master) belongs in use-soundcraft: bring its
bounce in as one music clip.

## A music bed

Where it comes from, in this order: the media library (`mm media find <words> --kind=music`, with
`--channel=<id>` for a channel's songs), the user's own songs in their channel folders (read where they
are), or the user: ask for a song of theirs, or offer to make one, locally (use-yue2-music, use-comfy) or
paid (ElevenLabs music: show the price first, make it only after their yes). A stand-in (a generated pad,
a tone) is only ever used and shown labelled as a placeholder.

```text
timeline.place {"item":13,"track":"A1","seconds":0,"insert":false,"sourceIn":{"seconds":20},"duration":{"seconds":19.5}}
clip.audioGain {"clips":[20],"mode":"set","db":-6}
sequence.applyAudioTransition {"clip":20,"effect":"Constant Power","frames":30,"edge":"in","align":"start"}
sequence.applyAudioTransition {"clip":20,"effect":"Constant Power","frames":45,"edge":"out","align":"end"}
```

- Start the music where it suits the cut (`sourceIn`): on a downbeat or at the start of a section,
  and end the cut on a phrase when the length is free. Ask the user, or read the song's sections from
  another skill (`mm analyze`), instead of guessing beats.
- `clip.audioGain` modes: `set` (the clip's gain to `db`), `adjust` (add `db`), `normalizeMax` (the peak
  to `db`), `normalizeAll` (several clips to one peak). The clip's `gainDb` in `sequence_inspect`
  shows it.
- Audio transitions: Constant Power (the usual fade and crossfade), Constant Gain, Exponential Fade.

## A voice over the music (ducking)

```text
timeline.place {"item":14,"track":"A2","seconds":2,"sourceIn":{"seconds":0},"duration":{"seconds":6}}
essentialSound.setType {"clips":[21],"type":"dialogue"}
essentialSound.setType {"clips":[20],"type":"music"}
essentialSound.set {"clips":[20],"key":"ducking.reduceDb","value":-12}
essentialSound.generateDucking {"clips":[20]}
```

- Ducking is **on by default** for a Music clip, against Dialogue (−15 dB, 0.8 s fades). There is no
  `ducking.on` key. The settings are dotted camelCase: `ducking.reduceDb`, `volume.levelDb`, `mute`,
  `repair.noise.on`, `repair.noise.amount`, `repair.humHz`, `clarity.eqPreset`, `creative.reverbPreset`.
  `essentialSound.inspect {clips}` shows a clip's settings.
- `generateDucking` writes volume keyframes on the music clip around each dialogue clip. Found: voice at
  2–8 s gave 0 dB at 1.23 s, −15 at 2.03 s, −15 at 7.11 s, 0 at 7.91 s. With −10 set and run again, the
  keys moved to −10.
- It does not follow later edits: run `generateDucking` again after a voice clip moves or changes length.
- `essentialSound.autoMatch {clips, target}` brings dialogue clips to one loudness.
  `essentialSound.applyPreset {clips, preset, type}` applies a saved setting.

## Tracks and the mix

- `mixer.setStrip {strip:"A1", volumeDb, pan, muted, solo}` sets a track's fader and pan, and
  `strip:"Mix"` the master.
- `mixer.addInsert {strip, effect:"Hard Limiter"}` (any audio effect: Parametric Equalizer, DeNoise,
  Dynamics, Multiband Compressor, Studio Reverb, Mastering, Loudness Meter, …), then `mixer.setInsert`.
- `mixer.inspect` reads the whole mixer.

## Loudness at export

`file.exportMedia {…, loudnessLufs:-14}` normalises the whole export, so it, and not clip gain, sets how
loud the result is. Found on a music-only cut: gain −6 dB and gain 0 dB both came out at −16 LUFS with a
−16 target; without the target they measured −21.2 and −15.2 LUFS (0 dBTP: clipped). Clip gain and track
faders matter between tracks: the music under a voice, a sound effect against the bed. When the user says
"quiet" it can mean a lower export target (−16 or −18 LUFS instead of −14), or the music lower under the
voice (more ducking), or a softer piece of music: ask, or say which was taken and the number.

 Found: −14.1 LUFS integrated, true
peak −1.8 dBTP, from a mix that measured −18.5 LUFS without it. From the CLI it is the settings'
`effects.loudness`: `--settings '{"effects":{"loudness":{"enabled":true,"target_lufs":-14,"true_peak_dbtp":-1}}}'`
gave −14.1 LUFS and a true peak of −0.9 dBTP after AAC encoding. Ask for 0.5 dB under a true-peak limit
that must hold. An audio-only export (`export mix.wav`)
is the mix as it stands, unless the same setting is given. Common targets: −14 LUFS for YouTube and
streaming, −16 for podcasts and voice, −23 for broadcast. A skill or the user that names one wins.

## Voice from text, words from speech

- `tts.voices` lists the voices and says whether its voice pack (Kokoro-82M, about 335 MB) is installed.
  `tts.create {text, voice, pace, pitch, time, track}` writes a narration clip onto the timeline. Ask
  before the download. MediaMake's voices usually come from ElevenLabs instead (the brand's voice).
- `transcript.models` lists the Whisper models and their sizes (base about 150 MB). `transcript.generate
  {items, model, language}`, then `transcript.createCaptions {maxChars, lines}` makes a caption track, and
  `transcript.removePauses`, `transcript.removeFillers` cut a talking-head edit. Ask before the
  download. For a song's timed words MediaMake uses `mm transcribe` (ElevenLabs Scribe): import its SRT
  with `captions.import`.

## Checking

The export's loudness and true peak (`scripts/check_render.mjs --lufs -14 --true-peak -1`). Silence where
there should be sound shows as `silent:` stretches. For the ducking, read the music clip's volume keys
in `sequence_inspect` (`effects[0].params.level.keyframes` is the count). Then ask the user to listen
to the export: say what was measured, never how it sounds.
