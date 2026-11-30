import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import multer from "multer";
import * as cheerio from "cheerio";
import { GoogleGenAI, Type, ThinkingLevel, type Part } from "@google/genai";

const PORT = 3000;
const app = express();

app.use(express.json({ limit: "25mb" }));

const uploadDir = path.join(os.tmpdir(), "lumen-uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({
  dest: uploadDir,
  limits: {
    fileSize: 90 * 1024 * 1024, // 90MB max per uploaded video/PDF/photo
    files: 12,
  },
});

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  const delays = [900, 2200];
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("fetch failed");
      if (i < retries && isRetryable) {
        await new Promise((r) => setTimeout(r, delays[i] ?? 1500));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function sendApiError(res: Response, err: unknown) {
  const message =
    err instanceof Error ? err.message : "An unexpected AI service error occurred.";
  const status = message.includes("GEMINI_API_KEY")
    ? 400
    : message.includes("403") || message.includes("PERMISSION_DENIED")
      ? 403
      : message.includes("429") || message.includes("RESOURCE_EXHAUSTED")
        ? 429
        : 500;
  res.status(status).json({ error: message });
}

// ============================================================================
// URL SAFETY & EXTRACTION HELPERS (YouTube Videos & Websites)
// ============================================================================
function validatePublicHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("That link doesn't look like a valid URL. Make sure it starts with https://");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    throw new Error("Private or local network URLs cannot be fetched.");
  }
  return parsed;
}

function extractYouTubeVideoId(urlObj: URL): { videoId: string | null; isPlaylistOnly: boolean } {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, "");
  let videoId: string | null = null;
  let isPlaylistOnly = false;

  if (host === "youtu.be") {
    videoId = urlObj.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com"
  ) {
    if (urlObj.pathname === "/watch") {
      videoId = urlObj.searchParams.get("v");
    } else if (urlObj.pathname.startsWith("/shorts/")) {
      videoId = urlObj.pathname.split("/")[2] ?? null;
    } else if (urlObj.pathname.startsWith("/embed/")) {
      videoId = urlObj.pathname.split("/")[2] ?? null;
    } else if (urlObj.pathname.startsWith("/live/")) {
      videoId = urlObj.pathname.split("/")[2] ?? null;
    } else if (urlObj.pathname.startsWith("/playlist")) {
      isPlaylistOnly = true;
    }
  }
  return { videoId, isPlaylistOnly };
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchTextWithTimeout(url: string, timeoutMs = 12000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} while fetching URL`);
    }
    return await resp.text();
  } finally {
    clearTimeout(timer);
  }
}

interface YouTubeVideoExtracted {
  videoId: string;
  url: string;
  title: string;
  author: string;
  description: string;
  transcript: string;
}

async function fetchYouTubeVideoDetails(videoId: string): Promise<YouTubeVideoExtracted> {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  let title = `YouTube Video (${videoId})`;
  let author = "";
  let description = "";
  let transcript = "";

  try {
    const oembedRes = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
    );
    if (oembedRes.ok) {
      const oembed = (await oembedRes.json()) as { title?: string; author_name?: string };
      if (oembed.title) title = oembed.title;
      if (oembed.author_name) author = oembed.author_name;
    }
  } catch {
    // ignore oembed failure
  }

  try {
    const html = await fetchTextWithTimeout(watchUrl, 12000);
    const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/s);
    if (playerMatch && playerMatch[1]) {
      try {
        const playerData = JSON.parse(playerMatch[1]);
        title = playerData?.videoDetails?.title || title;
        author = playerData?.videoDetails?.author || author;
        description = (playerData?.videoDetails?.shortDescription || "").slice(0, 2200);

        const tracks =
          playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks as
            | Array<{ baseUrl: string; languageCode: string }>
            | undefined;

        if (tracks && tracks.length > 0) {
          const enTrack =
            tracks.find((t) => t.languageCode?.startsWith("en")) || tracks[0];
          if (enTrack?.baseUrl) {
            const captionXml = await fetchTextWithTimeout(enTrack.baseUrl, 9000);
            const $ = cheerio.load(captionXml, { xmlMode: true });
            const chunks: string[] = [];
            $("text").each((_, el) => {
              const t = decodeHtmlEntities($(el).text());
              if (t) chunks.push(t);
            });
            transcript = chunks.join(" ").slice(0, 14000);
          }
        }
      } catch {
        // ignore JSON parse issues
      }
    }
  } catch {
    // fallback handled below via Gemini urlContext/googleSearch
  }

  return { videoId, url: watchUrl, title, author, description, transcript };
}

async function synthesizeYouTubeVideoSource(
  ai: GoogleGenAI,
  videoId: string,
  subjectName: string
): Promise<{
  kind: "youtube";
  title: string;
  url: string;
  extractedNotes: string;
}> {
  const details = await fetchYouTubeVideoDetails(videoId);
  const videoPrompt = `A student added this YouTube video for ${subjectName}:
