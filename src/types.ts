export type StudyMode = 'live-board' | 'notes' | 'flashcards' | 'quiz' | 'cloze';

export type SourceKind =
  | 'notes'
  | 'photo'
  | 'pdf'
  | 'video'
  | 'youtube'
  | 'website';

export interface SourceSubItem {
  title: string;
  url?: string;
  summary?: string;
}

export interface KnowledgeSource {
  id: string;
  kind: SourceKind;
  title: string;
  url?: string;
  previewUrl?: string;
  extractedNotes: string;
  subItems?: SourceSubItem[];
  enabled: boolean;
  addedAt: string;
}

export interface DiagramNode {
  label: string;
  detail?: string;
}

export interface GraphCurveData {
  xLabel: string;
  yLabel: string;
  points: [number, number][];
  highlightLabel?: string;
}

export type BoardStep =
  | {
      type: 'heading';
      tag?: string;
      text: string;
      voice: string;
    }
  | {
      type: 'bullet';
      items: string[];
      voice: string;
    }
  | {
      type: 'formula';
      label?: string;
      equation: string;
      keyNote?: string;
      voice: string;
    }
  | {
      type: 'worked-example';
      title: string;
      given: string;
      steps: string[];
      answer: string;
      voice: string;
    }
  | {
      type: 'diagram';
      title: string;
      kind: 'flow' | 'mindmap' | 'graph' | 'timeline';
      caption?: string;
      nodes?: DiagramNode[];
      curvePoints?: GraphCurveData;
      voice: string;
    }
  | {
      type: 'table';
      headers: string[];
      rows: string[][];
      voice: string;
    }
  | {
      type: 'callout';
      title?: string;
      text: string;
      voice: string;
    }
  | {
      type: 'question';
      prompt: string;
      options: string[];
      correctIndex: number;
      hint?: string;
      explanation: string;
      sourceRef?: string;
      voice: string;
    };

export interface NoteSection {
  index: string;
  label: string;
  title: string;
  bullets: string[];
  formula?: string;
  sourceTag?: string;
}

export type FlashcardBucket = 'Unfamiliar' | 'Learning' | 'Familiar' | 'Mastered';

export interface FlashcardItem {
  front: string;
  back: string;
  status: FlashcardBucket;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ClozeItem {
  sentence: string;
  answer: string;
  hint: string;
}

export interface StudyLesson {
  subjectId: string;
  title: string;
  rawNotes: string;
  boardSteps: BoardStep[];
  notesSections: NoteSection[];
  flashcards: FlashcardItem[];
  quiz: QuizQuestion[];
  cloze: ClozeItem[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sourceMatch?: string;
  thumbUrl?: string;
  timestamp: string;
}

export interface SketchPoint {
  x: number;
  y: number;
}

export interface SketchStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  points: SketchPoint[];
}
