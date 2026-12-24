import { spawn } from "node:child_process";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const APP_HOST = "127.0.0.1";
const APP_PORT = Number(process.env.E2E_PORT ?? "3000");
const MOCK_AI_HOST = "127.0.0.1";
const MOCK_AI_PORT = Number(process.env.E2E_MOCK_AI_PORT ?? "4100");
const ROOT_DIR = process.cwd();
const LOCAL_UPLOAD_DIR = path.join(ROOT_DIR, ".local-uploads", "e2e");
const OTP_FILE_PATH = path.join(ROOT_DIR, ".local-uploads", "e2e-otps.json");
const OTP_LOG_REGEX =
	/\[DuePod Auth - DEV\] Verification code for ([^:\s]+): (\d{6})/;

mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
rmSync(OTP_FILE_PATH, { force: true });

/** @type {Record<string, { code: string; recordedAt: number }>} */
const otpStore = {};

function writeOtpsAtomically() {
	const tmpPath = `${OTP_FILE_PATH}.${process.pid}.${Date.now()}.tmp`;
	writeFileSync(tmpPath, JSON.stringify(otpStore, null, 2), "utf8");
	renameSync(tmpPath, OTP_FILE_PATH);
}

function captureOtpsFromChunk(text) {
	let updated = false;
	for (const line of text.split(/\r?\n/)) {
		const match = OTP_LOG_REGEX.exec(line);
		if (!match) continue;
		const email = match[1]?.trim().toLowerCase();
		const code = match[2];
		if (!email || !code) continue;
		otpStore[email] = { code, recordedAt: Date.now() };
		updated = true;
	}
	if (updated) {
		writeOtpsAtomically();
	}
}

function futureIso(daysAhead) {
	const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
	date.setUTCHours(23, 59, 0, 0);
	return date.toISOString();
}

const mockAiServer = http.createServer((req, res) => {
	if (req.method === "POST" && req.url?.startsWith("/v1/chat/completions")) {
		const chunks = [];
		req.on("data", (chunk) => chunks.push(chunk));
		req.on("end", () => {
			const payload = {
				id: "chatcmpl-e2e-mock",
				object: "chat.completion",
				choices: [
					{
						index: 0,
						message: {
							role: "assistant",
							content: JSON.stringify({
								items: [
									{
										title: "Mock Midterm Exam",
										type: "exam",
										dueAt: futureIso(7),
										weightPct: 30,
									},
									{
										title: "Mock Lab Report 1",
										type: "lab",
										dueAt: futureIso(14),
										weightPct: 15,
									},
								],
							}),
						},
						finish_reason: "stop",
					},
				],
			};

			res.writeHead(200, { "Content-Type": "application/json" });
			res.end(JSON.stringify(payload));
		});
		return;
	}

	res.writeHead(404, { "Content-Type": "application/json" });
	res.end(JSON.stringify({ error: "Not found" }));
});

await new Promise((resolve, reject) => {
	mockAiServer.once("error", reject);
	mockAiServer.listen(MOCK_AI_PORT, MOCK_AI_HOST, () => resolve());
});

console.info(
	`[e2e-server] Mock AI listening at http://${MOCK_AI_HOST}:${MOCK_AI_PORT}/v1`,
);

// Explicitly clear all cloud provider credentials so .env.local can never
// disable local disk storage or send live Resend/R2/Upstash calls during E2E.
const childEnv = {
	...process.env,
	NODE_ENV: "development",
	AUTH_SECRET:
		process.env.AUTH_SECRET?.trim() ||
		"e2e-only-auth-secret-do-not-use-in-production",
	LOCAL_UPLOAD_DIR,
	AI_BASE_URL: `http://${MOCK_AI_HOST}:${MOCK_AI_PORT}/v1`,
	AI_API_KEY: "e2e-mock-key",
	AI_MODEL: "e2e-mock-model",
	R2_ACCOUNT_ID: "",
	R2_ACCESS_KEY_ID: "",
	R2_SECRET_ACCESS_KEY: "",
	R2_BUCKET_NAME: "",
	R2_ENDPOINT: "",
	RESEND_API_KEY: "",
	RESEND_FROM_EMAIL: "",
	UPSTASH_REDIS_REST_URL: "",
	UPSTASH_REDIS_REST_TOKEN: "",
};

const nextBin = path.join(
	ROOT_DIR,
	"node_modules",
	"next",
	"dist",
	"bin",
	"next",
);
const nextProc = spawn(
	process.execPath,
	[nextBin, "dev", "--hostname", APP_HOST, "--port", String(APP_PORT)],
	{
		cwd: ROOT_DIR,
		env: childEnv,
		stdio: ["ignore", "pipe", "pipe"],
	},
);

let stdoutRemainder = "";
nextProc.stdout.setEncoding("utf8");
nextProc.stdout.on("data", (chunk) => {
	process.stdout.write(chunk);
	const combined = stdoutRemainder + chunk;
	const lastNewline = combined.lastIndexOf("\n");
	if (lastNewline === -1) {
		stdoutRemainder = combined;
		return;
	}
	captureOtpsFromChunk(combined.slice(0, lastNewline));
	stdoutRemainder = combined.slice(lastNewline + 1);
});

nextProc.stderr.setEncoding("utf8");
nextProc.stderr.on("data", (chunk) => {
	process.stderr.write(chunk);
	captureOtpsFromChunk(chunk);
});

let shuttingDown = false;
function shutdown(signal) {
	if (shuttingDown) return;
	shuttingDown = true;
	mockAiServer.close();
	if (nextProc.exitCode === null) {
		nextProc.kill(signal);
	}
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("exit", () => shutdown("SIGTERM"));

nextProc.on("exit", (code, signal) => {
	mockAiServer.close();
	if (shuttingDown) {
		process.exit(0);
	}
	process.exit(code ?? (signal ? 1 : 0));
});
