"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl border border-danger/25 bg-danger/8 text-danger">
          <AlertTriangle className="size-5" />
        </div>
        <h1 className="text-xl font-bold">Something went wrong at the table</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The last action could not be completed. Your ledger data is safe — try loading the page
          again.
        </p>
        <Button onClick={reset} className="mt-5">
          <RotateCcw className="size-4" /> Try again
        </Button>
      </div>
    </div>
  );
}
