import { Suspense } from "react";
import SessionApp from "@/components/SessionApp";

async function Session({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SessionApp id={id} />;
}

export default function SessionPage({ params }: PageProps<"/s/[id]">) {
  return (
    <Suspense fallback={null}>
      <Session params={params} />
    </Suspense>
  );
}
