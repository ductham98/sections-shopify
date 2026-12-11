import fs from "fs";
import path from "path";
import { chromium, Browser } from "playwright-core";
import { getSharedPreviewDocument } from "./shared-preview-document";
import {
  computeThumbnailIdentity,
  isThumbnailCacheValid,
  saveThumbnailCacheEntry,
  SectionThumbnail,
  THUMBNAIL_VIEWPORT,
  THUMBNAIL_ENGINE_VERSION,
} from "./thumbnail-cache";

export interface GenerateScreenshotOptions {
  sectionId: string;
  liquidSource?: string;
  force?: boolean;
}

export interface ScreenshotResult {
  sectionId: string;
  thumbnail: SectionThumbnail;
  reusedCache: boolean;
  durationMs: number;
  warnings?: string[];
}

const PUBLIC_THUMBNAILS_DIR = path.join(process.cwd(), "public", "thumbnails");
const PREVIEW_IMAGES_DIR = path.join(process.cwd(), "public", "preview-images");
const SCREENSHOT_ORIGIN = "https://section-preview.invalid";

let sharedBrowserInstance: Browser | null = null;

/**
 * Resolves available Chromium executable path on current machine.
 */
export function getChromiumExecutablePath(): string | undefined {
  const localAppData = process.env.LOCALAPPDATA || "";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";

  const candidates = [
    process.env.CHROME_BIN,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    // Windows paths (Edge, Chrome, Brave)
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    `${programFilesX86}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${programFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    `${programFiles}\\Google\\Chrome\\Application\\chrome.exe`,
    `${programFilesX86}\\Google\\Chrome\\Application\\chrome.exe`,
    localAppData ? `${localAppData}\\Google\\Chrome\\Application\\chrome.exe` : undefined,
    "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    // macOS paths
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    // Linux paths
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/microsoft-edge",
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }
  return undefined;
}

/**
 * Gets or initializes a singleton Playwright Chromium browser.
 */
async function getBrowserInstance(): Promise<Browser> {
  if (sharedBrowserInstance && sharedBrowserInstance.isConnected()) {
    return sharedBrowserInstance;
  }

  const execPath = getChromiumExecutablePath();
  sharedBrowserInstance = await chromium.launch({
    executablePath: execPath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--font-render-hinting=medium",
    ],
  });

  return sharedBrowserInstance;
}

/**
 * Gracefully shuts down the singleton browser instance when done.
 */
export async function closeScreenshotBrowser(): Promise<void> {
  if (sharedBrowserInstance) {
    try {
      await sharedBrowserInstance.close();
    } catch {
      // Ignore
    } finally {
      sharedBrowserInstance = null;
    }
  }
}

/**
 * Captures an actual WebP screenshot for a Shopify section using the shared preview pipeline.
 */
export async function generateSectionThumbnail(
  options: GenerateScreenshotOptions
): Promise<ScreenshotResult> {
  const startTime = Date.now();
  const { sectionId, force = false } = options;
  const warnings: string[] = [];

  if (!fs.existsSync(PUBLIC_THUMBNAILS_DIR)) {
    fs.mkdirSync(PUBLIC_THUMBNAILS_DIR, { recursive: true });
  }

  // 1. Compile the shared preview document
  const compileResult = await getSharedPreviewDocument(sectionId, {
    customSource: options.liquidSource,
    datasetId: "general",
  });

  const liquidSource = options.liquidSource || (compileResult.schema ? JSON.stringify(compileResult.schema) : sectionId);
  const identity = computeThumbnailIdentity(sectionId, liquidSource, compileResult.schema);

  // 2. Check deterministic cache if not forcing regeneration
  if (!force && isThumbnailCacheValid(sectionId, identity)) {
    const existingEntry: SectionThumbnail = {
      url: `/thumbnails/${sectionId}.webp?v=${identity.compositeHash}`,
      generatedAt: new Date().toISOString(),
      sourceHash: identity.sourceHash,
      engineVersion: THUMBNAIL_ENGINE_VERSION,
      viewport: { ...THUMBNAIL_VIEWPORT },
      status: "ready",
      compositeHash: identity.compositeHash,
    };

    return {
      sectionId,
      thumbnail: existingEntry,
      reusedCache: true,
      durationMs: Date.now() - startTime,
    };
  }

  // 3. Launch browser page and render document
  const browser = await getBrowserInstance();
  const context = await browser.newContext({
    viewport: {
      width: THUMBNAIL_VIEWPORT.width,
      height: THUMBNAIL_VIEWPORT.height,
    },
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();

  try {
    // Prevent esbuild/tsx __name injection issue in browser context
    await page.addInitScript("window.__name = (fn) => fn;");

    // Use the same image URLs as the live preview without starting a Next.js server.
    await page.route(`${SCREENSHOT_ORIGIN}/`, (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body: compileResult.previewHtml })
    );
    await page.route(/^https:\/\/section-preview\.invalid\/preview-images\/[a-z0-9-]+\.webp$/, (route) => {
      const filename = path.basename(new URL(route.request().url()).pathname);
      return route.fulfill({ path: path.join(PREVIEW_IMAGES_DIR, filename) });
    });
    await page.goto(SCREENSHOT_ORIGIN, { waitUntil: "load" });

    // Wait for fonts to be ready
    await page.evaluate(`
      (async () => {
        if (document.fonts) {
          try {
            await document.fonts.ready;
          } catch (e) {}
        }
      })()
    `);

    // Load lazy images before capturing carousels and galleries.
    const imgReport = (await page.evaluate(`
      (async () => {
        const images = Array.from(document.images);
        for (const image of images) image.loading = "eager";
        await Promise.race([
          Promise.allSettled(images.map((image) => image.decode())),
          new Promise((resolve) => setTimeout(resolve, 3500))
        ]);
        return {
          total: images.length,
          failed: images.filter((image) => !image.complete || !image.naturalWidth).length
        };
      })()
    `)) as { total: number; failed: number };

    if (imgReport.failed > 0) {
      warnings.push(`Section has ${imgReport.failed}/${imgReport.total} images that failed or timed out.`);
    }

    // Stabilize layout for 300ms to eliminate any micro layout shifts
    await page.waitForTimeout(300);

    // Capture WebP screenshot of first viewport
    const webpBuffer = await page.screenshot({
      type: "webp",
      quality: 85,
      clip: {
        x: 0,
        y: 0,
        width: THUMBNAIL_VIEWPORT.width,
        height: THUMBNAIL_VIEWPORT.height,
      },
    });

    // Write WebP output to public/thumbnails/${sectionId}.webp
    const outputPath = path.join(PUBLIC_THUMBNAILS_DIR, `${sectionId}.webp`);
    fs.writeFileSync(outputPath, webpBuffer);

    const thumbnailEntry: SectionThumbnail = {
      url: `/thumbnails/${sectionId}.webp?v=${identity.compositeHash}`,
      generatedAt: new Date().toISOString(),
      sourceHash: identity.sourceHash,
      engineVersion: THUMBNAIL_ENGINE_VERSION,
      viewport: { ...THUMBNAIL_VIEWPORT },
      status: "ready",
      compositeHash: identity.compositeHash,
    };

    saveThumbnailCacheEntry(sectionId, thumbnailEntry);

    return {
      sectionId,
      thumbnail: thumbnailEntry,
      reusedCache: false,
      durationMs: Date.now() - startTime,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[ScreenshotService] Failed to capture ${sectionId}:`, errorMsg);

    const errorEntry: SectionThumbnail = {
      url: `/thumbnails/${sectionId}.webp`,
      generatedAt: new Date().toISOString(),
      sourceHash: identity.sourceHash,
      engineVersion: THUMBNAIL_ENGINE_VERSION,
      viewport: { ...THUMBNAIL_VIEWPORT },
      status: "error",
      error: errorMsg,
      compositeHash: identity.compositeHash,
    };

    saveThumbnailCacheEntry(sectionId, errorEntry);

    return {
      sectionId,
      thumbnail: errorEntry,
      reusedCache: false,
      durationMs: Date.now() - startTime,
      warnings: [errorMsg],
    };
  } finally {
    await page.close();
    await context.close();
  }
}

/**
 * Batch generates thumbnails for multiple sections sequentially or in controlled concurrency.
 */
export async function batchGenerateThumbnails(
  sectionIds: string[],
  options: { force?: boolean; onProgress?: (id: string, index: number, total: number) => void } = {}
): Promise<ScreenshotResult[]> {
  const results: ScreenshotResult[] = [];
  const total = sectionIds.length;

  try {
    for (let i = 0; i < total; i++) {
      const id = sectionIds[i];
      if (options.onProgress) {
        options.onProgress(id, i + 1, total);
      }
      const res = await generateSectionThumbnail({
        sectionId: id,
        force: options.force,
      });
      results.push(res);
    }
  } finally {
    await closeScreenshotBrowser();
  }

  return results;
}
