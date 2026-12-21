// Continuous Spanish dictation, mapped to the notation the parser understands.
// The browser does the speech recognition; the mapping is deterministic, so a
// dictated step never becomes something the student did not say.

const NUMBERS = {
  cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7,
  ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
};

const PHRASES = [
  [/\blimite cuando ([a-z]) tiende a\b/g, ' lim $1 -> '],
  [/\blimite de ([a-z]) tendiendo a\b/g, ' lim $1 -> '],
  [/\blimite ([a-z]) flecha\b/g, ' lim $1 -> '],
  [/\bderivada (?:de|respecto de|con respecto a) ([a-z]) de\b/g, ' d/dx '],
  [/\bderivada de\b/g, ' d/dx '],
  [/\bintegral (?:de|indefinida de)\b/g, ' int '],
  [/\bintegral\b/g, ' int '],
  [/\bes igual a\b/g, ' = '],
  [/\bigual a\b/g, ' = '],
  [/\bigual\b/g, ' = '],
  [/\belevado al? cuadrado\b/g, ' ^2 '],
  [/\bal cuadrado\b/g, ' ^2 '],
  [/\bal cubo\b/g, ' ^3 '],
  [/\belevado al? cubo\b/g, ' ^3 '],
  [/\bdividido por\b/g, ' / '],
  [/\bdividido entre\b/g, ' / '],
  [/\bsobre\b/g, ' / '],
  [/\bentre\b/g, ' / '],
  [/\bmultiplicado por\b/g, ' * '],
  [/\bpor\b/g, ' * '],
  [/\bmas\b/g, ' + '],
  [/\bmenos\b/g, ' - '],
  [/\babre parentesis\b/g, ' ( '],
  [/\bcierra parentesis\b/g, ' ) '],
  [/\bparentesis\b/g, ' '],
  [/\bequis\b/g, ' x '],
  [/\bequi ?is\b/g, ' x '],
  [/\bcoma\b/g, ' , '],
];

export function normalizeDictation(text) {
  const stripped = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  let out = ` ${stripped} `;
  for (const [re, rep] of PHRASES) out = out.replace(re, rep);
  out = out.replace(/\b([a-z]+)\b/g, (word) => (NUMBERS[word] !== undefined ? String(NUMBERS[word]) : word));
  return out.replace(/\s+/g, ' ').trim();
}

class Dictation {
  constructor() {
    this.recognition = null;
    this.on = false;
  }

  async start({ onText, onError }) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      onError?.('este navegador no tiene reconocimiento de voz');
      return false;
    }
    const recognition = new Recognition();
    recognition.lang = 'es-AR';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) final += event.results[i][0].transcript;
      }
      if (final.trim()) onText(normalizeDictation(final));
    };
    recognition.onerror = (event) => onError?.(event.error);
    recognition.onend = () => { if (this.on) recognition.start(); };
    this.recognition = recognition;
    this.on = true;
    try {
      recognition.start();
      return true;
    } catch (err) {
      onError?.(err.message);
      return false;
    }
  }

  stop() {
    this.on = false;
    this.recognition?.stop();
  }
}

export const dictation = new Dictation();
