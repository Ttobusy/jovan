const PAGE = 1000;

interface Pageable<T> {
  range(from: number, to: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
}

/**
 * Every row of a query. Supabase returns at most 1,000 at a time and says
 * nothing about the rest, which would make any total added up from the list
 * quietly wrong. The query needs a unique final sort column.
 */
export async function allRows<T>(query: Pageable<T>): Promise<{ data: T[]; error: { message: string } | null }> {
  const data: T[] = [];
  for (;;) {
    const page = await query.range(data.length, data.length + PAGE - 1);
    if (page.error) return { data: [], error: page.error };
    data.push(...(page.data ?? []));
    if ((page.data ?? []).length < PAGE) return { data, error: null };
  }
}
