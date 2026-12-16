
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function TestConnection() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .limit(1);

  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">
        Gamebook Connection Test
      </h1>

      {error ? (
        <p className="mt-4 text-red-600">
          Database error: {error.message}
        </p>
      ) : (
        <p className="mt-4 text-green-600">
          Supabase database connection successful!
        </p>
      )}

      <p>Profiles found: {data?.length ?? 0}</p>
    </main>
  );
}
