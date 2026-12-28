"use client";

import { useId } from "react";

interface IconProps {
	className?: string;
}

export function DuePodLogoIcon({ className = "h-4 w-4" }: IconProps) {
	const uid = useId();
	const bodyId = `${uid}-body`;
	const screenId = `${uid}-screen`;
	return (
		<svg viewBox="0 0 16 16" aria-hidden="true" className={className}>
			<defs>
				<linearGradient id={bodyId} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#f8fcff" />
					<stop offset="100%" stopColor="#b8d9f2" />
				</linearGradient>
				<linearGradient id={screenId} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#7dd3fc" />
					<stop offset="100%" stopColor="#0284c7" />
				</linearGradient>
			</defs>
			<rect
				x="3"
				y="1"
				width="10"
				height="14"
				rx="2.2"
				fill={`url(#${bodyId})`}
				stroke="#0b3b5c"
				strokeWidth="1"
			/>
			<rect
				x="4.5"
				y="2.5"
				width="7"
				height="5"
				rx="1"
				fill={`url(#${screenId})`}
				stroke="#075985"
				strokeWidth="0.6"
			/>
			<circle
				cx="8"
				cy="11.2"
				r="2.7"
				fill="#e0f2fe"
				stroke="#3877a3"
				strokeWidth="0.6"
			/>
			<circle cx="8" cy="11.2" r="1" fill="#0284c7" />
		</svg>
	);
}

/** Retro CD/disc icon for MP3 player & Jukebox */
export function DiscIcon({ className = "h-4 w-4" }: IconProps) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={className}
			shapeRendering="crispEdges"
		>
			<circle cx="8" cy="8" r="6.5" fill="#c084fc" stroke="#000" />
			<path d="M8 1.5 A6.5 6.5 0 0 1 14.5 8 L8 8 Z" fill="#ff2e88" />
			<path d="M8 14.5 A6.5 6.5 0 0 1 1.5 8 L8 8 Z" fill="#38bdf8" />
			<circle cx="8" cy="8" r="2.2" fill="#111" stroke="#000" />
		</svg>
	);
}

/** Classic folder icon for courses */
export function FolderIcon({ className = "h-4 w-4" }: IconProps) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={className}
			shapeRendering="crispEdges"
		>
			<path
				d="M1 3 H6 L7.5 5 H15 V13 H1 Z"
				fill="#facc15"
				stroke="#000"
				strokeWidth="1"
			/>
			<rect x="2" y="6" width="12" height="6" fill="#fde047" />
		</svg>
	);
}

/** Classic document icon for Syllabus PDF */
export function PdfDocIcon({ className = "h-4 w-4" }: IconProps) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={className}
			shapeRendering="crispEdges"
		>
			<path d="M3 1 H10 L13 4 V15 H3 Z" fill="#f8fafc" stroke="#000" />
			<rect x="3" y="6" width="10" height="4" fill="#ef4444" />
			<rect x="5" y="12" width="6" height="1" fill="#334155" />
		</svg>
	);
}

/** Classic trophy icon for Hall of Fame */
export function TrophyIcon({ className = "h-4 w-4" }: IconProps) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={className}
			shapeRendering="crispEdges"
		>
			<rect x="4" y="2" width="8" height="6" fill="#fbbf24" stroke="#000" />
			<rect x="2" y="3" width="2" height="3" fill="#f59e0b" stroke="#000" />
			<rect x="12" y="3" width="2" height="3" fill="#f59e0b" stroke="#000" />
			<rect x="7" y="8" width="2" height="3" fill="#f59e0b" stroke="#000" />
			<rect x="5" y="11" width="6" height="3" fill="#d97706" stroke="#000" />
		</svg>
	);
}

/** Warning skull/alert icon for Wall of Shame */
export function AlertIcon({ className = "h-4 w-4" }: IconProps) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={className}
			shapeRendering="crispEdges"
		>
			<path d="M8 1 L15 14 H1 Z" fill="#ff2e88" stroke="#000" />
			<rect x="7" y="5" width="2" height="5" fill="#fff" />
			<rect x="7" y="11" width="2" height="2" fill="#fff" />
		</svg>
	);
}

/** Classic floppy save/export icon */
export function FloppyIcon({ className = "h-4 w-4" }: IconProps) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={className}
			shapeRendering="crispEdges"
		>
			<rect x="2" y="2" width="12" height="12" fill="#3b82f6" stroke="#000" />
			<rect x="5" y="2" width="6" height="4" fill="#e2e8f0" stroke="#000" />
			<rect x="4" y="9" width="8" height="5" fill="#f8fafc" stroke="#000" />
			<rect x="8" y="3" width="2" height="2" fill="#1e293b" />
		</svg>
	);
}
