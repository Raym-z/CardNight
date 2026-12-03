import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  MonitorSmartphone,
  Sparkles,
  Spade,
  TrendingUp,
  UsersRound,
  Wand2,
} from "lucide-react";

import { Brand } from "@/components/brand";
import { PlayerAvatar } from "@/components/player-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAuthContext } from "@/lib/auth";

const demoPlayers = [
  { name: "Suspicious Potato", balance: "+$50", tone: "text-success" },
  { name: "Gambling Penguin", balance: "−$20", tone: "text-danger" },
  { name: "Broke Wizard", balance: "−$15", tone: "text-danger" },
  { name: "Angry Pancake", balance: "−$15", tone: "text-danger" },
];

const features = [
  {
    icon: UsersRound,
    title: "One shared scoreboard",
    description: "Every player sees the same balances, updated live. No more passing calculators around the table.",
  },
  {
    icon: Wand2,
    title: "Debts, consolidated",
    description: "Our settlement engine turns a tangled web of IOUs into the fewest possible transfers.",
  },
  {
    icon: Spade,
    title: "Dealer rounds that flow",
    description: "Rotate the dealer without losing the night's history. Each round keeps its own ledger.",
  },
  {
    icon: TrendingUp,
    title: "Lifetime bragging rights",
    description: "Net winnings, session history, and a friends-only leaderboard that remembers everything.",
  },
];

export default async function LandingPage() {
  const { user } = await getAuthContext();
  if (user) redirect("/dashboard");

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="surface-grid pointer-events-none absolute inset-x-0 top-0 h-[720px] opacity-70" />
      <div className="app-atmosphere relative">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <Brand href="/" />
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Log in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">
                Get started <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-5 sm:px-8">
          <section className="grid items-center gap-12 pb-20 pt-10 lg:grid-cols-[1.02fr_0.98fr] lg:pb-28 lg:pt-20">
            <div>
              <Badge variant="secondary" className="mb-6 gap-2 border-white/10 bg-white/[0.03] py-1 pl-1.5 pr-3">
                <span className="grid size-5 place-items-center rounded-full bg-primary/15">
                  <Sparkles className="size-3 text-primary" />
                </span>
                Built for real card nights
              </Badge>
              <h1 className="max-w-[620px] text-[42px] font-extrabold leading-[1.02] tracking-[-0.045em] sm:text-6xl lg:text-[68px]">
                Card night,
                <br />
                <span className="text-primary">minus the math.</span>
              </h1>
              <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                Keep the physical cards. CardNight handles the scoreboard — live balances, dealer
                rounds, and a settlement plan that needs the fewest possible payments.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="group">
                  <Link href="/register">
                    Start a game night
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/join">I have an invite code</Link>
                </Button>
              </div>

              <div className="mt-9 flex items-center gap-3">
                <div className="flex -space-x-2.5">
                  {demoPlayers.map((player) => (
                    <PlayerAvatar
                      key={player.name}
                      name={player.name}
                      size="sm"
                      className="ring-2 ring-background"
                    />
                  ))}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Guests join in one tap.
                  <br />
                  No download, no sign-up required.
                </p>
              </div>
            </div>

            <div className="relative">
              <div className="absolute -inset-6 rounded-[40px] bg-primary/[0.045] blur-3xl" />
              <div className="relative rounded-[26px] border border-white/10 bg-[#101216] p-3 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] sm:p-4">
                <div className="rounded-[20px] border border-white/[0.07] bg-[#0c0e12]">
                  <div className="flex items-start justify-between border-b border-white/[0.06] px-4 py-4 sm:px-5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                        Session live
                      </p>
                      <h2 className="mt-1 text-base font-bold tracking-tight">Friday Night Gambling</h2>
                    </div>
                    <Badge variant="live" className="gap-1.5">
                      <span className="live-dot size-1.5 rounded-full bg-primary" /> Live
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between px-4 py-3 sm:px-5">
                    <span className="text-[11px] text-muted-foreground">Round 3 · Dealer</span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                      <PlayerAvatar name="Angry Pancake" size="xs" /> Angry Pancake
                    </span>
                  </div>

                  <div className="space-y-1 px-3 pb-3">
                    {demoPlayers.map((player, index) => (
                      <div
                        key={player.name}
                        className="flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-white/[0.025]"
                      >
                        <span className="w-4 text-center text-[11px] font-bold text-muted-foreground/70">
                          {index + 1}
                        </span>
                        <PlayerAvatar name={player.name} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                          {player.name}
                        </span>
                        <span className={`numeral text-[13px] font-bold ${player.tone}`}>
                          {player.balance}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-white/[0.06] bg-primary/[0.03] px-4 py-3.5 sm:px-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        Smart settlement
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        3 transfers
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {[
                        ["Angry Pancake", "Suspicious Potato", "$40"],
                        ["Broke Wizard", "Suspicious Potato", "$10"],
                        ["Gambling Penguin", "Suspicious Potato", "$5"],
                      ].map(([from, to, amount]) => (
                        <div key={`${from}-${to}`} className="flex items-center gap-2 text-[11px]">
                          <span className="truncate text-muted-foreground">{from}</span>
                          <ArrowRight className="size-3 shrink-0 text-primary/60" />
                          <span className="truncate">{to}</span>
                          <span className="numeral ml-auto font-bold">{amount}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="absolute -bottom-5 -left-4 hidden items-center gap-2 rounded-xl border border-border bg-[#12151a] px-3 py-2 shadow-xl sm:flex">
                <BadgeCheck className="size-4 text-primary" />
                <span className="text-[11px] font-semibold">Sums always balance to $0</span>
              </div>
            </div>
          </section>

          <section className="border-t border-border/60 py-16">
            <div className="mb-9 flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
                  Everything except the cards
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                  Built for the way you already play.
                </h2>
              </div>
              <MonitorSmartphone className="hidden size-8 text-muted-foreground/40 sm:block" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((feature) => (
                <div
                  key={feature.title}
                  className="card-hover rounded-2xl border border-border/80 bg-card p-5"
                >
                  <div className="mb-4 grid size-9 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                    <feature.icon className="size-[17px]" />
                  </div>
                  <h3 className="text-sm font-bold">{feature.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="pb-20">
            <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-primary/[0.055] px-6 py-10 sm:px-10 sm:py-12">
              <div className="absolute -right-16 -top-24 size-64 rounded-full bg-primary/10 blur-3xl" />
              <div className="relative flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                    Next game night starts here.
                  </h2>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                    Create a private room, share the link, and let everyone join as a guest in
                    seconds.
                  </p>
                </div>
                <Button asChild size="lg" className="shrink-0">
                  <Link href="/register">
                    Create your room <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </section>
        </main>

        <footer className="border-t border-border/60">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:px-8">
            <div className="flex items-center gap-2">
              <span className="grid size-5 place-items-center rounded-md bg-primary text-primary-foreground">
                <Spade className="size-3 fill-current" />
              </span>
              CardNight
            </div>
            <p>Virtual scorekeeping only. Play responsibly.</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
