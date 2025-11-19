import { NextResponse } from 'next/server'

type EmbeddingRequest = {
  texts: string[]
}

export async function POST(request: Request) {
  try {
    const body: EmbeddingRequest = await request.json();
    const { texts } = body;

    if (!texts || !Array.isArray(texts) || texts.length === 0) {
      return NextResponse.json({ error: 'No texts provided' }, { status: 400 });
    }

    // Proxy to the local Python RAG service which uses sentence-transformers
    const RAG_URL = process.env.RAG_SERVICE_URL || 'http://localhost:8001';
    const res = await fetch(`${RAG_URL.replace(/\/$/, '')}/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts }),
    });

    if (!res.ok) {
      const txt = await res.text();
      return NextResponse.json({ error: 'Embeddings service error', details: txt }, { status: res.status });
    }

    const json = await res.json();
    return NextResponse.json(json);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
