import { NextResponse } from 'next/server';
import { search } from '../../../lib/rag-server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const query = body.query as string;
    const topK = body.topK ? Number(body.topK) : 5;
    if (!query) return NextResponse.json({ error: 'Missing query' }, { status: 400 });

    const results = await search(query, topK);
    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
