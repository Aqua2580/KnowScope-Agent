import { AppShell } from "../components/app-shell";
import { KnowledgeChat } from "../components/knowledge-chat";

interface AskPageProps {
  searchParams: Promise<{ conversation?: string }>;
}

export default async function AskPage({ searchParams }: AskPageProps) {
  const { conversation } = await searchParams;
  return (
    <AppShell active="ask" currentConversationId={conversation}>
      <KnowledgeChat initialConversationId={conversation} />
    </AppShell>
  );
}
