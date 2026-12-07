import fs from "node:fs";
import path from "node:path";
import type { BookCatalogItem, BookLibraryInfo, BookOutlineHeading } from "./types";

const KEYWORD_ALIASES: Record<string, string[]> = {
  avwap: ["avwap", "anchored vwap", "pinch", "handoff", "midas", "vwap"],
  vsa: ["vsa", "effort", "result", "supply", "demand", "absorption", "testing", "upthrust", "spring"],
  profile: ["vpoc", "vah", "val", "hvn", "lvn", "value area", "volume profile", "auction", "balance", "bracket"],
  stage: ["stage", "accumulation", "distribution", "markup", "decline", "weinstein"],
  breakout: ["breakout", "pivot", "pocket pivot", "vcp", "contraction", "base", "pullback"],
  risk: ["stop", "risk", "expectancy", "position sizing", "invalidation", "loss", "probability", "emotion", "fomo"],
};

function resolveBooksDirectory(): string | null {
  const candidates = [
    process.env.KANA_BOOKS_DIR?.trim(),
    path.join(process.cwd(), "sources"),
    path.join(process.cwd(), "books"),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(path.join(resolved, "INDEX.md"))) {
      return resolved;
    }
  }

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      return resolved;
    }
  }

  return null;
}

function parseIndexMarkdown(content: string): BookCatalogItem[] {
  const lines = content.split(/\r?\n/);
  const books: BookCatalogItem[] = [];
  const byTitle = new Map<string, BookCatalogItem>();
  const byFile = new Map<string, BookCatalogItem>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) continue;

    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());

    if (cells.length < 8) continue;
    const idx = Number.parseInt(cells[0], 10);
    if (!Number.isFinite(idx)) continue;

    const file = cells[1].replace(/^`|`$/g, "");
    const item: BookCatalogItem = {
      index: idx,
      file,
      title: cells[2],
      author: cells[3],
      format: cells[4],
      words: cells[5],
      lines: cells[6],
      targetChapters: cells[7],
      outlines: [],
    };
    books.push(item);
    byTitle.set(item.title.toLowerCase(), item);
    byFile.set(item.file.toLowerCase(), item);
  }

  let currentBook: BookCatalogItem | null = null;
  for (const rawLine of lines) {
    const sectionMatch = rawLine.match(/^###\s+(.+?)\s+\(`([^`]+)`\)/);
    if (sectionMatch) {
      const titleKey = sectionMatch[1].trim().toLowerCase();
      const fileKey = sectionMatch[2].trim().toLowerCase();
      currentBook = byFile.get(fileKey) ?? byTitle.get(titleKey) ?? null;
      continue;
    }

    if (currentBook) {
      const outlineMatch = rawLine.match(/^\s*-\s+`(L\d+)`\s+\(#{1,3}\)\s+(.+)$/);
      if (outlineMatch) {
        const heading = outlineMatch[2].replace(/\*\*/g, "").trim();
        if (heading.length > 2) {
          currentBook.outlines.push({
            line: outlineMatch[1],
            heading,
          });
        }
      }
    }
  }

  return books;
}

let cachedLibrary: { dir: string | null; mtimeMs: number; info: BookLibraryInfo } | null = null;

export function getBookLibraryInfo(): BookLibraryInfo {
  const directory = resolveBooksDirectory();
  if (!directory) {
    return { available: false, directory: null, books: [] };
  }

  const indexPath = path.join(directory, "INDEX.md");
  if (!fs.existsSync(indexPath)) {
    const mdFiles = fs
      .readdirSync(directory)
      .filter((name) => name.endsWith(".md") && name !== "INDEX.md")
      .sort();

    return {
      available: mdFiles.length > 0,
      directory,
      books: mdFiles.map((file, idx) => ({
        index: idx + 1,
        file,
        title: file.replace(/\.md$/, "").replace(/_/g, " "),
        author: "Local Library",
        format: "MD",
        words: "-",
        lines: "-",
        targetChapters: "-",
        outlines: [],
      })),
    };
  }

  const stat = fs.statSync(indexPath);
  if (cachedLibrary && cachedLibrary.dir === directory && cachedLibrary.mtimeMs === stat.mtimeMs) {
    return cachedLibrary.info;
  }

  const content = fs.readFileSync(indexPath, "utf8");
  const books = parseIndexMarkdown(content);
  const info: BookLibraryInfo = {
    available: books.length > 0,
    directory,
    books,
  };

  cachedLibrary = {
    dir: directory,
    mtimeMs: stat.mtimeMs,
    info,
  };

  return info;
}

export function buildBookContextForPrompt(userNote: string): string {
  const library = getBookLibraryInfo();
  if (!library.available || library.books.length === 0) {
    return "";
  }

  const catalogLines = library.books.map(
    (b) => `- ${b.title} (${b.author}) [${b.file}]`
  );

  const noteLower = userNote.toLowerCase();
  const expandedTerms = new Set<string>();
  for (const word of noteLower.split(/[^a-z0-9]+/)) {
    if (word.length >= 3) expandedTerms.add(word);
  }
  for (const group of Object.values(KEYWORD_ALIASES)) {
    if (group.some((term) => noteLower.includes(term))) {
      for (const term of group) expandedTerms.add(term);
    }
  }

  const matchedOutlines: Array<{ score: number; text: string }> = [];
  for (const book of library.books) {
    for (const outline of book.outlines) {
      const headingLower = outline.heading.toLowerCase();
      let score = 0;
      for (const term of expandedTerms) {
        if (headingLower.includes(term)) {
          score += 1;
        }
      }
      if (score > 0) {
        const entry: BookOutlineHeading = outline;
        matchedOutlines.push({
          score,
          text: `- ${book.title} (${entry.line}): ${entry.heading}`,
        });
      }
    }
  }

  matchedOutlines.sort((a, b) => b.score - a.score);
  const topOutlines = matchedOutlines.slice(0, 6).map((item) => item.text);

  const sections = [
    "Local Book Library Catalog (/sources/):",
    ...catalogLines,
  ];

  if (topOutlines.length > 0) {
    sections.push("", "Relevant Book Sections for Current Note:", ...topOutlines);
  }

  return sections.join("\n");
}
