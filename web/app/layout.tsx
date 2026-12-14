import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Garagem Coletiva",
  description: "Consulte e compartilhe veículos com os membros da garagem.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
