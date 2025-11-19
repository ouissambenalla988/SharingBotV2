export class TTSService {
  static speakText(text: string, language: string = 'fr'): void {
    if ('speechSynthesis' in window) {
      // Arrêter toute lecture en cours
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = this.getLanguageCode(language);
      utterance.rate = 0.8;
      utterance.pitch = 1;
      utterance.volume = 1;
      
      window.speechSynthesis.speak(utterance);
    }
  }

  static stopSpeaking(): void {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  static isSpeaking(): boolean {
    return window.speechSynthesis.speaking;
  }

  private static getLanguageCode(lang: string): string {
    const codes: { [key: string]: string } = {
      'fr': 'fr-FR',
      'en': 'en-US',
      'ar': 'ar-SA'
    };
    return codes[lang] || 'fr-FR';
  }
}