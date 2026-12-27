"use client";

import { type DragEvent, type FormEvent, useRef, useState } from "react";
import {
	formatBytes,
	formatPlaybackTime,
	MAX_TRACK_SIZE_BYTES,
	MAX_TRACKS_PER_USER,
	type TrackDTO,
} from "@/lib/tracks/validation";
import { DiscIcon } from "./retro-icons";
import type { AudioPlayerController } from "./use-audio-player";

interface JukeboxViewProps {
	player: AudioPlayerController;
}

const UPLOAD_STAGE_LABEL: Record<AudioPlayerController["uploadStage"], string> =
	{
		idle: "Upload to Jukebox",
		presigning: "Preparing upload...",
		uploading: "Uploading MP3...",
		verifying: "Validating audio...",
	};

export function JukeboxView({ player }: JukeboxViewProps) {
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [title, setTitle] = useState("");
	const [artist, setArtist] = useState("");
	const [localError, setLocalError] = useState<string | null>(null);
	const [dragOver, setDragOver] = useState(false);

	const [editingId, setEditingId] = useState<string | null>(null);
	const [editTitle, setEditTitle] = useState("");
	const [editArtist, setEditArtist] = useState("");

	function applyChosenFile(file: File | null) {
		setSelectedFile(file);
		setLocalError(null);
		if (file && !title) {
			setTitle(file.name.replace(/\.mp3$/i, "").replace(/_/g, " "));
		}
	}

	function handleDragOver(event: DragEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!player.uploadingTrack) {
			setDragOver(true);
		}
	}

	function handleDragLeave(event: DragEvent<HTMLFormElement>) {
		event.preventDefault();
		setDragOver(false);
	}

	function handleDrop(event: DragEvent<HTMLFormElement>) {
		event.preventDefault();
		setDragOver(false);
		if (player.uploadingTrack) return;
		const dropped = event.dataTransfer.files?.[0] ?? null;
		if (dropped) {
			applyChosenFile(dropped);
		}
	}

	async function handleUpload(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setLocalError(null);
		player.clearTrackMessages();

		if (!selectedFile) {
			setLocalError("Choose an .mp3 file to upload.");
			return;
		}
		const ok = await player.uploadTrack({
			file: selectedFile,
			title: title.trim() || undefined,
			artist: artist.trim() || undefined,
		});
		if (ok) {
			setSelectedFile(null);
			setTitle("");
			setArtist("");
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		}
	}

	function startEdit(track: TrackDTO) {
		setLocalError(null);
		player.clearTrackMessages();
		setEditingId(track.id);
		setEditTitle(track.title);
		setEditArtist(track.artist ?? "");
	}

	function cancelEdit() {
		setEditingId(null);
		setLocalError(null);
	}

	async function saveEdit(event: FormEvent<HTMLFormElement>, trackId: string) {
		event.preventDefault();
		const trimmed = editTitle.trim();
		if (!trimmed) {
			setLocalError("Track title is required.");
			return;
		}
		const ok = await player.updateTrackMetadata(trackId, {
			title: trimmed,
			artist: editArtist.trim() || null,
		});
		if (ok) {
			setEditingId(null);
		}
	}

	const maxMb = Math.round(MAX_TRACK_SIZE_BYTES / (1024 * 1024));

	return (
		<section aria-labelledby="jukebox-heading" className="space-y-3">
			<div className="myspace-banner flex flex-wrap items-center justify-between gap-2 pb-1.5 px-1">
				<div className="flex items-center gap-2">
					<DiscIcon className="h-4 w-4" />
					<div>
						<h2
							id="jukebox-heading"
							className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-accent)]"
						>
							MP3 Jukebox
						</h2>
						<p className="font-mono text-[10px] text-[var(--dp-muted)]">
							Private profile playlist &middot; plays across every tab
						</p>
					</div>
				</div>
				<span className="win-status-pane px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--dp-ink)]">
					{player.tracks.length} / {MAX_TRACKS_PER_USER} tracks
				</span>
			</div>

			{/* Active Glass Deck Controls */}
			<div className="win-sunken p-2.5 space-y-2">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="min-w-0 flex-1">
						<p className="font-mono text-[9px] uppercase tracking-wider text-[var(--dp-muted)]">
							{player.isPlaying ? "♪ Now Playing" : "Loaded Track"}
						</p>
						<p className="truncate font-mono text-xs font-bold text-[var(--dp-ok)]">
							{player.currentTrack
								? `${player.currentTrack.title}${player.currentTrack.artist ? ` — ${player.currentTrack.artist}` : ""}`
								: "Nothing loaded yet"}
						</p>
					</div>
					<span className="font-mono text-[10px] tabular-nums text-[var(--dp-accent-2)]">
						{formatPlaybackTime(player.currentTime)} /{" "}
						{formatPlaybackTime(player.duration)}
					</span>
				</div>

				<input
					type="range"
					aria-label="Jukebox seek bar"
					min={0}
					max={player.duration > 0 ? player.duration : 100}
					step={0.1}
					disabled={!player.currentTrack || player.duration <= 0}
					value={
						player.duration > 0
							? Math.min(player.currentTime, player.duration)
							: 0
					}
					onChange={(event) => player.seekTo(Number(event.target.value))}
					className="duepod-range duepod-focus w-full cursor-pointer disabled:opacity-40"
				/>

				<div className="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						disabled={player.tracks.length === 0}
						onClick={() => void player.stepTrack(-1)}
						className="win-btn duepod-focus px-2.5 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-40"
					>
						|&#9664; Prev
					</button>
					<button
						type="button"
						disabled={player.tracks.length === 0}
						onClick={() => void player.togglePlayPause()}
						className="win-btn-accent duepod-focus px-3 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-40"
					>
						{player.isPlaying ? "❚❚ Pause" : "▶ Play"}
					</button>
					<button
						type="button"
						disabled={player.tracks.length === 0}
						onClick={player.stopPlayback}
						className="win-btn duepod-focus px-2.5 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-40"
					>
						■ Stop
					</button>
					<button
						type="button"
						disabled={player.tracks.length === 0}
						onClick={() => void player.stepTrack(1)}
						className="win-btn duepod-focus px-2.5 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-40"
					>
						Next &#9654;|
					</button>
					<button
						type="button"
						aria-pressed={player.loop}
						onClick={() => player.setLoop((v) => !v)}
						className="win-btn duepod-focus px-2 py-1 font-mono text-[10px] font-bold uppercase"
					>
						Repeat
					</button>
					<button
						type="button"
						aria-pressed={player.shuffle}
						onClick={() => player.setShuffle((v) => !v)}
						className="win-btn duepod-focus px-2 py-1 font-mono text-[10px] font-bold uppercase"
					>
						Shuffle
					</button>
				</div>
			</div>

			{/* Upload Form with Drag-and-Drop */}
			<form
				onSubmit={(event) => void handleUpload(event)}
				onDragOver={handleDragOver}
				onDragLeave={handleDragLeave}
				onDrop={handleDrop}
				className={`win-raised p-2.5 space-y-2.5 transition ${
					dragOver ? "duepod-dropzone-active" : ""
				}`}
			>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-ink)]">
						+ Upload MP3 Track (max {maxMb} MB, private)
					</p>
					<span className="font-mono text-[9px] text-[var(--dp-muted)]">
						{dragOver ? "Drop .mp3 to queue!" : "Drag & drop supported"}
					</span>
				</div>

				{localError ? (
					<p
						role="alert"
						className="rounded-[5px] border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2 py-1.5 font-mono text-[11px] text-[var(--dp-danger)]"
					>
						{localError}
					</p>
				) : null}
				{player.trackError ? (
					<p
						role="alert"
						className="rounded-[5px] border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2 py-1.5 font-mono text-[11px] text-[var(--dp-danger)]"
					>
						{player.trackError}
					</p>
				) : null}
				{player.playbackError ? (
					<p
						role="alert"
						className="rounded-[5px] border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2 py-1.5 font-mono text-[11px] text-[var(--dp-danger)]"
					>
						{player.playbackError}
					</p>
				) : null}
				{player.trackNotice ? (
					<output className="block rounded-[5px] border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-2 py-1.5 font-mono text-[11px] text-[var(--dp-ok)]">
						{player.trackNotice}
					</output>
				) : null}

				<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
					<div className="space-y-1 sm:col-span-2">
						<label
							htmlFor="mp3-file-input"
							className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
						>
							MP3 File (.mp3) *
						</label>
						<input
							ref={fileInputRef}
							id="mp3-file-input"
							type="file"
							accept="audio/mpeg,.mp3"
							disabled={player.uploadingTrack}
							onChange={(event) =>
								applyChosenFile(event.target.files?.[0] ?? null)
							}
							className="duepod-input w-full px-2 py-1.5 font-mono text-xs file:mr-2 file:rounded-[4px] file:border file:border-[var(--dp-chassis-edge)] file:bg-[var(--dp-accent-soft)] file:px-2 file:py-0.5 file:font-mono file:text-[10px] file:font-bold file:uppercase file:text-[var(--dp-accent)]"
						/>
					</div>

					<div className="space-y-1">
						<label
							htmlFor="mp3-title-input"
							className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
						>
							Track Title
						</label>
						<input
							id="mp3-title-input"
							type="text"
							maxLength={120}
							value={title}
							onChange={(event) => setTitle(event.target.value)}
							placeholder="Welcome to the Black Parade"
							className="duepod-input w-full px-2 py-1 font-mono text-xs"
						/>
					</div>

					<div className="space-y-1">
						<label
							htmlFor="mp3-artist-input"
							className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
						>
							Artist (optional)
						</label>
						<input
							id="mp3-artist-input"
							type="text"
							maxLength={80}
							value={artist}
							onChange={(event) => setArtist(event.target.value)}
							placeholder="My Chemical Romance"
							className="duepod-input w-full px-2 py-1 font-mono text-xs"
						/>
					</div>
				</div>

				<button
					type="submit"
					disabled={
						player.uploadingTrack ||
						!selectedFile ||
						player.tracks.length >= MAX_TRACKS_PER_USER
					}
					className="win-btn-accent duepod-focus px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
				>
					{UPLOAD_STAGE_LABEL[player.uploadStage]}
				</button>
			</form>

			{/* Glass Explorer Playlist Table */}
			<div className="win-sunken overflow-hidden">
				<div
					aria-hidden="true"
					className="hidden items-center font-mono text-[10px] font-bold uppercase sm:grid sm:grid-cols-[2.2rem_minmax(0,1fr)_4rem_4.8rem_10.5rem]"
				>
					<span className="win-col-hdr px-1.5 py-1 text-center">#</span>
					<span className="win-col-hdr px-2 py-1">Track / Artist</span>
					<span className="win-col-hdr px-2 py-1 text-right">Time</span>
					<span className="win-col-hdr px-2 py-1 text-right">Size</span>
					<span className="win-col-hdr px-2 py-1 text-center">Actions</span>
				</div>

				{player.loadingTracks ? (
					<p className="p-4 font-mono text-xs text-[var(--dp-muted)]">
						Reading playlist archive...
					</p>
				) : player.tracks.length === 0 ? (
					<div className="p-5 text-center font-mono">
						<p className="text-xs font-bold text-[var(--dp-muted)]">
							PLAYLIST EMPTY (0 FILES)
						</p>
						<p className="mt-1 text-[11px] text-[var(--dp-muted)]">
							Drop or upload an .mp3 above to soundtrack your study session.
						</p>
					</div>
				) : (
					<ul aria-label="Uploaded MP3 tracks">
						{player.tracks.map((track, idx) => {
							const isCurrent = player.currentTrackId === track.id;
							const isBusy = player.busyTrackId === track.id;
							const isEditing = editingId === track.id;
							const knownDuration = player.trackDurations[track.id];
							const rowBg = isCurrent
								? "duepod-archive-row-selected"
								: idx % 2 === 1
									? "bg-[var(--dp-row-alt)] hover:bg-[var(--dp-row-hover)]"
									: "bg-[var(--dp-panel)] hover:bg-[var(--dp-row-hover)]";

							return (
								<li
									key={track.id}
									aria-current={isCurrent ? "true" : undefined}
									className={`border-b border-[var(--dp-chassis-edge)]/40 font-mono text-xs transition ${rowBg}`}
								>
									{isEditing ? (
										<form
											onSubmit={(event) => void saveEdit(event, track.id)}
											className="space-y-2 bg-[var(--dp-panel)] p-2.5 text-[var(--dp-ink)]"
										>
											<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
												<input
													aria-label={`Edit title for ${track.title}`}
													type="text"
													required
													maxLength={120}
													value={editTitle}
													onChange={(event) => setEditTitle(event.target.value)}
													className="duepod-input w-full px-2 py-1 text-xs"
												/>
												<input
													aria-label={`Edit artist for ${track.title}`}
													type="text"
													maxLength={80}
													value={editArtist}
													onChange={(event) =>
														setEditArtist(event.target.value)
													}
													placeholder="Artist (optional)"
													className="duepod-input w-full px-2 py-1 text-xs"
												/>
											</div>
											<div className="flex gap-1.5">
												<button
													type="submit"
													disabled={isBusy}
													className="win-btn-accent duepod-focus px-2.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-50"
												>
													{isBusy ? "Saving..." : "Save"}
												</button>
												<button
													type="button"
													disabled={isBusy}
													onClick={cancelEdit}
													className="win-btn duepod-focus px-2.5 py-0.5 text-[10px] uppercase disabled:opacity-50"
												>
													Cancel
												</button>
											</div>
										</form>
									) : (
										<div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 p-2 sm:grid-cols-[2.2rem_minmax(0,1fr)_4rem_4.8rem_10.5rem] sm:gap-0 sm:p-0">
											<span className="hidden px-1.5 py-2 text-center text-[10px] font-bold tabular-nums sm:block">
												{isCurrent && player.isPlaying
													? "♫"
													: String(idx + 1).padStart(2, "0")}
											</span>
											<button
												type="button"
												onClick={() => {
													if (isCurrent) {
														void player.togglePlayPause();
													} else {
														void player.playTrack(track.id);
													}
												}}
												className="duepod-focus min-w-0 text-left sm:px-2 sm:py-1.5"
											>
												<span className="block truncate font-bold">
													{track.title}
												</span>
												<span
													className={`block truncate text-[10px] ${
														isCurrent ? "opacity-90" : "text-[var(--dp-muted)]"
													}`}
												>
													{track.artist ?? track.originalFilename}
												</span>
											</button>
											<span
												className={`hidden px-2 py-1.5 text-right text-[10px] tabular-nums sm:block ${
													isCurrent ? "opacity-90" : "text-[var(--dp-muted)]"
												}`}
											>
												{knownDuration
													? formatPlaybackTime(knownDuration)
													: "—"}
											</span>
											<span
												className={`hidden px-2 py-1.5 text-right text-[10px] tabular-nums sm:block ${
													isCurrent ? "opacity-90" : "text-[var(--dp-muted)]"
												}`}
											>
												{formatBytes(track.fileSizeBytes)}
											</span>
											<div className="flex shrink-0 items-center justify-end gap-1 sm:px-1.5 sm:py-1">
												<button
													type="button"
													disabled={isBusy || idx === 0}
													aria-label={`Move ${track.title} up`}
													onClick={() => player.moveTrackOrder(track.id, -1)}
													className="win-btn duepod-focus px-1 py-0.5 text-[9px] font-bold disabled:opacity-35"
												>
													↑
												</button>
												<button
													type="button"
													disabled={isBusy || idx === player.tracks.length - 1}
													aria-label={`Move ${track.title} down`}
													onClick={() => player.moveTrackOrder(track.id, 1)}
													className="win-btn duepod-focus px-1 py-0.5 text-[9px] font-bold disabled:opacity-35"
												>
													↓
												</button>
												<button
													type="button"
													disabled={isBusy}
													aria-label={
														isCurrent && player.isPlaying
															? `Pause ${track.title}`
															: `Play ${track.title}`
													}
													onClick={() => {
														if (isCurrent) {
															void player.togglePlayPause();
														} else {
															void player.playTrack(track.id);
														}
													}}
													className="win-btn duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-40"
												>
													{isCurrent && player.isPlaying ? "❚❚" : "▶"}
												</button>
												<button
													type="button"
													disabled={isBusy}
													aria-label={`Edit ${track.title}`}
													onClick={() => startEdit(track)}
													className="win-btn duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-40"
												>
													Edit
												</button>
												<button
													type="button"
													disabled={isBusy}
													aria-label={`Delete ${track.title}`}
													onClick={() => void player.deleteTrack(track.id)}
													className="win-btn-danger duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-40"
												>
													Del
												</button>
											</div>
										</div>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</div>
		</section>
	);
}
