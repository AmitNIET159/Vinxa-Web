import type { MockTranscriptLine } from "@/types/meeting";

export const MOCK_TRANSCRIPT_SCRIPT: MockTranscriptLine[] = [
  {
    id: "mock-1",
    speaker: "Speaker 1",
    text: "Thanks everyone for joining. Quick heads-up that Vinxa Live is running for our sprint alignment notes today.",
    delaySec: 0,
  },
  {
    id: "mock-2",
    speaker: "Speaker 2",
    text: "Sounds good. Let's focus on two priorities: locking the onboarding flow and agreeing on next week's release window.",
    delaySec: 0,
  },
  {
    id: "mock-3",
    speaker: "Speaker 1",
    text: "On onboarding, users drop off mostly when browser audio permissions aren't explained before the tab picker opens.",
    delaySec: 3,
  },
  {
    id: "mock-4",
    speaker: "Speaker 2",
    text: "Agreed. Let's keep the consent modal up front with the Share tab audio tip right above the confirmation checkbox.",
    delaySec: 7,
    signal: {
      type: "decision",
      summary: "Keep consent modal + browser-audio hint before live capture",
    },
  },
  {
    id: "mock-5",
    speaker: "Speaker 1",
    text: "Can we also verify whether Speaker 1 and Speaker 2 labels stay readable on narrower laptop screens?",
    delaySec: 11,
    signal: {
      type: "question",
      summary: "Verify speaker badge readability on narrower viewports",
    },
  },
  {
    id: "mock-6",
    speaker: "Speaker 2",
    text: "I'll audit the responsive breakpoints on the live timeline and push a spacing pass before tomorrow afternoon.",
    delaySec: 15,
    signal: {
      type: "action_item",
      summary: "Speaker 2 to audit responsive live timeline breakpoints",
    },
  },
  {
    id: "mock-7",
    speaker: "Speaker 1",
    text: "Perfect. Let's target Thursday 4 PM for the internal dogfood session so everyone can test highlight bookmarks.",
    delaySec: 19,
    signal: {
      type: "decision",
      summary: "Schedule internal dogfood session for Thursday 4:00 PM",
    },
  },
  {
    id: "mock-8",
    speaker: "Speaker 2",
    text: "Should we attach exported Markdown notes directly to our team wiki after the dogfood call?",
    delaySec: 23,
    signal: {
      type: "question",
      summary: "Attach exported Markdown summaries to team wiki post-dogfood?",
    },
  },
  {
    id: "mock-9",
    speaker: "Speaker 1",
    text: "Yes, let's make sure Speaker 1 owns drafting the dogfood test script and sharing the read-only recap link afterwards.",
    delaySec: 27,
    signal: {
      type: "action_item",
      summary: "Speaker 1 to draft dogfood test script and share recap",
    },
  },
  {
    id: "mock-10",
    speaker: "Speaker 2",
    text: "One last check: we're keeping the Signals panel subtle and scannable so it doesn't compete with the transcript.",
    delaySec: 32,
  },
];

export const MOCK_INTERIM_SNIPPETS: Array<{
  speaker: "Speaker 1" | "Speaker 2";
  text: string;
}> = [
  {
    speaker: "Speaker 1",
    text: "Let's double-check the browser tab audio prompt wording before we...",
  },
  {
    speaker: "Speaker 2",
    text: "Yes, keeping the timeline anchor steady makes scanning decisions much...",
  },
  {
    speaker: "Speaker 1",
    text: "I'll drop a quick highlight right here so we revisit this in...",
  },
];
