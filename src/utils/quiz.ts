import type { QuizQuestion } from '../types/lms';

/** A question being edited in QuizBuilder, with fixed-size answer slots. */
export interface QuizDraftQuestion {
  key: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

/**
 * Drops blank answer slots and moves the correct index to match, so the saved quiz
 * cannot be graded against the wrong answer.
 */
export function cleanQuizQuestions(drafts: QuizDraftQuestion[]): QuizQuestion[] {
  return drafts.map((draft, i) => {
    const label = `Question ${i + 1}`;
    const prompt = draft.prompt.trim();
    if (!prompt) throw new Error(`${label} needs question text.`);
    const kept = draft.options
      .map((text, originalIndex) => ({ text: text.trim(), originalIndex }))
      .filter((option) => option.text.length > 0);
    if (kept.length < 2) throw new Error(`${label} needs at least two answer options.`);
    const correctIndex = kept.findIndex((option) => option.originalIndex === draft.correctIndex);
    if (correctIndex === -1) throw new Error(`${label}: mark one of the filled-in answers as correct.`);
    return { id: draft.key, prompt, options: kept.map((option) => option.text), correctIndex };
  });
}
