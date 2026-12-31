import { redirect } from "next/navigation";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const values = await searchParams;
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string") query.append(name, value);
    else if (value) for (const item of value) query.append(name, item);
  }
  redirect(query.size ? `/?${query.toString()}` : "/");
}
