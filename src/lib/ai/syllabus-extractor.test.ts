import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractionResultSchema } from "@/lib/syllabi/validation";
import {
	ExtractionTimeoutError,
	ExtractionUpstreamError,
	ExtractionValidationError,
	extractDeadlinesFromSyllabusText,
	validateExtractionPayload,
} from "./syllabus-extractor";

describe("syllabus AI extractor", () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.unstubAllEnvs();
		delete process.env.AI_API_KEY;
		delete process.env.AI_MODEL;
		delete process.env.AI_BASE_URL;
		delete process.env.AI_REASONING_EFFORT;
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		globalThis.fetch = originalFetch;
	});

	it("fails fast in production when AI_API_KEY is missing", async () => {
		vi.stubEnv("NODE_ENV", "production");

		await expect(
			extractDeadlinesFromSyllabusText("Midterm exam on October 15, 2026."),
		).rejects.toThrow(/AI extraction provider is not configured/);
	});

	it("returns Zod-valid deterministic stub drafts in non-production when unset", async () => {
		vi.stubEnv("NODE_ENV", "test");
		const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

		const items = await extractDeadlinesFromSyllabusText(
			"Midterm exam on October 15, 2026.",
		);

		expect(items.length).toBeGreaterThan(0);
		expect(extractionResultSchema.safeParse({ items }).success).toBe(true);
		infoSpy.mockRestore();
	});

	it("rejects malformed or out-of-bounds AI payloads", () => {
		expect(() =>
			validateExtractionPayload({
				items: [
					{
						title: "Invalid Weight",
						type: "exam",
						dueAt: "2026-10-15T23:59:00.000Z",
						weightPct: 250,
					},
				],
			}),
		).toThrow(ExtractionValidationError);
		expect(() => validateExtractionPayload({ wrong: [] })).toThrow(
			ExtractionValidationError,
		);
	});

	it("calls OpenAI-compatible endpoint with timeout and validates JSON response", async () => {
		vi.stubEnv("AI_API_KEY", "test-key");
		vi.stubEnv("AI_MODEL", "gpt-test");
		vi.stubEnv("AI_BASE_URL", "https://example.test/v1");

		const fetchMock = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					choices: [
						{
							message: {
								content: JSON.stringify({
									items: [
										{
											title: "Final Project",
											type: "project",
											dueAt: "2026-12-10T23:59:00.000Z",
											weightPct: 30,
										},
									],
								}),
							},
						},
					],
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			),
		);
		globalThis.fetch = fetchMock;

		const items = await extractDeadlinesFromSyllabusText(
			"Final Project due December 10, 2026 worth 30%.",
		);

		expect(items).toEqual([
			{
				title: "Final Project",
				type: "project",
				dueAt: "2026-12-10T23:59:00.000Z",
				weightPct: 30,
			},
		]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://example.test/v1/chat/completions");
		expect(init.signal).toBeInstanceOf(AbortSignal);
	});

	it("forwards optional AI_REASONING_EFFORT when configured", async () => {
		vi.stubEnv("AI_API_KEY", "test-key");
		vi.stubEnv("AI_MODEL", "gemini-3.5-flash-lite");
		vi.stubEnv("AI_REASONING_EFFORT", "low");

		const fetchMock = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					choices: [{ message: { content: JSON.stringify({ items: [] }) } }],
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			),
		);
		globalThis.fetch = fetchMock;

		await extractDeadlinesFromSyllabusText("Empty syllabus.");
		const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		const body = JSON.parse(String(init.body)) as Record<string, unknown>;
		expect(body.reasoning_effort).toBe("low");
	});

	it("maps timeout, upstream error, and invalid model JSON to sanitized errors", async () => {
		vi.stubEnv("AI_API_KEY", "test-key");

		const timeoutErr = new Error("aborted");
		timeoutErr.name = "TimeoutError";
		globalThis.fetch = vi.fn().mockRejectedValue(timeoutErr);
		await expect(extractDeadlinesFromSyllabusText("syllabus")).rejects.toThrow(
			ExtractionTimeoutError,
		);

		globalThis.fetch = vi
			.fn()
			.mockResolvedValue(
				new Response("secret upstream error", { status: 500 }),
			);
		await expect(extractDeadlinesFromSyllabusText("syllabus")).rejects.toThrow(
			ExtractionUpstreamError,
		);

		globalThis.fetch = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					choices: [{ message: { content: "{not json" } }],
				}),
				{ status: 200 },
			),
		);
		await expect(extractDeadlinesFromSyllabusText("syllabus")).rejects.toThrow(
			ExtractionValidationError,
		);
	});
});
