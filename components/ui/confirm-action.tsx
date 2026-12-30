"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** One line of the confirmation: what stops, what stays, what is lost, how to undo. */
export type Consequence = { label: string; text: React.ReactNode };

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="danger" disabled={pending}>
      {pending ? "Working…" : label}
    </Button>
  );
}

/**
 * A quiet row action that asks first. The dialog says plainly what happens, then
 * submits `fields` to the server action. Use it for anything that stops or removes.
 */
export function ConfirmAction({
  action,
  fields,
  trigger,
  triggerTitle,
  triggerClassName,
  title,
  consequences,
  confirmLabel,
}: {
  action: (form: FormData) => Promise<void>;
  fields: Record<string, string>;
  trigger: string;
  triggerTitle?: string;
  triggerClassName?: string;
  title: string;
  consequences: Consequence[];
  confirmLabel: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            title={triggerTitle}
            className={cn("text-small text-muted-foreground hover:text-danger", triggerClassName)}
          />
        }
      >
        {trigger}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form
          action={async (form) => {
            await action(form);
            setOpen(false);
          }}
          className="grid gap-4"
        >
          {Object.entries(fields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription render={<div />}>
              <dl className="grid gap-2">
                {consequences.map((c) => (
                  <div key={c.label} className="grid gap-0.5">
                    <dt className="text-caption font-medium text-text-strong">{c.label}</dt>
                    <dd className="text-small text-muted-foreground">{c.text}</dd>
                  </div>
                ))}
              </dl>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="-mx-6 -mb-6 rounded-b-3xl">
            <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
            <Submit label={confirmLabel} />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
