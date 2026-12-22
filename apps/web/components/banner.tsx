import { Icon } from './icon';

/** Figma component `Banner` (4:96), Danger tone. */
export function Banner({ title, message }: { title: string; message?: string }) {
  return (
    <div
      role="alert"
      className="flex w-full items-start gap-3 rounded-md bg-status-danger-subtle px-4 py-3"
    >
      <Icon name="alert-circle" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="type-body-strong text-status-danger">{title}</p>
        {message ? <p className="type-body text-text-secondary">{message}</p> : null}
      </div>
    </div>
  );
}
