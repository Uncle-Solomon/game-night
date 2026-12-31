import { TvApp } from "@/components/TvApp";

export default async function Page({ params }: { params: Promise<{ pin: string }> }) {
  return <TvApp pin={(await params).pin} />;
}
