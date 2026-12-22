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
				`Verification code sent (valid for ${data.expiresInMinutes ?? 10} minutes). In development, check the server console.`,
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
		<section aria-labelledby="auth-heading">
			<h2 id="auth-heading">Sign in with your .edu email</h2>

			{message ? <p>{message}</p> : null}
			{error ? <p role="alert">{error}</p> : null}

			{step === "email" ? (
				<form onSubmit={handleRequestCode}>
					<div>
						<label htmlFor="auth-email">Campus email (.edu)</label>
						<input
							id="auth-email"
							name="email"
							type="email"
							autoComplete="email"
							required
							value={email}
							onChange={(event) => setEmail(event.target.value)}
							placeholder="you@university.edu"
						/>
					</div>
					<button type="submit" disabled={busy}>
						{busy ? "Sending..." : "Send verification code"}
					</button>
				</form>
			) : (
				<form onSubmit={handleVerifyCode}>
					<p>
						Signing in as <strong>{email}</strong>
					</p>
					<div>
						<label htmlFor="auth-code">6-digit code</label>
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
						/>
					</div>
					<button type="submit" disabled={busy}>
						{busy ? "Verifying..." : "Verify and sign in"}
					</button>{" "}
					<button
						type="button"
						disabled={busy}
						onClick={() => {
							setStep("email");
							setCode("");
							setMessage(null);
							setError(null);
						}}
					>
						Change email
					</button>
				</form>
			)}
		</section>
	);
}
