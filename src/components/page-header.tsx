import Link from "next/link";
import { ChevronLeftIcon } from "lucide-react";

export function PageHeader({
  title,
  back,
  action,
  subtitle,
}: {
  title: React.ReactNode;
  back?: string;
  action?: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  return (
    <header className="mb-4 flex items-center gap-2">
      {back && (
        <Link
          href={back}
          aria-label="Back"
          className="-ml-2 flex size-10 items-center justify-center rounded-full hover:bg-muted"
        >
          <ChevronLeftIcon className="size-6" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-black">{title}</h1>
        {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
