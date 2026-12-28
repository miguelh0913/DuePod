"use client";

import { useState } from "react";
import { getModeDurationSec } from "@/lib/pomodoro";
import { formatPlaybackTime } from "@/lib/tracks/validation";
import { DiscIcon } from "./retro-icons";
import type { AudioPlayerController } from "./use-audio-player";
import type { PomodoroController } from "./use-pomodoro";

const EQ_DELAYS = ["0ms", "180ms", "90ms", "280ms", "140ms", "220ms", "60ms"];

interface AudioDeckProps {
	player: AudioPlayerController;
	pomodoro: PomodoroController;
	onOpenJukebox: () => void;
}

function EqualizerBars({ playing }: { playing: boolean }) {
	return (
		<div
			aria-hidden="true"
			className="flex h-4 items-end gap-[2px] px-1"
			title={playing ? "Playing" : "Idle"}
		>
			{EQ_DELAYS.map((delay) => (
				<span
					key={delay}
					data-playing={playing ? "true" : "false"}
					className="duepod-eq-bar"
					style={{ animationDelay: delay }}
				/>
			))}
		</div>
	);
}

/** Compact MySpace/Winamp-inspired mini MP3 player for the desktop sidebar */
export function SidebarAudioDeck({
	player,
	pomodoro,
	onOpenJukebox,
}: AudioDeckProps) {
	const [showTimer, setShowTimer] = useState(false);
	const track = player.currentTrack;
	const hasTracks = player.tracks.length > 0;
	const trackIndex = track
		? player.tracks.findIndex((item) => item.id === track.id) + 1
		: 0;

	return (
		<section aria-label="MP3 Player" className="win-raised p-2 space-y-2">
			<div className="myspace-banner flex items-center justify-between px-1 py-0.5">
				<span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent)]">
					<DiscIcon className="h-3.5 w-3.5" />
					Audio Deck
				</span>
				<button
					type="button"
					onClick={onOpenJukebox}
					className="win-btn duepod-focus px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase"
				>
					Jukebox ({player.tracks.length})
				</button>
			</div>

			{/* Recessed LCD Readout */}
			<div className="duepod-lcd p-2 space-y-1.5">
				<div className="relative z-20 flex items-center justify-between gap-2">
					<div className="min-w-0 flex-1">
						{track ? (
							<>
								<p className="truncate font-mono text-[11px] font-bold text-[var(--dp-ok)]">
									{String(trackIndex).padStart(2, "0")}. {track.title}
								</p>
								<p className="truncate font-mono text-[9px] text-[var(--dp-muted)]">
									{track.artist ?? track.originalFilename}
								</p>
							</>
						) : (
							<>
								<p className="truncate font-mono text-[11px] font-bold text-[var(--dp-muted)]">
									NO DISC LOADED
								</p>
								<p className="truncate font-mono text-[9px] text-[var(--dp-muted)]">
									Upload .mp3 in Jukebox
								</p>
							</>
						)}
					</div>
					<EqualizerBars playing={player.isPlaying} />
				</div>

				<div className="relative z-20 flex items-center justify-between font-mono text-[9px] tabular-nums text-[var(--dp-accent-2)]">
					<span>
						{formatPlaybackTime(player.currentTime)} /{" "}
						{formatPlaybackTime(player.duration)}
					</span>
					<span className="uppercase text-[var(--dp-muted)]">
						{player.isPlaying ? "▶ PLAY" : hasTracks ? "■ STOP" : "EMPTY"}
					</span>
				</div>

				<input
					type="range"
					aria-label="Seek track position"
					min={0}
					max={player.duration > 0 ? player.duration : 100}
					step={0.1}
					disabled={!track || player.duration <= 0}
					value={
						player.duration > 0
							? Math.min(player.currentTime, player.duration)
							: 0
					}
					onChange={(event) => player.seekTo(Number(event.target.value))}
					className="duepod-range duepod-focus relative z-20 w-full cursor-pointer disabled:opacity-40"
				/>
			</div>

			{/* Transport Buttons */}
			<div className="grid grid-cols-5 gap-1">
				<button
					type="button"
					disabled={!hasTracks}
					aria-label="Previous track"
					onClick={() => void player.stepTrack(-1)}
					className="win-btn duepod-focus py-1 font-mono text-[10px] font-bold disabled:opacity-40"
				>
					|&#9664;
				</button>
				<button
					type="button"
					disabled={!hasTracks}
					aria-label={player.isPlaying ? "Pause track" : "Play track"}
					onClick={() => void player.togglePlayPause()}
					className="win-btn-accent duepod-focus py-1 font-mono text-[10px] font-bold disabled:opacity-40"
				>
					{player.isPlaying ? "❚❚" : "▶"}
				</button>
				<button
					type="button"
					disabled={!hasTracks}
					aria-label="Stop track"
					onClick={player.stopPlayback}
					className="win-btn duepod-focus py-1 font-mono text-[10px] font-bold disabled:opacity-40"
				>
					■
				</button>
				<button
					type="button"
					disabled={!hasTracks}
					aria-label="Next track"
					onClick={() => void player.stepTrack(1)}
					className="win-btn duepod-focus py-1 font-mono text-[10px] font-bold disabled:opacity-40"
				>
					&#9654;|
				</button>
				<button
					type="button"
					aria-pressed={player.loop}
					aria-label="Toggle repeat track"
					title="Repeat current track"
					onClick={() => player.setLoop((v) => !v)}
					className="win-btn duepod-focus py-1 font-mono text-[9px] font-bold uppercase"
				>
					RPT
				</button>
			</div>

			{/* Volume Row */}
			<div className="flex items-center gap-2 px-0.5">
				<span className="font-mono text-[9px] uppercase text-[var(--dp-muted)]">
					Vol
				</span>
				<input
					type="range"
					aria-label="Volume"
					min={0}
					max={1}
					step={0.05}
					value={player.volume}
					onChange={(event) => player.setVolume(Number(event.target.value))}
					className="duepod-range duepod-focus flex-1 cursor-pointer"
				/>
				<button
					type="button"
					aria-pressed={player.shuffle}
					aria-label="Toggle shuffle"
					title="Shuffle playlist"
					onClick={() => player.setShuffle((v) => !v)}
					className="win-btn duepod-focus px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase"
				>
					SHF
				</button>
			</div>

			{player.playbackError ? (
				<p
					role="alert"
					className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-1.5 py-1 font-mono text-[9px] text-[var(--dp-danger)]"
				>
					{player.playbackError}
				</p>
			) : null}

			<div className="border-t border-[var(--dp-chassis-edge)]/50 pt-1.5 space-y-1.5">
				<div className="flex items-center justify-between gap-1">
					<button
						type="button"
						aria-expanded={showTimer}
						onClick={() => setShowTimer((open) => !open)}
						className="duepod-focus inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--dp-muted)] hover:text-[var(--dp-accent)]"
					>
						<span>{showTimer ? "▾" : "▸"}</span>
						<span>{pomodoro.state.mode === "focus" ? "Focus" : "Break"}</span>
						<span className="tabular-nums text-[var(--dp-ink)]">
							{pomodoro.formattedTime}
						</span>
						{pomodoro.isRunning ? (
							<span aria-hidden="true" className="text-[var(--dp-ok)]">
								●
							</span>
						) : null}
					</button>
					<div className="flex items-center gap-1">
						<button
							type="button"
							aria-label={
								pomodoro.isRunning
									? `Pause ${pomodoro.state.mode} timer`
									: `Start ${pomodoro.state.mode} timer`
							}
							onClick={pomodoro.toggleStartPause}
							className="win-btn duepod-focus px-1.5 py-0.5 font-mono text-[9px] font-bold"
						>
							{pomodoro.isRunning ? "❚❚" : "▶"}
						</button>
						<button
							type="button"
							aria-label={`Reset ${pomodoro.state.mode} timer`}
							onClick={pomodoro.resetTimer}
							className="win-btn duepod-focus px-1.5 py-0.5 font-mono text-[9px] font-bold"
						>
							↺
						</button>
					</div>
				</div>

				{showTimer ? (
					<div className="flex flex-wrap items-center justify-between gap-1 px-0.5 font-mono text-[9px]">
						<div className="flex items-center gap-1">
							<button
								type="button"
								aria-label={`Switch timer preset (current ${pomodoro.state.preset})`}
								onClick={pomodoro.togglePreset}
								className="win-btn duepod-focus px-1.5 py-0.5 font-bold tabular-nums"
							>
								{pomodoro.state.preset}
							</button>
							<button
								type="button"
								onClick={pomodoro.skipMode}
								className="win-btn duepod-focus px-1.5 py-0.5 uppercase"
							>
								{pomodoro.state.mode === "focus" ? "Break" : "Focus"}
							</button>
							<button
								type="button"
								aria-pressed={pomodoro.state.chimeOn}
								aria-label="Toggle timer chime"
								onClick={pomodoro.toggleChime}
								className="win-btn duepod-focus px-1.5 py-0.5 uppercase"
							>
								{pomodoro.state.chimeOn ? "Bell" : "Mute"}
							</button>
						</div>
						<span className="tabular-nums text-[var(--dp-muted)]">
							{pomodoro.state.completedToday} done
						</span>
					</div>
				) : null}
			</div>
		</section>
	);
}

