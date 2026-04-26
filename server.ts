import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import youtubedl from "youtube-dl-exec";
import ffmpegStaticPath from "ffmpeg-static";
import { spawn } from "child_process";

import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const COOKIES_PATH = path.join(process.cwd(), "cookies.txt");
const SETTINGS_PATH = path.join(process.cwd(), "settings.json");
const YT_DLP_PATH =
  process.env.YT_DLP_PATH ||
  path.join(
    process.cwd(),
    "node_modules",
    "youtube-dl-exec",
    "bin",
    process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp",
  );

type YtDlpFlags = Record<string, string | number | boolean | string[] | undefined>;

const toYtDlpArgs = (youtubedl as unknown as { args: (flags?: YtDlpFlags) => string[] }).args;

const findExecutableOnPath = (executable: string) => {
  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  const names =
    process.platform === "win32" && !executable.toLowerCase().endsWith(".exe")
      ? [`${executable}.exe`, executable]
      : [executable];

  for (const dir of pathDirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }

  return null;
};

const getNodeRuntimeOption = () => {
  if (process.execPath && fs.existsSync(process.execPath)) {
    return `node:${process.execPath}`;
  }

  const nodePath = findExecutableOnPath("node");
  return nodePath ? `node:${nodePath}` : "node";
};

const getFfmpegPath = () => {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }

  if (ffmpegStaticPath && fs.existsSync(ffmpegStaticPath)) {
    return ffmpegStaticPath;
  }

  return findExecutableOnPath("ffmpeg");
};

const spawnYtDlp = (args: string[]) => {
  return spawn(YT_DLP_PATH, args, {
    windowsHide: true,
  });
};

const runYtDlpText = (args: string[]) => {
  return new Promise<string>((resolve, reject) => {
    const child = spawnYtDlp(args);
    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
      }
    });
  });
};

const runYtDlpJson = async (url: string, flags: YtDlpFlags) => {
  const output = await runYtDlpText([url, ...toYtDlpArgs(flags)]);
  return JSON.parse(output);
};

const streamYtDlp = (url: string, flags: YtDlpFlags) => {
  return spawnYtDlp([url, ...toYtDlpArgs(flags)]);
};

type SizeEstimate = {
  bytes: number | null;
  estimated: boolean;
};

const getPositiveNumber = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }

  return null;
};

const estimateFormatSize = (format: any, duration: unknown): SizeEstimate => {
  const exactSize = getPositiveNumber(format.filesize);
  if (exactSize) return { bytes: Math.round(exactSize), estimated: false };

  const approximateSize = getPositiveNumber(format.filesize_approx);
  if (approximateSize) return { bytes: Math.round(approximateSize), estimated: true };

  const durationSeconds = getPositiveNumber(duration);
  const bitrateKbps = getPositiveNumber(format.tbr, format.vbr, format.abr);
  if (!durationSeconds || !bitrateKbps) return { bytes: null, estimated: true };

  return {
    bytes: Math.round((bitrateKbps * 1000 * durationSeconds) / 8),
    estimated: true,
  };
};

const combineSizeEstimates = (...sizes: SizeEstimate[]): SizeEstimate => {
  let total = 0;
  let hasAnySize = false;
  let estimated = false;

  for (const size of sizes) {
    if (!size.bytes) {
      estimated = true;
      continue;
    }

    total += size.bytes;
    hasAnySize = true;
    estimated = estimated || size.estimated;
  }

  return {
    bytes: hasAnySize ? total : null,
    estimated,
  };
};

const getFormatQualityScore = (format: any, duration: unknown) => {
  const size = estimateFormatSize(format, duration).bytes || 0;
  const bitrate = getPositiveNumber(format.tbr, format.vbr, format.abr) || 0;
  const codecScore = format.vcodec !== "none" && format.acodec !== "none" ? 100000 : 0;
  const extScore = format.ext === "mp4" || format.ext === "m4a" ? 10000 : 0;

  return codecScore + extScore + bitrate + size / 1024 / 1024;
};

