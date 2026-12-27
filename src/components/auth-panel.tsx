"use client";

import { type FormEvent, useState } from "react";
import type { AuthUserDTO } from "@/lib/auth/validation";
import { ArchiveBooksIcon, DiscIcon } from "./retro-icons";

interface AuthPanelProps {
	onAuthenticated: (user: AuthUserDTO) => void;
}

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
	const [step, setStep] = useState<"email" | "verify">("email");
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function handleRequestCode(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setMessage(null);
		setBusy(true);

		try {
			const response = await fetch("/api/auth/request", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email }),
			});
			const data = (await response.json()) as {
				error?: string;
				expiresInMinutes?: number;
			};

			if (!response.ok) {
				throw new Error(data.error ?? "Failed to request verification code.");
			}

			setStep("verify");
			setMessage(
				process.env.NODE_ENV === "production"
					? `Code sent to ${email.trim().toLowerCase()} (valid ${data.expiresInMinutes ?? 10}m). Check your inbox.`
					: `Code sent (valid ${data.expiresInMinutes ?? 10}m). In dev, check the server console.`,
			);
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Failed to request verification code.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function handleVerifyCode(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setBusy(true);

		try {
			const response = await fetch("/api/auth/verify", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email, code }),
			});
			const data = (await response.json()) as {
				user?: AuthUserDTO;
				error?: string;
			};

			if (!response.ok || !data.user) {
				throw new Error(data.error ?? "Invalid or expired verification code.");
			}

			onAuthenticated(data.user);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to verify code.");
		} finally {
			setBusy(false);
		}
	}

	return (
		<section
			aria-labelledby="auth-heading"
			className="win-window w-full max-w-md"
		>
			{/* WinRAR Title Bar */}
			<div className="win-titlebar flex items-center justify-between px-2 py-1">
				<div className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
					<ArchiveBooksIcon className="h-3.5 w-3.5" />
					<span>DuePod v1.1 — [Sign In Required]</span>
				</div>
				<div aria-hidden="true" className="flex items-center gap-1">
					<span className="win-caption-btn flex h-4 w-4 items-center justify-center font-mono text-[9px] font-bold">
						_
					</span>
					<span className="win-caption-btn flex h-4 w-4 items-center justify-center font-mono text-[9px] font-bold">
						□
					</span>
					<span className="win-caption-btn win-caption-close flex h-4 w-5 items-center justify-center font-mono text-[9px] font-bold">
						×
					</span>
				</div>
			</div>

			{/* Decorative menu bar */}
			<div
				aria-hidden="true"
				className="flex gap-3 border-b border-[var(--dp-chassis-edge)] bg-[var(--dp-glass-strong)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--dp-muted)]"
			>
				<span>File</span>
				<span>Auth</span>
				<span>Skins</span>
				<span>Help</span>
			</div>

			<div className="p-3 space-y-3">
				{/* MySpace Welcome Banner */}
				<div className="duepod-lcd p-3">
					<div className="relative z-20 flex items-center gap-3">
						<div className="win-raised flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--dp-panel)]">
							<DiscIcon className="h-8 w-8" />
						</div>
						<div className="min-w-0">
							<h1 className="font-mono text-xl font-extrabold tracking-tight text-[var(--dp-ink)] leading-tight">
								Due<span className="text-[var(--dp-accent)]">Pod</span>{" "}
								<span className="text-[10px] font-normal text-[var(--dp-accent-2)]">
									*.rar
								</span>
							</h1>
							<p className="font-mono text-[10px] text-[var(--dp-muted)]">
								syllabus parser &middot; deadline archive &middot; mp3 jukebox
							</p>
							<div className="mt-1 inline-flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase text-[var(--dp-online)]">
								<span className="duepod-online-dot inline-block h-2 w-2 rounded-full" />
								<span>Campus Auth Online</span>
							</div>
						</div>
					</div>
				</div>

				<div className="win-sunken p-3 space-y-3">
					<h2
						id="auth-heading"
						className="myspace-banner pb-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--dp-accent)]"
					>
						★ Sign in with your .edu email
					</h2>

					{message ? (
						<output className="block border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-2.5 py-2 font-mono text-xs text-[var(--dp-ok)]">
							{message}
						</output>
					) : null}
					{error ? (
						<p
							role="alert"
							className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-2 font-mono text-xs text-[var(--dp-danger)]"
						>
							{error}
						</p>
					) : null}

					{step === "email" ? (
						<form onSubmit={handleRequestCode} className="space-y-3">
							<div className="space-y-1">
								<label
									htmlFor="auth-email"
									className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
								>
									Campus email (.edu)
								</label>
								<input
									id="auth-email"
									name="email"
									type="email"
									autoComplete="email"
									required
									value={email}
									onChange={(event) => setEmail(event.target.value)}
									placeholder="you@university.edu"
									className="duepod-input w-full px-2.5 py-2 font-mono text-sm placeholder:text-[var(--dp-muted)]/60"
								/>
							</div>
							<button
								type="submit"
								disabled={busy}
								className="win-btn-accent duepod-focus w-full px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
							>
								{busy ? "Sending..." : "Send verification code"}
							</button>
						</form>
					) : (
						<form onSubmit={handleVerifyCode} className="space-y-3">
							<p className="font-mono text-xs text-[var(--dp-muted)]">
								UNLOCKING{" "}
								<strong className="break-all text-[var(--dp-ink)]">
									{email}
								</strong>
							</p>
							<div className="space-y-1">
								<label
									htmlFor="auth-code"
									className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
								>
									6-digit code
								</label>
								<input
									id="auth-code"
									name="code"
									type="text"
									inputMode="numeric"
									autoComplete="one-time-code"
									pattern="\d{6}"
									maxLength={6}
									required
									value={code}
									onChange={(event) => setCode(event.target.value)}
									placeholder="000000"
									className="duepod-input w-full px-3 py-2 text-center font-mono text-lg font-bold tracking-[0.4em]"
								/>
							</div>
							<div className="flex flex-col gap-2">
								<button
									type="submit"
									disabled={busy}
									className="win-btn-accent duepod-focus w-full px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
								>
									{busy ? "Verifying..." : "Verify and sign in"}
								</button>
								<button
									type="button"
									disabled={busy}
									onClick={() => {
										setStep("email");
										setCode("");
										setMessage(null);
										setError(null);
									}}
									className="win-btn duepod-focus w-full px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider disabled:opacity-50"
								>
									Change email
								</button>
							</div>
						</form>
					)}
				</div>
			</div>

			{/* WinRAR bottom status bar */}
			<div className="flex items-center justify-between gap-1.5 border-t border-[var(--dp-bevel-hi)] bg-[var(--dp-glass-strong)] px-2.5 py-1 font-mono text-[10px] text-[var(--dp-muted)]">
				<span className="win-status-pane flex-1 px-1.5 py-0.5">
					Ready to unpack semester.
				</span>
				<span className="win-status-pane px-1.5 py-0.5 text-[var(--dp-accent-2)]">
					LOCKED
				</span>
			</div>
		</section>
	);
}