/** Ultra-compact Now Playing bar docked cleanly above the mobile click-wheel */
export function MobileNowPlayingBar({
	player,
	pomodoro,
	onOpenJukebox,
}: AudioDeckProps) {
	const track = player.currentTrack;
	const hasTracks = player.tracks.length > 0;

	return (
		<div className="shrink-0 px-0.5 pt-1.5 md:hidden">
			<div className="win-sunken flex items-center gap-1.5 px-2 py-1">
				<button
					type="button"
					disabled={!hasTracks}
					aria-label={player.isPlaying ? "Pause track" : "Play track"}
					onClick={() => void player.togglePlayPause()}
					className="win-btn-accent duepod-focus flex h-6 w-6 shrink-0 items-center justify-center font-mono text-[10px] font-bold disabled:opacity-40"
				>
					{player.isPlaying ? "❚❚" : "▶"}
				</button>

				<button
					type="button"
					onClick={onOpenJukebox}
					className="duepod-focus min-w-0 flex-1 text-left"
				>
					<p className="truncate font-mono text-[10px] font-bold text-[var(--dp-ink)]">
						{track ? track.title : "No MP3 loaded — tap to upload"}
					</p>
					<p className="font-mono text-[9px] tabular-nums text-[var(--dp-muted)]">
						{track
							? `${formatPlaybackTime(player.currentTime)} / ${formatPlaybackTime(player.duration)}`
							: `${player.tracks.length} tracks`}
					</p>
				</button>

				{pomodoro.isRunning ||
				pomodoro.state.remainingSec <
					getModeDurationSec(pomodoro.state.preset, pomodoro.state.mode) ? (
					<button
						type="button"
						aria-label={
							pomodoro.isRunning
								? `Pause ${pomodoro.state.mode} timer`
								: `Resume ${pomodoro.state.mode} timer`
						}
						onClick={pomodoro.toggleStartPause}
						className={`win-btn duepod-focus h-6 shrink-0 px-1.5 font-mono text-[9px] font-bold tabular-nums ${
							pomodoro.isRunning
								? "text-[var(--dp-accent)]"
								: "text-[var(--dp-muted)] opacity-80"
						}`}
					>
						{pomodoro.isRunning ? "" : "❚❚ "}
						{pomodoro.formattedTime}
					</button>
				) : null}

				{hasTracks ? (
					<button
						type="button"
						aria-label="Next track"
						onClick={() => void player.stepTrack(1)}
						className="win-btn duepod-focus h-6 px-1.5 font-mono text-[9px] font-bold"
					>
						&#9654;|
					</button>
				) : null}
			</div>
		</div>
	);
}
