import type { ReactNode } from "react";

export const metadata = {
  title: "Ledgerly",
  description: "Projects and invoices for small teams",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: "3rem auto", maxWidth: "40rem" }}>
        {children}
      </body>
    </html>
  );
}
