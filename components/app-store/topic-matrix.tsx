import Link from "next/link";
import type { TopicRow } from "@/lib/app-store/keywords";
import { Card, CardHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { Flag } from "@/components/projects/flag";
import { cn } from "@/lib/utils";

/**
 * Topics against countries: the queries that cover each topic in each country, with
 * our position or the number of results. An empty country is a language gap.
 */
export function TopicMatrix({
  topics,
  countries,
  country,
  countryHref,
  termHref,
  external = false,
  store,
  cap,
}: {
  topics: TopicRow[];
  countries: string[];
  country: string;
  countryHref: (c: string) => string;
  termHref: (c: string, term: string) => string;
  external?: boolean;
  store: string;
  /** The most results a reading holds (200 in the App Store, 30 in Google Play): that many means "or more". */
  cap: number;
}) {
  const grouped = topics.filter((t) => new Set(Object.values(t.byCountry).flat().map((c) => c.term)).size > 1);
  return (
    <Card padded={false}>
      <div className="p-card pb-3">
        <CardHeader
          title="Topics across countries"
          description={`The queries covering each topic per country in ${store}: our position or the number of results.`}
        />
      </div>
      {grouped.length === 0 ? (
        <p className="px-card pb-card text-small text-muted-foreground">No topics yet. Type one in the Topic column on Keywords to group translations of one phrase.</p>
      ) : (
        <Table label="Topics across countries" className="table-fixed">
          <TableHead>
            <tr>
              <TableHeaderCell>Topic</TableHeaderCell>
              {countries.map((c) => (
                <TableHeaderCell key={c}>
                  <Link href={countryHref(c)} className="inline-flex items-center gap-1.5 hover:underline">
                    <Flag code={c} /> {c.toUpperCase()}
                  </Link>
                </TableHeaderCell>
              ))}
            </tr>
          </TableHead>
          <TableBody>
            {grouped.map((t) => (
              <TableRow key={t.topic}>
                <TableCell className="font-medium break-words text-text-strong">{t.topic}</TableCell>
                {countries.map((c) => (
                  <TableCell key={c} className={cn(c === country && "bg-surface-active")}>
                    {t.byCountry[c].length === 0 ? (
                      <Pill tone="gap">No query</Pill>
                    ) : (
                      <ul className="flex flex-col gap-0.5">
                        {t.byCountry[c].map((cell) => (
                          <li key={cell.term} className="text-small break-words">
                            <a
                              href={termHref(c, cell.term)}
                              {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                              className="font-data text-text-strong hover:underline"
                            >
                              {cell.term}
                            </a>{" "}
                            <span className="font-data text-caption text-muted-foreground">
                              {cell.ownPosition !== null ? `#${cell.ownPosition}` : cell.results !== null ? `${cell.results >= cap ? `${cap}+` : cell.results} apps` : "soon"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
