/** Props of the old /apps/<project>/… route, kept for its links. */
export type OldAppsProps = {
  params: Promise<{ subject: string; rest?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
