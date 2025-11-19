import fs from 'fs/promises';
import path from 'path';

type DocRecord = {
  id: string;
  text: string;
  metadata?: Record<string, unknown>;
  embedding: number[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const INDEX_FILE = path.join(DATA_DIR, 'embeddings.json');

async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (e) {
    // ignore
  }
}

async function loadIndex(): Promise<DocRecord[]> {
  try {
    const raw = await fs.readFile(INDEX_FILE, 'utf8');
    return JSON.parse(raw) as DocRecord[];
  } catch (e) {
    return [];
  }
}

async function saveIndex(index: DocRecord[]) {
  await ensureDataDir();
  await fs.writeFile(INDEX_FILE, JSON.stringify(index, null, 2), 'utf8');
}

function dot(a: number[], b: number[]) {
  let s = 0;
  if (!a || !b) return 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    s += ai * bi;
  }
  return s;
}

function norm(v: number[]) {
  return Math.sqrt(v.reduce((s, x) => s + x * x, 0));
}

function cosine(a: number[], b: number[]) {
  const denom = norm(a) * norm(b);
  if (denom === 0) return 0;
  return dot(a, b) / denom;
}

export async function addDocuments(docs: { text: string; metadata?: Record<string, unknown> }[]) {
  if (!docs || docs.length === 0) return [];

  // Call local server embedding endpoint
  const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || ''}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts: docs.map((d) => d.text) }),
  });

  if (!res.ok) throw new Error('Failed to get embeddings from HuggingFace');
  const payload = await res.json();
  const embeddings: number[][] = payload.embeddings || [];

  const index = await loadIndex();

  const added: DocRecord[] = [];
  for (let i = 0; i < docs.length; i++) {
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const doc = docs[i] || { text: '', metadata: {} };
    const record: DocRecord = {
      id,
      text: doc.text,
      metadata: doc.metadata || {},
      embedding: embeddings[i] || [],
    };
    index.push(record);
    added.push(record);
  }

  await saveIndex(index);
  return added;
}

export async function search(query: string, topK = 5) {
  if (!query || query.trim().length === 0) return [];

  const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || ''}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts: [query] }),
  });
  if (!res.ok) throw new Error('Failed to get query embedding');
  const payload = await res.json();
  const qEmb: number[] = (payload.embeddings && payload.embeddings[0]) || [];

  const index = await loadIndex();
  const scored = index.map((d) => ({ score: cosine(qEmb, d.embedding), doc: d }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).map((s) => ({ id: s.doc.id, text: s.doc.text, metadata: s.doc.metadata, score: s.score }));
}
