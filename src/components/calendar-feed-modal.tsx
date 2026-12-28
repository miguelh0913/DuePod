"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DuePodLogoIcon } from "./retro-icons";

interface FeedMeta {
	active: boolean;
	createdAt: string | null;
	lastAccessedAt: string | null;
	statusFilter: "upcoming" | "survived";
}

interface GeneratedFeed {
	feedUrl: string;
	webcalUrl: string;
	createdAt: string;
	statusFilter: "upcoming" | "survived";
}

interface CalendarFeedModalProps {
	open: boolean;
	onClose: () => void;
	onUnauthenticated?: () => void;
}

export function CalendarFeedModal({
	open,
	onClose,
	onUnauthenticated,
}: CalendarFeedModalProps) {
	const dialogRef = useRef<HTMLDivElement | null>(null);
	const closeButtonRef = useRef<HTMLButtonElement | null>(null);
	const onCloseRef = useRef(onClose);
	const onUnauthRef = useRef(onUnauthenticated);
	useEffect(() => {
		onCloseRef.current = onClose;
		onUnauthRef.current = onUnauthenticated;
	}, [onClose, onUnauthenticated]);

	const [meta, setMeta] = useState<FeedMeta | null>(null);
	const [generated, setGenerated] = useState<GeneratedFeed | null>(null);
	const [loading, setLoading] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [copied, setCopied] = useState<"https" | "webcal" | null>(null);
	const metaReqSeqRef = useRef(0);

	const loadMeta = useCallback(async () => {
		const seq = ++metaReqSeqRef.current;
		setLoading(true);
		setError(null);
		try {
			const res = await fetch("/api/calendar/feed/meta", { cache: "no-store" });
			if (seq !== metaReqSeqRef.current) return;
			if (res.status === 401) {
				onUnauthRef.current?.();
				return;
			}
			const data = (await res.json()) as FeedMeta & { error?: string };
			if (seq !== metaReqSeqRef.current) return;
			if (!res.ok) {
				throw new Error(data.error ?? "Failed to load calendar feed status.");
			}
			setMeta(data);
		} catch (err) {
			if (seq !== metaReqSeqRef.current) return;
			setError(
				err instanceof Error
					? err.message
					: "Failed to load calendar feed status.",
			);
		} finally {
			if (seq === metaReqSeqRef.current) {
				setLoading(false);
			}
		}
	}, []);

	useEffect(() => {
		if (!open) return;
		setGenerated(null);
		setCopied(null);
		void loadMeta();
	}, [open, loadMeta]);

	useEffect(() => {
		if (!open) return;
		const previousFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		closeButtonRef.current?.focus();

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key !== "Tab" || !dialogRef.current) return;
			const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
				'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
			);
			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			if (!first || !last) return;
			if (!dialogRef.current.contains(document.activeElement)) {
				event.preventDefault();
				(event.shiftKey ? last : first).focus();
			} else if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			document.body.style.overflow = previousOverflow;
			if (previousFocus?.isConnected) {
				previousFocus.focus();
			}
		};
	}, [open]);

	async function handleGenerate() {
		metaReqSeqRef.current += 1;
		setLoading(false);
		setBusy(true);
		setError(null);
		setCopied(null);
		try {
			const res = await fetch("/api/calendar/feed", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ statusFilter: "upcoming" }),
			});
			if (res.status === 401) {
				onUnauthRef.current?.();
				return;
			}
			const data = (await res.json()) as GeneratedFeed & { error?: string };
			if (!res.ok) {
				throw new Error(data.error ?? "Failed to generate feed link.");
			}
			setGenerated(data);
			setMeta({
				active: true,
				createdAt: data.createdAt,
				lastAccessedAt: null,
				statusFilter: data.statusFilter,
			});
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to generate feed link.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function handleRevoke() {
		metaReqSeqRef.current += 1;
		setLoading(false);
		setBusy(true);
		setError(null);
		setCopied(null);
		try {
			const res = await fetch("/api/calendar/feed", { method: "DELETE" });
			if (res.status === 401) {
				onUnauthRef.current?.();
				return;
			}
			if (!res.ok) {
				throw new Error("Failed to revoke calendar feed.");
			}
			setGenerated(null);
			setMeta({
				active: false,
				createdAt: null,
				lastAccessedAt: null,
				statusFilter: "upcoming",
			});
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to revoke calendar feed.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function handleCopy(url: string, kind: "https" | "webcal") {
		try {
			await navigator.clipboard.writeText(url);
			setCopied(kind);
		} catch {
			setError("Could not copy automatically. Select and copy the link.");
		}
	}

	if (!open) return null;

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
			<div
				aria-hidden="true"
				onClick={onClose}
				className="fixed inset-0 touch-none bg-black/45 backdrop-blur-[2px]"
			/>
			<div
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby="calendar-feed-title"
				className="win-window relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden"
			>
				<div className="win-titlebar flex shrink-0 items-center justify-between gap-2 px-2.5 py-1.5">
					<div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-bold">
						<DuePodLogoIcon className="h-3.5 w-3.5 shrink-0" />
						<span id="calendar-feed-title" className="truncate">
							Calendar Export &amp; Live Feed
						</span>
					</div>
					<button
						ref={closeButtonRef}
						type="button"
						onClick={onClose}
						aria-label="Close calendar dialog"
						className="win-caption-btn win-caption-close duepod-focus flex h-6 w-6 items-center justify-center font-mono text-[11px] font-bold"
					>
						×
					</button>
				</div>

				<div className="flex-1 space-y-3 overflow-y-auto p-3 font-mono text-xs">
					{error ? (
						<p
							role="alert"
							className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--dp-danger)]"
						>
							{error}
						</p>
					) : null}

					<section className="win-raised p-2.5 space-y-2">
						<h2 className="myspace-banner pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent)]">
							★ One-Time Download
						</h2>
						<p className="text-[10px] text-[var(--dp-muted)]">
							Download a static .ics snapshot of your upcoming deadlines.
						</p>
						<a
							href="/api/calendar/export.ics"
							download="duepod-deadlines.ics"
							className="win-btn duepod-focus inline-flex items-center px-2.5 py-1 text-[10px] font-bold uppercase"
						>
							Download .ics
						</a>
					</section>

					<section className="win-raised p-2.5 space-y-2">
						<h2 className="myspace-banner pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent)]">
							★ Live Subscription Feed
						</h2>
						<p className="text-[10px] text-[var(--dp-muted)]">
							Private read-only link for Google or Apple Calendar. Only the hash
							is stored—copy the URL immediately after generating.
						</p>

						{loading ? (
							<p className="text-[10px] text-[var(--dp-muted)]">
								Checking feed status...
							</p>
						) : meta?.active ? (
							<div className="space-y-1 text-[10px] text-[var(--dp-ink)]">
								<p>
									Status:{" "}
									<strong className="text-[var(--dp-ok)]">Active</strong>
									{meta.lastAccessedAt
										? ` · Last synced ${new Date(meta.lastAccessedAt).toLocaleString()}`
										: " · Not synced yet"}
								</p>
							</div>
						) : (
							<p className="text-[10px] text-[var(--dp-muted)]">
								No active subscription link yet.
							</p>
						)}

						{generated ? (
							<div className="win-sunken space-y-2 p-2">
								<p className="text-[10px] font-bold text-[var(--dp-warn)]">
									Shown once—save this URL now:
								</p>
								<div className="flex items-center gap-1.5">
									<input
										type="text"
										readOnly
										aria-label="HTTPS calendar feed URL"
										value={generated.feedUrl}
										onFocus={(event) => event.currentTarget.select()}
										className="duepod-input min-w-0 flex-1 px-2 py-1 text-[10px]"
									/>
									<button
										type="button"
										onClick={() => void handleCopy(generated.feedUrl, "https")}
										className="win-btn duepod-focus shrink-0 px-2 py-1 text-[10px] font-bold uppercase"
									>
										{copied === "https" ? "Copied" : "Copy"}
									</button>
								</div>
								<div className="flex flex-wrap items-center gap-1.5">
									<a
										href={generated.webcalUrl}
										className="win-btn-accent duepod-focus inline-flex items-center px-2 py-1 text-[10px] font-bold uppercase"
									>
										Open in Apple Calendar
									</a>
									<button
										type="button"
										onClick={() =>
											void handleCopy(generated.webcalUrl, "webcal")
										}
										className="win-btn duepod-focus px-2 py-1 text-[10px] font-bold uppercase"
									>
										{copied === "webcal" ? "Copied webcal" : "Copy webcal://"}
									</button>
								</div>
							</div>
						) : null}

						<div className="flex flex-wrap items-center gap-1.5">
							<button
								type="button"
								disabled={busy}
								onClick={() => void handleGenerate()}
								className="win-btn-accent duepod-focus px-2.5 py-1 text-[10px] font-bold uppercase disabled:opacity-50"
							>
								{meta?.active ? "Rotate Link" : "Generate Link"}
							</button>
							{meta?.active ? (
								<button
									type="button"
									disabled={busy}
									onClick={() => void handleRevoke()}
									className="win-btn-danger duepod-focus px-2.5 py-1 text-[10px] font-bold uppercase disabled:opacity-50"
								>
									Revoke
								</button>
							) : null}
						</div>
					</section>
				</div>

				<div className="flex shrink-0 items-center justify-end border-t border-[var(--dp-chassis-edge)] bg-[var(--dp-glass-strong)] px-3 py-1.5">
					<button
						type="button"
						onClick={onClose}
						className="win-btn duepod-focus px-2.5 py-1 font-mono text-[10px] font-bold uppercase"
					>
						Done
					</button>
				</div>
			</div>
		</div>
	);
}
