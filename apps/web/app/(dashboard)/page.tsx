/**
 * Placeholder for the Shares screen until issue #12 builds frames 4.1 to 4.1f.
 * Mobile first: base styles are the 360 frame; md: and xl: scale up.
 */
export default function SharesPage() {
  return (
    <div className="flex flex-col gap-1 px-4 py-6 md:px-8 md:py-8 xl:px-12 xl:py-10">
      <h1 className="type-heading tracking-[-0.3px] text-text-primary">Shares</h1>
      <p className="type-body text-text-secondary">
        Context packages you sent and received. Sharing happens in your AI tool; you manage it here.
      </p>
    </div>
  );
}
