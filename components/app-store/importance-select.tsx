"use client";

import { useState, useTransition } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setImportanceAction } from "@/app/(dashboard)/p/actions";
import type { Importance } from "@/lib/app-store/keywords";

const ITEMS: { value: Importance; label: string }[] = [
  { value: "core", label: "Core" },
  { value: "secondary", label: "Secondary" },
  { value: "exploratory", label: "Exploratory" },
];

/** A query's importance, picked from a short list and saved at once. */
export function ImportanceSelect({ subject, term, importance }: { subject: string; term: string; importance: Importance }) {
  const [value, setValue] = useState(importance);
  const [pending, start] = useTransition();
  return (
    <Select
      items={ITEMS}
      value={value}
      onValueChange={(next) => {
        const v = String(next) as Importance;
        setValue(v);
        const form = new FormData();
        form.set("subject", subject);
        form.set("term", term);
        form.set("importance", v);
        start(() => setImportanceAction(form));
      }}
    >
      <SelectTrigger aria-label={`Importance of ${term}`} aria-busy={pending} size="sm" className="w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ITEMS.map((i) => (
          <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
