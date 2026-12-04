import { redirect } from "next/navigation";

export default async function ExpertPoolRedirect({ params }: PageProps<"/expert/[id]">) {
  const { id } = await params;
  redirect(`/work/${id}`);
}