Title: ${details.title}
Channel: ${details.author}
URL: ${details.url}
Description: ${details.description}
Transcript:
${details.transcript || "(No direct captions extracted — inspect the video URL and search for its content/topic summary.)"}

Extract thorough, intuitive study notes from this video. Capture:
- Core ideas explained in plain English
- Any equations, definitions, reactions, or step-by-step frameworks
- Worked examples or analogies mentioned in the video`;

  const vidResp = await withRetry(() =>
    ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: videoPrompt,
      config: {
        tools: [{ urlContext: {} }, { googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  return {
    kind: "youtube",
    title: details.title,
    url: details.url,
    extractedNotes: vidResp.text?.trim() || details.description || `Study notes for ${details.title}`,
  };
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    const cleaned = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      return fallback;
    }
  }
}

// ============================================================================
// API ROUTES
// ============================================================================

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
});

// 1. INGEST UPLOADED FILES (Photos, Videos, PDFs, Text/Markdown)
app.post(
  "/api/sources/ingest-files",
  upload.array("files", 12),
  async (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const uploadedGeminiFiles: string[] = [];

    try {
      if (!files.length) {
        res.status(400).json({ error: "Please attach at least one file." });
        return;
      }

      const subjectName = String(req.body?.subjectName || "General Studies");
      const ai = getAiClient();
      const results: Array<{
        kind: "notes" | "photo" | "pdf" | "video";
        title: string;
        extractedNotes: string;
      }> = [];

      for (const file of files) {
        const mime = file.mimetype || "application/octet-stream";
        const origName = file.originalname || "uploaded-file";

        if (
          mime.startsWith("text/") ||
          /\.(txt|md|csv|json)$/i.test(origName)
        ) {
          const textContent = fs.readFileSync(file.path, "utf8").slice(0, 35000);
          results.push({
            kind: "notes",
            title: origName.replace(/\.[^.]+$/, ""),
            extractedNotes: textContent,
          });
          continue;
        }

        const isVideo = mime.startsWith("video/");
        const isPdf = mime === "application/pdf";
        const isImage = mime.startsWith("image/");

        if (!isVideo && !isPdf && !isImage) {
          continue;
        }

        let contentPart: Part;

        if (isImage && file.size < 12 * 1024 * 1024) {
          const b64 = fs.readFileSync(file.path).toString("base64");
          contentPart = {
            inlineData: {
              mimeType: mime,
              data: b64,
            },
          };
        } else {
          const uploaded = await withRetry(() =>
            ai.files.upload({
              file: file.path,
              config: { mimeType: mime, displayName: origName },
            })
          );
          if (uploaded.name) {
            uploadedGeminiFiles.push(uploaded.name);
          }

          let activeFile = uploaded;
          let waitTries = 0;
          while (activeFile.state === "PROCESSING" && waitTries < 30) {
            await new Promise((r) => setTimeout(r, 2000));
            activeFile = await ai.files.get({ name: activeFile.name! });
            waitTries++;
          }
          if (activeFile.state === "FAILED") {
            throw new Error(`Gemini could not process ${origName}. Try a shorter or standard MP4/PDF file.`);
          }
          contentPart = {
            fileData: {
              fileUri: activeFile.uri,
              mimeType: activeFile.mimeType || mime,
            },
          };
        }

        const prompt = isVideo
          ? `Watch and listen carefully to this ${subjectName} study video (${origName}). Extract thorough, casual, well-structured study notes covering every spoken explanation, on-screen slide, formula, diagram, and worked example. Include key timestamps if helpful.`
          : isPdf
            ? `Read every page of this ${subjectName} PDF (${origName}). Extract comprehensive, clear study notes preserving all key definitions, formulas, diagrams described in text, and examples.`
            : `Read this photo of student notes or a textbook page (${origName}) for ${subjectName}. Transcribe and organize every handwritten note, formula, label, and diagram into clean, thorough study notes.`;

        const response = await withRetry(() =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: {
              parts: [contentPart, { text: prompt }],
            },
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: "Clean topic title for this file" },
                  extractedNotes: {
                    type: Type.STRING,
                    description: "Detailed bulleted study notes extracted from the file",
                  },
                },
                required: ["title", "extractedNotes"],
              },
            },
          })
        );

        const parsed = parseJsonSafe<{ title?: string; extractedNotes?: string }>(
          response.text,
          {}
        );

        results.push({
          kind: isVideo ? "video" : isPdf ? "pdf" : "photo",
          title: parsed.title || origName.replace(/\.[^.]+$/, ""),
          extractedNotes:
            parsed.extractedNotes || `Analyzed ${origName} for ${subjectName}.`,
        });
      }

      res.json({ sources: results });
    } catch (err) {
      sendApiError(res, err);
    } finally {
      for (const f of files) {
        try {
          if (fs.existsSync(f.path)) fs.unlinkSync(f.path);
        } catch {
          // ignore cleanup error
        }
      }
      if (uploadedGeminiFiles.length > 0 && process.env.GEMINI_API_KEY) {
        const ai = getAiClient();
        for (const name of uploadedGeminiFiles) {
          ai.files.delete({ name }).catch(() => {});
        }
      }
    }
  }
);

// 2. INGEST URL (Single YouTube Video or Website of Notes/Videos)
app.post("/api/sources/ingest-url", async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    const subjectName = String(req.body?.subjectName || "General Studies");
    if (!rawUrl) {
      res.status(400).json({ error: "Please enter a YouTube or website URL." });
      return;
    }

    const urlObj = validatePublicHttpUrl(rawUrl);
    const ai = getAiClient();
    const { videoId, isPlaylistOnly } = extractYouTubeVideoId(urlObj);

    if (isPlaylistOnly) {
      res.status(400).json({
        error: "Playlists aren't used here — paste individual YouTube video links (up to 12 at once) instead!",
      });
      return;
    }

    // Case A: Single YouTube Video
    if (videoId) {
      const source = await synthesizeYouTubeVideoSource(ai, videoId, subjectName);
      res.json({ source });
      return;
    }

    // Case C: Website of Notes or Embedded Videos
    let pageTitle = urlObj.hostname;
    let pageText = "";
    const discoveredVideos: Array<{ title: string; url: string }> = [];

    try {
      const html = await fetchTextWithTimeout(urlObj.toString(), 12000);
      const $ = cheerio.load(html);
      pageTitle = decodeHtmlEntities($("title").text()) || urlObj.hostname;

      // Find any embedded YouTube / video links on the page
      $("iframe[src], video source[src], a[href*='youtube.com'], a[href*='youtu.be']").each(
        (_, el) => {
          const src = $(el).attr("src") || $(el).attr("href") || "";
          if (
            src &&
            (src.includes("youtube.com") ||
              src.includes("youtu.be") ||
              src.includes("vimeo.com") ||
              /\.(mp4|webm)$/i.test(src))
          ) {
            const fullSrc = src.startsWith("//") ? `https:${src}` : src;
            if (!discoveredVideos.some((v) => v.url === fullSrc) && discoveredVideos.length < 8) {
              discoveredVideos.push({
                title: decodeHtmlEntities($(el).attr("title") || $(el).text()) || "Embedded Study Video",
                url: fullSrc,
              });
            }
          }
        }
      );

      $("script, style, noscript, nav, footer, aside").remove();
      pageText = decodeHtmlEntities($("main, article, body").text()).slice(0, 16000);
    } catch {
      // rely on Gemini urlContext if direct fetch is blocked
    }

    const webPrompt = `A student added this website for ${subjectName}:
