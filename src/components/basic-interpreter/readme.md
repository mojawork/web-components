# mwork-basic-interpreter



<!-- Auto Generated Below -->


## Overview

A Commodore 64 with BASIC V2 as a web component. The interpreter core is
DOM-free (see ./core); this component renders its 40×25 screen model,
routes keyboard events into the key queue and pumps the step machine.

## Properties

| Property            | Attribute             | Description                                                             | Type                         | Default     |
| ------------------- | --------------------- | ----------------------------------------------------------------------- | ---------------------------- | ----------- |
| `hotReload`         | `hot-reload`          | Poll `src` for changes and hot-reload the program.                      | `boolean`                    | `false`     |
| `loadDelay`         | `load-delay`          | Delay in ms between loading a script (src/buttons) and its auto-RUN.    | `number`                     | `3000`      |
| `pollingIntervalMs` | `polling-interval-ms` | Polling interval for hot reload in ms.                                  | `number`                     | `2000`      |
| `printDelay`        | `print-delay`         | Delay in ms after each PRINT statement (the typewriter pacing).         | `number`                     | `100`       |
| `showToolbar`       | `show-toolbar`        | Show the toolbar with the demo/STOP/EXIT buttons below the screen.      | `boolean`                    | `true`      |
| `src`               | `src`                 | URL of a .bas file to load (and auto-run) on startup.                   | `string`                     | `undefined` |
| `theme`             | `theme`               | Monitor look: 'color' (default), 'green' (phosphor) or 'bw' (b/w tube). | `"bw" \| "color" \| "green"` | `'color'`   |


## Events

| Event             | Description                                                            | Type                                            |
| ----------------- | ---------------------------------------------------------------------- | ----------------------------------------------- |
| `exit`            | Fired by the EXIT button — lets the embedding app close/leave the C64. | `CustomEvent<void>`                             |
| `mworkBasicState` | Machine state changes: idle (prompt), running, stopped (BREAK).        | `CustomEvent<"idle" \| "running" \| "stopped">` |


## Methods

### `loadProgram(text: string) => Promise<void>`

Load a BASIC program (replaces the current one) and LIST it.

#### Parameters

| Name   | Type     | Description |
| ------ | -------- | ----------- |
| `text` | `string` |             |

#### Returns

Type: `Promise<void>`



### `reset() => Promise<void>`

Power-cycle the machine (new interpreter, boot banner).

#### Returns

Type: `Promise<void>`



### `run() => Promise<void>`

RUN the current program.

#### Returns

Type: `Promise<void>`



### `stop() => Promise<void>`

RUN/STOP: break a running program.

#### Returns

Type: `Promise<void>`




----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
