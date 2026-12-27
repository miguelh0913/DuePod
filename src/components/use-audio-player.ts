"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	MAX_TRACK_SIZE_BYTES,
	MAX_TRACKS_PER_USER,
	type TrackDTO,
} from "@/lib/tracks/validation";

interface UseAudioPlayerOptions {
	onUnauthenticated?: () => void;
}

export interface UploadTrackInput {
	file: File;
	title?: string;
	artist?: string;
}

async function readErrorMessage(
	response: Response,
	fallback: string,
): Promise<string> {
	try {
		const data = (await response.json()) as { error?: string };
		if (data.error && typeof data.error === "string") {
			return data.error;
		}
	} catch {
		// Ignore non-JSON error responses.
	}
	return fallback;
}

function isAcceptedMp3File(file: File): boolean {
	if (file.type === "audio/mpeg" || file.type === "audio/mp3") {
		return true;
	}
	// Some browsers omit MIME type for drag/dropped .mp3 files; check extension too.
	return file.name.toLowerCase().endsWith(".mp3");
}

export function useAudioPlayer({ onUnauthenticated }: UseAudioPlayerOptions) {
	const audioRef = useRef<HTMLAudioElement | null>(null);

	const [tracks, setTracks] = useState<TrackDTO[]>([]);
	const [loadingTracks, setLoadingTracks] = useState(true);
	const [uploadingTrack, setUploadingTrack] = useState(false);
	const [busyTrackId, setBusyTrackId] = useState<string | null>(null);
	const [trackError, setTrackError] = useState<string | null>(null);
	const [trackNotice, setTrackNotice] = useState<string | null>(null);

	const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
	const [isPlaying, setIsPlaying] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);
	const [volume, setVolumeState] = useState(0.75);
	const [loop, setLoop] = useState(false);
	const [shuffle, setShuffle] = useState(false);
	const [playbackError, setPlaybackError] = useState<string | null>(null);

	const currentTrack = useMemo(() => {
		if (!currentTrackId) return null;
		return tracks.find((t) => t.id === currentTrackId) ?? null;
	}, [currentTrackId, tracks]);

	const loadTracks = useCallback(async () => {
		try {
			const response = await fetch("/api/tracks", { cache: "no-store" });
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const data = (await response.json()) as {
				tracks?: TrackDTO[];
				error?: string;
			};
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to load tracks.");
			}
			const loaded = data.tracks ?? [];
			setTracks(loaded);
			setCurrentTrackId((prev) => {
				if (prev && loaded.some((t) => t.id === prev)) {
					return prev;
				}
				return loaded[0]?.id ?? null;
			});
		} catch (err) {
			setTrackError(
				err instanceof Error ? err.message : "Failed to load tracks.",
			);
		} finally {
			setLoadingTracks(false);
		}
	}, [onUnauthenticated]);

	useEffect(() => {
		void loadTracks();
	}, [loadTracks]);

	useEffect(() => {
		const el = audioRef.current;
		if (el) {
			el.volume = volume;
		}
	}, [volume]);

	const playTrack = useCallback(
		async (trackId: string) => {
			setPlaybackError(null);
			const target = tracks.find((t) => t.id === trackId);
			if (!target) return;

			const el = audioRef.current;
			setCurrentTrackId(trackId);

			if (!el) return;
			const targetSrc = target.streamUrl;
			if (el.getAttribute("src") !== targetSrc) {
				el.setAttribute("src", targetSrc);
				el.load();
			}
			try {
				await el.play();
				setIsPlaying(true);
			} catch (err) {
				setIsPlaying(false);
				setPlaybackError(
					err instanceof Error
						? `Playback blocked: ${err.message}`
						: "Unable to start playback.",
				);
			}
		},
		[tracks],
	);

	const togglePlayPause = useCallback(async () => {
		setPlaybackError(null);
		const el = audioRef.current;
		if (!el || tracks.length === 0) return;

		if (isPlaying) {
			el.pause();
			setIsPlaying(false);
			return;
		}

		const targetId = currentTrackId ?? tracks[0]?.id;
		if (!targetId) return;
		await playTrack(targetId);
	}, [currentTrackId, isPlaying, playTrack, tracks]);

	const stopPlayback = useCallback(() => {
		const el = audioRef.current;
		if (!el) return;
		el.pause();
		el.currentTime = 0;
		setCurrentTime(0);
		setIsPlaying(false);
	}, []);

	const stepTrack = useCallback(
		async (direction: 1 | -1) => {
			if (tracks.length === 0) return;
			let nextIdx = 0;
			if (shuffle && tracks.length > 1) {
				const currentIdx = tracks.findIndex((t) => t.id === currentTrackId);
				nextIdx =
					(currentIdx + 1 + Math.floor(Math.random() * (tracks.length - 1))) %
					tracks.length;
			} else {
				const currentIdx = tracks.findIndex((t) => t.id === currentTrackId);
				const safeIdx = currentIdx === -1 ? 0 : currentIdx;
				nextIdx =
					(((safeIdx + direction) % tracks.length) + tracks.length) %
					tracks.length;
			}
			const next = tracks[nextIdx];
			if (!next) return;
			await playTrack(next.id);
		},
		[currentTrackId, playTrack, shuffle, tracks],
	);

	const seekTo = useCallback((seconds: number) => {
		const el = audioRef.current;
		if (!el || !Number.isFinite(seconds)) return;
		el.currentTime = Math.max(0, Math.min(seconds, el.duration || seconds));
		setCurrentTime(el.currentTime);
	}, []);

	const setVolume = useCallback((nextVolume: number) => {
		const clamped = Math.max(0, Math.min(1, nextVolume));
		setVolumeState(clamped);
		if (audioRef.current) {
			audioRef.current.volume = clamped;
		}
	}, []);

	const handleTrackEnded = useCallback(() => {
		if (loop && audioRef.current) {
			audioRef.current.currentTime = 0;
			void audioRef.current.play().catch(() => setIsPlaying(false));
			return;
		}
		if (tracks.length > 1) {
			void stepTrack(1);
			return;
		}
		setIsPlaying(false);
		setCurrentTime(0);
	}, [loop, stepTrack, tracks.length]);

	const uploadTrack = useCallback(
		async ({ file, title, artist }: UploadTrackInput): Promise<boolean> => {
			setTrackError(null);
			setTrackNotice(null);

			if (!isAcceptedMp3File(file)) {
				setTrackError("Only .mp3 (audio/mpeg) files are supported.");
				return false;
			}
			if (file.size <= 0 || file.size > MAX_TRACK_SIZE_BYTES) {
				setTrackError("MP3 must be non-empty and 15 MB or smaller.");
				return false;
			}
			if (tracks.length >= MAX_TRACKS_PER_USER) {
				setTrackError(
					`Library full (max ${MAX_TRACKS_PER_USER} tracks). Delete a track first.`,
				);
				return false;
			}

			setUploadingTrack(true);
			try {
				const presignRes = await fetch("/api/tracks/presign", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						filename: file.name,
						title: title?.trim() || undefined,
						artist: artist?.trim() || null,
						contentType: "audio/mpeg",
						sizeBytes: file.size,
					}),
				});
				if (presignRes.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!presignRes.ok) {
					throw new Error(
						await readErrorMessage(
							presignRes,
							"Failed to initialize MP3 upload.",
						),
					);
				}

				const presignData = (await presignRes.json()) as {
					trackId: string;
					uploadUrl: string;
					requiredHeaders?: Record<string, string>;
				};

				const uploadRes = await fetch(presignData.uploadUrl, {
					method: "PUT",
					headers: presignData.requiredHeaders ?? {
						"Content-Type": "audio/mpeg",
					},
					body: file,
				});
				if (uploadRes.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!uploadRes.ok) {
					throw new Error(
						await readErrorMessage(uploadRes, "Failed to upload MP3 bytes."),
					);
				}

				// Always call /complete so R2/Neon uploads are validated & finalized.
				const completeRes = await fetch(
					`/api/tracks/${presignData.trackId}/complete`,
					{ method: "POST" },
				);
				if (completeRes.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!completeRes.ok) {
					throw new Error(
						await readErrorMessage(
							completeRes,
							"Uploaded file failed MP3 validation.",
						),
					);
				}

				const completeData = (await completeRes.json()) as {
					track?: TrackDTO;
				};
				if (completeData.track) {
					setTracks((prev) => [completeData.track as TrackDTO, ...prev]);
					setCurrentTrackId((prev) => prev ?? completeData.track?.id ?? null);
					setTrackNotice(`Added "${completeData.track.title}" to Jukebox.`);
				} else {
					await loadTracks();
					setTrackNotice("Uploaded MP3 to Jukebox.");
				}
				return true;
			} catch (err) {
				setTrackError(
					err instanceof Error ? err.message : "Failed to upload MP3.",
				);
				return false;
			} finally {
				setUploadingTrack(false);
			}
		},
		[loadTracks, onUnauthenticated, tracks.length],
	);

	const deleteTrack = useCallback(
		async (trackId: string): Promise<boolean> => {
			setTrackError(null);
			setTrackNotice(null);
			setBusyTrackId(trackId);
			try {
				const response = await fetch(`/api/tracks/${trackId}`, {
					method: "DELETE",
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to delete track."),
					);
				}
				if (currentTrackId === trackId) {
					stopPlayback();
					if (audioRef.current) {
						audioRef.current.removeAttribute("src");
						audioRef.current.load();
					}
					setDuration(0);
				}
				setTracks((prev) => {
					const next = prev.filter((t) => t.id !== trackId);
					if (currentTrackId === trackId) {
						setCurrentTrackId(next[0]?.id ?? null);
					}
					return next;
				});
				setTrackNotice("Track removed from Jukebox.");
				return true;
			} catch (err) {
				setTrackError(
					err instanceof Error ? err.message : "Failed to delete track.",
				);
				return false;
			} finally {
				setBusyTrackId(null);
			}
		},
		[currentTrackId, onUnauthenticated, stopPlayback],
	);

	const clearTrackMessages = useCallback(() => {
		setTrackError(null);
		setTrackNotice(null);
		setPlaybackError(null);
	}, []);

	return {
		audioRef,
		tracks,
		loadingTracks,
		uploadingTrack,
		busyTrackId,
		trackError,
		trackNotice,
		playbackError,
		currentTrack,
		currentTrackId,
		isPlaying,
		currentTime,
		duration,
		volume,
		loop,
		shuffle,
		setLoop,
		setShuffle,
		setCurrentTime,
		setDuration,
		setIsPlaying,
		setPlaybackError,
		loadTracks,
		playTrack,
		togglePlayPause,
		stopPlayback,
		stepTrack,
		seekTo,
		setVolume,
		handleTrackEnded,
		uploadTrack,
		deleteTrack,
		clearTrackMessages,
	};
}

export type AudioPlayerController = ReturnType<typeof useAudioPlayer>;