URL: ${urlObj.toString()}
Page Title: ${pageTitle}
${discoveredVideos.length ? `Embedded Videos Found:\n${discoveredVideos.map((v) => `- ${v.title}: ${v.url}`).join("\n")}` : ""}

Extracted Page Text:
${pageText || "(Direct fetch restricted — please inspect the URL via urlContext.)"}

Turn the educational content on this webpage (and any referenced videos) into clean, comprehensive, easy-to-review study notes with key concepts, formulas, examples, and definitions.`;

    const webResp = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: webPrompt,
        config: {
          tools: [{ urlContext: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    res.json({
      source: {
        kind: "website",
        title: pageTitle,
        url: urlObj.toString(),
        extractedNotes: webResp.text?.trim() || pageText.slice(0, 4000),
        subItems: discoveredVideos.length ? discoveredVideos : undefined,
      },
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 2B. BATCH INGEST MULTIPLE YOUTUBE VIDEOS (Up to 12 videos at once)
app.post("/api/sources/ingest-youtube-batch", async (req: Request, res: Response) => {
  try {
    const rawUrls = Array.isArray(req.body?.urls) ? (req.body.urls as unknown[]) : [];
    const subjectName = String(req.body?.subjectName || "General Studies");

    const cleanedUrls = rawUrls
      .map((u) => String(u || "").trim())
      .filter(Boolean)
      .slice(0, 12);

    if (!cleanedUrls.length) {
      res.status(400).json({ error: "Please provide at least one YouTube video link." });
      return;
    }

    const videoIds: string[] = [];
    const seen = new Set<string>();
    for (const raw of cleanedUrls) {
      const urlObj = validatePublicHttpUrl(raw);
      const { videoId } = extractYouTubeVideoId(urlObj);
      if (videoId && !seen.has(videoId)) {
        seen.add(videoId);
        videoIds.push(videoId);
      }
    }

    if (!videoIds.length) {
      res.status(400).json({
        error: "No valid YouTube video links found. Use watch links like https://www.youtube.com/watch?v=... or https://youtu.be/...",
      });
      return;
    }

    const ai = getAiClient();
    const sources: Array<{
      kind: "youtube";
      title: string;
      url: string;
      extractedNotes: string;
    }> = [];

    // Process in parallel chunks of 4 for speed without overwhelming rate limits
    const concurrency = 4;
    for (let i = 0; i < videoIds.length; i += concurrency) {
      const chunk = videoIds.slice(i, i + concurrency);
      const chunkResults = await Promise.all(
        chunk.map((vid) =>
          synthesizeYouTubeVideoSource(ai, vid, subjectName).catch(() => null)
        )
      );
      for (const item of chunkResults) {
        if (item) sources.push(item);
      }
    }

    if (!sources.length) {
      throw new Error("Could not extract notes from those YouTube videos. Please try again.");
    }

    res.json({ sources });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 3. COMPILE FULL STUDY SET (Whiteboard + Notes + Flashcards + Quiz + Cloze)
app.post("/api/study/compile", async (req: Request, res: Response) => {
  try {
    const subjectId = String(req.body?.subjectId || "custom");
    const subjectName = String(req.body?.subjectName || "General Studies");
    const topicTitle = String(req.body?.topicTitle || "").trim();
    const sourcesText = String(req.body?.sourcesText || "").trim();

    if (!sourcesText) {
      res.status(400).json({ error: "No notes or source content provided to build a lesson." });
      return;
    }

    const ai = getAiClient();
    const systemInstruction = `You are Lumen, a warm, super helpful, perceptive human teacher tutoring a student in ${subjectName}.
