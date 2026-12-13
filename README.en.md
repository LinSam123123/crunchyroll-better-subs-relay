# Crunchyroll Better Subs Relay

Experimental local translation: choose Browser local translation (no key) in translation settings, select source and target languages, save, then click Prepare local translation. The browser downloads its model on first use. Keep this settings tab open and return to the player to translate. Completed cues appear progressively; pause and resume are supported. Automatic source selection prepares English; prepare another pair for other source languages. Availability depends on the browser, device and language pair. No automatic paid fallback or work-context/glossary prompting is used. Existing cloud settings and keys are retained.

[中文](README.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Agent guide](AGENTS.md) · [Download Beta](https://github.com/LinSam123123/crunchyroll-better-subs-relay/releases)

An unofficial Crunchyroll subtitle extension for choosing official tracks, finding external subtitles, and translating with your own API when no suitable subtitles are available. This is a **Beta preview**. Feedback is welcome, but never post API keys or complete subtitle files in public issues.

Based on [Better Subs for Crunchyroll](https://github.com/anitastic-pixel/Better-Subs-for-Crunchyroll), with thanks to its creator, anitastic-pixel. This fork is not an official release from Crunchyroll or the upstream author.

## New in 2.7.0.46

- Both subtitle tracks now follow the start of the episode when a playlist includes a promo. The delay resets on episode changes and when the player falls back to a stream without the promo.
- With “Hide official subtitles” enabled, the player no longer picks a burned-in subtitle track from the main segment. The extension still prefers a matching official subtitle track.

## New in 2.7.0.45

- Automatic episode analysis can wait 2 to 120 seconds. The default is 20 seconds. Existing settings are preserved. The player labels analysis timeouts and subtitle translation time separately.

## New in 2.7.0.44

- With episode analysis enabled, opening Work Profile from the player fills the editable background and dialogue style with the current episode's analysis. Confirming the draft saves it for that episode.

## New in 2.7.0.43

- Translation supports official Japanese, Latin American Spanish, and subtitle tracks without a matching dub. Learning mode matches Japanese audio to Japanese text.
- Switching secondary tracks ignores late results. SRT accepts whitespace-only separators and ASS skips individual events with invalid times.

## New in 2.7.0.42

- Autoplay waits for the episode number to change. An open Work Profile picks up a delayed series title, and switching back to a subtitle source restores that source's analysis.

## New in 2.7.0.41

- Autoplay checks which episode the page metadata belongs to. On resumed playback, Work Profile shows the current analysis alongside earlier translation records.
- The player retries once if the extension cannot receive the episode analysis request.

## New in 2.7.0.40

- When automatic episode analysis is enabled, it also runs on autoplay or resumed playback with an official target-language track. Open Work Profile from the current player to see the result.

## New in 2.7.0.39

- The default translation target follows the extension's chosen interface language or the first supported browser language. A manually selected target takes priority.
- Automatic translation prefers matching official subtitles and can use another regional variant of English, Spanish, or Portuguese. Using other official Chinese scripts remains configurable.

## New in 2.7.0.38

- Automatic translation waits for the subtitle catalog. It accepts other official Simplified or Traditional Chinese tracks by default when the target is Chinese. You can turn this off in translation settings.
- Manually chosen tracks stay active while translation finishes. Translated tracks remain available in the subtitle menu.
- Both renderers use the same translation for ASS signs. VTT parsing handles whitespace-only separators and decodes escaped cue text.
- Cancelling a batch translation saves successful responses from requests already sent. Resume requests only missing cues.

## New in 2.7.0.37

- Detect subtitles on Crunchyroll's `/playback/v4` and use a clean video stream when available to avoid overlapping subtitles.
- Enable the extension subtitle overlay by default. Pair monolingual translations or external files with an official English secondary track, and avoid a third layer when the file is already bilingual.
- Open External subtitles or Translate / Cancel directly from the player menu.
- Optional automatic translation prefers an official target-language track and respects external subtitles and collection following. Enable it in translation settings.

## New in 2.7.0.36

- Distinguish same-name assrt files by stable source IDs and sizes, preserving their identities through preview, caching and confirmed episode mappings.
- Recognize episode numbers in names such as `Title S 01 [BDRip ...].ass` without treating the title's letter S as a season number.
- Select one file per episode. Confirming a mapping selects the current episode's file and clears any previous preview.
- Optional AI analysis uses filenames and available IDs, sizes, formats and source language hints, not subtitle contents. Size or list order alone never establish a language or release.
- Following a collection with duplicate names requires a confirmed mapping. Disable following to load only the current episode; unmapped episodes are not guessed.

## New in 2.7.0.35

- Fix incorrect `SENDER_NOT_ALLOWED` translation errors after entering a video from a series page or switching episodes without reloading.
- Batch translation, streaming, saved progress and work profiles verify the current episode. Stale requests for another episode remain blocked.
- Reload the extension and reopen the playback page once after updating. No uninstall or API key re-entry is required.

## New in 2.7.0.34

- Capture subtitle metadata requested before the watch URL changes, including entry from a series page and next-episode navigation.
- Handle Request/URL inputs and Japanese playback responses without a versions list; discard responses from departed episodes.
- Subtitle bootstrap no longer automatically reloads the document or restarts the video. Continued RTX VSR activation across browser/driver combinations is not guaranteed.
- Reload the extension and reopen playback once after updating.

## New in 2.7.0.33

- Experimental browser-local translation without an API key. Download the model on first use and keep the translation settings tab open.
- Fixed the narrow toolbar popup and refreshed the multilingual feature guide.
- Local translation is a free reading aid: short dialogue and idioms can be mistranslated. It is not enabled by default and never automatically falls back to a paid service.

## Features

- Mix audio and official subtitle languages; adjust subtitle size, appearance, and timing.
- Search assrt, SubDL, and Jimaku, or import local ASS, SSA, SRT, and VTT files.
- Choose a release version and episode. Follow the selected subtitle collection across episodes, without silently switching to another release. Optionally inherit its timing offset.
- Translate with DeepL or an OpenAI-compatible provider of your choice. Batch processing, concurrency, streaming, partial playback, and resuming unfinished work are supported.
- Choose search names from official regional titles, saved aliases, and offline Simplified/Traditional Chinese conversion. Optional AI title and episode analysis produces candidates for you to confirm.
- Export subtitles for personal proofreading and maintain work information and terminology for translation.
- Use the interface in English, Japanese, Simplified Chinese, or Traditional Chinese. It follows your browser by default and can be changed independently of subtitle languages.

**A translation API is optional.** Official tracks and local files need no translation key. External subtitle services require their own keys. Jimaku mainly provides Japanese subtitles; availability of other languages is not guaranteed. Korean documentation is available, but the interface does not yet have a Korean language pack.

## Install in Edge or Chrome

1. Download `crunchyroll-better-subs-relay-VERSION-beta.zip` from [Releases](https://github.com/LinSam123123/crunchyroll-better-subs-relay/releases) and extract it to a folder you will keep.
2. Open `edge://extensions` or `chrome://extensions`, enable Developer mode, and choose Load unpacked. Select the folder **directly containing `manifest.json`**.
3. Disable the original Better Subs extension and competing subtitle extensions to avoid conflicts. You do not need to delete their settings.
4. Refresh the Crunchyroll playback page. Use your own account and content you are authorized to watch.

Source users can load this repository's `extension/` folder directly.

## Update Without Losing Settings

1. Stop translation and temporarily disable the extension in the extension manager.
2. Extract the new ZIP to a temporary folder. Copy all its contents over the **original loaded folder**, keeping its path and the position of `manifest.json` unchanged. Do not add an extra nested folder.
3. Enable and reload the extension, check its version, and refresh the playback page.

An in-place update in the same browser profile does not require uninstalling or entering your keys again. Do not use Remove to update, and do not install a second copy. If the background fails to start after an update, save any unsubmitted work, fully exit the browser including background processes, and reopen it. Do not clear extension storage or disable browser security protections.

## Getting Started

**Interface language:** Use the language selector in the extension popup or translation settings. Language packs are bundled and need no API. This does not change subtitle text, the translation target, or your provider settings.

**Official subtitles:** Check the player's Better Subs menu for a suitable official track first.

**External subtitles:** Open the external-subtitle page and configure the chosen service's key. Check the work, season, episode, and search name. Select a directory, release version, and episode file, preview it, and load it into the player. To continue with the same collection, enable collection following before loading. When using assrt, subtitle services are provided by assrt.net.

Adjust timing in 100ms steps when needed. BD, Netflix, AT-X, and Crunchyroll releases may have different edits; a single offset cannot always align the whole episode. Prefer a release that matches your video.

**Machine translation:** Choose DeepL or a custom compatible provider. For a custom provider, enter its Base URL, such as `https://relay.example/v1`, your key, model, and supported protocol. Models are supplied by your provider, not by this extension. Start with a small sample; 15 lines per batch, concurrency 1, and a 60-second timeout can be a cautious starting point. Streaming requires support from the provider.

**Unrecognized titles or episode filenames:** Try official, English, or Japanese names, offline Chinese conversion, or manual edits first. Use API analysis only when needed. DeepL cannot perform this analysis; it is optional, or you can configure a separate compatible analysis provider. Review AI candidates before confirming them.

## Keys and Privacy

- No usable keys are included in the repository or download. Use your own accounts. Keys are stored locally by the browser extension; this is **not an encrypted vault**.
- Cloud translation sends subtitle text to your selected DeepL or compatible provider. Local translation does not send subtitles to those services; the initial model download requires internet access. AI analysis sends the relevant work information or filenames to your configured analysis service.
- Subtitle searches send keywords to the selected service; downloads contact its file server. Work information queries contact Bangumi, and official regional title queries contact Crunchyroll. Chinese script conversion is offline.
- Automatic translation is off by default. Once enabled, changing episodes can send subtitles to the selected provider and incur charges. AI analysis starts on request. Check each provider's prices and privacy terms.
- Access to service domains is requested as needed. Do not give real keys to unknown providers. Redact keys, account information, and temporary download links before sharing screenshots.
- No anime videos or finished subtitle collections are distributed. The extension does not bypass subscriptions, regional restrictions, or DRM. Respect each subtitle source's availability and usage rights.

## Limitations

- Interface localization does not translate filenames, titles, subtitle text, or user-entered information. Third-party results may be in other languages.
- Official regional titles may be unavailable or redirected. Offline Chinese conversion does not necessarily produce a work's conventional local title.
- Specials, missing episodes, ambiguous filenames, and multiple revisions may need manual selection. Following is limited to the confirmed work, season, and release version.
- External subtitles are not guaranteed to align with the current video. Automatic cross-language timeline alignment is not implemented.
- Sources may be incomplete, rate-limited, or unavailable, and machine translation can be wrong. Other releases, local imports, and smaller batches remain useful fallbacks.
- Automated browser tests use isolated mock players and APIs, not every real account, title, or browser environment.

## Feedback and Development

Report your extension version, browser version, reproduction steps, and sanitized error in [Issues](https://github.com/LinSam123123/crunchyroll-better-subs-relay/issues). Never attach keys, cookies, complete subtitle files, or personal browser profiles.

Development requires Node.js 22 or newer and npm:

```sh
npm ci
npm run verify
npm run privacy
npm run package
```

See [AGENTS.md](AGENTS.md) for architecture and browser tests, [CONTRIBUTING.md](CONTRIBUTING.md) for contributions, and [LICENSE](LICENSE), [NOTICE.md](NOTICE.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licensing and provenance. This fork starts from a local copy of store version 2.7.0; it is not equivalent to upstream version 2.8.2.
