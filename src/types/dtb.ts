export interface MCOption {
  id: string;
  text: string;
  isCorrect: boolean;
  confidence?: string;
}

export interface ExamQuestion {
  number: number;
  type: 'richtig_falsch' | 'multiple_choice';
  question: string;
  isNewVariant: boolean;
  variantLabel: string | null;
  confidence?: string;
  options: MCOption[];
}

// Lesen
export interface LesenTeil1Item {
  number: number;
  statement: string;
  correctOption: string | null;
}

export interface LesenTeil1Option {
  id: string;
  title: string;
  body: string;
}

export interface LesenTeil1Variant {
  id: string;
  page: number;
  part: 'teil1';
  header: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  greenNotes: string[];
  items: LesenTeil1Item[];
  options: LesenTeil1Option[];
}

export interface LesenTeil2Variant {
  id: string;
  page: number;
  part: 'teil2';
  section: string;
  textPart: string | null;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  hasNewVariant: boolean;
  greenNotes: string[];
  subtitle: string | null;
  title: string | null;
  text: string;
  questions: ExamQuestion[];
}

export interface LesenTeil3Post {
  number: number;
  author: string;
  correctOption: string | null;
  text: string;
}

export interface LesenTeil3Reply {
  id: string;
  authorHeader: string;
  text: string;
  alternativeNote: string | null;
}

export interface LesenTeil3Variant {
  id: string;
  page: number;
  part: 'teil3';
  header: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  greenNotes: string[];
  posts: LesenTeil3Post[];
  replies: LesenTeil3Reply[];
}

export interface LesenTeil4Variant {
  id: string;
  pages: number[];
  part: 'teil4';
  header: string;
  topicHint: string | null;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  greenNotes: string[];
  protocolText: string;
  questions: ExamQuestion[];
}

export interface LesenDatabase {
  teil1: LesenTeil1Variant[];
  teil2: LesenTeil2Variant[];
  teil3: LesenTeil3Variant[];
  teil4: LesenTeil4Variant[];
}

// Beschwerde
export interface EmailBlock {
  greeting: string;
  closing: string | null;
  sender: string | null;
  text: string;
  underlinedKeyPoints?: string[];
}

export interface BeschwerdeTask {
  id: string;
  page: number;
  section: string;
  header: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  topic: string;
  hasNewVariant: boolean;
  greenNotes: string[];
  questions: ExamQuestion[];
  colleagueEmail: EmailBlock | null;
  customerComplaint: EmailBlock | null;
  sampleSolution: EmailBlock | null;
}

// Sprachbausteine
export interface SBTeil1Gap {
  number: number;
  correctOption: string;
  correctWord: string;
}

export interface SBTeil1Variant {
  id: string;
  page: number;
  part: 'teil1';
  header: string;
  title: string | null;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  greenNotes: string[];
  textWithGaps: string;
  gaps: SBTeil1Gap[];
  options: { id: string; word: string }[];
}

export interface SBTeil2Gap {
  number: number;
  options: MCOption[];
}

export interface SBTeil2Variant {
  id: string;
  page: number;
  part: 'teil2';
  header: string;
  title: string | null;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  greenNotes: string[];
  textWithGaps: string;
  gaps: SBTeil2Gap[];
}

export interface SprachbausteineDatabase {
  teil1: SBTeil1Variant[];
  teil2: SBTeil2Variant[];
}

// Schreiben (Forumsbeitrag)
export interface ForumsbeitragTopic {
  id: string;
  page: number;
  examCodes: string[];
  title: string;
  prompt: string;
  pairedBeschwerde: string | null;
}

export interface SchreibenDatabase {
  forumsbeitrag: ForumsbeitragTopic[];
  sampleForumsbeitrag: string;
  checklist: { id: string; label: string; hint: string }[];
}

// Hören + Telefonnotiz
export interface HoerenTeil1Variant {
  id: string;
  pages: number[];
  part: 'teil1';
  header: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  audioUrl: string | null;
  greenNotes: string[];
  dialogues: {
    label: string;
    transcript: string;
    questions: ExamQuestion[];
  }[];
}

