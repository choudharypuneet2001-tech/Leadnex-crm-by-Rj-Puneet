const DEFAULT_PAGE_SIZE = 1000;
const MAX_ROWS_GUARD = 50000;

export interface PaginatedQueryResult<T> {
  data: T[] | null;
  count?: number | null;
  error: unknown;
}

/**
 * Fetches all rows from a PostgREST query by reading page 0 with `count: 'exact'`,
 * then fetching all remaining pages in parallel instead of sequentially.
 */
export async function fetchAllParallel<T = Record<string, unknown>>(
  label: string,
  buildPageQuery: (
    from: number,
    to: number,
    withCount: boolean,
  ) => PromiseLike<PaginatedQueryResult<T>>,
  maxRows = MAX_ROWS_GUARD,
): Promise<T[]> {
  const firstPage = await buildPageQuery(0, DEFAULT_PAGE_SIZE - 1, true);
  if (firstPage.error) {
    console.error(`[fetchAllParallel] ${label} query failed:`, firstPage.error);
    throw new Error(`Query failed for ${label}`);
  }
  if (!firstPage.data || firstPage.data.length === 0) {
    return [];
  }

  const results: T[] = [...firstPage.data];
  if (firstPage.data.length < DEFAULT_PAGE_SIZE) {
    return results;
  }

  const totalCount =
    typeof firstPage.count === 'number'
      ? Math.min(firstPage.count, maxRows)
      : null;

  if (totalCount !== null) {
    if (totalCount <= DEFAULT_PAGE_SIZE) return results;
    const pagePromises: PromiseLike<PaginatedQueryResult<T>>[] = [];
    for (let offset = DEFAULT_PAGE_SIZE; offset < totalCount; offset += DEFAULT_PAGE_SIZE) {
      pagePromises.push(
        buildPageQuery(offset, Math.min(offset + DEFAULT_PAGE_SIZE - 1, maxRows - 1), false),
      );
    }
    const pages = await Promise.all(pagePromises);
    for (const page of pages) {
      if (!page.error && page.data) {
        results.push(...page.data);
      }
    }
    return results;
  }

  // Fallback sequential continuation only if count header wasn't returned
  let offset = DEFAULT_PAGE_SIZE;
  while (offset < maxRows) {
    const { data, error } = await buildPageQuery(
      offset,
      Math.min(offset + DEFAULT_PAGE_SIZE - 1, maxRows - 1),
      false,
    );
    if (error || !data || data.length === 0) break;
    results.push(...data);
    if (data.length < DEFAULT_PAGE_SIZE) break;
    offset += DEFAULT_PAGE_SIZE;
  }
  return results;
}
