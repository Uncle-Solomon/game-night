import { HostApp } from "@/components/HostApp";

export default async function Page({ params }: { params: Promise<{ pin: string }> }) {
  return <HostApp pin={(await params).pin} />;
}
