import type { MockMeeting } from "@/types/meeting";

export const MOCK_MEETINGS: MockMeeting[] = [
  {
    id: "demo-id",
    shareToken: "demo-token",
    isShared: true,
    title: "Q1 Onboarding & Release Alignment",
    dateLabel: "Dec 4, 2026 · 10:30 AM",
    durationSec: 2540,
    sourceMode: "tab_and_mic",
    status: "completed",
    speakers: [
      { label: "Speaker 1", displayName: "Maya Chen" },
      { label: "Speaker 2", displayName: "Devon Brooks" },
    ],
    summary:
      "The team aligned on simplifying pre-recording consent before browser tab capture and locked Thursday at 4:00 PM for an internal dogfood session. Both speakers confirmed that responsive transcript timeline spacing and read-only note sharing are the top priorities ahead of release.",
    takeaways: [
      "Keep the consent checkbox and Share tab audio tip visible before launching browser capture.",
      "Maintain high-contrast Speaker 1 / Speaker 2 timeline pills across smaller laptop screens.",
      "Use read-only shared note links for async stakeholder reviews after internal dogfooding.",
    ],
    decisions: [
      {
        id: "dec-1",
        text: "Keep the consent modal and Share tab audio instruction mandatory before opening the live room.",
        timestampSec: 185,
        transcriptId: "tr-4",
      },
      {
        id: "dec-2",
        text: "Schedule the internal dogfood review for Thursday at 4:00 PM.",
        timestampSec: 642,
        transcriptId: "tr-7",
      },
      {
        id: "dec-3",
        text: "Keep the Signals rail compact so Decisions and Action Items never crowd the main timeline.",
        timestampSec: 1120,
        transcriptId: "tr-10",
      },
    ],
    actionItems: [
      {
        id: "act-1",
        task: "Audit responsive breakpoints on the live vertical timeline and finalize spacing.",
        owner: "Devon Brooks",
        speaker: "Speaker 2",
        completed: false,
        timestampSec: 495,
        transcriptId: "tr-6",
      },
      {
        id: "act-2",
        task: "Draft the Thursday dogfood test script and distribute the read-only share link afterward.",
        owner: "Maya Chen",
        speaker: "Speaker 1",
        completed: false,
        timestampSec: 890,
        transcriptId: "tr-9",
      },
      {
        id: "act-3",
        task: "Verify Markdown export formatting for executive summaries and action item tables.",
        owner: "Devon Brooks",
        speaker: "Speaker 2",
        completed: true,
        timestampSec: 760,
        transcriptId: "tr-8",
      },
    ],
    highlights: [
      {
        id: "hl-1",
        timestampSec: 185,
        speaker: "Speaker 2",
        text: "Agreed. Keep the consent modal up front with the Share tab audio tip right above the confirmation checkbox.",
      },
      {
        id: "hl-2",
        timestampSec: 642,
        speaker: "Speaker 1",
        text: "Let's target Thursday 4:00 PM for the internal dogfood session so everyone can test highlight bookmarks.",
      },
    ],
    transcript: [
      {
        id: "tr-1",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 12,
        text: "Thanks everyone for joining. Quick heads-up that Vinxa Live is capturing our sprint alignment notes today.",
      },
      {
        id: "tr-2",
        speaker: "Speaker 2",
        speakerName: "Devon Brooks",
        timestampSec: 48,
        text: "Sounds good. Let's focus on two priorities: locking the onboarding flow and agreeing on next week's release window.",
      },
      {
        id: "tr-3",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 112,
        text: "On onboarding, users mostly hesitate when browser audio permissions aren't explained before the tab picker opens.",
      },
      {
        id: "tr-4",
        speaker: "Speaker 2",
        speakerName: "Devon Brooks",
        timestampSec: 185,
        isHighlighted: true,
        text: "Agreed. Keep the consent modal up front with the Share tab audio tip right above the confirmation checkbox.",
        signal: {
          type: "decision",
          summary: "Consent modal + Share tab audio tip stays mandatory pre-call",
        },
      },
      {
        id: "tr-5",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 320,
        text: "Can we also verify whether Speaker 1 and Speaker 2 labels stay readable on narrower 13-inch laptop screens?",
        signal: {
          type: "question",
          summary: "Check speaker badge readability on 13-inch laptop screens",
        },
      },
      {
        id: "tr-6",
        speaker: "Speaker 2",
        speakerName: "Devon Brooks",
        timestampSec: 495,
        text: "I'll audit the responsive breakpoints on the live vertical timeline and push a spacing pass before tomorrow afternoon.",
        signal: {
          type: "action_item",
          summary: "Devon to audit responsive live timeline breakpoints",
        },
      },
      {
        id: "tr-7",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 642,
        isHighlighted: true,
        text: "Let's target Thursday 4:00 PM for the internal dogfood session so everyone can test highlight bookmarks.",
        signal: {
          type: "decision",
          summary: "Internal dogfood scheduled for Thursday 4:00 PM",
        },
      },
      {
        id: "tr-8",
        speaker: "Speaker 2",
        speakerName: "Devon Brooks",
        timestampSec: 760,
        text: "I'll also verify Markdown export formatting so our team wiki gets clean summary and action-item tables after the call.",
      },
      {
        id: "tr-9",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 890,
        text: "Great, I'll own drafting the Thursday dogfood test script and sharing the read-only recap link afterwards.",
        signal: {
          type: "action_item",
          summary: "Maya to draft dogfood test script and share recap link",
        },
      },
      {
        id: "tr-10",
        speaker: "Speaker 2",
        speakerName: "Devon Brooks",
        timestampSec: 1120,
        text: "One last check: keeping the Signals rail compact ensures Decisions and Action Items never compete with the main transcript.",
      },
    ],
  },
  {
    id: "design-crit-02",
    shareToken: "design-crit-token",
    isShared: true,
    title: "Editorial Control Bar & Typography Critique",
    dateLabel: "Dec 3, 2026 · 3:15 PM",
    durationSec: 1680,
    sourceMode: "tab_and_mic",
    status: "completed",
    speakers: [
      { label: "Speaker 1", displayName: "Elena Park" },
      { label: "Speaker 2", displayName: "Sam Rivera" },
    ],
    summary:
      "Reviewed the warm ivory editorial layout against broadcast monitoring controls. Confirmed coral red will remain strictly scoped to the active REC badge, while fresh lime anchors bookmarked moments and action tags.",
    takeaways: [
      "Reserve coral #FF5C5C exclusively for live recording indicators.",
      "Use tabular monospace numerals for elapsed time and timeline timestamps.",
    ],
    decisions: [
      {
        id: "dc-1",
        text: "Standardize card radius at 16px with 1px ink-tinted borders across all views.",
        timestampSec: 210,
        transcriptId: "dtr-2",
      },
    ],
    actionItems: [
      {
        id: "da-1",
        task: "Replace neutral timestamps with JetBrains Mono tabular numerals.",
        owner: "Sam Rivera",
        speaker: "Speaker 2",
        completed: true,
        timestampSec: 440,
        transcriptId: "dtr-3",
      },
      {
        id: "da-2",
        task: "Verify contrast ratios on aqua and lime pill badges.",
        owner: "Elena Park",
        speaker: "Speaker 1",
        completed: false,
        timestampSec: 690,
        transcriptId: "dtr-4",
      },
    ],
    highlights: [
      {
        id: "dhl-1",
        timestampSec: 210,
        speaker: "Speaker 1",
        text: "Keeping #FF5C5C strictly for the REC indicator stops users from confusing delete actions with live capture.",
      },
    ],
    transcript: [
      {
        id: "dtr-1",
        speaker: "Speaker 1",
        speakerName: "Elena Park",
        timestampSec: 34,
        text: "Let's walk through the updated warm ivory palette and check hierarchy on the top control strip.",
      },
      {
        id: "dtr-2",
        speaker: "Speaker 2",
        speakerName: "Sam Rivera",
        timestampSec: 210,
        isHighlighted: true,
        text: "Keeping #FF5C5C strictly for the REC indicator stops users from confusing delete actions with live capture. Let's also lock 16px card corners.",
      },
      {
        id: "dtr-3",
        speaker: "Speaker 2",
        speakerName: "Sam Rivera",
        timestampSec: 440,
        text: "I'll switch every elapsed timer and transcript marker to tabular monospace numerals today.",
      },
      {
        id: "dtr-4",
        speaker: "Speaker 1",
        speakerName: "Elena Park",
        timestampSec: 690,
        text: "And I'll run a contrast check on the aqua and lime badges before we freeze tokens.",
      },
    ],
  },
  {
    id: "customer-acme-03",
    isShared: false,
    title: "Customer Discovery · AcmeOps Weekly Ops",
    dateLabel: "Dec 2, 2026 · 1:00 PM",
    durationSec: 1920,
    sourceMode: "mic_only",
    status: "completed",
    speakers: [
      { label: "Speaker 1", displayName: "Maya Chen" },
      { label: "Speaker 2", displayName: "Jordan Patel (AcmeOps)" },
    ],
    summary:
      "AcmeOps leadership needs single-click read-only links for engineering managers who do not want another SaaS login. Highlighting moments mid-call was rated their highest-value workflow.",
    takeaways: [
      "External stakeholders prefer read-only share links without mandatory sign-in.",
      "Mid-call bookmarking saves 15+ minutes of post-call scrubbing.",
    ],
    decisions: [
      {
        id: "ac-1",
        text: "Prioritize zero-login read-only shared notes view for external stakeholders.",
        timestampSec: 510,
        transcriptId: "atr-2",
      },
    ],
    actionItems: [
      {
        id: "aa-1",
        task: "Send AcmeOps a sample read-only notes link for feedback.",
        owner: "Maya Chen",
        speaker: "Speaker 1",
        completed: false,
        timestampSec: 980,
        transcriptId: "atr-3",
      },
    ],
    highlights: [
      {
        id: "ahl-1",
        timestampSec: 510,
        speaker: "Speaker 2",
        text: "If our VPs can open a clean read-only link with decisions and owners right at the top, adoption is immediate.",
      },
    ],
    transcript: [
      {
        id: "atr-1",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 25,
        text: "Thanks for making time Jordan—how does your ops team circulate meeting notes today?",
      },
      {
        id: "atr-2",
        speaker: "Speaker 2",
        speakerName: "Jordan Patel (AcmeOps)",
        timestampSec: 510,
        isHighlighted: true,
        text: "If our VPs can open a clean read-only link with decisions and owners right at the top, adoption is immediate.",
      },
      {
        id: "atr-3",
        speaker: "Speaker 1",
        speakerName: "Maya Chen",
        timestampSec: 980,
        text: "I'll send over a sample shared notes link this week so your team can test the layout.",
      },
    ],
  },
];

export function getMockMeetingById(id: string): MockMeeting | undefined {
  return MOCK_MEETINGS.find((meeting) => meeting.id === id);
}

export function getMockMeetingByShareToken(
  token: string
): MockMeeting | undefined {
  return MOCK_MEETINGS.find(
    (meeting) => meeting.isShared && meeting.shareToken === token
  );
}
