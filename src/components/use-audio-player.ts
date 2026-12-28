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

export type UploadStage = "idle" | "presigning" | "uploading" | "verifying";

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
	return file.name.toLowerCase().endsWith(".mp3");
}

export function useAudioPlayer({ onUnauthenticated }: UseAudioPlayerOptions) {
	const audioRef = useRef<HTMLAudioElement | null>(null);

	const [tracks, setTracks] = useState<TrackDTO[]>([]);
	const [trackDurations, setTrackDurations] = useState<Record<string, number>>(
		{},
	);
	const [loadingTracks, setLoadingTracks] = useState(true);
	const [uploadingTrack, setUploadingTrack] = useState(false);
	const [uploadStage, setUploadStage] = useState<UploadStage>("idle");
	const [busyTrackId, setBusyTrackId] = useState<string | null>(null);
	const [trackError, setTrackError] = useState<string | null>(null);
	const [trackNotice, setTrackNotice] = useState<string | null>(null);

	const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
	const [isPlaying, setIsPlaying] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDurationState] = useState(0);
	const [volume, setVolumeState] = useState(0.75);
	const [loop, setLoop] = useState(false);
	const [shuffle, setShuffle] = useState(false);
	const [playbackError, setPlaybackError] = useState<string | null>(null);

	const currentTrack = useMemo(() => {
		if (!currentTrackId) return null;
		return tracks.find((t) => t.id === currentTrackId) ?? null;
	}, [currentTrackId, tracks]);

	const setDuration = useCallback(
		(seconds: number) => {
			const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
			setDurationState(safe);
			if (currentTrackId && safe > 0) {
				setTrackDurations((prev) =>
					prev[currentTrackId] === safe
						? prev
						: { ...prev, [currentTrackId]: safe },
				);
			}
		},
		[currentTrackId],
	);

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

	const moveTrackOrder = useCallback((trackId: string, direction: -1 | 1) => {
		setTracks((prev) => {
			const index = prev.findIndex((t) => t.id === trackId);
			const target = index + direction;
			if (index === -1 || target < 0 || target >= prev.length) {
				return prev;
			}
			const copy = [...prev];
			const item = copy[index];
			const swap = copy[target];
			if (!item || !swap) return prev;
			copy[index] = swap;
			copy[target] = item;
			return copy;
		});
	}, []);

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

	// Wire lock-screen & headphone controls on mobile/desktop PWAs via MediaSession API.
	useEffect(() => {
		if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
			return;
		}
		const session = navigator.mediaSession;
		if (!currentTrack) {
			session.metadata = null;
			session.playbackState = "none";
			return;
		}
		if (typeof MediaMetadata !== "undefined") {
			session.metadata = new MediaMetadata({
				title: currentTrack.title,
				artist: currentTrack.artist ?? "DuePod Jukebox",
				album: "DuePod",
				artwork: [
					{ src: "/icon-192.png", sizes: "192x192", type: "image/png" },
					{ src: "/icon-512.png", sizes: "512x512", type: "image/png" },
				],
			});
		}
		session.playbackState = isPlaying ? "playing" : "paused";
	}, [currentTrack, isPlaying]);

	const mediaActionRefs = useRef({
		playTrack,
		stepTrack,
		stopPlayback,
		seekTo,
		currentTrackId,
		tracks,
	});
	useEffect(() => {
		mediaActionRefs.current = {
			playTrack,
			stepTrack,
			stopPlayback,
			seekTo,
			currentTrackId,
			tracks,
		};
	}, [currentTrackId, playTrack, seekTo, stepTrack, stopPlayback, tracks]);

	// Wire lock-screen & headphone controls once using refs so OS controls don't churn on play/pause.
	useEffect(() => {
		if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
			return;
		}
		const session = navigator.mediaSession;
		const safeSetHandler = (
			action: MediaSessionAction,
			handler: MediaSessionActionHandler | null,
		) => {
			try {
				session.setActionHandler(action, handler);
			} catch {
				// Ignore unsupported actions in older browsers.
			}
		};

		safeSetHandler("play", () => {
			const el = audioRef.current;
			const {
				currentTrackId: activeId,
				tracks: list,
				playTrack: play,
			} = mediaActionRefs.current;
			if (!el?.paused || list.length === 0) {
				return;
			}
			const targetId = activeId ?? list[0]?.id;
			if (targetId) {
				void play(targetId);
			}
		});
		safeSetHandler("pause", () => {
			const el = audioRef.current;
			if (el && !el.paused) {
				el.pause();
				setIsPlaying(false);
			}
		});
		safeSetHandler("stop", () => {
			mediaActionRefs.current.stopPlayback();
		});
		safeSetHandler("previoustrack", () => {
			void mediaActionRefs.current.stepTrack(-1);
		});
		safeSetHandler("nexttrack", () => {
			void mediaActionRefs.current.stepTrack(1);
		});
		safeSetHandler("seekto", (details) => {
			if (typeof details.seekTime === "number") {
				mediaActionRefs.current.seekTo(details.seekTime);
			}
		});

		return () => {
			safeSetHandler("play", null);
			safeSetHandler("pause", null);
			safeSetHandler("stop", null);
			safeSetHandler("previoustrack", null);
			safeSetHandler("nexttrack", null);
			safeSetHandler("seekto", null);
		};
	}, []);

	useEffect(() => {
		if (
			typeof navigator === "undefined" ||
			!("mediaSession" in navigator) ||
			typeof navigator.mediaSession.setPositionState !== "function"
		) {
			return;
		}
		if (!currentTrack || !Number.isFinite(duration) || duration <= 0) {
			return;
		}
		try {
			navigator.mediaSession.setPositionState({
				duration,
				playbackRate: 1,
				position: Math.max(0, Math.min(currentTime, duration)),
			});
		} catch {
			// Ignore transient position state errors while loading metadata.
		}
	}, [currentTime, currentTrack, duration]);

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
			setUploadStage("presigning");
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

				setUploadStage("uploading");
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

				setUploadStage("verifying");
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
					const created = completeData.track;
					setTracks((prev) => [created, ...prev]);
					setCurrentTrackId((prev) => prev ?? created.id);
					setTrackNotice(`Added "${created.title}" to Jukebox.`);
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
				setUploadStage("idle");
			}
		},
		[loadTracks, onUnauthenticated, tracks.length],
	);

	const updateTrackMetadata = useCallback(
		async (
			trackId: string,
			updates: { title: string; artist: string | null },
		): Promise<boolean> => {
			setTrackError(null);
			setTrackNotice(null);
			setBusyTrackId(trackId);
			try {
				const response = await fetch(`/api/tracks/${trackId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(updates),
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				const data = (await response.json()) as {
					track?: TrackDTO;
					error?: string;
				};
				if (!response.ok || !data.track) {
					throw new Error(data.error ?? "Failed to update track.");
				}
				const updated = data.track;
				setTracks((prev) =>
					prev.map((item) => (item.id === updated.id ? updated : item)),
				);
				setTrackNotice(`Updated "${updated.title}".`);
				return true;
			} catch (err) {
				setTrackError(
					err instanceof Error ? err.message : "Failed to update track.",
				);
				return false;
			} finally {
				setBusyTrackId(null);
			}
		},
		[onUnauthenticated],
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
					setDurationState(0);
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
		trackDurations,
		loadingTracks,
		uploadingTrack,
		uploadStage,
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
		moveTrackOrder,
		seekTo,
		setVolume,
		handleTrackEnded,
		uploadTrack,
		updateTrackMetadata,
		deleteTrack,
		clearTrackMessages,
	};
}

export type AudioPlayerController = ReturnType<typeof useAudioPlayer>;
