import type { Metadata } from "next";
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
