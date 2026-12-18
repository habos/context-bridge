/**
 * Placeholder until the frontend role builds Figma frame 1.1 Sign in and 1.2 Dashboard.
 * Mobile first: base styles are the 360 frame; md: and xl: scale up.
 */
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4 py-6 md:px-8 xl:px-12">
      <h1 className="type-heading md:type-display">context-bridge</h1>
      <p className="type-body text-text-secondary">
        Share context with other people, across AI tools. The dashboard is on its way.
      </p>
    </main>
  );
}
