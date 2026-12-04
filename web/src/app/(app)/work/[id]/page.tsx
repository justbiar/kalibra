import { Workspace } from "./Workspace";

export default async function WorkspacePage({ params }: PageProps<"/work/[id]">) {
  const { id } = await params;
  return <Workspace id={id} />;
}
