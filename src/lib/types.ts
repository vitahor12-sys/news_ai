export type BroadcastLanguage = "km" | "en" | "bilingual";

export type SlideVisualMode =
  | "uploaded_image"
  | "source_screenshot"
  | "editorial_photo";

export interface GroundedSource {
  id: string;
  index: number;
  title: string;
  url: string;
  resolvedUrl: string;
  domain: string;
  description: string;
  imageUrl: string | null;
  publishedDate: string | null;
  faviconUrl: string | null;
}

export interface SlideItem {
  id: string;
  slideNumber: number;
  sectionLabel: string;
  headline: string;
  narration: string;
  caption: string;
  bulletPoints: string[];
  keyStat: string;
  durationSec: number;
  visualMode: SlideVisualMode;
  sourceIndex: number;
  imageSearchQuery: string;
  /** Resolved image URL (either /api/image-proxy?url=... or data URL or /samples/...) */
  imageUrl: string | null;
  /** Optional custom uploaded image override (data URL) */
  customImageUrl?: string | null;
  /** Synthesized audio payload */
  audioBase64?: string | null;
  audioMimeType?: string | null;
  audioDurationSec?: number | null;
  audioProvider?: "edge-tts" | "gemini-tts" | "gemini-tts-fallback" | null;
}

export interface BroadcastProject {
  id: string;
  createdAt: string;
  broadcastTitle: string;
  executiveSummary: string;
  detectedImageTopic: string;
  fullArticle: string;
  language: BroadcastLanguage;
  targetMinutes: number;
  voiceId: string;
  userPrompt: string;
  uploadedImagePreview: string;
  searchQueries: string[];
  sources: GroundedSource[];
  slides: SlideItem[];
}

export interface VoiceOption {
  id: string;
  label: string;
  nativeLabel: string;
  language: string;
  engine: "edge-tts" | "gemini-tts";
  gender: "female" | "male";
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "km-KH-SreymomNeural",
    label: "Sreymom (Khmer Female)",
    nativeLabel: "ស្រីមុំ · ភាសាខ្មែរ (Edge TTS)",
    language: "km",
    engine: "edge-tts",
    gender: "female",
  },
  {
    id: "km-KH-PisethNeural",
    label: "Piseth (Khmer Male)",
    nativeLabel: "ពិសិដ្ឋ · ភាសាខ្មែរ (Edge TTS)",
    language: "km",
    engine: "edge-tts",
    gender: "male",
  },
  {
    id: "en-US-AriaNeural",
    label: "Aria (English Female)",
    nativeLabel: "Aria · English News (Edge TTS)",
    language: "en",
    engine: "edge-tts",
    gender: "female",
  },
  {
    id: "en-US-AndrewNeural",
    label: "Andrew (English Male)",
    nativeLabel: "Andrew · English News (Edge TTS)",
    language: "en",
    engine: "edge-tts",
    gender: "male",
  },
  {
    id: "th-TH-PremwadeeNeural",
    label: "Premwadee (Thai Female)",
    nativeLabel: "Premwadee · ไทย (Edge TTS)",
    language: "th",
    engine: "edge-tts",
    gender: "female",
  },
  {
    id: "vi-VN-HoaiMyNeural",
    label: "HoaiMy (Vietnamese Female)",
    nativeLabel: "HoaiMy · Tiếng Việt (Edge TTS)",
    language: "vi",
    engine: "edge-tts",
    gender: "female",
  },
  {
    id: "gemini:Kore",
    label: "Kore (Gemini Anchor Female)",
    nativeLabel: "Kore · Gemini News Anchor (Female)",
    language: "multi",
    engine: "gemini-tts",
    gender: "female",
  },
  {
    id: "gemini:Charon",
    label: "Charon (Gemini Anchor Male)",
    nativeLabel: "Charon · Gemini News Anchor (Male)",
    language: "multi",
    engine: "gemini-tts",
    gender: "male",
  },
];

export interface SamplePreset {
  id: string;
  titleKm: string;
  titleEn: string;
  category: string;
  imagePath: string;
  promptKm: string;
  promptEn: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: "weather-pp",
    titleKm: "ការព្យាករណ៍អាកាសធាតុថ្ងៃនេះ",
    titleEn: "Cambodia Weather Forecast Today",
    category: "Weather · អាកាសធាតុ",
    imagePath: "/samples/weather.jpg",
    promptKm:
      "សូមរៀបរាប់លម្អិតអំពីស្ថានភាពអាកាសធាតុថ្ងៃនេះនៅកម្ពុជា និងភ្នំពេញ រួមមានសីតុណ្ហភាព សំណើម កម្លាំងខ្យល់ លទ្ធភាពភ្លៀងធ្លាក់តាមតំបន់ និងការណែនាំសុវត្ថិភាពសម្រាប់ប្រជាពលរដ្ឋក្នុងការធ្វើដំណើរ។",
    promptEn:
      "Provide a detailed 5-minute weather briefing for Cambodia and Phnom Penh today, covering temperatures, humidity, rainfall probability across regions, and practical travel safety advisories.",
  },
  {
    id: "economy-kh",
    titleKm: "ព័ត៌មានសេដ្ឋកិច្ច និងទីផ្សារថ្ងៃនេះ",
    titleEn: "Economy & Regional Market Update",
    category: "Economy · សេដ្ឋកិច្ច",
    imagePath: "/samples/economy.jpg",
    promptKm:
      "សូមស្រាវជ្រាវ និងសង្ខេបព័ត៌មានសេដ្ឋកិច្ច ទីផ្សារមាស ប្រេង និងការវិនិយោគថ្មីៗនៅកម្ពុជា និងតំបន់អាស៊ានថ្ងៃនេះ ដោយពន្យល់ពីផលប៉ះពាល់ចំពោះអាជីវកម្ម និងប្រជាជនទូទៅ។",
    promptEn:
      "Research and synthesize today's economic, gold, oil, and investment news across Cambodia and ASEAN, explaining key impacts for local businesses and consumers.",
  },
  {
    id: "tech-ai",
    titleKm: "បច្ចេកវិទ្យា និង AI ថ្មីៗថ្ងៃនេះ",
    titleEn: "Global AI & Tech News Briefing",
    category: "Technology · បច្ចេកវិទ្យា",
    imagePath: "/samples/tech.jpg",
    promptKm:
      "សូមស្វែងរកព័ត៌មានបច្ចេកវិទ្យា និងបញ្ញាសិប្បនិម្មិត (AI) លេចធ្លោបំផុតប្រចាំថ្ងៃនេះ បញ្ចូលគ្នាជាអត្ថបទវិភាគស៊ីជម្រៅរយៈពេល ៥ នាទី ដោយភ្ជាប់ឧទាហរណ៍ជាក់ស្តែង និងនិន្នាការនាពេលអនាគត។",
    promptEn:
      "Synthesize today's top breaking Artificial Intelligence and technology stories into an insightful 5-minute broadcast report with real-world examples and industry outlook.",
  },
];
