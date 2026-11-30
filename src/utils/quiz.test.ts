// Dependency-free checks, run with: bun src/utils/quiz.test.ts
import { cleanQuizQuestions } from './quiz';

let checks = 0;

function equal(actual: unknown, expected: unknown, label: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  checks += 1;
}

function throws(action: () => void, label: string) {
  try {
    action();
  } catch {
    checks += 1;
    return;
  }
  throw new Error(`${label}: expected it to throw`);
}

const [question] = cleanQuizQuestions([
  { key: 'q1', prompt: ' Pick one ', options: ['A', '', 'B', 'C'], correctIndex: 2 },
]);
equal(question.prompt, 'Pick one', 'prompt is trimmed');
equal(question.options, ['A', 'B', 'C'], 'blank options are dropped');
equal(question.correctIndex, 1, 'the correct index moves with its option');

throws(
  () => cleanQuizQuestions([{ key: 'q1', prompt: 'Pick one', options: ['A', '', 'B', 'C'], correctIndex: 1 }]),
  'a marked blank option is rejected',
);

console.log(`quiz: ${checks} checks passed`);
