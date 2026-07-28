import { Component, Event, EventEmitter, Host, Method, Prop, State, Watch, h } from '@stencil/core';

import { EssentialMetadata, TagList, buildTagLists, fetchTrackMetadata, toEssential } from './metadata';
import { parseTracks, trackLabel } from './playlist';

/** Maximum time in milliseconds to wait for a metadata fetch before aborting. */
const META_TIMEOUT_MS = 15_000;

/**
 * A minimal music player with a configurable playlist, prev/next controls and
 * an ID3 metadata display (title, album, artist, cover plus the full format /
 * generic tag tables, parsed with `music-metadata`).
 */
@Component({
  tag: 'mwork-music-player',
  styleUrl: 'music-player.css',
  shadow: true,
})
export class MusicPlayer {
  /**
   * The playlist: an array of track URLs (property binding), or as attribute a
   * JSON array string or a comma/newline separated list of URLs.
   */
  @Prop() tracks: string[] | string = [];

  /** Show the metadata section (tag tables and cover) below the controls. */
  @Prop() showMeta = true;

  /** Fired when the active track changes (also for the initial track). */
  @Event() mworkTrackChange!: EventEmitter<{ index: number; url: string }>;

  /** Fired when the essential metadata of the active track has been parsed. */
  @Event() mworkMusicMeta!: EventEmitter<EssentialMetadata>;

  @State() private list: string[] = [];
  @State() private index = 0;
  @State() private parsing = false;
  @State() private error: string | null = null;
  @State() private essential: EssentialMetadata | null = null;
  @State() private tagLists: TagList[] = [];

  private audioEl?: HTMLAudioElement;
  /** Guards against out-of-order metadata responses after quick track changes. */
  private metaRequestId = 0;

  componentWillLoad(): void {
    this.list = parseTracks(this.tracks);
  }

  componentDidLoad(): void {
    if (this.list.length > 0) this.select(0, false);
  }

  @Watch('tracks')
  onTracksChange(): void {
    this.list = parseTracks(this.tracks);
    this.resetMeta();
    if (this.list.length > 0) this.select(0, false);
  }

  // ── public API ───────────────────────────────────────────────────────────

  /** Start playback of the currently loaded track. */
  @Method() async play(): Promise<void> {
    await this.audioEl?.play().catch(() => undefined);
  }

  /** Pause playback of the currently loaded track. */
  @Method() async pause(): Promise<void> {
    this.audioEl?.pause();
  }

  /** Go to the previous track (no-op on the first one). */
  @Method() async prev(): Promise<void> {
    this.select(this.index - 1, true);
  }

  /** Go to the next track (no-op on the last one). */
  @Method() async next(): Promise<void> {
    this.select(this.index + 1, true);
  }

  /** Load the track at the given playlist index. */
  @Method() async selectTrack(index: number): Promise<void> {
    this.select(index, true);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private select(index: number, autoplay: boolean): void {
    if (index < 0 || index >= this.list.length) return;
    this.index = index;
    const url = this.list[index];
    this.mworkTrackChange.emit({ index, url });
    if (this.audioEl) {
      this.audioEl.src = url;
      this.audioEl.load();
      if (autoplay) void this.audioEl.play().catch(() => undefined);
    }
    void this.loadMeta(url);
  }

  private resetMeta(): void {
    this.metaRequestId++;
    this.parsing = false;
    this.error = null;
    this.essential = null;
    this.tagLists = [];
  }

  private async loadMeta(url: string): Promise<void> {
    const requestId = ++this.metaRequestId;
    this.parsing = true;
    this.error = null;
    this.essential = null;
    this.tagLists = [];

    try {
      const metadata = await fetchTrackMetadata(url, META_TIMEOUT_MS);
      if (requestId !== this.metaRequestId) return;
      this.tagLists = buildTagLists(metadata);
      this.essential = toEssential(url, metadata);
      this.mworkMusicMeta.emit(this.essential);
    } catch (error: unknown) {
      if (requestId !== this.metaRequestId) return;
      this.error =
        error instanceof Error ? `${error.name} - ${error.message}` : `Parsing failed: ${String(error)}`;
    } finally {
      if (requestId === this.metaRequestId) this.parsing = false;
    }
  }

  // ── render ───────────────────────────────────────────────────────────────

  render() {
    const first = this.index === 0;
    const last = this.index >= this.list.length - 1;
    const empty = this.list.length === 0;

    return (
      <Host>
        <div class="_player">
          <audio ref={(el) => (this.audioEl = el)} controls src={this.list[this.index]}></audio>
          {this.list.length > 1 && (
            <div class="_tracks">
              {this.list.map((url, i) => (
                <button
                  class={{ _track: true, active: i === this.index }}
                  title={url}
                  onClick={() => this.select(i, true)}
                >
                  {trackLabel(url, i)}
                </button>
              ))}
            </div>
          )}
          <div class="_controls">
            <button disabled={empty || first} onClick={() => this.select(this.index - 1, true)}>
              prev
            </button>
            <button disabled={empty || last} onClick={() => this.select(this.index + 1, true)}>
              next
            </button>
            <button disabled={empty} onClick={() => void this.play()}>
              play
            </button>
            <button disabled={empty} onClick={() => void this.pause()}>
              pause
            </button>
          </div>
          {this.showMeta && !empty && this.renderMeta()}
        </div>
      </Host>
    );
  }

  private renderMeta() {
    return (
      <div class="_meta">
        {this.parsing && <strong>Parsing…</strong>}
        {this.error && <strong class="_error">{this.error}</strong>}
        {this.essential && (
          <div class="_meta-grid">
            {this.essential.image && (
              <figure class="_cover">
                <img alt={this.essential.title ?? 'cover'} src={this.essential.image} />
              </figure>
            )}
            {this.tagLists.map((tagList) => (
              <div class="_tag-section" key={tagList.key}>
                <h3>{tagList.title}</h3>
                <div class="_tags">
                  <strong>Label</strong>
                  <strong>Value</strong>
                </div>
                {tagList.tags.map((tag) => (
                  <div class="_tags" key={tag.key}>
                    <span>{tag.label.text}</span>
                    <span>{tag.value.map((value) => value.text).join(', ')}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
}
