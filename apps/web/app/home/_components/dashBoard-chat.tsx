"use client";

import React, { useState, useRef, useEffect } from "react";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { Card } from "~/components/ui/card";
import Image from "next/image";
import logo from "../../public/img/sharingan.png";
import {
  ArrowUp,
  Mic,
  X,
  Paperclip,
  FileText,
  File,
  Eye,
  Volume2,
  VolumeX,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";

// Import des services
import { useOCR } from "../../hooks/use-ocr";
import { ASRService } from "../../lib/asr-service";
import { TTSService } from "../../lib/tts-service";
import { RAGClient } from "../../lib/rag-client";
import { LanguageDetector } from "../../lib/language-detector";

// Types
interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  files?: AttachedFile[];
  sources?: Array<{
    content: string;
    page: number;
    document: string;
    confidence: number;
  }>;
  language?: string;
}

interface AttachedFile {
  name: string;
  type: string;
  url: string;
  extractedText?: string;
}

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

interface SheetContentProps {
  children: React.ReactNode;
}

interface SheetHeaderProps {
  children: React.ReactNode;
}

interface SheetTitleProps {
  children: React.ReactNode;
}

interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  files?: AttachedFile[];
  sources?: Array<{
    content: string;
    page: number;
    document: string;
    confidence: number;
  }>;
  language?: string;
}

// Constante par défaut en dehors du composant pour éviter les problèmes de dépendance
const DEFAULT_WELCOME: Message = {
  id: 1,
  role: "assistant",
  content: "Bonjour ! Je suis l'assistant SharingBot. Comment puis-je vous aider aujourd'hui ?",
  language: "fr",
};

