"use client";

import { useCallback, useEffect, useState } from "react";
import type { AuthUserDTO } from "@/lib/auth/validation";
import { AuthPanel } from "./auth-panel";
import { DeadlineTracker } from "./deadline-tracker";

export function AppShell() {
	const [user, setUser] = useState<AuthUserDTO | null>(null);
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

	async function handleSignOut() {
		setSigningOut(true);
		setAuthError(null);
		try {
			const response = await fetch("/api/auth/logout", { method: "POST" });
			if (!response.ok) {
				throw new Error("Failed to sign out.");
			}
			setUser(null);
		} catch (err) {
			setAuthError(err instanceof Error ? err.message : "Failed to sign out.");
		} finally {
			setSigningOut(false);
		}
	}

	if (checkingSession) {
		return <p>Checking session...</p>;
	}

	if (!user) {
		return (
			<>
				{authError ? <p role="alert">{authError}</p> : null}
				<AuthPanel
					onAuthenticated={(authenticatedUser) => {
						setAuthError(null);
						setUser(authenticatedUser);
					}}
				/>
			</>
		);
	}

	return (
		<div>
			<header>
				<p>
					Signed in as <strong>{user.username}</strong> ({user.email}){" "}
					<button
						type="button"
						disabled={signingOut}
						onClick={() => void handleSignOut()}
					>
						{signingOut ? "Signing out..." : "Sign out"}
					</button>
				</p>
				{authError ? <p role="alert">{authError}</p> : null}
			</header>
			<DeadlineTracker onUnauthenticated={() => setUser(null)} />
		</div>
	);
}