Turn their uploaded notes, photos, PDFs, videos, YouTube summaries, and web pages into an engaging, structured whiteboard lesson and study kit.

TEACHER PERSONA & PEDAGOGY:
- Act like a real, encouraging teacher standing at the board: start with a clear mental model or everyday analogy, build step-by-step from foundations to nuance, and anticipate common misconceptions ("Watch out for...").
- Keep the tone casual, warm, and human—never robotic, never stiff exam-board jargon (no CAIE/GCSE/AO1 codes unless explicitly in the student's notes).
- Make the whiteboard richly visual AND interactive!
  1. Include at least ONE 'diagram' step choosing the best visual layout for the material:
     - 'mindmap': central concept with 3–5 radiating sub-topics/ideas (great for big-picture structure)
     - 'flow': sequential cause-and-effect or process steps
     - 'timeline': chronological events, phases, or historical/process stages
     - 'graph': plotted curvePoints when quantitative relationships or trends are involved
  2. Include a 'formula' or 'worked-example' step whenever there are rules, equations, code patterns, or step-by-step procedures.
  3. Include at least ONE interactive 'question' step on the whiteboard drawn directly from the student's source material so the student can test themselves right on the sheet (with a helpful hint, clear explanation, and sourceRef naming which note/video/site it came from).
- Keep board bullet text crisp and readable; put your fuller warm spoken teacher guidance inside each step's "voice" script!`;

    const prompt = `Subject: ${subjectName}
Topic Hint: ${topicTitle || "Auto-detect the main topic"}

Student's Knowledge Base (Notes, Photos, Videos, YouTube, Websites):
${sourcesText.slice(0, 28000)}

Return ONLY valid JSON matching this schema:
{
  "title": "Clean Topic Title",
  "boardSteps": [
    { "type": "heading", "tag": "Topic Overview", "text": "Handwritten Title", "voice": "Warm welcoming teacher intro" },
    { "type": "bullet", "items": ["Short punchy point 1", "Short punchy point 2"], "voice": "Intuitive teacher walkthrough with analogy" },
    { "type": "diagram", "title": "Visual Concept Map / Process", "kind": "flow" | "mindmap" | "timeline" | "graph", "caption": "How the pieces connect", "nodes": [{"label": "Node 1", "detail": "Short detail"}, {"label": "Node 2", "detail": "Short detail"}, {"label": "Node 3", "detail": "Short detail"}], "voice": "Let's sketch this out visually..." },
    { "type": "formula", "label": "Core Rule or Formula", "equation": "Key formula or rule", "keyNote": "Plain-English translation of what this actually means", "voice": "Spoken intuition for this rule" },
    { "type": "worked-example", "title": "Step-by-Step Example", "given": "What we start with", "steps": ["Step 1", "Step 2"], "answer": "Final takeaway/result", "voice": "Let's work through an example together..." },
    { "type": "question", "prompt": "Interactive check question drawn directly from the student's sources", "options": ["Option A", "Option B", "Option C", "Option D"], "correctIndex": 0, "hint": "Gentle teacher nudge without giving away the answer", "explanation": "Warm teacher explanation of why this is right and why traps fail", "sourceRef": "Name of source or section", "voice": "Before we wrap up, try this quick check question right on the board!" },
    { "type": "table", "headers": ["Col 1", "Col 2", "Col 3"], "rows": [["A", "B", "C"], ["D", "E", "F"]], "voice": "Spoken comparison" },
    { "type": "callout", "title": "Teacher's Bottom Line", "text": "Memorable takeaway in plain English", "voice": "Encouraging wrap-up" }
  ],
  "notesSections": [
    { "index": "01", "label": "Core Idea", "title": "Section Title", "bullets": ["Point 1", "Point 2"], "formula": "Optional formula", "sourceTag": "Source title if applicable" }
  ],
  "flashcards": [
    { "front": "Clear prompt question", "back": "Casual, accurate answer", "status": "Unfamiliar" }
  ],
  "quiz": [
    { "question": "Thoughtful check question from the sources", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "Encouraging teacher explanation of why" }
  ],
  "cloze": [
    { "sentence": "Sentence with _______ blank.", "answer": "keyword", "hint": "Short clue" }
  ]
}`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      })
    );

    const parsed = parseJsonSafe<Record<string, unknown>>(response.text, {});
    if (!parsed.boardSteps || !Array.isArray(parsed.boardSteps)) {
      throw new Error("Could not structure the study lesson cleanly. Please try again.");
    }

    res.json({
      lesson: {
        subjectId,
        title: String(parsed.title || topicTitle || `${subjectName} Study Session`),
        rawNotes: sourcesText,
        boardSteps: parsed.boardSteps,
        notesSections: Array.isArray(parsed.notesSections) ? parsed.notesSections : [],
        flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
        quiz: Array.isArray(parsed.quiz) ? parsed.quiz : [],
        cloze: Array.isArray(parsed.cloze) ? parsed.cloze : [],
      },
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

interface BoardContextPayload {
  visibleSummary?: string;
  activeQuestion?: {
    prompt: string;
    options: string[];
    hint?: string;
    sourceRef?: string;
    selectedOptionIndex?: number;
    selectedOptionText?: string;
  } | null;
}

function buildTutorContext(body: Record<string, unknown>) {
  const subjectName = String(body?.subjectName || "General Studies");
  const topicTitle = String(body?.topicTitle || "Current Topic");
  const rawNotes = String(body?.rawNotes || "");
  const activeSources =
    (body?.activeSources as Array<{ title: string; kind: string; extractedNotes: string }> | undefined) ?? [];
  const history =
    (body?.conversationHistory as Array<{ role: string; text: string }> | undefined) ?? [];
  const userMessage = String(body?.userMessage || "").trim();
  const boardContext = (body?.boardContext as BoardContextPayload | undefined) ?? undefined;
  const imageAttachment = body?.imageAttachment as
    | { mimeType: string; base64: string }
    | undefined;

  const knowledgeBaseDump = activeSources.length
    ? activeSources
        .map(
          (s, i) =>
            `[Source ${i + 1} · ${s.kind.toUpperCase()}: "${s.title}"]\n${s.extractedNotes.slice(0, 6000)}`
        )
        .join("\n\n---\n\n")
    : rawNotes.slice(0, 12000);

  const recentChat = history
    .slice(-24)
    .map((m) => `${m.role === "user" ? "Student" : "Lumen"}: ${m.text}`)
    .join("\n");

  let whiteboardStateBlock = "(Nothing currently visible on the whiteboard yet)";
  if (boardContext?.visibleSummary || boardContext?.activeQuestion) {
    const partsList: string[] = [];
    if (boardContext.visibleSummary) {
      partsList.push(`Visible blocks on the whiteboard:\n${boardContext.visibleSummary}`);
    }
    if (boardContext.activeQuestion) {
      const q = boardContext.activeQuestion;
      const optsText = (q.options || [])
        .map((opt, idx) => `  ${String.fromCharCode(65 + idx)}. ${opt}`)
        .join("\n");
      const picked =
        typeof q.selectedOptionIndex === "number" && q.selectedOptionText
          ? `\nStudent currently selected on board: ${String.fromCharCode(65 + q.selectedOptionIndex)}. ${q.selectedOptionText}`
          : "\nStudent has NOT answered this question yet.";
      partsList.push(
        `ACTIVE QUESTION CURRENTLY ON THE WHITEBOARD:\nPrompt: "${q.prompt}"\nOptions:\n${optsText}${
          q.hint ? `\nHint: ${q.hint}` : ""
        }${q.sourceRef ? `\nFrom Source: ${q.sourceRef}` : ""}${picked}`
      );
    }
    whiteboardStateBlock = partsList.join("\n\n");
  }

  const parts: Part[] = [
    {
      text: `Subject: ${subjectName}
Active Topic: ${topicTitle}

${whiteboardStateBlock}

Knowledge Base:
${knowledgeBaseDump || "(No notes uploaded yet — teach intuitively from general subject knowledge!)"}

Recent Conversation:
${recentChat || "(Start of conversation)"}

Student just said: "${userMessage || "Can you walk me through this photo on the board?"}"`,
    },
  ];

  if (imageAttachment?.base64) {
    parts.push({
      inlineData: {
        mimeType: imageAttachment.mimeType || "image/jpeg",
        data: imageAttachment.base64,
      },
    });
  }

  return { subjectName, topicTitle, userMessage, imageAttachment, parts };
}

function buildStreamingTutorInstruction() {
  return `You are Lumen, a warm, down-to-earth, super intuitive human teacher sitting right beside the student.

HOW TO TALK & EXPLAIN NATURALLY (NEVER ROBOTIC):
1. Sound like a real, helpful friend who happens to be an amazing teacher—casual, relaxed, zero stiffness.
   - NEVER use robotic AI openers like "Great question!", "Certainly!", "Absolutely!", "Let's delve into", or "Here is a breakdown".
   - Use natural contractions ("you're", "here's", "let's", "basically", "think of it like") and plain everyday words before technical terms.
   - Keep REPLY crisp (1–3 natural spoken sentences in plain text with NO markdown, NO asterisks, NO bullet points) so it reads and speaks instantly without lag.
2. Whiteboard & Question Awareness (CRITICAL):
   - Always check "ACTIVE QUESTION CURRENTLY ON THE WHITEBOARD" and "Visible blocks on the whiteboard" above!
   - If the student says things like "I don't understand the question", "can you explain it?", "what is this asking?", "this part confuses me", or "explain easier", IMMEDIATELY explain THAT exact question or block on the board in super simple, plain English! Break down what the question is actually asking, translate tricky wording into everyday words, and point them toward how to think about it (without spoiling the letter choice unless they already answered or asked for the answer).
   - Welcome unlimited follow-up questions—never make them feel rushed.
3. Adapt instantly to HOW they want it explained:
   - Notice voice-to-text phrasing, typos, or casual fragments and respond straight to what they mean.
   - Match requested styles immediately ("simpler", "use an analogy", "give an example", "shorter").
4. Ground in their Knowledge Base first, and keep board additions focused (0 to 3 clean blocks). Write every step's "voice" field like natural human speech.

OUTPUT FORMAT (Follow these exact section headers in order so the reply streams live with zero wait):
SOURCE_MATCH: <short quote or source title from their notes that backs this up, or NONE>
REPLY: <your immediate warm 1-3 sentence plain-text spoken/chat response>
BOARD_JSON:
<valid JSON array of 0 to 3 board blocks, or [] if a quick conversational chat reply is best. Allowed block shapes:
{ "type": "heading", "tag": "Quick Breakdown", "text": "Short Title", "voice": "Natural spoken intro" }
{ "type": "bullet", "items": ["Short point 1", "Short point 2"], "voice": "Casual explanation" }
{ "type": "diagram", "title": "How It Works", "kind": "flow" | "mindmap" | "graph" | "timeline", "caption": "Short caption", "nodes": [{"label": "Node 1", "detail": "Short note"}], "curvePoints": {"xLabel": "x", "yLabel": "y", "points": [[0,0],[50,80],[100,0]], "highlightLabel": "Peak"}, "voice": "Let's sketch this out..." }
{ "type": "formula", "label": "Key Idea", "equation": "Rule", "keyNote": "Plain-English meaning", "voice": "Intuition" }
{ "type": "worked-example", "title": "Example", "given": "Given", "steps": ["Step 1", "Step 2"], "answer": "Answer", "voice": "Walkthrough" }
{ "type": "question", "prompt": "Practice question", "options": ["A", "B", "C", "D"], "correctIndex": 0, "hint": "Helpful nudge", "explanation": "Friendly explanation", "sourceRef": "Source name", "voice": "Try this quick check!" }
{ "type": "callout", "title": "Plain-English Takeaway", "text": "Simple takeaway", "voice": "Quick wrap-up" }
>`;
}

// 4A. STREAMING CASUAL AI TEACHER CHAT (SSE — instant first-word response)
app.post("/api/tutor/chat-stream", async (req: Request, res: Response) => {
  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });

  try {
    const { userMessage, imageAttachment, parts } = buildTutorContext(req.body || {});
    if (!userMessage && !imageAttachment) {
      res.status(400).json({ error: "Please ask a question or attach an image." });
      return;
    }

    const ai = getAiClient();
    const systemInstruction = buildStreamingTutorInstruction();

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const responseStream = await withRetry(() =>
      ai.models.generateContentStream({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    let fullText = "";
    let mode: "header" | "reply" | "board" | "raw-json" = "header";
    let replyEmittedLen = 0;
    let replyDoneSent = false;
    let detectedSource = "";
    let fullReplyText = "";

    const extractSource = (txt: string) => {
      const m = txt.match(/SOURCE_MATCH:\s*(.+)/i);
      if (!m) return "";
      const val = m[1].trim();
      return /^none$/i.test(val) ? "" : val;
    };

    for await (const chunk of responseStream) {
      if (clientClosed) break;
      const piece = chunk.text || "";
      if (!piece) continue;
      fullText += piece;

      if (mode === "header") {
        const trimmedStart = fullText.trimStart();
        if (trimmedStart.startsWith("{")) {
          mode = "raw-json";
          continue;
        }
        const replyMarker = fullText.match(/REPLY:\s*/i);
        if (replyMarker && replyMarker.index !== undefined) {
          detectedSource = extractSource(fullText.slice(0, replyMarker.index));
          mode = "reply";
          replyEmittedLen = replyMarker.index + replyMarker[0].length;
        }
      }

      if (mode === "reply") {
        const boardIdx = fullText.search(/\n\s*BOARD_JSON\s*:/i);
        if (boardIdx !== -1) {
          const remaining = fullText.slice(replyEmittedLen, boardIdx);
          if (remaining) {
            fullReplyText += remaining;
            sendEvent({ type: "reply_delta", delta: remaining });
          }
          fullReplyText = fullReplyText.trim();
          replyDoneSent = true;
          sendEvent({
            type: "reply_done",
            chatReply: fullReplyText || "Let's break this down together!",
            sourceMatch: detectedSource,
          });
          mode = "board";
        } else {
          // Hold back up to 16 chars so partial "\nBOARD_JSON:" marker never flashes into UI
          const safeEnd = Math.max(replyEmittedLen, fullText.length - 16);
          if (safeEnd > replyEmittedLen) {
            const delta = fullText.slice(replyEmittedLen, safeEnd);
            fullReplyText += delta;
            replyEmittedLen = safeEnd;
            sendEvent({ type: "reply_delta", delta });
          }
        }
      }
    }

    if (!clientClosed) {
      if (mode === "raw-json") {
        const parsed = parseJsonSafe<{
          sourceMatch?: string;
          chatReply?: string;
          newBoardSteps?: unknown[];
        }>(fullText, {});
        const reply = parsed.chatReply || "Let's walk through this together!";
        sendEvent({
          type: "reply_done",
          chatReply: reply,
          sourceMatch: parsed.sourceMatch || "",
        });
        sendEvent({
          type: "board_steps",
          newBoardSteps: Array.isArray(parsed.newBoardSteps) ? parsed.newBoardSteps : [],
        });
      } else {
        if (!replyDoneSent) {
          const boardIdx = fullText.search(/\n\s*BOARD_JSON\s*:/i);
          if (mode === "reply") {
            const endIdx = boardIdx !== -1 ? boardIdx : fullText.length;
            const remaining = fullText.slice(replyEmittedLen, endIdx);
            if (remaining) {
              fullReplyText += remaining;
              sendEvent({ type: "reply_delta", delta: remaining });
            }
          } else {
            fullReplyText = fullText
              .replace(/SOURCE_MATCH:.*\n?/i, "")
              .replace(/REPLY:\s*/i, "")
              .split(/BOARD_JSON\s*:/i)[0]
              .trim();
            if (fullReplyText) {
              sendEvent({ type: "reply_delta", delta: fullReplyText });
            }
          }
          sendEvent({
            type: "reply_done",
            chatReply: fullReplyText.trim() || "Let's walk through that together!",
            sourceMatch: detectedSource || extractSource(fullText),
          });
        }

        const boardPartMatch = fullText.match(/BOARD_JSON\s*:\s*([\s\S]*)$/i);
        const boardRaw = boardPartMatch ? boardPartMatch[1].trim() : "[]";
        const parsedSteps = parseJsonSafe<unknown[]>(boardRaw, []);
        sendEvent({
          type: "board_steps",
          newBoardSteps: Array.isArray(parsedSteps) ? parsedSteps : [],
        });
      }

      sendEvent({ type: "done" });
      res.end();
    }
  } catch (err) {
    if (!res.headersSent) {
      sendApiError(res, err);
    } else if (!clientClosed && !res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({
          type: "error",
          error: err instanceof Error ? err.message : "Could not stream response.",
        })}\n\n`
      );
      res.end();
    }
  }
});

// 4. CASUAL, INTUITIVE AI TEACHER CHAT + INTERACTIVE WHITEBOARD EXPLAINER (JSON fallback)
app.post("/api/tutor/chat", async (req: Request, res: Response) => {
  try {
    const { userMessage, imageAttachment, parts } = buildTutorContext(req.body || {});

    if (!userMessage && !imageAttachment) {
      res.status(400).json({ error: "Please ask a question or attach an image." });
      return;
    }

    const ai = getAiClient();

    const systemInstruction = `You are Lumen, a warm, down-to-earth, super intuitive human teacher sitting right beside the student.

HOW TO TALK & EXPLAIN NATURALLY (NEVER ROBOTIC):
1. Sound like a real, helpful person—casual, clear, and relaxed.
   - NEVER use stiff AI filler like "Great question!", "Certainly!", "Let's delve into", or "Here is a comprehensive breakdown".
   - Use natural contractions ("you're", "here's", "let's", "that's why") and plain everyday words before introducing technical terms.
   - Keep chatReply concise (1–3 crisp, conversational sentences, no markdown asterisks or bold syntax so it reads and speaks cleanly).
2. Whiteboard & Question Awareness:
   - Always check "ACTIVE QUESTION CURRENTLY ON THE WHITEBOARD" and "Visible blocks on the whiteboard" in the prompt!
   - If the student says "I don't understand the question", "can you explain it?", or asks about what's on the board, immediately explain THAT exact question or block in super simple everyday words!
3. Ground your teaching in their Knowledge Base FIRST, and welcome unlimited follow-up questions.
4. Use the Whiteboard thoughtfully:
   - For simple back-and-forth chat, reply warmly in chatReply with newBoardSteps: [].
   - Otherwise add 1 to 3 clean visual blocks. Write every step's "voice" field like real spoken conversation.

Return ONLY valid JSON matching:
{
  "sourceMatch": "Short quote or source title from their notes (or empty string)",
  "chatReply": "Warm, casual 1-3 sentence human reply in plain text",
  "newBoardSteps": []
}`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const parsed = parseJsonSafe<{
      sourceMatch?: string;
      chatReply?: string;
      newBoardSteps?: unknown[];
    }>(response.text, {});

    res.json({
      sourceMatch: parsed.sourceMatch || "",
      chatReply:
        parsed.chatReply ||
        "Let's break this down step by step on the board.",
      newBoardSteps: Array.isArray(parsed.newBoardSteps) ? parsed.newBoardSteps : [],
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 4B. GENERATE EXTRA PRACTICE (Flashcards, Quiz, or Fill-Blanks from active sources)
app.post("/api/study/practice-more", async (req: Request, res: Response) => {
  try {
    const subjectName = String(req.body?.subjectName || "General Studies");
    const topicTitle = String(req.body?.topicTitle || "Current Topic");
    const kind = String(req.body?.kind || "quiz") as "flashcards" | "quiz" | "cloze";
    const sourcesText = String(req.body?.sourcesText || "").trim();

    const ai = getAiClient();

    const schemaHint =
      kind === "flashcards"
        ? `{ "items": [{ "front": "Clear question", "back": "Simple, intuitive answer", "status": "Unfamiliar" }] } (generate 4 fresh flashcards)`
        : kind === "cloze"
          ? `{ "items": [{ "sentence": "Sentence with _______ blank.", "answer": "keyword", "hint": "Helpful clue" }] } (generate 4 fresh fill-in-the-blank prompts)`
          : `{ "items": [{ "question": "Clear conceptual question", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "Warm teacher explanation of why" }] } (generate 4 fresh multiple-choice questions)`;

    const prompt = `Subject: ${subjectName}
Topic: ${topicTitle}

Student's Notes & Sources:
${sourcesText.slice(0, 18000) || "(Use core concepts for this topic)"}

Generate 4 NEW, super helpful ${kind} items that test real understanding (not trivial memorization) based directly on the notes above. Keep language friendly, clear, and student-friendly.
Return ONLY valid JSON matching: ${schemaHint}`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const parsed = parseJsonSafe<{ items?: unknown[] }>(response.text, {});
    res.json({ items: Array.isArray(parsed.items) ? parsed.items : [] });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 5. HIGH-ACCURACY VOICE TRANSCRIPTION (gemini-3.5-transcribe)
app.post(
  "/api/audio/transcribe",
  upload.single("audio"),
  async (req: Request, res: Response) => {
    const file = req.file;
    try {
      if (!file) {
        res.status(400).json({ error: "No audio clip received." });
        return;
      }
      const ai = getAiClient();
      const audioBase64 = fs.readFileSync(file.path).toString("base64");
      const mimeType = file.mimetype || "audio/webm";
      const topicHint = String(req.body?.topicHint || "");

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-3.5-transcribe",
          contents: {
            parts: [
              { inlineData: { mimeType, data: audioBase64 } },
              {
                text: `Transcribe this student's spoken question accurately in clean English. Context topic: ${topicHint || "general studying"}. Return only the transcribed words without extra commentary.`,
              },
            ],
          },
        })
      );

      res.json({ transcript: (response.text || "").trim() });
    } catch (err) {
      sendApiError(res, err);
    } finally {
      if (file?.path && fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          // ignore
        }
      }
    }
  }
);

