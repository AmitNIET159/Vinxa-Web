import { notFound } from "next/navigation";
import { SharedNotesView } from "@/components/notes/shared-notes-view";
import { getMockMeetingByShareToken, MOCK_MEETINGS } from "@/lib/mock-meetings";

export function generateStaticParams() {
  return MOCK_MEETINGS.filter((m) => m.isShared && m.shareToken).map(
    (meeting) => ({
      token: meeting.shareToken!,
    })
  );
}

export default async function SharedNotesPage(
  props: PageProps<"/share/[token]">
) {
  const { token } = await props.params;
  const meeting = getMockMeetingByShareToken(token);

  if (!meeting) {
    notFound();
  }

  return <SharedNotesView meeting={meeting} />;
}
