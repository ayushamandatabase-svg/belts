export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Next.js starter
        </p>
        <h1 className="mt-6 text-balance text-5xl font-semibold leading-[1.05] tracking-tight sm:text-7xl">
          Belts is ready to build on.
        </h1>
        <p className="mt-6 max-w-lg text-pretty text-lg leading-relaxed text-muted-foreground">
          This repository had no application code yet, so we scaffolded a fresh
          Next.js App Router project with TypeScript and Tailwind CSS. Edit
          <code className="mx-1.5 rounded bg-surface px-1.5 py-0.5 font-mono text-sm text-foreground ring-1 ring-border">
            app/page.tsx
          </code>
          to make it yours.
        </p>
        <div className="mt-10 flex items-center gap-6 border-t border-border pt-6 font-mono text-sm text-muted-foreground">
          <span>App Router</span>
          <span className="text-accent">TypeScript</span>
          <span>Tailwind CSS</span>
        </div>
      </div>
    </main>
  );
}
