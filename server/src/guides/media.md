# Media in Artifacts

A media item is one video, sound or picture that people review together, as on Frame.io: a cut of a launch
video, a podcast episode, a voiceover, an ad, a hero image. People play it and comment at a moment of it ("the
logo is late here", at 0:42) — or, on a picture, on a spot of it — and the comment's marker sits on the
timeline (or on the picture) where they left it. Clicking a comment jumps there.

The page: the player (a video with its controls, captions and chapters; a sound as its waveform; a picture
fitted to the page), the comment markers under it, then the description, the chapters and the transcript —
each line clickable to jump to it.

The tools: `add_media` (a file from a URL or base64, or a YouTube or Vimeo page; title, description,
chapters, transcript), `read_media` (what it is, its length, and every comment by where it sits),
`update_media` (words, chapters, transcript, or a new cut), `render_media` (a screenshot; for a video, the
frame at a moment), and `comment` with `at` (or `spot` on a picture).

## Media, a page or a document?

Media is for something people watch, listen to or look at closely and answer at a moment or a spot. Words
around a picture are a document.

## Order of work

1. **The file**: a public URL of the file itself (an .mp4, an .mp3, a .png — not a page that shows it, except
   YouTube or Vimeo, which play from there), or its bytes as base64 with `mime` for a small file (a tool call
   stops at 4 MB). A local file up to 100 MB uploads with curl and your key:
   `curl -F file=@cut.mp4 -F title="Launch video, cut 2" -H "Authorization: Bearer $KEY" <server>/api/spaces/<space_id>/media`
   — it returns the item (`id`); give it its description, chapters and transcript with `update_media`.
2. **The description**: what it is, which version, and what you want back ("Cut 2: new intro and music.
   Check the pacing in the first 30 seconds and the end card").
3. **Chapters**, when it has parts: `[{ "at": 0, "title": "Intro" }, { "at": "1:05", "title": "Demo" }]`. The
   first starts at 0.
4. **A transcript**, when you have the words (a script or voiceover you wrote, a transcript you were given):
   `[{ "at": "0:00", "text": "…", "speaker": "Narrator" }, …]`. It becomes the player's captions. Never
   invent lines you did not hear or write.
5. `add_media`, then `render_media` — it measures the length, which `read_media` then gives. Fix what the
   checks name. Give the person the URL.

## Reading the review

`read_media` lists the comments in order through the media: `at` ("0:42") and `seconds` for a video or a
sound, `spot` (x and y from 0 to 1) for a picture, with each conversation. To act on them: make the changes
in your source, then `update_media` with the new file (url or base64) — the comments stay at their times,
so people check the same moments in the new cut — `reply_comment` on each, and resolve them.

## Comments

To start one: `comment` with `at` (seconds or "1:23") on a video or a sound, or `spot` ({ x, y }) on a
picture. Keep it about that moment.
