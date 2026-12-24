"use client";

import { type FormEvent, useState } from "react";
import type { AuthUserDTO } from "@/lib/auth/validation";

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
				`Code sent (valid ${data.expiresInMinutes ?? 10}m). In dev, check the server console.`,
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
			className="duepod-chassis w-full max-w-sm rounded-[2rem] border-2 p-5"
		>
			<div className="mb-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-[var(--dp-muted)]">
				<span className="font-bold text-[var(--dp-accent)]">
					DuePod {"//"} v1.0
				</span>
				<span>LOCKED</span>
			</div>

			<div className="duepod-lcd rounded-xl border-2 p-4">
				<div className="relative z-20 space-y-4">
					<div className="border-b border-[var(--dp-chassis-edge)] pb-3">
						<h1 className="font-mono text-xl font-extrabold tracking-tight text-[var(--dp-ink)]">
							Due<span className="text-[var(--dp-accent)]">Pod</span>
						</h1>
						<h2
							id="auth-heading"
							className="mt-1 font-mono text-xs uppercase tracking-wider text-[var(--dp-muted)]"
						>
							Sign in with your .edu email
						</h2>
					</div>

					{message ? (
						<output className="block rounded border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-ok)]">
							{message}
						</output>
					) : null}
					{error ? (
						<p
							role="alert"
							className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)]"
						>
							{error}
						</p>
					) : null}

					{step === "email" ? (
						<form onSubmit={handleRequestCode} className="space-y-3">
							<div className="space-y-1.5">
								<label
									htmlFor="auth-email"
									className="block font-mono text-[11px] uppercase tracking-wider text-[var(--dp-muted)]"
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
									className="duepod-input w-full rounded-md px-3 py-2 font-mono text-sm placeholder:text-[var(--dp-muted)]/60"
								/>
							</div>
							<button
								type="submit"
								disabled={busy}
								className="duepod-btn-primary duepod-focus w-full rounded-md px-3 py-2.5 font-mono text-xs font-bold uppercase tracking-wider transition disabled:opacity-50"
							>
								{busy ? "Sending..." : "Send verification code"}
							</button>
						</form>
					) : (
						<form onSubmit={handleVerifyCode} className="space-y-3">
							<p className="font-mono text-xs text-[var(--dp-muted)]">
								UNLOCKING{" "}
								<strong className="text-[var(--dp-ink)] break-all">
									{email}
								</strong>
							</p>
							<div className="space-y-1.5">
								<label
									htmlFor="auth-code"
									className="block font-mono text-[11px] uppercase tracking-wider text-[var(--dp-muted)]"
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
									className="duepod-input w-full rounded-md px-3 py-2 text-center font-mono text-lg font-bold tracking-[0.4em]"
								/>
							</div>
							<div className="flex flex-col gap-2">
								<button
									type="submit"
									disabled={busy}
									className="duepod-btn-primary duepod-focus w-full rounded-md px-3 py-2.5 font-mono text-xs font-bold uppercase tracking-wider transition disabled:opacity-50"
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
									className="duepod-btn-ghost duepod-focus w-full rounded-md px-3 py-2 font-mono text-[11px] uppercase tracking-wider transition disabled:opacity-50"
								>
									Change email
								</button>
							</div>
						</form>
					)}
				</div>
			</div>

			<div aria-hidden="true" className="mt-5 flex items-center justify-center">
				<div className="duepod-wheel flex h-24 w-24 items-center justify-center rounded-full border-2 opacity-75">
					<div className="duepod-wheel-center h-9 w-9 rounded-full border" />
				</div>
			</div>
		</section>
	);
}
