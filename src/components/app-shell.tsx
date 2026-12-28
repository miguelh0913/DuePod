"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthUserDTO } from "@/lib/auth/validation";
import {
	DEFAULT_THEME_CONFIG,
	resolveThemeConfig,
	type ThemeConfig,
} from "@/lib/theme/presets";
import { AuthPanel } from "./auth-panel";
import { DeadlineTracker } from "./deadline-tracker";
import { DuePodLogoIcon } from "./retro-icons";

export function AppShell() {
	const [user, setUser] = useState<AuthUserDTO | null>(null);
	const [themeConfig, setThemeConfig] =
		useState<ThemeConfig>(DEFAULT_THEME_CONFIG);
	const [savingTheme, setSavingTheme] = useState(false);
	const [themeError, setThemeError] = useState<string | null>(null);
	const themeRequestSeqRef = useRef(0);
	const [savingHandle, setSavingHandle] = useState(false);
	const [handleError, setHandleError] = useState<string | null>(null);
	const [savingMood, setSavingMood] = useState(false);
	const [moodError, setMoodError] = useState<string | null>(null);
	const [checkingSession, setCheckingSession] = useState(true);
	const [signingOut, setSigningOut] = useState(false);
	const [authError, setAuthError] = useState<string | null>(null);

	const checkSession = useCallback(async () => {
		try {
			setAuthError(null);
			const response = await fetch("/api/auth/me", { cache: "no-store" });
			if (response.status === 401) {
				setUser(null);
				return;
			}
			const data = (await response.json()) as {
				user?: AuthUserDTO;
				error?: string;
			};
			if (!response.ok || !data.user) {
				throw new Error(data.error ?? "Failed to check session.");
			}
			setUser(data.user);
			setThemeConfig(resolveThemeConfig(data.user.themeConfig));
		} catch (err) {
			setUser(null);
			setAuthError(
				err instanceof Error ? err.message : "Failed to check session.",
			);
		} finally {
			setCheckingSession(false);
		}
	}, []);

	useEffect(() => {
		void checkSession();
	}, [checkSession]);

	const handleUnauthenticated = useCallback(() => {
		themeRequestSeqRef.current += 1;
		setSavingTheme(false);
		setUser(null);
		setThemeError(null);
		setHandleError(null);
		setMoodError(null);
	}, []);

	const handleSignOut = useCallback(async () => {
		setSigningOut(true);
		setAuthError(null);
		try {
			const response = await fetch("/api/auth/logout", { method: "POST" });
			if (response.status === 401) {
				themeRequestSeqRef.current += 1;
				setSavingTheme(false);
				setUser(null);
				return;
			}
			if (!response.ok) {
				throw new Error("Failed to sign out.");
			}
			themeRequestSeqRef.current += 1;
			setSavingTheme(false);
			setUser(null);
		} catch (err) {
			setAuthError(err instanceof Error ? err.message : "Failed to sign out.");
		} finally {
			setSigningOut(false);
		}
	}, []);

	const handleUsernameChange = useCallback(
		async (nextUsername: string): Promise<boolean> => {
			setHandleError(null);
			setSavingHandle(true);
			try {
				const response = await fetch("/api/profile/handle", {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ username: nextUsername }),
				});
				if (response.status === 401) {
					setUser(null);
					setHandleError(null);
					return false;
				}
				const data = (await response.json()) as {
					username?: string;
					error?: string;
					issues?: Array<{ message?: string }>;
				};
				if (!response.ok || !data.username) {
					const message =
						data.issues?.[0]?.message ??
						data.error ??
						"Failed to update handle.";
					setHandleError(message);
					return false;
				}
				const savedUsername = data.username;
				setUser((current) =>
					current ? { ...current, username: savedUsername } : current,
				);
				return true;
			} catch (err) {
				setHandleError(
					err instanceof Error ? err.message : "Failed to update handle.",
				);
				return false;
			} finally {
				setSavingHandle(false);
			}
		},
		[],
	);

	const handleMoodChange = useCallback(
		async (nextMoodEmoji: string | null): Promise<boolean> => {
			setMoodError(null);
			setSavingMood(true);
			try {
				const response = await fetch("/api/profile/mood", {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ moodEmoji: nextMoodEmoji }),
				});
				if (response.status === 401) {
					setUser(null);
					return false;
				}
				const data = (await response.json()) as {
					moodEmoji?: string | null;
					error?: string;
				};
				if (!response.ok) {
					throw new Error(data.error ?? "Failed to update mood emoji.");
				}
				setUser((current) =>
					current ? { ...current, moodEmoji: data.moodEmoji ?? null } : current,
				);
				return true;
			} catch (err) {
				setMoodError(
					err instanceof Error ? err.message : "Failed to update mood emoji.",
				);
				return false;
			} finally {
				setSavingMood(false);
			}
		},
		[],
	);

	const handleThemeChange = useCallback(
		async (next: ThemeConfig) => {
			const seq = ++themeRequestSeqRef.current;
			const previous = resolveThemeConfig(user?.themeConfig);
			setThemeError(null);
			setThemeConfig(next);
			setSavingTheme(true);
			try {
				const response = await fetch("/api/profile/theme", {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						preset: next.preset,
					}),
				});
				if (seq !== themeRequestSeqRef.current) return;
				if (response.status === 401) {
					setThemeConfig(previous);
					handleUnauthenticated();
					return;
				}
				const data = (await response.json()) as {
					themeConfig?: ThemeConfig;
					error?: string;
				};
				if (seq !== themeRequestSeqRef.current) return;
				if (!response.ok || !data.themeConfig) {
					throw new Error(data.error ?? "Failed to save theme.");
				}
				const saved = resolveThemeConfig(data.themeConfig);
				setThemeConfig(saved);
				setUser((current) =>
					current ? { ...current, themeConfig: saved } : current,
				);
			} catch (err) {
				if (seq !== themeRequestSeqRef.current) return;
				setThemeConfig(previous);
				setThemeError(
					err instanceof Error ? err.message : "Failed to save theme.",
				);
			} finally {
				if (seq === themeRequestSeqRef.current) {
					setSavingTheme(false);
				}
			}
		},
		[user?.themeConfig, handleUnauthenticated],
	);

	return (
		<div
			data-theme={themeConfig.preset}
			className="duepod-surface flex-1 min-h-dvh flex flex-col"
		>
			{checkingSession ? (
				<main className="duepod-safe-auth flex-1 min-h-dvh flex items-center justify-center">
					<div className="win-window w-full max-w-sm">
						<div className="win-titlebar flex items-center gap-2 px-2 py-1 font-mono text-[11px] font-bold">
							<DuePodLogoIcon className="h-3.5 w-3.5" />
							<span>DuePod.exe — Loading</span>
						</div>
						<div className="p-3">
							<div className="duepod-lcd p-5 text-center font-mono">
								<h1 className="relative z-20 text-base font-extrabold tracking-widest uppercase text-[var(--dp-accent)]">
									DuePod v1.1
								</h1>
								<p className="relative z-20 mt-2 text-xs text-[var(--dp-ok)]">
									EXTRACTING semester_survival.rar...
								</p>
								<p className="relative z-20 mt-1 text-[11px] text-[var(--dp-muted)]">
									Checking session...
								</p>
							</div>
						</div>
					</div>
				</main>
			) : !user ? (
				<main className="duepod-safe-auth flex-1 min-h-dvh flex flex-col items-center justify-center">
					{authError ? (
						<p
							role="alert"
							className="mb-3 w-full max-w-md border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)]"
						>
							{authError}
						</p>
					) : null}
					<AuthPanel
						onAuthenticated={(authenticatedUser) => {
							themeRequestSeqRef.current += 1;
							setSavingTheme(false);
							setAuthError(null);
							setThemeError(null);
							setHandleError(null);
							setMoodError(null);
							setUser(authenticatedUser);
							setThemeConfig(resolveThemeConfig(authenticatedUser.themeConfig));
						}}
					/>
				</main>
			) : (
				<DeadlineTracker
					user={user}
					themeConfig={themeConfig}
					savingTheme={savingTheme}
					themeError={themeError}
					savingHandle={savingHandle}
					handleError={handleError}
					onClearHandleError={() => setHandleError(null)}
					savingMood={savingMood}
					moodError={moodError}
					signingOut={signingOut}
					authError={authError}
					onHandleChange={handleUsernameChange}
					onMoodChange={handleMoodChange}
					onThemeChange={handleThemeChange}
					onSignOut={handleSignOut}
					onUnauthenticated={handleUnauthenticated}
				/>
			)}
		</div>
	);
}
