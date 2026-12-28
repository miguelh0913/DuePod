import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: "DuePod — [semester_survival.rar]",
	description:
		"MySpace x WinRAR inspired syllabus parser, deadline tracker, and personal MP3 study jukebox.",
	applicationName: "DuePod",
	appleWebApp: {
		capable: true,
		title: "DuePod",
		statusBarStyle: "black-translucent",
	},
	icons: {
		icon: [
			{ url: "/icon-192.png", sizes: "192x192", type: "image/png" },
			{ url: "/icon-512.png", sizes: "512x512", type: "image/png" },
		],
		apple: [
			{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
		],
	},
};

export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#1891eb" },
		{ media: "(prefers-color-scheme: dark)", color: "#0b1a2e" },
	],
	width: "device-width",
	initialScale: 1,
	viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
	return (
		<html
			lang="en"
			data-theme="aero-glass"
			className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
		>
			<body className="min-h-full flex flex-col bg-[var(--dp-bg)] text-[var(--dp-ink)]">
				{children}
			</body>
		</html>
	);
}
