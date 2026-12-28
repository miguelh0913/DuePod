import { after, type NextRequest } from "next/server";
import { serializeDeadlinesToIcs } from "@/lib/calendar/ics";
import {
	hashFeedToken,
	lookupActiveCalendarFeedByHash,
	parseFeedTokenParam,
	touchCalendarFeedLastAccessed,
} from "@/lib/calendar/repository";
import { listDeadlinesForExport } from "@/lib/deadlines/repository";
import { internalErrorResponse, jsonNoStore } from "@/lib/http/responses";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";

interface FeedTokenContext {
	params: Promise<{ token: string }>;
}

export async function GET(request: NextRequest, context: FeedTokenContext) {
	const ip = getClientIp(request.headers);
	const ipLimit = await enforceRateLimit("calendarFeedIp", ip);
	if (ipLimit) {
		return ipLimit;
	}

	const rawParams = await context.params;
	const token = parseFeedTokenParam(rawParams.token ?? "");
	if (!token) {
		return jsonNoStore({ error: "Calendar feed not found." }, { status: 404 });
	}

	const tokenHash = hashFeedToken(token);
	const tokenLimit = await enforceRateLimit("calendarFeedToken", tokenHash);
	if (tokenLimit) {
		return tokenLimit;
	}

	try {
		const feed = await lookupActiveCalendarFeedByHash(tokenHash);
		if (!feed) {
			return jsonNoStore(
				{ error: "Calendar feed not found." },
				{ status: 404 },
			);
		}

		const items = await listDeadlinesForExport(feed.userId, {
			status: feed.statusFilter,
		});
		const icsBody = serializeDeadlinesToIcs(items, {
			refreshIntervalHours: 1,
		});

		after(async () => {
			try {
				await touchCalendarFeedLastAccessed(feed.id);
			} catch (err) {
				const name = err instanceof Error ? err.name : "Error";
				console.error(`[calendar-feed] touch failed error=${name}`);
			}
		});

		return new Response(icsBody, {
			status: 200,
			headers: {
				"Content-Type": "text/calendar; charset=utf-8",
				"Cache-Control": "private, max-age=300",
				"X-Content-Type-Options": "nosniff",
				"X-Robots-Tag": "noindex, nofollow",
			},
		});
	} catch (error) {
		return internalErrorResponse("GET /api/calendar/feed/[token]", error, {
			noStore: true,
		});
	}
}
