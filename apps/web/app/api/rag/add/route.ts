import { NextResponse } from 'next/server';
import { addDocuments } from '../../../lib/rag-server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const docs = body.docs as { text: string; metadata?: Record<string, unknown> }[];
    if (!docs || !Array.isArray(docs) || docs.length === 0) {
      return NextResponse.json({ error: 'No docs provided' }, { status: 400 });
    }

    const added = await addDocuments(docs);
    return NextResponse.json({ added });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