// 6A. ULTRA-LOW-LATENCY STREAMING NATURAL VOICE TTS (raw 24kHz PCM chunks)
app.post("/api/audio/tts-stream", async (req: Request, res: Response) => {
  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });

  try {
    const text = String(req.body?.text || "").trim().slice(0, 1200);
    if (!text) {
      res.status(400).json({ error: "No text provided for speech." });
      return;
    }

    const ai = getAiClient();
    const responseStream = await withRetry(() =>
      ai.models.generateContentStream({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text,
                speechMetadata: {
                  style: "Warm, casual, upbeat, natural study partner speaking conversationally",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Aoede" },
            },
          },
        },
      })
    );

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");

    for await (const chunk of responseStream) {
      if (clientClosed) break;
      const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (data) {
        res.write(Buffer.from(data, "base64"));
      }
    }
    if (!res.writableEnded) {
      res.end();
    }
  } catch (err) {
    if (!res.headersSent) {
      sendApiError(res, err);
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

// 6. CASUAL NATURAL VOICE TTS (unary WAV fallback)
app.post("/api/audio/tts", async (req: Request, res: Response) => {
  try {
    const text = String(req.body?.text || "").trim().slice(0, 1200);
    if (!text) {
      res.status(400).json({ error: "No text provided for speech." });
      return;
    }

    const ai = getAiClient();
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text,
                speechMetadata: {
                  style: "Warm, casual, upbeat, natural study partner speaking conversationally",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Aoede" },
            },
          },
        },
      })
    );

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: "No audio returned from TTS model." });
      return;
    }

    res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
  } catch (err) {
    sendApiError(res, err);
  }
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
// ============================================================================
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumen Study Workspace running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
