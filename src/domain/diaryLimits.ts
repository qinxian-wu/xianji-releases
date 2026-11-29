// Shared by inputs, validation and AI requests; enlarging storage must not leave
// an older input limit silently clipping the user's text.
export const diaryLimits = {
  fragment: 4000,
  fragments: 8000,
  content: 200000,
  question: 16000,
  capturedNote: 2000,
  capturedNotes: 400,
  messages: 4000,
  sourceFragments: 800,
} as const;
