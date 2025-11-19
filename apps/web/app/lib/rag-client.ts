export type RagResult = {
  id: string;
  text: string;
  metadata?: Record<string, unknown>;
  score?: number;
}

export async function ragAdd(docs: { text: string; metadata?: Record<string, unknown> }[]) {
  const res = await fetch('/api/rag/add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docs }),
  });
  return res.json();
}

export async function ragSearch(query: string, topK = 5): Promise<RagResult[]> {
  const res = await fetch('/api/rag/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, topK }),
  });
  const json = await res.json();
  return json.results || [];
}

// High-level client used by the dashboard. It performs a retrieval and returns a
// formatted answer plus sources. Currently it does simple aggregation of
// retrieved passages; you can later replace the generation step with a server-side
// LLM call for better answers.

interface RAGRequest {
  query: string;
  language: string;
  chatHistory?: Array<{ role: string; content: string }>;
  useHybrid?: boolean;
}

interface RAGResponse {
  answer: string;
  sources: Array<{
    content: string;
    page: number;
    document: string;
    confidence: number;
  }>;
  confidence: number;
  language: string;
}

export class RAGClient {
  private static readonly API_URL = process.env.NEXT_PUBLIC_FASTAPI_URL || 'http://localhost:8000';

  static async chat(request: RAGRequest): Promise<RAGResponse> {
    try {
      // If no external API configured, perform local retrieval using ragSearch
      if (!this.API_URL || this.API_URL.includes('localhost')) {
        try {
          const results = await ragSearch(request.query, 5);
          if (!results || results.length === 0) {
            return {
              answer: "Désolé, je n'ai trouvé aucun passage pertinent.",
              sources: [],
              confidence: 0.0,
              language: request.language,
            };
          }

          const snippets = results.map((r, i) => `${i + 1}. ${r.text.slice(0, 600)}`);
          const answer = `Voici les passages récupérés (${results.length}):\n\n${snippets.join('\n\n')}\n\nVous pouvez demander un résumé ou poser une question plus précise.`;

          const sources = results.map((r) => ({
            content: r.text,
            page: 1,
            document: String(r.metadata?.name || 'document'),
            confidence: r.score || 0,
          }));

          return {
            answer,
            sources,
            confidence: 0.8,
            language: request.language,
          };
        } catch (e) {
          console.warn('Local ragSearch failed, falling back to mock:', e);
          return this.mockResponse(request);
        }
      }

      const response = await fetch(`${this.API_URL}/api/rag/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      console.error('❌ Erreur RAG:', error);
      return this.mockResponse(request);
    }
  }

  private static mockResponse(request: RAGRequest): RAGResponse {
    const responses = {
      fr: {
        answer: "Je suis votre assistant SharingBot. J'ai bien reçu votre question et je traite les informations. Pour une réponse complète, le service RAG backend doit être configuré.",
        sources: [
          {
            content: "Documentation technique - Section assistance",
            page: 1,
            document: "Guide_Utilisateur.pdf",
            confidence: 0.9
          }
        ]
      },
      en: {
        answer: "I am your SharingBot assistant. I have received your question and I'm processing the information. For a complete answer, the RAG backend service needs to be configured.",
        sources: [
          {
            content: "Technical Documentation - Assistance section", 
            page: 1,
            document: "User_Guide.pdf",
            confidence: 0.9
          }
        ]
      },
      ar: {
        answer: "أنا مساعدك SharingBot. لقد تلقيت سؤالك وأنا أعالج المعلومات. للحصول على إجابة كاملة، يجب تكوين خدمة RAG الخلفية.",
        sources: [
          {
            content: "الوثائق التقنية - قسم المساعدة",
            page: 1,
            document: "دليل_المستخدم.pdf",
            confidence: 0.9
          }
        ]
      }
    };

    const lang = request.language as 'fr' | 'en' | 'ar';
    const response = responses[lang] || responses.en;

    return {
      ...response,
      confidence: 0.8,
      language: request.language
    };
  }
}