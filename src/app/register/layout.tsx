import { AuthLocaleProvider } from "@/components/auth-locale";

export default function RegisterLayout({ children }: LayoutProps<"/register">) {
  return <AuthLocaleProvider>{children}</AuthLocaleProvider>;
}
