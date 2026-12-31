import { PlayApp } from "@/components/PlayApp";

export default async function Page({ params }: { params: Promise<{ pin: string }> }) {
  return <PlayApp pin={(await params).pin} />;
}