export function DashBoardChat() {

  // État initial avec valeur par défaut
  const [messages, setMessages] = useState<Message[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  
  // Hydratation depuis localStorage après le montage (uniquement côté client)
  useEffect(() => {
    try {
      const saved = localStorage.getItem('dashboard-chat-messages');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        } else {
          setMessages([DEFAULT_WELCOME]);
        }
      } else {
        setMessages([DEFAULT_WELCOME]);
      }
    } catch {
      // En cas d'erreur, utiliser les messages par défaut
      setMessages([DEFAULT_WELCOME]);
    }
    setIsHydrated(true);
  }, []);
  
  // Persistance de l'historique dans localStorage (seulement après hydratation)
  useEffect(() => {
    if (isHydrated && messages.length > 0) {
      try {
        localStorage.setItem('dashboard-chat-messages', JSON.stringify(messages));
      } catch {
        // ignore localStorage errors
      }
    }
  }, [messages, isHydrated]);

  // Fonction pour créer une nouvelle conversation
  const handleNewConversation = () => {
    setMessages([DEFAULT_WELCOME]);
    setInput("");
    setAttachedFiles([]);
    // Clear from localStorage
    try {
      localStorage.removeItem('dashboard-chat-messages');
    } catch {
      // ignore
    }
  };

  // Fonction pour supprimer la conversation (alias pour nouvelle conversation)
  const handleClearHistory = () => {
    if (confirm("Êtes-vous sûr de vouloir supprimer toute l'historique ? Cette action est irréversible.")) {
      handleNewConversation();
    }
  };
  
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [fileToPreview, setFileToPreview] = useState<AttachedFile | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [_language, setLanguage] = useState<"fr" | "en" | "ar">("fr");

  const { extractText, isLoading: isOCRLoading } = useOCR();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const asrServiceRef = useRef<ASRService | null>(null);

  // Initialisation du service ASR
  useEffect(() => {
    try {
      asrServiceRef.current = new ASRService();
    } catch (error) {
      console.error("❌ Erreur initialisation ASR:", error);
      setRecordingError("Service vocal non disponible - vérifiez la configuration");
    }

    return () => {
      // Nettoyage à la destruction du composant
      if (asrServiceRef.current) {
        asrServiceRef.current.cleanup();
      }
    };
  }, []);

  // Scroll automatique au dernier message
  useEffect(() => {
    // Utiliser requestAnimationFrame pour s'assurer que le DOM est rendu
    const scrollToBottom = () => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    };

    // Scroll immédiat
    scrollToBottom();

    // Scroll avec délai pour les animations
    const timer = setTimeout(scrollToBottom, 100);

    return () => clearTimeout(timer);
  }, [messages, isTyping]);

  // Gestion TTS
  useEffect(() => {
    const handleSpeechEnd = () => setIsSpeaking(false);
    window.speechSynthesis.addEventListener('end', handleSpeechEnd);
    
    return () => {
      window.speechSynthesis.removeEventListener('end', handleSpeechEnd);
      TTSService.stopSpeaking();
    };
  }, []);

  // Nettoyage des erreurs après 5 secondes
  useEffect(() => {
    if (recordingError) {
      const timer = setTimeout(() => setRecordingError(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [recordingError]);

  const handlePreviewFile = (file: AttachedFile) => {
    setFileToPreview(file);
    setIsSheetOpen(true);
  };

  const detectLanguageFromContent = (text: string, ocrTexts: string[] = []): 'fr' | 'en' | 'ar' => {
    const allText = [text, ...ocrTexts].filter(Boolean).join(' ');
    return LanguageDetector.detect(allText);
  };

  const handleSend = async () => {
    if (!input.trim() && attachedFiles.length === 0) return;

    let finalInput = input;
    const ocrTexts: string[] = [];

    // Traitement OCR des fichiers images
    if (attachedFiles.length > 0) {
      for (const file of attachedFiles) {
        if (file.extractedText) {
          ocrTexts.push(file.extractedText);
        }
      }
      
      // Ajouter les textes OCR à l'input
      ocrTexts.forEach((text, index) => {
        finalInput += `\n\n[Image ${index + 1}]: ${text}`;
      });
    }

    // Détection de langue
    const detectedLanguage = detectLanguageFromContent(input, ocrTexts);
    setLanguage(detectedLanguage);

    const userMessage: Message = {
      id: Date.now(),
      role: "user",
      content: finalInput,
      files: [...attachedFiles],
      language: detectedLanguage,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setAttachedFiles([]);
    setIsTyping(true);

    try {
      const ragResponse = await RAGClient.chat({
        query: finalInput,
        language: detectedLanguage,
        chatHistory: messages,
        useHybrid: true,
      });

      const botMessage: Message = {
        id: Date.now() + 1,
        role: "assistant",
        content: ragResponse.answer,
        sources: ragResponse.sources,
        language: ragResponse.language,
      };

      setMessages((prev) => [...prev, botMessage]);
    } catch (error) {
      console.error("Chat error:", error);
      
      const errorMessage: Message = {
        id: Date.now() + 1,
        role: "assistant",
        content: "Désolé, une erreur est survenue. Veuillez réessayer.",
        language: detectedLanguage,
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleVoiceRecord = async () => {
    if (!asrServiceRef.current) {
      setRecordingError("Service vocal non initialisé");
      return;
    }

    if (!isRecording) {
      try {
        setRecordingError(null);
        await asrServiceRef.current.startRecording();
        setIsRecording(true);
      } catch (error) {
        console.error("Recording error:", error);
        const errorMessage = error instanceof Error ? error.message : String(error);
        setRecordingError(errorMessage || "Erreur d'accès au microphone");
        setIsRecording(false);
      }
    } else {
      try {
        setIsRecording(false);
        const transcription = await asrServiceRef.current.stopAndTranscribe();
        
        setInput(prev => prev ? `${prev} ${transcription.text}` : transcription.text);
        setLanguage(transcription.language as "fr" | "en" | "ar");
        
        console.log("🎯 Transcription réussie:", transcription);
      } catch (error) {
        console.error("Transcription error:", error);
        const errorMessage = error instanceof Error ? error.message : String(error);
        setRecordingError(errorMessage || "Erreur lors de la transcription");
      }
    }
  };

  const handleTextToSpeech = (message: Message) => {
    if (isSpeaking) {
      TTSService.stopSpeaking();
      setIsSpeaking(false);
    } else {
      TTSService.speakText(message.content, message.language);
      setIsSpeaking(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const { files } = e.target;
    if (!files || files.length === 0) return;

    const newFiles: AttachedFile[] = await Promise.all(
      Array.from(files).map(async (file) => {
        const fileType = file.type.split("/")[0] || "file";
        const fileUrl = URL.createObjectURL(file);
        
        let extractedText: string | undefined;

        if (fileType === "image") {
          try {
            const ocrResult = await extractText(file);
            extractedText = ocrResult.text;
          } catch (error) {
            console.error("OCR extraction failed:", error);
            extractedText = "[Erreur lors de l'extraction du texte]";
          }
        }

        return {
          name: file.name,
          type: fileType,
          url: fileUrl,
          extractedText,
        };
      })
    );

    setAttachedFiles((prev) => [...prev, ...newFiles]);
    if (e.target) e.target.value = "";
  };

  const removeFile = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const triggerFileInput = () => fileInputRef.current?.click();

  const getFileIcon = (type: string) => {
    if (type === "image")
      return <Image src={logo} alt="" width={14} height={14} />;
    if (type === "application")
      return <FileText className="w-4 h-4 text-red-500" />;
    return <File className="w-4 h-4 text-gray-500 dark:text-gray-400" />;
  };

  const MessageBubble = ({ message }: { message: Message }) => (
    <div
      className={`flex gap-3 ${
        message.role === "user" ? "justify-end" : "justify-start"
      }`}
    >
      {message.role === "assistant" && (
        <div className="flex-shrink-0 w-7 h-7 rounded-lg bg-gradient-to-r from-blue-500 to-purple-500 flex items-center justify-center">
          <Image
            src={logo}
            alt="Logo"
            className="w-7 h-7 object-contain"
            style={{ maxWidth: "100%" }}
          />
        </div>
      )}
      <div className="max-w-[80%]">
        {message.files && message.files.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {message.files.map((file, index) => (
              <div
                key={index}
                className="flex items-center gap-2 bg-blue-50 dark:bg-blue-950 rounded-lg px-3 py-2 border border-blue-200 dark:border-blue-800 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors"
                onClick={() => handlePreviewFile(file)}
              >
                {getFileIcon(file.type)}
                <span className="text-xs text-blue-700 dark:text-blue-300 font-medium">
                  {file.name}
                </span>
                <Eye className="w-3 h-3 text-blue-500 ml-1" />
              </div>
            ))}
          </div>
        )}
        
        {message.role === "assistant" && message.sources && message.sources.length > 0 && (
          <div className="mb-2">
            <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
              Sources ({message.sources.length}):
            </div>
            <div className="flex flex-wrap gap-1">
              {message.sources.slice(0, 3).map((source, index) => (
                <div
                  key={index}
                  className="bg-green-50 dark:bg-green-950 text-green-700 dark:text-green-300 px-2 py-1 rounded text-xs border border-green-200 dark:border-green-800"
                >
                  {source.document} (p.{source.page})
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div
          className={`rounded-2xl px-4 py-3 ${
            message.role === "user"
              ? "bg-blue-500 text-white rounded-br-none"
              : "bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-100 rounded-tl-none"
          }`}
        >
          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            {message.content}
          </p>
        </div>
        
        {message.role === "assistant" && (
          <div className="flex justify-end mt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleTextToSpeech(message)}
              className="h-6 w-6 p-0"
            >
              {isSpeaking ? (
                <VolumeX className="w-3 h-3" />
              ) : (
                <Volume2 className="w-3 h-3" />
              )}
            </Button>
          </div>
        )}
      </div>
      {message.role === "user" && (
        <div className="flex-shrink-0 w-7 h-7 rounded-lg bg-gray-300 dark:bg-gray-600 flex items-center justify-center">
          <span className="text-white text-xs font-medium">U</span>
        </div>
      )}
    </div>
  );

  // Composants Sheet
  const Sheet = ({ open, onOpenChange, children }: SheetProps) => (
    <div className={`fixed inset-0 z-50 ${open ? 'block' : 'hidden'}`}>
      <div className="fixed inset-0 bg-black/50" onClick={() => onOpenChange(false)} />
      <div className="fixed top-0 right-0 bottom-0 w-96 bg-white dark:bg-gray-900 p-6 overflow-y-auto">
        {children}
      </div>
    </div>
  );

  const SheetContent = ({ children }: SheetContentProps) => <div>{children}</div>;
  const SheetHeader = ({ children }: SheetHeaderProps) => <div className="border-b pb-4 mb-4">{children}</div>;
  const SheetTitle = ({ children }: SheetTitleProps) => <h2 className="text-lg font-semibold">{children}</h2>;

  // Afficher un loader pendant l'hydratation
  if (!isHydrated) {
    return (
      <div className="w-full h-full flex flex-col bg-white dark:bg-gray-950 transition-colors">
        <div className="flex items-center gap-3 p-4 border-b border-gray-200 dark:border-gray-800">
          <Image src={logo} alt="Logo" width={32} height={32} />
          <h1 className="text-lg font-semibold">SharingBot AI</h1>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
            <p className="text-gray-500">Chargement...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-white dark:bg-gray-950 transition-colors">
      {/* En-tête - figé en haut */}
      <div className="sticky top-0 z-40 flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
        <div className="flex items-center gap-3">
          <Image src={logo} alt="Logo" width={32} height={32} />
          <h1 className="text-lg font-semibold">SharingBot AI</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleNewConversation}
            className="gap-2 text-gray-600 dark:text-gray-300 hover:text-blue-500 dark:hover:text-blue-400"
            title="Nouvelle conversation"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline text-xs">Nouveau</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClearHistory}
            className="gap-2 text-gray-600 dark:text-gray-300 hover:text-red-500 dark:hover:text-red-400"
            title="Supprimer l'historique"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline text-xs">Supprimer</span>
          </Button>
        </div>
      </div>

      {/* Affichage des erreurs d'enregistrement */}
      {recordingError && (
        <div className="mx-auto max-w-3xl mt-4 px-4">
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
            ❌ {recordingError}
          </div>
        </div>
      )}

      {/* Zone de chat - scrollable */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 flex flex-col"
      >
        <div className="space-y-6 flex flex-col">
          {messages.length === 1 && (
            <div className="flex flex-col items-center justify-center h-full text-center py-8">
              <Image src={logo} alt="Logo" width={80} height={80} />
              <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">
                Comment puis-je vous aider ?
              </h1>
              <p className="text-gray-500 dark:text-gray-400 mb-4">
                Je suis votre assistant SharingBot, prêt à vous aider avec vos documents.
              </p>
            </div>
          )}

          {messages
            .filter((m) => m.id !== 1 || messages.length > 1)
            .map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}

          {isTyping && (
            <div className="flex gap-3">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-r from-blue-500 to-purple-500 flex items-center justify-center">
                <Image src={logo} alt="Logo" width={24} height={24} />
              </div>
              <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl px-4 py-3">
                <div className="flex gap-1 items-center">
                  <div className="w-1.5 h-1.5 bg-gray-400 dark:bg-gray-500 rounded-full animate-bounce"></div>
                  <div className="w-1.5 h-1.5 bg-gray-400 dark:bg-gray-500 rounded-full animate-bounce delay-150"></div>
                  <div className="w-1.5 h-1.5 bg-gray-400 dark:bg-gray-500 rounded-full animate-bounce delay-300"></div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Zone d'entrée - figée en bas avec gradient de séparation */}
      <div className="sticky bottom-0 z-40 w-full bg-gradient-to-t from-white via-white to-transparent dark:from-gray-950 dark:via-gray-950 dark:to-transparent p-4 border-t border-gray-200 dark:border-gray-800">
        <div className="max-w-3xl mx-auto">
          <Card className="rounded-3xl shadow-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-2 transition-colors">
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 p-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 transition-colors mb-2 rounded-md">
                {attachedFiles.map((file, index) => (
                  <div
                    key={index}
                    onClick={() => handlePreviewFile(file)}
                    className="flex items-center gap-2 bg-blue-50 dark:bg-blue-950/40 rounded-full px-3 py-1.5 border border-blue-200 dark:border-blue-900 text-xs text-blue-700 dark:text-blue-300 font-medium group cursor-pointer transition-all hover:bg-blue-100 dark:hover:bg-blue-900/60"
                  >
                    {file.type === "image" && isOCRLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      getFileIcon(file.type)
                    )}
                    <span className="truncate max-w-[140px]">{file.name}</span>
                    {file.type === "image" && file.extractedText && (
                      <div className="w-2 h-2 bg-green-500 rounded-full" title="Texte extrait" />
                    )}
                    <Eye className="w-3 h-3 text-blue-500 opacity-80 group-hover:opacity-100 transition-opacity" />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFile(index);
                      }}
                      className="ml-1 text-blue-400 dark:text-blue-500 hover:text-red-600 dark:hover:text-red-500 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            
            <div className="flex items-end gap-1 p-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={triggerFileInput}
                className="h-9 w-9 text-gray-500 dark:text-gray-300 hover:text-blue-500"
                title="Attacher un fichier"
              >
                <Paperclip className="h-5 w-5 rotate-45" />
              </Button>
              
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                multiple
                accept="image/*,application/pdf,.doc,.docx"
                className="hidden"
              />

              <Button
                variant="ghost"
                size="icon"
                onClick={handleVoiceRecord}
                disabled={!asrServiceRef.current}
                className={`h-9 w-9 ${
                  isRecording 
                    ? "text-red-500 animate-pulse" 
                    : "text-gray-500 dark:text-gray-300 hover:text-blue-500"
                } ${!asrServiceRef.current ? "opacity-50 cursor-not-allowed" : ""}`}
                title={!asrServiceRef.current ? "Service vocal non disponible" : isRecording ? "Arrêter l'enregistrement" : "Démarrer l'enregistrement"}
              >
                <Mic className="h-5 w-5" />
              </Button>

              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Message SharingBot..."
                className="flex-1 resize-none min-h-12 max-h-40 border-none bg-transparent text-base text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus-visible:ring-0"
              />

              <Button
                onClick={handleSend}
                disabled={
                  (!input.trim() && attachedFiles.length === 0) || isTyping
                }
                size="icon"
                className="h-9 w-9 bg-blue-500 hover:bg-blue-600 rounded-full"
              >
                <ArrowUp className="h-5 w-5 text-white" />
              </Button>
            </div>

            <div className="flex items-center justify-center border-t border-gray-100 dark:border-gray-800 pt-1 px-1">
              <p className="text-center text-[10px] text-gray-400 dark:text-gray-600">
                AI-generated, for reference only • FR/EN/AR • OCR/ASR/TTS
              </p>
            </div>
          </Card>
        </div>
      </div>

      {/* Panneau de Prévisualisation */}
      <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              {fileToPreview
                ? `Aperçu : ${fileToPreview.name}`
                : "Aperçu du Fichier"}
            </SheetTitle>
          </SheetHeader>

          {fileToPreview && (
            <div className="mt-6 flex flex-col space-y-4">
              {fileToPreview.type === "image" ? (
                <>
                  <p className="text-sm text-gray-500">
                    Image : {fileToPreview.name}
                  </p>
                  <Image
                    src={fileToPreview.url}
                    alt={fileToPreview.name}
                    className="max-w-full max-h-96 object-contain rounded-lg"
                    width={400}
                    height={300}
                  />
                  {fileToPreview.extractedText && (
                    <div className="mt-4 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                      <h4 className="text-sm font-medium mb-2">Texte extrait (OCR) :</h4>
                      <p className="text-sm text-gray-600 dark:text-gray-300 whitespace-pre-wrap">
                        {fileToPreview.extractedText}
                      </p>
                    </div>
                  )}
                </>
              ) : fileToPreview.type === "application" &&
                fileToPreview.name.toLowerCase().endsWith(".pdf") ? (
                <div className="text-center p-6 bg-red-50 dark:bg-red-950 rounded-lg border border-red-200 dark:border-red-800">
                  <FileText className="w-10 h-10 text-red-500 mx-auto mb-3" />
                  <p className="text-lg font-medium text-gray-800 dark:text-gray-200">
                    Fichier PDF : {fileToPreview.name}
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-2">
                    Le rendu direct peut être instable. Cliquez pour ouvrir dans un nouvel onglet.
                  </p>
                  <Button asChild className="mt-4 bg-red-500 hover:bg-red-600">
                    <a
                      href={fileToPreview.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ouvrir le PDF
                    </a>
                  </Button>
                </div>
              ) : (
                <div className="text-center p-6 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                  <File className="w-10 h-10 text-gray-500 mx-auto mb-3" />
                  <p className="text-lg font-medium text-gray-800 dark:text-gray-200">
                    Fichier : {fileToPreview.name}
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-2">
                    Format non supporté pour un aperçu intégré.
                  </p>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}