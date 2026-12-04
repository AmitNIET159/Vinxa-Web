import { Suspense } from "react";
import { PersistedMeetingLoader } from "@/components/meetings/persisted-meeting-loader";
import { PostMeetingNotes } from "@/components/notes/post-meeting-notes";
import { getMockMeetingById, MOCK_MEETINGS } from "@/lib/mock-meetings";

export function generateStaticParams() {
  return MOCK_MEETINGS.map((meeting) => ({ id: meeting.id }));
}

function NotesSkeleton() {
  return (
    <div className="min-h-screen bg-ivory">
      <div className="h-[68px] border-b border-border bg-white" />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-6 py-10 lg:grid-cols-12">
        <div className="h-[460px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-7" />
        <div className="h-[460px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-5" />
      </div>
    </div>
  );
}

async function NotesResolver({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  const mockMeeting = getMockMeetingById(id);

  if (mockMeeting) {
    return <PostMeetingNotes meeting={mockMeeting} />;
  }

  return <PersistedMeetingLoader meetingId={id} mode="notes" />;
}

export default function PostMeetingNotesPage(
  props: PageProps<"/meetings/[id]">
) {
  return (
    <Suspense fallback={<NotesSkeleton />}>
      <NotesResolver paramsPromise={props.params} />
    </Suspense>
  );
}
