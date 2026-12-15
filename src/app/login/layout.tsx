import { AuthLocaleProvider } from "@/components/auth-locale";

export default function LoginLayout({ children }: LayoutProps<"/login">) {
  return <AuthLocaleProvider>{children}</AuthLocaleProvider>;
}
