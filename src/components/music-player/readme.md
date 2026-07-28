# mwork-music-player



<!-- Auto Generated Below -->


## Overview

A minimal music player with a configurable playlist, prev/next controls and
an ID3 metadata display (title, album, artist, cover plus the full format /
generic tag tables, parsed with `music-metadata`).

## Properties

| Property   | Attribute   | Description                                                                                                                             | Type                 | Default |
| ---------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------- |
| `showMeta` | `show-meta` | Show the metadata section (tag tables and cover) below the controls.                                                                    | `boolean`            | `true`  |
| `tracks`   | `tracks`    | The playlist: an array of track URLs (property binding), or as attribute a JSON array string or a comma/newline separated list of URLs. | `string \| string[]` | `[]`    |


## Events

| Event              | Description                                                            | Type                                           |
| ------------------ | ---------------------------------------------------------------------- | ---------------------------------------------- |
| `mworkMusicMeta`   | Fired when the essential metadata of the active track has been parsed. | `CustomEvent<EssentialMetadata>`               |
| `mworkTrackChange` | Fired when the active track changes (also for the initial track).      | `CustomEvent<{ index: number; url: string; }>` |


## Methods

### `next() => Promise<void>`

Go to the next track (no-op on the last one).

#### Returns

Type: `Promise<void>`



### `pause() => Promise<void>`

Pause playback of the currently loaded track.

#### Returns

Type: `Promise<void>`



### `play() => Promise<void>`

Start playback of the currently loaded track.

#### Returns

Type: `Promise<void>`



### `prev() => Promise<void>`

Go to the previous track (no-op on the first one).

#### Returns

Type: `Promise<void>`



### `selectTrack(index: number) => Promise<void>`

Load the track at the given playlist index.

#### Parameters

| Name    | Type     | Description |
| ------- | -------- | ----------- |
| `index` | `number` |             |

#### Returns

Type: `Promise<void>`




----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
