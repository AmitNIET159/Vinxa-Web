import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SharedNotesView } from "@/components/notes/shared-notes-view";
import { mockToSharedMeetingDTO } from "@/lib/meeting-view-model";
import {
  getMockMeetingByShareToken,
  MOCK_MEETINGS,
} from "@/lib/mock-meetings";
import { getSharedMeetingByToken } from "@/lib/shared-meetings";

export function generateStaticParams() {
  return MOCK_MEETINGS.filter((m) => m.isShared && m.shareToken).map(
    (meeting) => ({
      token: meeting.shareToken!,
    })
  );
}

function SharedNotesSkeleton() {
  return (
    <div className="min-h-screen bg-ivory" aria-busy="true">
      <div className="h-[68px] border-b border-border bg-white" />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-6 py-10 lg:grid-cols-12">
        <div className="h-[460px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-7" />
        <div className="h-[460px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-5" />
      </div>
    </div>
  );
}

async function SharedNotesResolver({
  paramsPromise,
}: {
  paramsPromise: Promise<{ token: string }>;
}) {
  const { token } = await paramsPromise;
  const trimmedToken = token.trim();

  const mockMeeting = getMockMeetingByShareToken(trimmedToken);
  if (mockMeeting) {
    return <SharedNotesView meeting={mockToSharedMeetingDTO(mockMeeting)} />;
  }

  await connection();

  const sharedMeeting = await getSharedMeetingByToken(trimmedToken);
  if (!sharedMeeting) {
    notFound();
  }

  return <SharedNotesView meeting={sharedMeeting} />;
}

export default function SharedNotesPage(props: PageProps<"/share/[token]">) {
  return (
    <Suspense fallback={<SharedNotesSkeleton />}>
      <SharedNotesResolver paramsPromise={props.params} />
    </Suspense>
  );
}
