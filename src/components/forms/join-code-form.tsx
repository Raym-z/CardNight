"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function JoinCodeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const normalized = code.trim().toUpperCase();
        if (normalized.length >= 6) router.push(`/join/${encodeURIComponent(normalized)}`);
      }}
      className="space-y-3"
    >
      <Input
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        placeholder="ABCD1234"
        aria-label="Room code"
        autoCapitalize="characters"
        autoComplete="off"
        maxLength={10}
        className="h-14 text-center text-xl font-bold uppercase tracking-[0.25em]"
      />
      <Button type="submit" size="lg" className="w-full" disabled={code.trim().length < 6}>
        Find room <ArrowRight className="size-4" />
      </Button>
    </form>
  );
}