const getVideoDownloadScore = (format: any, duration: unknown, canMergeWithFfmpeg: boolean) => {
  const size = estimateFormatSize(format, duration).bytes || 0;
  const bitrate = getPositiveNumber(format.tbr, format.vbr, format.abr) || 0;
  const preferredCodecShape =
    canMergeWithFfmpeg
      ? format.acodec === "none"
      : format.acodec !== "none";
  const codecScore = preferredCodecShape ? 100000 : 0;
  const extScore = format.ext === "mp4" ? 10000 : 0;

  return codecScore + extScore + bitrate + size / 1024 / 1024;
};

const selectBestAudioFormat = (formats: any[], duration: unknown) => {
  return formats
    .filter((format) => format.vcodec === "none" && format.acodec !== "none")
    .sort((a, b) => getFormatQualityScore(b, duration) - getFormatQualityScore(a, duration))[0] || null;
};

const getDownloadSizeForVideoFormat = (
  videoFormat: any,
  bestAudioFormat: any | null,
  duration: unknown,
  canMergeWithFfmpeg: boolean,
): SizeEstimate => {
  const videoSize = estimateFormatSize(videoFormat, duration);

  if (!canMergeWithFfmpeg || videoFormat.acodec !== "none") {
    return videoSize;
  }

  return combineSizeEstimates(
    videoSize,
    bestAudioFormat ? estimateFormatSize(bestAudioFormat, duration) : { bytes: null, estimated: true },
  );
};

type BrowserCookieSourceId =
  | "auto"
  | "none"
  | "chrome"
  | "edge"
  | "brave"
  | "firefox"
  | "chromium"
  | "vivaldi"
  | "opera"
  | "safari";

interface BrowserCookieSettings {
  source: BrowserCookieSourceId;
}

interface BrowserCookieSource {
  id: Exclude<BrowserCookieSourceId, "auto" | "none">;
  label: string;
  paths: string[];
}

const DEFAULT_COOKIE_SETTINGS: BrowserCookieSettings = {
  source: "auto",
};

const getHomePath = () => process.env.USERPROFILE || process.env.HOME || "";

const compactPaths = (paths: Array<string | undefined>) => paths.filter(Boolean) as string[];

const getBrowserCookieSources = (): BrowserCookieSource[] => {
  const home = getHomePath();
  const localAppData = process.env.LOCALAPPDATA;
  const appData = process.env.APPDATA;

  return [
    {
      id: "chrome",
      label: "Google Chrome",
      paths: compactPaths([
        localAppData && path.join(localAppData, "Google", "Chrome", "User Data"),
        home && path.join(home, "Library", "Application Support", "Google", "Chrome"),
        home && path.join(home, ".config", "google-chrome"),
      ]),
    },
    {
      id: "edge",
      label: "Microsoft Edge",
      paths: compactPaths([
        localAppData && path.join(localAppData, "Microsoft", "Edge", "User Data"),
        home && path.join(home, "Library", "Application Support", "Microsoft Edge"),
        home && path.join(home, ".config", "microsoft-edge"),
      ]),
    },
    {
      id: "brave",
      label: "Brave",
      paths: compactPaths([
        localAppData && path.join(localAppData, "BraveSoftware", "Brave-Browser", "User Data"),
        home && path.join(home, "Library", "Application Support", "BraveSoftware", "Brave-Browser"),
        home && path.join(home, ".config", "BraveSoftware", "Brave-Browser"),
      ]),
    },
    {
      id: "firefox",
      label: "Firefox",
      paths: compactPaths([
        appData && path.join(appData, "Mozilla", "Firefox"),
        home && path.join(home, "Library", "Application Support", "Firefox"),
        home && path.join(home, ".mozilla", "firefox"),
      ]),
    },
    {
      id: "chromium",
      label: "Chromium",
      paths: compactPaths([
        localAppData && path.join(localAppData, "Chromium", "User Data"),
        home && path.join(home, "Library", "Application Support", "Chromium"),
        home && path.join(home, ".config", "chromium"),
      ]),
    },
    {
      id: "vivaldi",
      label: "Vivaldi",
      paths: compactPaths([
        localAppData && path.join(localAppData, "Vivaldi", "User Data"),
        home && path.join(home, "Library", "Application Support", "Vivaldi"),
        home && path.join(home, ".config", "vivaldi"),
      ]),
    },
    {
      id: "opera",
      label: "Opera",
      paths: compactPaths([
        appData && path.join(appData, "Opera Software", "Opera Stable"),
        home && path.join(home, "Library", "Application Support", "com.operasoftware.Opera"),
        home && path.join(home, ".config", "opera"),
      ]),
    },
    {
      id: "safari",
      label: "Safari",
      paths: compactPaths([
        home && path.join(home, "Library", "Cookies"),
      ]),
    },
  ];
};

