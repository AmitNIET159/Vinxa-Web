import { Suspense } from "react";
import { LiveRecordingWorkspace } from "@/components/live/live-recording-workspace";
import { PersistedMeetingLoader } from "@/components/meetings/persisted-meeting-loader";
import { getMockMeetingById, MOCK_MEETINGS } from "@/lib/mock-meetings";

export function generateStaticParams() {
  return MOCK_MEETINGS.map((meeting) => ({ id: meeting.id }));
}

function LiveRoomSkeleton() {
  return (
    <div className="min-h-screen bg-ivory">
      <div className="h-[68px] border-b border-border bg-white" />
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-5 py-8 lg:grid-cols-12">
        <div className="h-[540px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-8" />
        <div className="space-y-5 lg:col-span-4">
          <div className="h-[240px] animate-pulse rounded-[16px] border border-border bg-white" />
          <div className="h-[280px] animate-pulse rounded-[16px] border border-border bg-white" />
        </div>
      </div>
    </div>
  );
}

async function LiveMeetingResolver({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  const mockMeeting = getMockMeetingById(id);

  if (mockMeeting) {
    return <LiveRecordingWorkspace meeting={mockMeeting} />;
  }

  return <PersistedMeetingLoader meetingId={id} mode="live" />;
}

export default function LiveMeetingPage(
  props: PageProps<"/meetings/[id]/live">
) {
  return (
    <Suspense fallback={<LiveRoomSkeleton />}>
      <LiveMeetingResolver paramsPromise={props.params} />
    </Suspense>
  );
}
