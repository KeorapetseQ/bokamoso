import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center px-5 pt-10 pb-12">
      <Logo className="mb-8" />
      <div className="w-full max-w-sm animate-float-up">{children}</div>
    </main>
  );
}