export interface HoerenTeil2Variant {
  id: string;
  pages: number[];
  part: 'teil2';
  header: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  audioUrl: string | null;
  greenNotes: string[];
  options: { id: string; text: string }[];
  dialogues: {
    number: number;
    correctOption: string | null;
    transcript: string;
  }[];
}

export interface HoerenTeil3Variant {
  id: string;
  pages: number[];
  part: 'teil3';
  header: string;
  topic: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  audioUrl: string | null;
  greenNotes: string[];
  transcript: string;
  questions: ExamQuestion[];
}

export interface HoerenTeil4Variant {
  id: string;
  pages: number[];
  part: 'teil4';
  header: string;
  variant: string | null;
  variantNumber: number | null;
  confidence: string | null;
  isNewVariant: boolean;
  versionDate: string | null;
  audioUrl: string | null;
  greenNotes: string[];
  messages: {
    label: string;
    transcript: string;
    questions: ExamQuestion[];
  }[];
}

export interface TelefonnotizVariant {
  variantLabel: string | null;
  isNewVariant: boolean;
  audioUrl: string | null;
  transcript: string;
  solution: {
    category: string;
    name: string;
    phone: string;
    weitereInformationen: string[];
    zuErledigen: string;
  };
}

export interface TelefonnotizTask {
  id: string;
  page: number;
  header: string;
  topic: string;
  hasNewVariant: boolean;
  variants: TelefonnotizVariant[];
}

export interface HoerenDatabase {
  teil1: HoerenTeil1Variant[];
  teil2: HoerenTeil2Variant[];
  teil3: HoerenTeil3Variant[];
  teil4: HoerenTeil4Variant[];
  telefonnotiz: TelefonnotizTask[];
}

// Sprechen
export interface SprechenDatabase {
  teil1: {
    title: string;
    durationSeconds: number;
    topics: { number: number; prompt: string }[];
  };
  teil2: {
    title: string;
    durationSeconds: number;
    topics: { number: number; promptDe: string; hintRu: string | null }[];
  };
  teil3: {
    title: string;
    durationSeconds: number;
    situations: { number: number; description: string; stichpunkte: string[] }[];
  };
}

// Redemittel
export interface RedemittelPhrase {
  id: string;
  category: string;
  subcategory: string;
  de: string;
  ru: string;
  sourcePage: number;
}

// App & Gamification State
export type ModuleId =
  | 'dashboard'
  | 'daily-mix'
  | 'graveyard'
  | 'lesen'
  | 'beschwerde'
  | 'sprachbausteine'
  | 'hoeren'
  | 'sprechen'
  | 'redemittel';

export interface GraveyardItem {
  key: string;
  module: 'lesen' | 'beschwerde' | 'sprachbausteine' | 'hoeren';
  sourceLabel: string;
  question: string;
  contextSnippet?: string;
  options: MCOption[];
  wrongCount: number;
  redeemStreak: number;
  lastWrongAt: number;
  nextReviewAt: number;
}

export interface UserSettings {
  geminiApiKey: string;
  geminiModel: string;
  muted: boolean;
  ttsRate: number;
}

export interface UserProgress {
  xp: number;
  reputation: number; // 0..100
  streak: number;
  lastActiveDate: string | null; // YYYY-MM-DD
  completedIds: string[];
  flaggedNewIds: string[];
  graveyard: Record<string, GraveyardItem>;
  totalAnswered: number;
  totalCorrect: number;
  bestCombo: number;
  settings: UserSettings;
}

export interface QuickMixQuestion {
  key: string;
  module: 'lesen' | 'beschwerde' | 'sprachbausteine' | 'hoeren';
  sourceLabel: string;
  contextTitle: string;
  contextSnippet: string;
  question: string;
  options: MCOption[];
  isFromGraveyard?: boolean;
  isNewVariant?: boolean;
  variantLabel?: string | null;
}
