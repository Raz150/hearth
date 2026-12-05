import { LoadingBar } from "@/components/kit/progress";
import { Page, PageHeader } from "@/components/ui";

// The sheet takes a second or two to answer.
export default function Loading() {
  return (
    <Page>
      <PageHeader kicker="Reading the sheet" title="Money" />
      <LoadingBar label="Loading money" />
    </Page>
  );
}