const readCookieSettings = (): BrowserCookieSettings => {
  try {
    if (!fs.existsSync(SETTINGS_PATH)) return DEFAULT_COOKIE_SETTINGS;
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf8"));
    if (isBrowserCookieSourceId(parsed?.source)) {
      return { source: parsed.source };
    }
  } catch (err) {
    console.warn("Failed to read settings.json, using defaults:", err);
  }

  return DEFAULT_COOKIE_SETTINGS;
};

const writeCookieSettings = (settings: BrowserCookieSettings) => {
  fs.writeFileSync(SETTINGS_PATH, `${JSON.stringify(settings, null, 2)}\n`);
};

const isBrowserCookieSourceId = (value: unknown): value is BrowserCookieSourceId => {
  return (
    value === "auto" ||
    value === "none" ||
    getBrowserCookieSources().some((source) => source.id === value)
  );
};

const getDetectedBrowserCookieSources = () => {
  return getBrowserCookieSources().map((source) => ({
    id: source.id,
    label: source.label,
    available: source.paths.some((sourcePath) => fs.existsSync(sourcePath)),
  }));
};

const resolveBrowserCookieSource = (settings = readCookieSettings()) => {
  if (settings.source === "none") return null;

  const detectedSources = getDetectedBrowserCookieSources();
  if (settings.source !== "auto") {
    return detectedSources.find((source) => source.id === settings.source && source.available)?.id || null;
  }

  return detectedSources.find((source) => source.available)?.id || null;
};

const getBrowserCookieSourceCandidates = (settings = readCookieSettings()) => {
  if (settings.source === "none") return [null];

  const detectedSources = getDetectedBrowserCookieSources();
  if (settings.source === "auto") {
    return [
      ...detectedSources.filter((source) => source.available).map((source) => source.id),
      null,
    ];
  }

  return detectedSources.some((source) => source.id === settings.source && source.available)
    ? [settings.source]
    : [null];
};

const isRecoverableBrowserCookieError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return /could not copy .*cookie|could not load cookies|failed to decrypt/i.test(message);
};

const getBrowserCookieSettingsPayload = () => {
  const settings = readCookieSettings();
  const detectedSources = getDetectedBrowserCookieSources();
  const resolvedSource = resolveBrowserCookieSource(settings);

  return {
    source: settings.source,
    resolvedSource,
    sources: detectedSources,
    legacyCookieFileAvailable: fs.existsSync(COOKIES_PATH),
  };
};

async function startServer() {
  // Check if yt-dlp is available
  try {
    const version = await runYtDlpText(["--version"]);
    console.log(`yt-dlp version: ${version}`);
  } catch (err) {
    console.warn('Warning: yt-dlp binary might not be ready yet. It will be downloaded on first use if needed.');
  }

  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  const getCommonOptions = (browserCookieSource = resolveBrowserCookieSource()) => {
    const options: any = {
      noWarnings: true,
      noCheckCertificate: true,
      noPlaylist: true,
      abortOnError: true,
      socketTimeout: 15,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
      addHeader: [
        'referer:https://www.google.com/',
        'accept:text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language:en-US,en;q=0.9',
      ],
      jsRuntimes: getNodeRuntimeOption(),
      geoBypass: true,
      noCacheDir: true,
    };

    const ffmpegPath = getFfmpegPath();
    if (ffmpegPath) {
      options.ffmpegLocation = ffmpegPath;
    }

    if (browserCookieSource) {
      options.cookiesFromBrowser = browserCookieSource;
    }

    return options;
  };

  const runYtDlpJsonWithCookieFallback = async (url: string, flags: YtDlpFlags) => {
    const settings = readCookieSettings();
    const candidates = getBrowserCookieSourceCandidates(settings);
    let lastError: unknown = null;

    for (const [index, cookieSource] of candidates.entries()) {
      try {
        const data = await runYtDlpJson(url, {
          ...getCommonOptions(cookieSource),
          ...flags,
        });
        return { data, cookieSource };
      } catch (error) {
        lastError = error;
        const shouldTryNext =
          settings.source === "auto" &&
          index < candidates.length - 1 &&
          isRecoverableBrowserCookieError(error);

        if (!shouldTryNext) throw error;

        console.warn(
          `Could not use ${cookieSource || "unauthenticated"} cookies; trying next source.`,
        );
      }
    }

    throw lastError instanceof Error ? lastError : new Error("yt-dlp failed");
  };

  app.get("/api/settings/browser-cookies", (_req, res) => {
    res.json(getBrowserCookieSettingsPayload());
  });

  app.post("/api/settings/browser-cookies", async (req, res) => {
    const { source } = req.body;
    if (!isBrowserCookieSourceId(source)) {
      return res.status(400).json({ error: "Invalid browser cookie source" });
    }

    try {
      writeCookieSettings({ source });
      res.json({ success: true, ...getBrowserCookieSettingsPayload() });
    } catch (err) {
      console.error("Failed to save browser cookie settings:", err);
      res.status(500).json({ error: "Failed to save browser cookie settings" });
    }
  });

  // Legacy API to update pasted Netscape cookies. Browser cookies are preferred automatically.
  app.post("/api/settings/cookies", async (req, res) => {
    const { content } = req.body;
    if (typeof content !== 'string') {
      return res.status(400).json({ error: "Invalid cookie content" });
    }

    try {
      fs.writeFileSync(COOKIES_PATH, content);
      res.json({ success: true, message: "Cookies updated successfully" });
    } catch (err) {
      console.error("Failed to save cookies:", err);
      res.status(500).json({ error: "Failed to save cookies" });
    }
  });

  // API to fetch video information
  app.get("/api/info", async (req, res) => {
    const videoUrl = req.query.url as string;
    if (!videoUrl) {
      return res.status(400).json({ error: "URL is required" });
    }

    try {
      const { data: output } = await runYtDlpJsonWithCookieFallback(videoUrl, {
        dumpSingleJson: true,
      });
      
      const data = output as any;
      const formats = Array.isArray(data.formats) ? data.formats : [];
      const ffmpegPath = getFfmpegPath();
      const bestAudioFormat = selectBestAudioFormat(formats, data.duration);
      const videoFormats = formats.filter((f: any) => {
        if (f.vcodec === 'none') return false;
        return ffmpegPath || f.acodec !== 'none';
      });
      
      // Group by height
      const uniqueHeights = new Map<number, { format: any; size: SizeEstimate; score: number }>();
      for (const f of videoFormats) {
        if (!f.height) continue;
        const exists = uniqueHeights.get(f.height);
        const size = getDownloadSizeForVideoFormat(f, bestAudioFormat, data.duration, Boolean(ffmpegPath));
        const score = getVideoDownloadScore(f, data.duration, Boolean(ffmpegPath));
        if (!exists || score > exists.score) {
            uniqueHeights.set(f.height, { format: f, size, score });
        }
      }

      const availableQualities = Array.from(uniqueHeights.values())
        .sort((a, b) => b.format.height - a.format.height)
        .map(({ format: f, size }) => ({
          height: f.height,
          label: `${f.height}p${f.fps > 30 ? f.fps : ''}`,
          filesize: size.bytes,
          filesizeEstimated: size.estimated,
        }));

      const title = data.title || "Unknown Title";
      const uploader = data.uploader || data.extractor_key;

      res.json({
        title: title,
        thumbnail: data.thumbnail,
        duration: data.duration,
        uploader: uploader,
        source: data.extractor_key,
        qualities: availableQualities,
      });
    } catch (error: any) {
      console.error("Error fetching video info:", error);
      res.status(500).json({ error: error.message || "Failed to fetch video information" });
    }
  });

  // API to download video
  app.get("/api/download/video", async (req, res) => {
    const videoUrl = req.query.url as string;
    const quality = req.query.quality as string;
    if (!videoUrl) return res.status(400).send("URL is required");

    try {
      // Get title for filename
      const { data: info, cookieSource } = await runYtDlpJsonWithCookieFallback(videoUrl, {
        dumpSingleJson: true,
      });
      const title = (info as any).title.replace(/[^\w\s]/gi, '');
      
      let formatStr = 'b';
      let ext = 'mp4';
      const ffmpegPath = getFfmpegPath();
      
      if (quality && ffmpegPath) {
        formatStr = `bestvideo[height<=${quality}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`;
        ext = 'mkv'; // Merging formats often requires mkv when streaming
      } else if (quality) {
        formatStr = `best[height<=${quality}][ext=mp4][vcodec!=none][acodec!=none]/best[height<=${quality}][vcodec!=none][acodec!=none]`;
      } else if (!ffmpegPath) {
        formatStr = 'best[ext=mp4][vcodec!=none][acodec!=none]/best[vcodec!=none][acodec!=none]/best';
      }
      
      res.header('Content-Disposition', `attachment; filename="${title}.${ext}"`);

      // Spawn yt-dlp process and stream to res
      const ytProcess = streamYtDlp(videoUrl, {
        ...getCommonOptions(cookieSource),
        output: '-',
        format: formatStr,
      });

      ytProcess.stdout?.pipe(res);
      let stderr = "";
      ytProcess.stderr?.setEncoding("utf8");
      ytProcess.stderr?.on("data", (chunk) => {
        stderr += chunk;
      });
      
      res.on('close', () => {
        try {
          ytProcess.kill();
        } catch (e) {}
      });

      ytProcess.on('close', (code) => {
        if (code !== 0) {
          console.error('yt-dlp video download failed:', stderr || `exit code ${code}`);
          if (!res.headersSent) res.status(500).send(stderr || 'Download failed');
        }
      });

      ytProcess.on('error', (err) => {
        console.error('yt-dlp error:', err);
        if (!res.headersSent) res.status(500).send('Download failed');
      });

    } catch (error) {
      console.error('Download setup error:', error);
      res.status(500).send('Failed to prepare download');
    }
  });

  // API for YouTube to Audio conversion
  app.get("/api/download/audio", async (req, res) => {
    const videoUrl = req.query.url as string;
    const format = (req.query.format as string) || 'mp3';
    
    if (!videoUrl) return res.status(400).send("URL is required");

    try {
      if (!getFfmpegPath()) {
        return res
          .status(500)
          .send('Audio conversion requires ffmpeg. Install ffmpeg or set FFMPEG_PATH to ffmpeg.exe.');
      }

      const { data: info, cookieSource } = await runYtDlpJsonWithCookieFallback(videoUrl, {
        dumpSingleJson: true,
      });
      const title = (info as any).title.replace(/[^\w\s]/gi, '');
      
      res.header('Content-Disposition', `attachment; filename="${title}.${format}"`);

      const ytProcess = streamYtDlp(videoUrl, {
        ...getCommonOptions(cookieSource),
        output: '-',
        extractAudio: true,
        audioFormat: format as any,
        audioQuality: 0, // Best quality
      });

      ytProcess.stdout?.pipe(res);
      let stderr = "";
      ytProcess.stderr?.setEncoding("utf8");
      ytProcess.stderr?.on("data", (chunk) => {
        stderr += chunk;
      });

      res.on('close', () => {
        try {
          ytProcess.kill();
        } catch (e) {}
      });

      ytProcess.on('close', (code) => {
        if (code !== 0) {
          console.error('yt-dlp audio conversion failed:', stderr || `exit code ${code}`);
          if (!res.headersSent) res.status(500).send(stderr || 'Conversion failed');
        }
      });

      ytProcess.on('error', (err) => {
        console.error('Audio conversion error:', err);
        if (!res.headersSent) res.status(500).send('Conversion failed');
      });

    } catch (error) {
      console.error('Audio setup error:', error);
      res.status(500).send('Failed to prepare audio conversion');
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
